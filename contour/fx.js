// contour/fx.js — ce qui bouge: le moteur d'animation et tous les effets.
//
// Deux raisons de tout mettre ici. D'abord la vue n'a pas a savoir comment une piece meurt, elle
// a juste a dire "elle meurt". Ensuite les effets marchent par reserves: les debris, les
// etincelles et les anneaux sont fabriques une fois pour toutes au demarrage et recycles, parce
// que creer un maillage pendant une capture, c'est une saccade au pire moment.
//
// L'onde de choc est prise au remake MIT: un anneau qui s'elargit, ET une vague de lumiere qui
// traverse les cases. C'est la deuxieme qui fait l'effet -- on sent le plateau bouger.

import * as THREE from 'three';
import { glowTexture, beamTexture } from './look.js';

export const DEATHS = ['explode', 'collapse', 'vanish', 'topple'];
export const DEATH_NAMES = { explode: 'Explode', collapse: 'Collapse', vanish: 'Vanish', topple: 'Topple' };

const WAVE_MS = 900;          // duree de la vague a travers le plateau
const WAVE_SPEED = 9;         // cases par seconde
const rnd = (a = 1) => (Math.random() - 0.5) * a;

export function createFx(scene) {
  const pool = (n, make) => Array.from({ length: n }, () => {
    const o = make();
    o.visible = false;
    o.userData = {};
    scene.add(o);
    return o;
  });

  const sparkPool = pool(80, () => new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })));
  const debrisPool = pool(60, () => new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.05, 0.12),
    new THREE.MeshPhongMaterial({ color: 0xffffff }),
  ));
  const ringPool = pool(6, () => new THREE.Mesh(
    new THREE.RingGeometry(0.25, 0.32, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0xffc070, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  ));
  // Les faisceaux de sortie. Ils se posent DERRIERE le bord, dans la colonne ou la piece choisie
  // peut traverser. Un cylindre seul ne faisait pas lumiere: il lui faut une base posee au sol,
  // la ou la lumiere frappe, et un evasement vers le haut comme un vrai faisceau.
  const beamPool = pool(10, () => {
    const g = new THREE.Group();
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.2, 3.2, 18, 1, true),
      new THREE.MeshBasicMaterial({
        map: beamTexture(), transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }),
    );
    col.position.y = 1.6;
    const pad = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    pad.scale.setScalar(0.95);
    pad.position.y = 0.05;
    g.add(col, pad);        // l'ordre compte: la reserve efface userData, on lit les enfants
    return g;
  });

  const tweens = [];
  const waves = [];
  let shake = 0;
  const live = [];                // maillages mourants, a rendre a la vue a la fin

  const tween = (d, step, done, delay = 0) => {
    tweens.push({ t: performance.now() + delay, d, step, done });
  };
  const ease = p => p * p * (3 - 2 * p);

  // ---- les emetteurs ---------------------------------------------------------------------------
  function spark(p, v, max, size, op, grav = 0, grow = 1, col = 0xffc070) {
    const s = sparkPool.find(q => !q.visible);
    if (!s) return;
    s.visible = true;
    s.position.copy(p);
    s.material.color.set(col);
    s.userData = { v, life: 0, max, size, op, grav, grow };
    s.scale.setScalar(size);
  }
  // La poussiere de retombee: ce qui dit "ca a touche le sol" sans un son.
  function dust(p, n = 8, sp = 1.2, col = 0xd9b98a) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283;
      spark(
        new THREE.Vector3(p.x, p.y + 0.06, p.z),
        new THREE.Vector3(Math.cos(a) * sp * (0.5 + Math.random()), 0.3 + Math.random() * 0.5, Math.sin(a) * sp * (0.5 + Math.random())),
        0.7, 0.42, 0.3, -0.6, 1.8, col,
      );
    }
  }
  // Des morceaux. `o` dit comment ils partent: une explosion les envoie loin et haut, un
  // effondrement les laisse tomber sur place. C'est la vitesse, pas la forme, qui distingue les
  // deux a l'oeil.
  function debris(p, material, n, groundY, o) {
    const spread = o && o.spread !== undefined ? o.spread : 4.6;
    const rise = o && o.rise !== undefined ? o.rise : 2;
    const riseVar = o && o.riseVar !== undefined ? o.riseVar : 3.2;
    const from = o && o.from !== undefined ? o.from : 0.2;
    const tall = o && o.tall !== undefined ? o.tall : 0.3;
    const jitter = o && o.jitter !== undefined ? o.jitter : 0.35;
    for (let i = 0; i < n; i++) {
      const c = debrisPool.find(q => !q.visible);
      if (!c) return;
      c.visible = true;
      c.material = material;
      c.position.set(p.x + rnd(jitter), p.y + from + Math.random() * tall, p.z + rnd(jitter));
      c.userData = {
        v: new THREE.Vector3(rnd(spread), rise + Math.random() * riseVar, rnd(spread)),
        spin: Math.random() * 13, life: 0, max: 1.2 + Math.random(), floor: groundY + 0.03,
      };
      c.userData.size = (o && o.size) || 1;
      c.scale.setScalar(c.userData.size);
      c.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    }
  }
  // L'onde: un anneau qu'on voit, et une vague qu'on sent passer sous les cases.
  function shockwave(p, col = 0xffc070) {
    waves.push({ x: p.x, z: p.z, t: performance.now() });
    const r = ringPool.find(q => !q.visible);
    if (!r) return;
    r.visible = true;
    r.position.set(p.x, p.y + 0.03, p.z);
    r.material.color.set(col);
    r.userData = { life: 0 };
  }
  // Ce que la vague ajoute a une case, maintenant. La vue s'en sert pour la lumiere ET pour un
  // tres leger soulevement: sans le mouvement, une onde de choc n'est qu'un clignotement.
  function waveAt(x, z, now) {
    let v = 0;
    for (const w of waves) {
      const d = Math.hypot(x - w.x, z - w.z);
      const p = (now - w.t) / WAVE_MS;
      v += Math.max(0, 1 - Math.abs(d - p * WAVE_SPEED) * 0.9) * (1 - p);
    }
    return v;
  }
  const hasWaves = () => waves.length > 0;
  const shakeBy = v => { shake = Math.max(shake, v); };

  // ---- les morts -------------------------------------------------------------------------------
  // Chaque style doit se reconnaitre d'un coup d'oeil, sinon ce n'est pas un reglage mais une
  // nuance. Deux descendent, deux montent.
  function ownMaterials(mesh) {
    mesh.traverse(o => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.transparent = true;
    });
  }
  function setOpacity(mesh, a) {
    mesh.traverse(o => { if (o.isMesh) o.material.opacity = a; });
  }
  function bodyMaterial(mesh) {
    let m = null;
    mesh.traverse(o => { if (!m && o.isMesh) m = o.material; });
    return m;
  }

  function death(style, mesh, groundY, done) {
    const p = mesh.position.clone();
    const end = () => { mesh.visible = false; mesh.scale.setScalar(1); mesh.rotation.set(0, mesh.userData.yaw || 0, 0); done && done(); };

    if (style === 'collapse') {
      // S'effondrer, ce n'est pas s'aplatir: c'est une structure qui cede. La piece se desagrege
      // DU HAUT VERS LE BAS en trois temps, les morceaux tombent sur place au lieu de voler, et
      // le corps s'enfonce derriere eux. Ecrasee d'un coup, elle ressemblait a une crepe.
      shakeBy(0.2);
      const mat = bodyMaterial(mesh);
      const H = mesh.userData.h || 0.8;
      // Les morceaux partent assez loin pour rester visibles AUTOUR de l'attaquant, qui arrive
      // sur la meme case et masquerait tout ce qui tombe pile dessous.
      const chute = { spread: 1.7, rise: -0.1, riseVar: 0.6, jitter: 0.22, size: 1.25 };
      for (let w = 0; w < 3; w++) {
        tween(1, () => {}, () => {
          debris(p, mat, 8, groundY, Object.assign({ from: H * (0.8 - w * 0.3), tall: H * 0.2 }, chute));
          dust(p, 5, 0.6);
        }, w * 70);
      }
      // La piece cede vite: tout est fini avant que l'attaquant se pose, et il ne reste que le tas.
      tween(260, t => {
        const e = ease(t);
        mesh.scale.set(1 - e * 0.12, Math.max(0.03, 1 - e), 1 - e * 0.12);
      }, () => { dust(p, 12, 1.1); end(); });
      return;
    }
    if (style === 'vanish') {
      ownMaterials(mesh);
      tween(430, t => {
        const e = ease(t);
        mesh.position.y = p.y + e * 0.55;
        mesh.scale.setScalar(1 - e * 0.9);
        setOpacity(mesh, 1 - e);
        if (Math.random() < 0.4) {
          spark(mesh.position.clone().setY(mesh.position.y + 0.2),
            new THREE.Vector3(rnd(0.7), 0.4 + Math.random() * 0.7, rnd(0.7)), 0.7, 0.3, 0.6, 0, 1, 0xbfe8ff);
        }
      }, () => { mesh.position.copy(p); end(); });
      return;
    }
    if (style === 'topple') {
      ownMaterials(mesh);
      shakeBy(0.1);
      const dir = Math.random() < 0.5 ? 1 : -1;
      tween(470, t => {
        // Un basculement, pas une chute: vite jusqu'a l'horizontale, puis ca s'efface au sol.
        const fall = Math.min(1, t / 0.55);
        mesh.rotation.z = dir * (Math.PI / 2) * ease(fall);
        if (t > 0.55) setOpacity(mesh, 1 - (t - 0.55) / 0.45);
        if (t > 0.5 && t < 0.56) dust(p, 9, 1.1);
      }, end);
      return;
    }
    // explode, par defaut: la piece part en morceaux, et le plateau le sent.
    shakeBy(0.34);
    debris(p, bodyMaterial(mesh), 18, groundY);
    for (let i = 0; i < 10; i++) {
      spark(p.clone().setY(p.y + 0.3),
        new THREE.Vector3(rnd(3), 0.8 + Math.random() * 2.2, rnd(3)), 0.6, 0.3, 0.8, 4.5, 1, 0xff7a40);
    }
    end();
  }

  // La traversee: la piece monte, tourne, disparait. C'est le seul moment ou l'on gagne quelque
  // chose, donc c'est le seul effet qui quitte le plateau.
  function exitRise(mesh, done) {
    const p = mesh.position.clone();
    const yaw = mesh.rotation.y;
    ownMaterials(mesh);
    tween(700, t => {
      const e = ease(t);
      mesh.position.y = p.y + e * 2.6;
      mesh.rotation.y = yaw + t * 8;
      mesh.scale.setScalar(Math.max(0.01, 1 - e));
      setOpacity(mesh, 1 - e * 0.85);
      if (Math.random() < 0.45) {
        spark(mesh.position.clone(),
          new THREE.Vector3(rnd(1.1), 0.5 + Math.random(), rnd(1.1)), 0.8, 0.38, 0.7, 0, 1, 0xa8ff98);
      }
    }, () => {
      mesh.visible = false;
      mesh.position.copy(p);
      mesh.rotation.set(0, yaw, 0);
      mesh.scale.setScalar(1);
      done && done();
    });
  }

  // ---- les faisceaux de sortie -----------------------------------------------------------------
  let shownBeams = [];
  function beacons(list, color) {
    clearBeacons();
    for (const b of list) {
      const m = beamPool.find(q => !q.visible);
      if (!m) break;
      m.visible = true;
      for (const part of m.children) part.material.color.set(color);
      m.position.set(b.x, b.y, b.z);
      shownBeams.push(m);
    }
  }
  function clearBeacons() {
    for (const m of shownBeams) m.visible = false;
    shownBeams = [];
  }

  // ---- l'horloge -------------------------------------------------------------------------------
  function update(now, dt) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const w = tweens[i];
      if (now < w.t) continue;
      const p = Math.min(1, (now - w.t) / w.d);
      w.step(p);
      if (p >= 1) { tweens.splice(i, 1); w.done && w.done(); }
    }
    for (const s of sparkPool) {
      if (!s.visible) continue;
      const u = s.userData;
      u.life += dt;
      const k = u.life / u.max;
      if (k >= 1) { s.visible = false; continue; }
      s.position.addScaledVector(u.v, dt);
      u.v.y -= u.grav * dt;
      s.material.opacity = (1 - k) * u.op;
      s.scale.setScalar(u.size * (1 + k * u.grow));
    }
    for (const c of debrisPool) {
      if (!c.visible) continue;
      const u = c.userData;
      u.life += dt;
      if (u.life > u.max) { c.visible = false; continue; }
      c.position.addScaledVector(u.v, dt);
      u.v.y -= 10 * dt;
      if (c.position.y < u.floor) {           // ca rebondit une fois, puis ca roule
        c.position.y = u.floor;
        u.v.multiplyScalar(0.35);
        u.v.y = Math.abs(u.v.y) * 0.4;
      }
      c.rotation.x += u.spin * dt;
      c.rotation.z += u.spin * dt * 0.7;
      const k = u.life / u.max;
      c.scale.setScalar((u.size || 1) * (k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1));
    }
    for (const r of ringPool) {
      if (!r.visible) continue;
      const u = r.userData;
      u.life += dt;
      const k = u.life / 0.7;
      if (k >= 1) { r.visible = false; continue; }
      r.scale.setScalar(1 + k * 4.5);
      r.material.opacity = (1 - k) * 0.8;
    }
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.005);
    for (const b of shownBeams) {
      // Une lueur additive sur du bois clair monte vite au blanc: on reste discret, c'est la
      // couleur qui doit se voir, pas la quantite de lumiere.
      b.children[0].material.opacity = 0.26 + 0.16 * pulse;
      b.children[1].material.opacity = 0.3 + 0.2 * pulse;
    }
    for (let i = waves.length - 1; i >= 0; i--) if (now - waves[i].t > WAVE_MS) waves.splice(i, 1);
    shake *= 0.9;
    if (shake < 0.002) shake = 0;
  }

  return {
    tween, ease, spark, dust, debris, shockwave, waveAt, hasWaves,
    death, exitRise, beacons, clearBeacons, update,
    shakeBy, shakeAmount: () => shake,
    busy: () => tweens.length > 0,
  };
}
