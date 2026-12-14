// contour/backdrop.js — ou la partie se joue.
//
// Le plateau est le meme partout, mais un plateau pose sur rien ne ressemble a rien. Cinq decors:
// le theme du site (le plus sobre, et le defaut), une table, un salon, l'espace, un trou noir.
//
// Les bois viennent de vraies photos (Poly Haven, CC0, voir assets/CREDITS.md). Le ciel et le
// trou noir, eux, ne peuvent pas etre photographies: ils sont calcules.

import * as THREE from 'three';
import { maps } from './look.js';

export const BACKDROPS = ['theme', 'table', 'room', 'space', 'hole'];
export const BACKDROP_NAMES = {
  theme: 'Theme', table: 'Table', room: 'Room', space: 'Space', hole: 'Black hole',
};

const cache = {};
function canvasTex(key, w, h, draw) {
  if (cache[key]) return cache[key];
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache[key] = t;
  return t;
}
const softSprite = () => canvasTex('soft', 128, 128, (g, w) => {
  const c = w / 2;
  const gr = g.createRadialGradient(c, c, 0, c, c, c);
  gr.addColorStop(0, 'rgba(255,255,255,.55)');
  gr.addColorStop(0.45, 'rgba(255,255,255,.13)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, w);
});

function pbr(name, repeat, over) {
  const m = maps(name);
  // Une texture partagee ne peut pas avoir deux repetitions: on clone, ce qui ne recopie que la
  // fiche -- l'image reste la meme en memoire video.
  const map = m.map.clone(), arm = m.arm.clone(), nor = m.nor.clone();
  for (const t of [map, arm, nor]) { t.repeat.set(repeat, repeat); t.needsUpdate = true; }
  return new THREE.MeshStandardMaterial(Object.assign({
    map, aoMap: arm, roughnessMap: arm, metalnessMap: arm, normalMap: nor,
  }, over || {}));
}
// L'occlusion lit uv1; un plan n'en a pas.
const withUV1 = geo => { geo.setAttribute('uv1', geo.attributes.uv); return geo; };

// ---- le ciel ----------------------------------------------------------------------------------
//
// Pas une texture etalee sur une sphere: a 40 degres de champ, chaque etoile devenait un carre
// flou de huit pixels. Ce sont de vrais points, dont la taille est donnee en pixels d'ecran.
// Trois tailles, des couleurs tirees au sort, et une bande plus dense qui fait une galaxie.
function starField(n, size, radius, bandness, seedBase) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let seed = seedBase >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    let u = rnd() * 2 - 1;
    if (bandness > 0) u *= Math.pow(rnd(), bandness);       // serre les etoiles vers un plan
    const a = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    pos[i * 3] = Math.cos(a) * r * radius;
    pos[i * 3 + 1] = u * radius;
    pos[i * 3 + 2] = Math.sin(a) * r * radius;
    // Les etoiles ne sont pas blanches: bleues quand elles sont chaudes, orangees quand elles
    // sont froides. Sans ca un ciel ressemble a du sel renverse.
    const t = rnd();
    c.setHSL(t < 0.72 ? 0.58 - t * 0.1 : 0.09, t < 0.72 ? 0.25 : 0.5, 0.72 + rnd() * 0.28, THREE.SRGBColorSpace);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({
    size, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false,
  }));
}
function cloud(x, y, z, r, color, opacity) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softSprite(), color, transparent: true, opacity,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  sp.position.set(x, y, z);
  sp.scale.setScalar(r);
  return sp;
}
function sky(group, dim) {
  group.add(starField(1100, 1.3, 120, 0, 12345));
  group.add(starField(900, 1.7, 118, 2.2, 777));           // la bande galactique
  group.add(starField(130, 2.9, 116, 0, 99));
  group.add(cloud(-40, 14, -62, 58, 0x3b4bb8, dim ? 0.18 : 0.34));
  group.add(cloud(46, -10, -54, 44, 0x8a2f72, dim ? 0.14 : 0.26));
  group.add(cloud(10, 30, -70, 50, 0x1f5a7a, dim ? 0.1 : 0.2));
}

// ---- le trou noir -------------------------------------------------------------------------------
//
// Un disque peint et une bille noire, c'etait une image d'ecole. Ici les rayons sont vraiment
// courbes: pour chaque pixel on integre la trajectoire d'un photon autour d'une masse
// (acceleration -3/2 h^2 r / |r|^5, qui est la correction relativiste pour un rayon lumineux),
// puis on regarde a chaque pas s'il traverse le plan du disque. Le resultat n'est pas peint: le
// halo au-dessus du trou, l'anneau de lumiere et le cote plus brillant sortent du calcul.
//
// Ca ne se dessine que sur un carre qui suit la camera, assez grand pour contenir l'image du
// trou: le reste du ciel ne coute rien.
const HOLE_VERT = `
varying vec3 vW;
void main() {
  vW = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

const HOLE_FRAG = `
precision highp float;
varying vec3 vW;
uniform vec3 uCam, uHole, uN, uT1, uT2;
uniform float uRs, uTime;
uniform int uSteps;

const float DIN = 4.4;        // bord interne du disque, en rayons de Schwarzschild/2
const float DOUT = 15.0;

vec3 heat(float t) {
  // du blanc bleute au plus chaud, vers le rouge sombre au bord: c'est la temperature qui tombe.
  vec3 a = vec3(1.0, 0.88, 0.62);
  vec3 b = vec3(1.0, 0.47, 0.11);
  vec3 c = vec3(0.42, 0.07, 0.015);
  return t < 0.5 ? mix(a, b, t * 2.0) : mix(b, c, (t - 0.5) * 2.0);
}

void main() {
  vec3 rd = normalize(vW - uCam);
  float sc = 2.0 / uRs;                       // monde -> unites ou le rayon vaut 2
  vec3 p = (uCam - uHole) * sc;
  vec3 v = rd;

  // Sortie immediate pour tout ce qui passe loin: la grande majorite du carre.
  float tca = -dot(p, v);
  float b2 = dot(p, p) - tca * tca;
  if (b2 > (DOUT + 9.0) * (DOUT + 9.0)) discard;

  vec3 hv = cross(p, v);
  float h2 = dot(hv, hv);
  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float prev = dot(p, uN);

  for (int i = 0; i < 96; i++) {
    if (i >= uSteps) break;
    float r = length(p);
    if (r < 1.02) { alpha = 1.0; break; }                 // tombe dans le trou
    if (r > 90.0 && dot(p, v) > 0.0) break;               // reparti pour toujours
    float dt = clamp(0.16 * r, 0.05, 2.4);
    vec3 acc = -1.5 * h2 * p / pow(dot(p, p), 2.5);
    vec3 p2 = p + v * dt + 0.5 * acc * dt * dt;
    vec3 v2 = v + acc * dt;
    float side = dot(p2, uN);
    if (side * prev < 0.0) {
      float f = prev / (prev - side);
      vec3 q = mix(p, p2, f);
      float qr = length(q);
      if (qr > DIN && qr < DOUT) {
        float t = (qr - DIN) / (DOUT - DIN);
        float ang = atan(dot(q, uT1), dot(q, uT2));
        // Le disque n'est pas lisse: des bras qui tournent, plus vite au centre.
        float sw = 0.62 + 0.38 * sin(ang * 6.0 - uTime * 0.9 / max(qr * 0.12, 0.6) + qr * 1.1)
                              * sin(ang * 2.0 + uTime * 0.3 + qr * 0.5);
        // Effet Doppler: le cote qui vient vers nous est nettement plus brillant. C'est le
        // detail qui fait qu'un trou noir a l'air d'un trou noir et pas d'un anneau de fumee.
        vec3 orb = normalize(cross(uN, q));
        float beta = 0.62 / sqrt(max(qr, 2.0));
        float dop = 1.0 / max(1.0 - beta * dot(orb, -normalize(v)), 0.08);
        float edge = smoothstep(0.0, 0.07, t) * smoothstep(1.0, 0.78, t);
        vec3 c = heat(pow(t, 0.75)) * sw * pow(dop, 2.6) * edge * (1.15 - t * 0.5);
        col += c;
        alpha = max(alpha, clamp(max(c.r, max(c.g, c.b)) * 1.4, 0.0, 1.0));
      }
    }
    prev = side;
    p = p2;
    v = v2;
  }

  if (alpha <= 0.002) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function blackHole(camera) {
  const rs = 1.15;
  // La camera regarde vers le bas: pose "en l'air" au-dessus du plateau, le trou sortait par le
  // haut du cadre. Il est donc bas -- ce qui le met en haut de l'image -- et aussi pres que le
  // cadre le permet, soit une fois et demie plus large qu'avant.
  const centre = new THREE.Vector3(-15.3, -10.8, -17.4);
  // L'axe du disque: incline, sinon on le voit par la tranche et il n'y a rien a voir.
  const n = new THREE.Vector3(0.26, 0.93, 0.26).normalize();
  const t1 = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 0, 1)).normalize();
  const t2 = new THREE.Vector3().crossVectors(n, t1).normalize();
  // Moins de pas sur un petit ecran: c'est la ou la carte graphique est la plus faible.
  const steps = window.innerWidth < 700 ? 30 : 64;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uCam: { value: new THREE.Vector3() },
      uHole: { value: centre },
      uN: { value: n }, uT1: { value: t1 }, uT2: { value: t2 },
      uRs: { value: rs }, uTime: { value: 0 }, uSteps: { value: steps },
    },
    vertexShader: HOLE_VERT,
    fragmentShader: HOLE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(rs * 20, rs * 20), mat);
  quad.position.copy(centre);
  quad.renderOrder = -1;
  quad.frustumCulled = false;
  const tick = (now, cam) => {
    mat.uniforms.uTime.value = now * 0.001;
    mat.uniforms.uCam.value.copy(cam.position);
    quad.lookAt(cam.position);          // une simple toile: elle fait toujours face a l'oeil
  };
  if (camera) tick(0, camera);
  return { quad, tick };
}

// `pal` sert au decor "theme", qui ne fait que suivre la page.
export function buildBackdrop(kind, pal, shadows, camera) {
  const group = new THREE.Group();

  if (kind === 'table') {
    const floor = new THREE.Mesh(
      withUV1(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2)),
      pbr('walnut', 7, { aoMapIntensity: 0.6 }),
    );
    floor.receiveShadow = !!shadows;
    group.add(floor);
    return { group, background: pal.bg };
  }

  if (kind === 'room') {
    // La camera regarde vers le bas: des murs, on ne voit rien, et le salon n'etait qu'un sol
    // rouge. Ce qui se voit d'un salon a cette hauteur, c'est une table basse posee sur un tapis
    // -- le bord de la table contre la laine, et c'est tout de suite une piece.
    const floor = new THREE.Mesh(
      withUV1(new THREE.PlaneGeometry(46, 46).rotateX(-Math.PI / 2)),
      pbr('wool', 9, { color: new THREE.Color(0xc0ab93), roughness: 1 }),
    );
    floor.position.y = -1.25;
    floor.receiveShadow = !!shadows;
    group.add(floor);

    const slab = new THREE.Mesh(
      withUV1(new THREE.BoxGeometry(16.5, 1.25, 16.5)),
      pbr('walnut', 2, { roughness: 0.45 }),
    );
    slab.position.y = -1.25 / 2;
    slab.castShadow = !!shadows;
    slab.receiveShadow = !!shadows;
    group.add(slab);

    const wall = new THREE.MeshStandardMaterial({ color: 0xcdc1b0, roughness: 0.95, side: THREE.DoubleSide });
    for (let i = 0; i < 4; i++) {           // pas de plafond: en vue de dessus on verrait un couvercle
      const w = new THREE.Mesh(new THREE.PlaneGeometry(46, 14), wall);
      const a = (i / 4) * Math.PI * 2;
      w.position.set(Math.sin(a) * 23, 5.75, Math.cos(a) * 23);
      w.rotation.y = a + Math.PI;
      w.receiveShadow = !!shadows;
      group.add(w);
    }
    return { group, background: new THREE.Color(0xcdc1b0) };
  }

  if (kind === 'space' || kind === 'hole') {
    sky(group, kind === 'hole');
    if (kind === 'hole') {
      const bh = blackHole(camera);
      group.add(bh.quad);
      return { group, background: new THREE.Color(0x04050b), tick: bh.tick };
    }
    return { group, background: new THREE.Color(0x05060e) };
  }

  return { group, background: pal.bg };      // theme
}
