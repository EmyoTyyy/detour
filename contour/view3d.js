// contour/view3d.js — le plateau en relief, en vrai 3D.
//
// Pourquoi de la 3D et pas une grille teintee: dans ce jeu la distance ne se compte pas en cases
// mais en EFFORT, et l'effort vient du relief. Une carte vue de dessus oblige a lire des nombres
// pour deviner une pente; un plateau qu'on tourne la montre. C'est la seule information du jeu
// qu'un aplat ne sait pas donner.
//
// Ce fichier tient la scene et l'enchainement. La matiere est dans look.js, les formes dans
// pieces.js, les decors dans backdrop.js, tout ce qui bouge dans fx.js.
//
// Three.js est charge depuis un CDN, version epinglee. Le site le fait deja pour PeerJS et pour
// ses polices, donc ce n'est pas une dependance d'un genre nouveau.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { palette, levelTint, surface, glowOf, glowTexture, maps, stain } from './look.js';
import { buildPiece, LOOK } from './pieces.js';
import { createFx } from './fx.js';
import { buildBackdrop } from './backdrop.js';

// Un niveau de relief fait 0.3: la moitie d'une piece, pas le double. C'est la valeur du remake
// MIT, et elle change tout -- a 0.62 une marche d'un niveau etait plus haute qu'un Explorer, et
// le plateau ressemblait a un escalier plutot qu'a un paysage.
const UNIT = 0.3;
const BASE = 0.3;         // epaisseur du cadre sous la case la plus basse
const TILE = 0.97;

// Une etiquette de cout. C'est le chiffre qui explique le jeu: deux cases cote a cote peuvent
// etre a un pas ou a cinq. Dessinee en pastille plutot qu'en texte nu: sur un plateau clair, un
// chiffre blanc cerne de noir est illisible des qu'il passe devant du bois clair.
function makeLabel(text, fill, ink) {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  g.beginPath();
  g.arc(S / 2, S / 2, S * 0.38, 0, 6.283);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = S * 0.055;
  g.strokeStyle = 'rgba(255,255,255,.85)';
  g.stroke();
  g.font = `700 ${S * 0.46}px "Space Grotesk", system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = ink;
  g.fillText(text, S / 2, S / 2 + S * 0.02);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  // Sur telephone le plateau fait trois cents pixels de large: une pastille a la taille du
  // bureau n'y est plus qu'un point. Elle grandit quand l'ecran retrecit.
  const k = window.innerWidth < 700 ? 0.68 : 0.46;
  sp.scale.set(k, k, k);
  sp.renderOrder = 10;
  return sp;
}

export function createView(canvas, R, handlers, cfg) {
  const on = handlers || {};
  let set = Object.assign({}, cfg);
  let pal = palette();
  let cur = null;                         // l'etat affiche, pour lire le relief

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  // Sur telephone, un ecran a trois pixels par point coute trois fois la surface a dessiner pour
  // un plateau de six centimetres. On plafonne plus bas la ou la carte graphique est la plus
  // faible: c'est invisible a l'oeil et ca change tout a la fluidite.
  renderer.setPixelRatio(Math.min(window.innerWidth < 700 ? 1.5 : 2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = !!set.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Sans courbe de rendu, le sommet des collines part en blanc: le bois le plus clair, plus le
  // soleil, depasse 1 et tout ce qui depasse se perd. ACES rabat les hautes lumieres au lieu de
  // les couper, donc le relief se voit encore la ou il y a le plus de lumiere.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // Une courbe de rendu tasse les hautes lumieres: au-dela d'un certain point, deux surfaces de
  // clarte differente ressortent a la meme valeur a l'ecran. Trop exposee, la scene y perd ses
  // ombres avant de perdre ses couleurs. On expose plus bas et on rend au soleil la lumiere
  // retiree a l'ambiance, qui, elle, ne projette rien.
  renderer.toneMappingExposure = 1.45;

  const scene = new THREE.Scene();

  // La lumiere d'ambiance vient d'une vraie piece: Three en fournit une, faite de panneaux
  // lumineux, et on la cuit une fois en carte d'environnement. C'est elle qui donne aux pieces
  // vernies leurs reflets -- sans elle, tout a l'air en platre, quelle que soit la texture.
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envMap;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 7;
  controls.maxDistance = 26;
  // On ne passe pas sous le plateau: en dessous il n'y a rien a voir et on s'y perd.
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minPolarAngle = 0.15;
  controls.target.set(0, 0.45, 0);

  // Three.js r155 et apres comptent la lumiere en unites physiques. L'essentiel de l'energie est
  // dans le soleil: c'est lui qui porte les ombres, et l'environnement fait le reste.
  const ambient = new THREE.AmbientLight(0xffffff, 0.12);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.3);
  const sun = new THREE.DirectionalLight(0xfff2e0, 5.0);
  // Le soleil etait presque dans l'axe de la camera: chaque ombre tombait DERRIERE ce qui la
  // projette, donc cachee par lui. On le fait tourner sur le cote, a hauteur egale -- l'ombre
  // traverse alors la case et se voit. La hauteur ne change pas, donc l'echelle des niveaux,
  // qui est mesuree sur le dessus des cases, reste juste.
  sun.position.set(11.7, 14.7, 2.5);
  sun.castShadow = !!set.shadows;
  sun.shadow.mapSize.set(2048, 2048);
  // La finesse d'une ombre, c'est la taille d'un pixel de la carte d'ombres RAMENEE AU PLATEAU.
  // Le cadrage ne garde donc que le plateau et la marge ou tombe son ombre: etendu a toute la
  // scene, le meme nombre de pixels s'etalait sur quatre fois la surface et chaque ombre en
  // ressortait crenelee.
  Object.assign(sun.shadow.camera, { left: -6.4, right: 6.4, top: 6.4, bottom: -6.4, near: 2, far: 42 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.015;
  // La carte d'ombres est refaite a CHAQUE image par defaut -- cent maillages redessines pour une
  // scene qui, la plupart du temps, ne bouge pas. On ne la refait que quand quelque chose a
  // bouge: c'est de loin le plus gros poste de la scene sur une machine modeste.
  sun.shadow.autoUpdate = false;
  const rim = new THREE.DirectionalLight(0xffd7b0, 0.35);
  rim.position.set(-8, 5, -10);
  // La lampe qui suit la piece choisie: c'est elle qui dit "celle-ci" mieux qu'un contour.
  const spot = new THREE.PointLight(0xffffff, 0, 6, 1.6);
  scene.add(ambient, hemi, sun, rim, spot);

  const boardGroup = new THREE.Group();
  const pieceGroup = new THREE.Group();
  const markGroup = new THREE.Group();
  const backGroup = new THREE.Group();
  scene.add(backGroup, boardGroup, pieceGroup, markGroup);
  const fx = createFx(scene);

  let shadowDirty = true;                 // une image d'ombres a refaire au prochain tour
  const tiles = [];                       // une case par index, pour le lancer de rayon
  const xOf = c => c - (R.N - 1) / 2;
  const zOf = r => r - (R.N - 1) / 2;
  const topOf = h => BASE + h * UNIT;
  const inVoid = () => set.background === 'space' || set.background === 'hole';

  // La hauteur du sol entre deux cases, interpolee: c'est ce qui permet a une piece de SUIVRE le
  // terrain pendant son deplacement au lieu de le traverser.
  function sampleTop(x, z) {
    if (!cur) return BASE;
    const cc = Math.max(0, Math.min(R.N - 1, x + (R.N - 1) / 2));
    const rr = Math.max(0, Math.min(R.N - 1, z + (R.N - 1) / 2));
    const c0 = Math.floor(cc), r0 = Math.floor(rr);
    const c1 = Math.min(R.N - 1, c0 + 1), r1 = Math.min(R.N - 1, r0 + 1);
    const fc = cc - c0, fr = rr - r0;
    const h = cur.h;
    const a = h[R.sq(r0, c0)] * (1 - fc) + h[R.sq(r0, c1)] * fc;
    const b = h[R.sq(r1, c0)] * (1 - fc) + h[R.sq(r1, c1)] * fc;
    return topOf(a * (1 - fr) + b * fr);
  }

  // ---- le decor --------------------------------------------------------------------------------
  // Les textures sont en cache, mais pas les maillages: on rend ceux du decor precedent, sinon
  // changer de decor dix fois laisse dix sols dans la memoire de la carte graphique.
  function junk(group) {
    group.traverse(o => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
    });
  }
  let backTick = null;
  function buildBack() {
    junk(backGroup);
    backGroup.clear();
    const made = buildBackdrop(set.background, pal, set.shadows, camera);
    backGroup.add(made.group);
    scene.background = made.background;
    backTick = made.tick || null;
    // Dans l'espace la lumiere ne rebondit sur rien: on coupe le ciel diffus et on baisse les
    // reflets, sinon le plateau flotte dans le noir en etant eclaire comme en plein jour.
    hemi.intensity = inVoid() ? 0.05 : 0.3;
    ambient.intensity = inVoid() ? 0.04 : 0.12;
    rim.intensity = inVoid() ? 0.5 : 0.35;
    applyEnv();
  }
  // La carte d'environnement eclaire par tous les cotes a la fois: aucune ombre ne l'arrete.
  // A pleine force, elle fournissait quatre cinquiemes de la lumiere du plateau et noyait le
  // travail du soleil -- les ombres etaient bien calculees, puis repeintes par le decor. On la
  // garde pour les reflets, qui sont son vrai role, et on la retire de l'eclairage.
  const ENV = 0.3;
  function applyEnv() {
    const k = (inVoid() ? 0.3 : 1) * ENV;
    const put = o => {
      if (!o.isMesh || !o.material || o.material.envMapIntensity === undefined) return;
      // Chaque matiere garde la force que son style lui a donnee: le cristal a besoin de plus de
      // reflets que le chene. On ne fait qu'appliquer le meme facteur a toutes.
      if (o.material.userData.env0 === undefined) o.material.userData.env0 = o.material.envMapIntensity;
      o.material.envMapIntensity = k * o.material.userData.env0;
    };
    backGroup.traverse(put);
    boardGroup.traverse(put);
    pieceGroup.traverse(put);
  }

  // ---- la matiere ------------------------------------------------------------------------------
  function tileMaterial(col, skin) {
    const m = new THREE.MeshStandardMaterial({
      color: col,
      roughness: skin ? skin.rough : 0.85,
      metalness: 0,
      emissive: glowOf(pal.accent, 0.5),
      emissiveIntensity: 0,
    });
    if (skin) {
      m.map = skin.map;
      m.aoMap = skin.arm;
      m.roughnessMap = skin.arm;
      m.metalnessMap = skin.arm;
      m.normalMap = skin.nor;
      m.normalScale = new THREE.Vector2(skin.normal, skin.normal);
      m.aoMapIntensity = 0.7;
    }
    return m;
  }
  let pieceMats = null;
  function buildPieceMaterials() {
    const look = LOOK[set.shape] || LOOK.spike;
    // Le style peut demander une matiere: le pion sculpte est en chene, teinte a la couleur du
    // joueur. Une texture assombrit ce qu'elle multiplie, donc la teinte est remontee d'autant,
    // sinon un rouge vif ressort brun.
    const skin = look.tex ? maps(look.tex) : null;
    const natural = new Set(look.natural || []);
    const mk = base => {
      const out = {};
      for (const part of ['body', 'dark', 'light']) {
        const spec = Object.assign({}, look[part] || {});
        delete spec.tex; delete spec.stain;
        let col = part === 'body' ? base.clone()
          : part === 'dark' ? new THREE.Color(0x1a1d24)
            : base.clone().lerp(new THREE.Color(0xffffff), (LOOK[set.shape] || {}).lighten || 0.45);
        if (skin && part !== 'dark') {
          col = natural.has(part) ? new THREE.Color(1.3, 1.22, 1.08)
            : look.stain ? stain(col, part === 'light' ? (look.stainL || 0.56) + 0.14 : (look.stainL || 0.56))
              : col.multiplyScalar(1.6);
          spec.map = skin.map;
          spec.normalMap = skin.nor;
          spec.normalScale = new THREE.Vector2(0.5, 0.5);
          spec.roughnessMap = skin.arm;
        }
        out[part] = new THREE.MeshPhysicalMaterial(Object.assign({ color: col }, spec));
      }
      return out;
    };
    pieceMats = [mk(pal.me), mk(pal.opp)];
  }

  // ---- le plateau ------------------------------------------------------------------------------
  //
  // Chaque case porte son propre decoupage dans la texture. Une seule image de bois posee a
  // l'identique sur cent cases, c'est du papier peint: on la decale au hasard par case, et on
  // corrige au passage les flancs, dont les coordonnees d'origine etirent le fil du bois sur
  // toute la hauteur quelle que soit cette hauteur.
  function tileUVs(geo, hh, rnd, s) {
    const uv = geo.attributes.uv;
    const du = rnd(), dv = rnd();
    for (let i = 0; i < uv.count; i++) {
      const side = i < 8 || i >= 16;                 // +X, -X, +Z, -Z
      // Les flancs d'une boite recoivent la texture entiere quelle que soit leur hauteur: le fil
      // du bois y est etire d'autant que la case est basse. On remet la densite de celle du
      // dessus, sinon une case a ras du sol a l'air peinte.
      const sv = side ? s * (hh / TILE) : s;
      uv.setXY(i, uv.getX(i) * s + du, uv.getY(i) * sv + dv);
    }
    uv.needsUpdate = true;
    geo.setAttribute('uv1', uv);                     // l'occlusion lit uv1, pas uv
    return geo;
  }

  function buildBoard(state) {
    cur = state;
    shadowDirty = true;
    boardGroup.clear();
    tiles.length = 0;
    const skin = surface(set.surface);
    const span = Math.max(1, R.H_MAX - R.H_MIN);
    // Le meme plateau doit se redessiner pareil: le hasard des decalages est tire de la graine.
    let seed = (state.seed || 1) >>> 0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

    // Le cadre ferme tous les joints entre les cases. Sans lui, avec dix colonnes centrees, le
    // joint entre la cinquieme et la sixieme tombe exactement en x=0, la ou etait la camera: on
    // voyait a travers le plateau alors que tous les autres joints etaient caches par les flancs.
    const frameH = BASE - 0.04;
    const frameGeo = new THREE.BoxGeometry(R.N + 0.7, frameH, R.N + 0.7);
    if (skin) {
      const fuv = frameGeo.attributes.uv;
      for (let i = 0; i < fuv.count; i++) fuv.setXY(i, fuv.getX(i) * skin.uv * (R.N + 0.7), fuv.getY(i) * skin.uv * (R.N + 0.7));
      fuv.needsUpdate = true;
    }
    frameGeo.setAttribute('uv1', frameGeo.attributes.uv);
    const frame = new THREE.Mesh(frameGeo, tileMaterial(levelTint(set.surface, R.H_MIN, R.H_MIN, span, pal).multiplyScalar(0.62), skin));
    if (skin) { frame.material.map = skin.map; }
    frame.position.y = frameH / 2;
    frame.receiveShadow = !!set.shadows;
    frame.castShadow = !!set.shadows;
    boardGroup.add(frame);

    for (let r = 0; r < R.N; r++) {
      for (let c = 0; c < R.N; c++) {
        const i = R.sq(r, c), h = state.h[i];
        const hh = h * UNIT + 0.04;
        const col = levelTint(set.surface, h, R.H_MIN, span, pal);
        const geo = tileUVs(new THREE.BoxGeometry(TILE, hh, TILE), hh, rnd, skin ? skin.uv : 1);
        const m = new THREE.Mesh(geo, tileMaterial(col, skin));
        m.position.set(xOf(c), frameH + hh / 2, zOf(r));
        m.castShadow = !!set.shadows;
        m.receiveShadow = !!set.shadows;
        m.userData.sq = i;
        m.userData.y0 = m.position.y;
        m.userData.lit = 0;
        boardGroup.add(m);
        tiles[i] = m;
      }
    }
    applyEnv();
  }

  const pieceObjs = new Map();            // index de piece -> groupe

  function buildPieces(state) {
    cur = state;
    shadowDirty = true;
    pieceGroup.clear();
    pieceObjs.clear();
    buildPieceMaterials();
    state.pieces.forEach((pc, i) => {
      if (!pc.alive || pc.done) return;
      const g = buildPiece(set.shape, pc.type, R, pieceMats[pc.owner], !!set.shadows);
      g.userData.piece = i;
      g.userData.yaw = pc.owner === 1 ? Math.PI : 0;
      g.userData.lift = 0;
      g.rotation.y = g.userData.yaw;
      pieceGroup.add(g);
      pieceObjs.set(i, g);
    });
    placePieces(state);
    applyEnv();
  }

  function placePieces(state) {
    cur = state;
    state.pieces.forEach((pc, i) => {
      const g = pieceObjs.get(i);
      if (!g) return;
      if (g.userData.anim || g.userData.dying) return;     // une animation est en cours: on la laisse
      if (!pc.alive || pc.done) { g.visible = false; return; }
      g.visible = true;
      g.position.set(xOf(R.colOf(pc.sq)), topOf(state.h[pc.sq]), zOf(R.rowOf(pc.sq)));
    });
  }

  // ---- les coups possibles ---------------------------------------------------------------------
  let litTiles = [];
  let selMesh = null;

  function clearMoves() {
    markGroup.clear();
    for (const m of litTiles) { m.userData.lit = 0; m.material.emissiveIntensity = 0; }
    litTiles = [];
    fx.clearBeacons();
    selMesh = null;
    spot.intensity = 0;
  }

  function showMoves(state, moves, selected) {
    clearMoves();
    cur = state;
    const pc = selected != null ? state.pieces[selected] : null;
    if (pc && pc.alive && !pc.done) {
      selMesh = pieceObjs.get(selected) || null;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.035, 10, 32),
        new THREE.MeshBasicMaterial({ color: glowOf(pal.accent) }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(xOf(R.colOf(pc.sq)), topOf(state.h[pc.sq]) + 0.02, zOf(R.rowOf(pc.sq)));
      markGroup.add(ring);
    }

    // Deux coups peuvent viser la meme case: un pas normal couteux et un coup special de
    // l'Explorer a zero. Deux marques l'une sur l'autre ne se lisent pas, et le clic prenait la
    // premiere venue -- on ne garde que la moins chere.
    const best = new Map();
    const exits = [];
    for (const mv of moves || []) {
      if (mv.kind === 'exit') { exits.push(mv); continue; }
      const had = best.get(mv.to);
      if (!had || mv.cost < had.cost) best.set(mv.to, mv);
    }

    const beams = [];
    const owner = pc ? pc.owner : state.turn;
    // La sortie ne se pose PAS sur sa case de lancement: elle y chevaucherait le pas normal vers
    // cette meme case, et le clic ne pouvait alors jamais choisir de traverser. Elle se pose un
    // cran DERRIERE le bord -- ce qui est d'ailleurs ce que le coup fait vraiment.
    const gr = R.goalRow(owner);
    const zOut = zOf(gr + (gr === 0 ? -1 : 1));

    const put = (mv, x, y, z, kind) => {
      const isHit = kind === 'attack', isOut = kind === 'exit';
      const col = isHit ? glowOf(pal.danger) : (isOut ? glowOf(pal.good) : glowOf(pal.accent, 0.5));
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(TILE * 0.82, 0.03, TILE * 0.82),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: isHit ? 0.8 : 0.5 }),
      );
      plate.position.set(x, y, z);
      plate.userData.move = mv;
      markGroup.add(plate);

      // Une plaque posee a plat sur du bois clair se voit mal de biais: une lueur par-dessus la
      // rattrape sans masquer le relief.
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: col, transparent: true, opacity: 0.5,
        depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      halo.position.set(x, y + 0.12, z);
      halo.scale.setScalar(1.05);
      markGroup.add(halo);

      if (set.costs) {
        const txt = isOut ? '↑' : (mv.special ? '✦' : String(mv.cost));
        const lab = makeLabel(txt, '#' + col.getHexString(), isHit || isOut ? '#ffffff' : '#231a12');
        lab.position.set(x, y + 0.4, z);
        markGroup.add(lab);
      }
    };

    for (const mv of best.values()) {
      const r = R.rowOf(mv.to), c = R.colOf(mv.to), y = topOf(state.h[mv.to]) + 0.015;
      put(mv, xOf(c), y, zOf(r), mv.kind);
      const tile = tiles[mv.to];
      if (tile && !tile.userData.lit) {
        tile.userData.lit = 1;
        tile.material.emissive.copy(mv.kind === 'attack' ? glowOf(pal.danger, 0.4) : glowOf(pal.accent, 0.4));
        litTiles.push(tile);
      }
    }
    for (const mv of exits) {
      const c = R.colOf(mv.to), y = topOf(state.h[mv.to]) + 0.015;
      put(mv, xOf(c), y, zOut, 'exit');
      if (set.beacons) beams.push({ x: xOf(c), y: BASE, z: zOut });
    }
    if (beams.length) fx.beacons(beams, glowOf(pal.good, 0.46));
  }

  // ---- jouer un coup, en mouvement -------------------------------------------------------------
  // `info` est pris AVANT que les regles soient appliquees: { piece, kind, to, victim }. La vue,
  // elle, connait encore la position de depart -- c'est celle de son maillage.
  function playMove(state, info, done) {
    cur = state;
    const g = pieceObjs.get(info.piece);
    const victim = info.victim >= 0 ? pieceObjs.get(info.victim) : null;
    const tr = R.rowOf(info.to), tc = R.colOf(info.to);
    const target = new THREE.Vector3(xOf(tc), topOf(state.h[info.to]), zOf(tr));
    const finish = () => { placePieces(state); done && done(); };

    let killed = false;
    function killVictim() {
      if (!victim || killed) return;          // l'arrivee ne doit pas rejouer la mort du trajet
      killed = true;
      victim.userData.dying = true;
      fx.death(set.death, victim, target.y, () => { victim.userData.dying = false; });
    }
    if (!g) { killVictim(); finish(); return; }

    const arrive = () => {
      g.position.copy(target);
      g.userData.lift = 0;
      killVictim();
      if (set.shockwave) {
        fx.shockwave(target, victim ? glowOf(pal.danger) : glowOf(pal.accent));
      }
      fx.dust(target, 7, 0.9);
      if (info.kind === 'exit') {
        if (set.shockwave) fx.shockwave(target, glowOf(pal.good));
        fx.exitRise(g, () => { g.userData.anim = false; finish(); });
        return;
      }
      g.userData.anim = false;
      finish();
    };

    if (!set.moveAnim) { g.userData.anim = true; arrive(); return; }

    const from = g.position.clone();
    const dx = target.x - from.x, dz = target.z - from.z;
    const d = Math.hypot(dx, dz);
    const dur = Math.max(220, 190 + d * 90);
    const lift0 = Math.max(0, from.y - sampleTop(from.x, from.z));
    g.userData.anim = true;
    // Une explosion est causee par le choc: elle attend l'arrivee. Les autres morts sont lentes
    // et se passent SOUS l'attaquant, qui finit sur la meme case: si elles commencent a l'impact,
    // on ne les voit jamais. Elles partent donc des que l'attaquant s'elance.
    const killAt = set.death === 'explode' ? 0.62 : 0.12;
    fx.tween(dur, t => {
      const e = fx.ease(t);
      const x = from.x + dx * e, z = from.z + dz * e;
      g.position.set(x, sampleTop(x, z) + lift0 * (1 - e), z);
      if (t > killAt) killVictim();
      if (Math.random() < 0.09) {
        fx.spark(g.position.clone().setY(g.position.y + 0.1),
          new THREE.Vector3((Math.random() - 0.5) * 0.18, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.18),
          0.32, 0.18, 0.22, 0, 0.8, glowOf(pal.accent));
      }
    }, arrive);
  }

  // ---- le pointage -----------------------------------------------------------------------------
  const ray = new THREE.Raycaster();
  const ptr = new THREE.Vector2();
  let down = null;

  function pick(ev) {
    const rect = canvas.getBoundingClientRect();
    ptr.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    ptr.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    ray.setFromCamera(ptr, camera);
    // Les pieces d'abord: une piece posee sur une case doit se prendre avant sa case.
    const hp = ray.intersectObjects(pieceGroup.children, true)[0];
    if (hp) {
      let o = hp.object;
      while (o && o.userData.piece === undefined) o = o.parent;
      if (o) return { piece: o.userData.piece };
    }
    const hm = ray.intersectObjects(markGroup.children, true)[0];
    if (hm && hm.object.userData.move) return { move: hm.object.userData.move };
    const ht = ray.intersectObjects(boardGroup.children, false)[0];
    if (ht && ht.object.userData.sq !== undefined) return { sq: ht.object.userData.sq };
    return null;
  }

  // On distingue un clic d'une rotation: si le doigt a bouge, c'etait la camera.
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', e => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 6) return;
    const hit = pick(e);
    if (hit && on.pick) on.pick(hit);
  });

  // Plus haut que large: on regarde un relief, et de trop bas les collines se cachent les unes
  // derriere les autres. Legerement de cote, pour ne pas viser l'axe du plateau.
  function frame3() {
    // Un ecran etroit voit moins large: a la meme distance, le plateau deborde des deux cotes.
    // On recule d'autant que l'image est haute.
    const a = (canvas.clientWidth || 1) / (canvas.clientHeight || 1);
    const k = Math.max(1, 1.12 / Math.min(a, 1.3));
    camera.position.set(2.3 * k, 9.2 * k, 11.7 * k);
    controls.target.set(0, 0.45, 0);
    controls.update();
  }

  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  let raf = 0, last = 0, wavesWereOn = false;
  function loop(now) {
    now = now || performance.now();
    const dt = Math.min(0.05, (now - last) / 1000) || 0.016;
    last = now;
    resize();
    fx.update(now, dt);
    if (backTick) backTick(now, camera);

    const pulse = 0.5 + 0.5 * Math.sin(now * 0.005);
    for (const m of litTiles) m.material.emissiveIntensity = 0.35 + 0.3 * pulse;

    // L'onde de choc: la lumiere traverse les cases, et le sol se souleve d'un cheveu. Sans le
    // mouvement, une onde de choc n'est qu'un clignotement.
    if (fx.hasWaves()) {
      for (const m of tiles) {
        if (!m) continue;
        const v = fx.waveAt(m.position.x, m.position.z, now);
        m.position.y = m.userData.y0 + v * 0.045;
        if (!m.userData.lit) m.material.emissiveIntensity = v * 0.9;
      }
    } else if (wavesWereOn) {
      for (const m of tiles) {
        if (!m) continue;
        m.position.y = m.userData.y0;
        if (!m.userData.lit) m.material.emissiveIntensity = 0;
      }
    }
    wavesWereOn = fx.hasWaves();

    // La piece choisie respire et s'eclaire: on sait toujours laquelle on tient.
    if (selMesh && selMesh.visible && !selMesh.userData.anim) {
      const u = selMesh.userData;
      u.lift += (0.18 + 0.03 * Math.sin(now * 0.004) - u.lift) * 0.15;
      selMesh.position.y = sampleTop(selMesh.position.x, selMesh.position.z) + u.lift;
      selMesh.rotation.y = u.yaw + Math.sin(now * 0.002) * 0.15;
      spot.position.set(selMesh.position.x, selMesh.position.y + 1.2, selMesh.position.z);
      spot.intensity = 2.2;
    } else {
      spot.intensity = 0;
    }

    if (set.shadows) {
      // Ca bouge si une animation tourne, si une piece choisie respire, ou si l'on vient de
      // reconstruire. La camera, elle, ne change pas les ombres.
      if (shadowDirty || fx.busy() || (selMesh && selMesh.visible)) {
        sun.shadow.needsUpdate = true;
        shadowDirty = false;
      }
    }
    controls.update();
    const sh = fx.shakeAmount();
    if (sh > 0) {
      camera.position.x += (Math.random() - 0.5) * sh;
      camera.position.y += (Math.random() - 0.5) * sh;
      camera.position.z += (Math.random() - 0.5) * sh;
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  }

  // Le theme peut changer sous nos pieds: le site emet un evenement, on relit la palette et on
  // repeint plutot que de garder les couleurs du demarrage.
  function retheme(state) {
    pal = palette();
    buildBack();
    if (state) { buildBoard(state); buildPieces(state); }
  }

  // Changer de forme, de surface ou d'ombre demande de refaire les maillages; changer une
  // animation ne coute rien. On ne refait donc que ce qu'il faut.
  function applySettings(next, state) {
    const before = set;
    set = Object.assign({}, set, next);
    renderer.shadowMap.enabled = !!set.shadows;
    sun.castShadow = !!set.shadows;
    if (!set.beacons) fx.clearBeacons();
    shadowDirty = true;
    const heavy = before.shape !== set.shape || before.surface !== set.surface || before.shadows !== set.shadows;
    if (heavy && (state || cur)) {
      const s = state || cur;
      buildBoard(s);
      buildPieces(s);
      clearMoves();
    }
    if (before.background !== set.background || before.shadows !== set.shadows) buildBack();
  }

  return {
    start(state) { buildBack(); buildBoard(state); buildPieces(state); frame3(); if (!raf) raf = requestAnimationFrame(loop); },
    setBoard(state) { buildBoard(state); buildPieces(state); clearMoves(); },
    update: placePieces,
    showMoves,
    clearMoves,
    playMove,
    retheme,
    applySettings,
    resetCamera() { frame3(); },
    busy: () => fx.busy(),
    // De quoi mesurer la scene depuis un test: une couleur a l'ecran ne se juge pas a l'oeil sur
    // deux captures d'affilee. Rien ici n'est utile a un joueur.
    debug: () => ({
      scene, camera, renderer, controls, tiles, pieceObjs, fx, set, pal,
      // Ce qu'il y a VRAIMENT sous ce pixel. Projeter le centre d'une case ne suffit pas: une
      // case basse est souvent cachee par sa voisine, et on mesure alors la table.
      pickAt: (x, y) => pick({ clientX: x, clientY: y }),
      // Comme pickAt, mais en disant aussi quelle face: le dessus d'une case et son flanc n'ont
      // pas la meme couleur a l'ecran, et seul le dessus se compare d'une hauteur a l'autre.
      faceAt: (x, y) => {
        const rect = canvas.getBoundingClientRect();
        ptr.x = ((x - rect.left) / rect.width) * 2 - 1;
        ptr.y = -((y - rect.top) / rect.height) * 2 + 1;
        ray.setFromCamera(ptr, camera);
        const h = ray.intersectObjects(boardGroup.children, false)[0];
        if (!h || h.object.userData.sq === undefined) return null;
        return { sq: h.object.userData.sq, up: h.normal && h.normal.y > 0.8 };
      },
    }),
    dispose() { if (raf) cancelAnimationFrame(raf); raf = 0; renderer.dispose(); },
  };
}
