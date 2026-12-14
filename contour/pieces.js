// contour/pieces.js — les pieces, en quatre styles.
//
// Quoi que fasse le style, la forme DIT la regle: le nombre de cotes de la base est le
// deplacement (5, 4 ou 3), le nombre de marques est la force (1, 2 ou 3). Elles font toujours 6:
// une piece rapide est faible, une piece forte est lente. Une piece forte est aussi plus haute et
// plus large -- de n'importe quel angle, on voit a qui on a affaire.
//
// Le style "carved" vient du remake sous licence MIT (polygone arrondi extrude puis fusele);
// "spike" est celui d'origine ici; "turned" et "crystal" sont deux autres.
//
// Chaque style emporte sa MATIERE, pas seulement sa forme: un cristal laque comme un pion de bois
// n'est pas un cristal. Les profils ci-dessous sont lus par la vue, qui en fait des materiaux.

import * as THREE from 'three';

export const STYLES = ['spike', 'carved', 'turned', 'crystal'];
export const STYLE_NAMES = { spike: 'Spike', carved: 'Carved', turned: 'Turned', crystal: 'Crystal' };

// body: la couleur du joueur. dark: les marques. light: les details clairs.
export const LOOK = {
  spike: {
    // A plat, le tambour facette avait l'air d'une savonnette: c'est le lissage des normales qui
    // effacait les pans. Ici on les garde -- la forme dit le deplacement, encore faut-il voir
    // combien elle a de cotes.
    body: { roughness: 0.34, metalness: 0.25, clearcoat: 0.3, clearcoatRoughness: 0.3, flatShading: true },
    dark: { roughness: 0.4, metalness: 0.45, flatShading: true },
    light: { roughness: 0.38, metalness: 0.2, flatShading: true },
  },
  carved: {
    // Du bois teinte, pas de la resine coloree: la piece prend le meme chene que le plateau et
    // la couleur du joueur ne fait que la teindre. C'est le fil du bois qui fait qu'un pion a
    // l'air d'avoir ete tourne par quelqu'un.
    tex: 'oak', stain: true, natural: ['light'],
    body: { roughness: 0.38, metalness: 0.02, clearcoat: 0.55, clearcoatRoughness: 0.22, envMapIntensity: 0.8 },
    // Mat, et c'est important: des billes brillantes posees par deux sur un dome, ca fait deux
    // yeux. Le reflet etait le probleme, pas la bille.
    dark: { roughness: 0.62, metalness: 0.2 },
    light: { roughness: 0.42, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.25, envMapIntensity: 0.8 },
  },
  turned: {
    // Tournee, donc en bois elle aussi. Le noyer avait ete essaye: trop sombre, il avalait la
    // couleur du joueur et les deux camps devenaient noirs. La couleur des camps passe avant la
    // variete des essences.
    tex: 'oak', stain: true, stainL: 0.62,
    body: { roughness: 0.3, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.14, envMapIntensity: 0.7 },
    dark: { roughness: 0.3, metalness: 0.75 },
    light: { roughness: 0.3, metalness: 0.05 },
  },
  crystal: {
    lighten: 0.3,
    body: {
      roughness: 0.06, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.03,
      ior: 1.7, iridescence: 0.45, iridescenceIOR: 1.45, flatShading: true, envMapIntensity: 2.2,
    },
    dark: { roughness: 0.8, metalness: 0.08, flatShading: true },
    light: { roughness: 0.05, metalness: 0, clearcoat: 1, iridescence: 0.75, flatShading: true, envMapIntensity: 2.0 },
  },
};

// Haute parce que forte, pas parce que lente: la hauteur suit la force, comme la largeur.
// Un pion est plus haut que large, sinon c'est un de a coudre: a trente pixels de haut sur
// l'ecran, c'est la silhouette qui porte tout, pas le detail.
const heightOf = str => 0.48 + str * 0.2;        // 0.68, 0.88, 1.08
const radiusOf = str => 0.175 + str * 0.035;     // 0.21, 0.245, 0.28

// ---- outils de forme --------------------------------------------------------------------------
const lerp2 = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
function roundedPolygon(n, rad, round, rot) {
  const pt = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    pt.push([Math.cos(a) * rad, Math.sin(a) * rad]);
  }
  const s = new THREE.Shape();
  for (let i = 0; i < n; i++) {
    const p = pt[i];
    const a = lerp2(p, pt[(i + n - 1) % n], round);
    const b = lerp2(p, pt[(i + 1) % n], round);
    i ? s.lineTo(a[0], a[1]) : s.moveTo(a[0], a[1]);
    s.quadraticCurveTo(p[0], p[1], b[0], b[1]);
  }
  s.closePath();
  return s;
}
// Les normales sont recousues sommet par sommet: sans ca les coins arrondis sortent a facettes et
// la piece ressemble a un polygone, pas a un objet tourne.
function weld(geo) {
  geo.computeVertexNormals();
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const acc = new Map(), keys = new Array(pos.count);
  const k = i => `${Math.round(pos.getX(i) * 1e3)},${Math.round(pos.getY(i) * 1e3)},${Math.round(pos.getZ(i) * 1e3)}`;
  for (let i = 0; i < pos.count; i++) {
    const key = keys[i] = k(i), a = acc.get(key);
    if (a) { a[0] += nor.getX(i); a[1] += nor.getY(i); a[2] += nor.getZ(i); }
    else acc.set(key, [nor.getX(i), nor.getY(i), nor.getZ(i)]);
  }
  for (let i = 0; i < pos.count; i++) {
    const a = acc.get(keys[i]), l = Math.hypot(a[0], a[1], a[2]) || 1;
    nor.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
  }
  nor.needsUpdate = true;
  return geo;
}
function extruded(shape, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 4, curveSegments: 12,
  });
  g.rotateX(-Math.PI / 2);        // extrude en Z, on joue en Y
  g.translate(0, bevel, 0);
  return g;
}
const lathe = (pts, sides) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), sides);

// ---- les recettes -----------------------------------------------------------------------------
// Une recette est une liste de { geo, mat, pos?, rot?, scale? }. On la calcule une fois par style
// et par type, puis on fabrique les douze pieces d'une partie en posant des maillages dessus: les
// geometries sont partagees, donc changer de style ne coute qu'un passage.

function spikeRecipe(sides, str, H, rad) {
  const bodyH = H * 0.62, spikeH = H * 0.38;
  // Un tambour facette, mais avec une arete cassee en haut et en bas: une arete vive a cette
  // taille accroche la lumiere comme une lame et la piece a l'air decoupee au couteau.
  const body = lathe([
    [0, 0], [rad * 0.93, 0], [rad, bodyH * 0.09],
    [rad * 0.96, bodyH * 0.88], [rad * 0.86, bodyH], [0, bodyH],
  ], sides);
  const parts = [{ geo: body, mat: 'body' }];
  const spike = new THREE.ConeGeometry(rad * 0.26, spikeH, sides);
  for (let i = 0; i < str; i++) {
    if (str === 1) parts.push({ geo: spike, mat: 'body', pos: [0, bodyH + spikeH / 2, 0] });
    else {
      const a = (i / str) * Math.PI * 2 - Math.PI / 2;
      parts.push({ geo: spike, mat: 'body', pos: [Math.cos(a) * rad * 0.46, bodyH + spikeH / 2, Math.sin(a) * rad * 0.46] });
    }
  }
  return parts;
}

function carvedRecipe(sides, str, H, rad) {
  const rot = Math.PI / 2 + (sides % 2 === 0 ? Math.PI / sides : 0);
  const body = extruded(roundedPolygon(sides, rad, 0.26, rot), H - 0.1, 0.05);
  // Le fuselage: la piece se resserre de 45% vers le haut. C'est lui qui fait la silhouette.
  const pos = body.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    // Pas un cone tronque: la piece reste droite en bas, se resserre au milieu et remonte droite.
    // Ce galbe-la ne coute rien et c'est lui qui fait la difference entre un pion et un gobelet.
    const f = Math.min(1, Math.max(0, pos.getY(i) / H));
    const t = 1 - 0.46 * (f * f * (3 - 2 * f));
    pos.setX(i, pos.getX(i) * t);
    pos.setZ(i, pos.getZ(i) * t);
  }
  weld(body);
  const parts = [{ geo: body, mat: 'body' }];
  // Un disque de bois NU serti dans la piece teintee, cercle d'un filet sombre: c'est ce qui
  // donne un dessus a la piece. Teinte comme le corps, il se confondait avec lui.
  parts.push({
    geo: weld(extruded(roundedPolygon(sides, rad * 0.3, 0.32, rot), 0.018, 0.012)),
    mat: 'light', pos: [0, H - 0.012, 0],
  });
  parts.push({
    geo: new THREE.TorusGeometry(rad * 0.315, 0.011, 8, 32),
    mat: 'dark', pos: [0, H + 0.002, 0], rot: [Math.PI / 2, 0, 0],
  });
  // Les marques de force sont posees sur le dessus, a intervalle egal autour du centre. En rang,
  // par deux sur un dessus bombe, elles se lisaient comme une paire d'yeux; serrees contre un
  // anneau, elles ne faisaient plus qu'un amas. Un seul element, bien espace.
  const bead = new THREE.SphereGeometry(0.028, 14, 10);
  const ringR = str === 1 ? 0 : rad * 0.165;
  for (let i = 0; i < str; i++) {
    const a = -Math.PI / 2 + (i / str) * Math.PI * 2;
    parts.push({ geo: bead, mat: 'dark', pos: [Math.cos(a) * ringR, H + 0.012, Math.sin(a) * ringR] });
  }
  return parts;
}

function turnedRecipe(sides, str, H, rad) {
  // Un profil de piece tournee, mais tourne sur un nombre de cotes egal au deplacement: de loin
  // c'est un pion, de pres c'est un prisme.
  const prof = [
    [0, 0], [0.84, 0], [0.86, 0.045], [0.66, 0.11], [0.46, 0.19],
    [0.34, 0.34], [0.33, 0.50], [0.52, 0.58], [0.47, 0.65], [0.30, 0.71],
    [0.54, 0.86], [0.42, 0.96], [0.12, 1.0],
  ].map(([x, y]) => [x * rad, y * H]);
  const parts = [{ geo: weld(lathe(prof, sides)), mat: 'body' }];
  const ring = new THREE.TorusGeometry(rad * 0.4, 0.017, 10, 32);
  for (let i = 0; i < str; i++) {
    parts.push({ geo: ring, mat: 'dark', pos: [0, H * (0.37 + i * 0.075), 0], rot: [Math.PI / 2, 0, 0] });
  }
  return parts;
}

// Un cristal, c'est un prisme a faces planes termine par une pointe -- et jamais seul: il pousse
// en grappe. Le prisme porte le deplacement sur ses faces, la grappe porte la force: un satellite
// par point. Un cone a etages n'etait ni l'un ni l'autre.
function spire(sides, rad, bodyH, tipH) {
  const g = new THREE.BufferGeometry();
  const v = [], idx = [];
  const ring = (y, r) => {
    const start = v.length / 3;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
      v.push(Math.cos(a) * r, y, Math.sin(a) * r);
    }
    return start;
  };
  const r0 = ring(0, rad * 0.96);
  const r1 = ring(bodyH, rad);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    idx.push(r0 + i, r1 + i, r1 + j, r0 + i, r1 + j, r0 + j);
  }
  const tip = v.length / 3;
  v.push(0, bodyH + tipH, 0);
  for (let i = 0; i < sides; i++) idx.push(r1 + i, tip, r1 + (i + 1) % sides);
  const base = v.length / 3;                       // un fond, sinon on voit l'interieur par en bas
  v.push(0, 0, 0);
  for (let i = 0; i < sides; i++) idx.push(r0 + (i + 1) % sides, base, r0 + i);
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function crystalRecipe(sides, str, H, rad) {
  const rockH = H * 0.11;
  const parts = [{
    geo: lathe([[0, 0], [rad * 1.08, 0], [rad * 0.98, rockH * 0.7], [rad * 0.8, rockH], [0, rockH]], sides * 2),
    mat: 'dark',
  }];
  const mainH = (H - rockH) * 0.62, mainTip = (H - rockH) * 0.38;
  parts.push({ geo: spire(sides, rad * 0.56, mainH, mainTip), mat: 'body', pos: [0, rockH, 0] });
  for (let i = 0; i < str; i++) {
    const a = -Math.PI / 2 + (i / str) * Math.PI * 2 + 0.4;
    const s = 0.46 - i * 0.04;
    const g = spire(sides, rad * 0.56 * s * 1.5, mainH * s * 1.5, mainTip * s * 1.5);
    parts.push({
      geo: g, mat: 'light',
      pos: [Math.cos(a) * rad * 0.62, rockH * 0.8, Math.sin(a) * rad * 0.62],
      rot: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3],      // chaque satellite penche vers dehors
    });
  }
  return parts;
}

const RECIPES = { spike: spikeRecipe, carved: carvedRecipe, turned: turnedRecipe, crystal: crystalRecipe };
const cache = new Map();
function recipe(style, type, R) {
  const key = style + '|' + type;
  let r = cache.get(key);
  if (!r) {
    const sides = R.TYPES[type].move, str = R.TYPES[type].str;
    const H = heightOf(str), rad = radiusOf(str);
    r = { parts: (RECIPES[style] || spikeRecipe)(sides, str, H, rad), h: H, rad };
    cache.set(key, r);
  }
  return r;
}

// `mats` porte trois materiaux: body (la couleur du joueur), dark (les marques) et light.
export function buildPiece(style, type, R, mats, shadows) {
  const r = recipe(style, type, R);
  const g = new THREE.Group();
  for (const p of r.parts) {
    const m = new THREE.Mesh(p.geo, mats[p.mat] || mats.body);
    if (p.pos) m.position.set(p.pos[0], p.pos[1], p.pos[2]);
    if (p.rot) m.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
    m.castShadow = shadows;
    g.add(m);
  }
  g.userData.h = r.h;
  g.userData.rad = r.rad;
  return g;
}
