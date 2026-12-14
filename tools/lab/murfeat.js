// #2 -- POURQUOI Path choisit le mauvais mur.
//
// L'evaluation de Path ne contient aucun terme sur la PLACE d'un mur: elle ne regarde que la
// difference des deux longueurs de chemin, les murs en main, le trait, et la progression. Deux
// murs qui allongent pareil lui sont donc identiques, si differemment qu'ils faconnent le plateau.
//
// On prend les positions ou Path ET l'arbitre veulent un mur mais pas le meme, on calcule une
// poignee de caracteristiques pour CHACUN des deux murs, et on regarde lesquelles separent le
// choix de l'arbitre de celui de Path. Une caracteristique qui ne separe pas n'a rien a faire
// dans l'evaluation; une qui separe est exactement le terme qui manque.
const fs = require('fs');
const L = require('./lib.js');
const A = L.loadEngine(undefined, { weights: false });
const R = A.Rules;

// --- relire une position du format Ishtar ---
const colOf = t => t.charCodeAt(0) - 97;
const rowOf = t => 9 - Number(t[1]);
function deserialise(txt) {
  const [h, v, pawns, left, tour] = txt.split('/').map(x => x.trim());
  const s = R.createState({ size: 9, walls: 10, players: 2 });
  const paires = str => (str.match(/[a-i][1-9]/g) || []);
  for (const t of paires(h)) s.hWalls.add(R.key(rowOf(t), colOf(t)));
  for (const t of paires(v)) s.vWalls.add(R.key(rowOf(t), colOf(t)));
  const ps = paires(pawns);
  s.pawns = ps.map(t => ({ r: rowOf(t), c: colOf(t) }));
  s.walls = left.split(/\s+/).map(Number);
  s.turn = Number(tour) - 1;
  return s;
}
// un mur ecrit par blunder.js: "c5v" avec r = 8 - chiffre  (la notation de Detour)
const murDetour = t => ({ type: 'wall', orient: t[2], r: 8 - Number(t[1]), c: colOf(t) });
// un jeton d'Ishtar: "c5v" avec r = 9 - chiffre
const murIshtar = t => ({ type: 'wall', orient: t[2] === 'h' ? 'h' : 'v', r: 9 - Number(t[1]), c: colOf(t) });

const dist = (s, p) => { const dm = R.distanceMap(s, p); return dm.get(R.key(s.pawns[p].r, s.pawns[p].c)); };

// Les cases par lesquelles un plus court chemin peut passer. Un couloir etroit est fragile: un
// seul mur de plus le rallonge. Un chemin large ne se coupe pas d'un coup.
function largeur(s, p) {
  const dm = R.distanceMap(s, p);
  const start = R.key(s.pawns[p].r, s.pawns[p].c);
  if (!dm.has(start)) return 0;
  const vus = new Set([start]); const pile = [{ r: s.pawns[p].r, c: s.pawns[p].c }];
  while (pile.length) {
    const { r, c } = pile.pop(); const d = dm.get(R.key(r, c));
    if (!d) continue;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nc < 0 || nr > 8 || nc > 8) continue;
      if (R.edgeBlocked(s, r, c, nr, nc)) continue;
      const k = R.key(nr, nc);
      if (dm.get(k) !== d - 1 || vus.has(k)) continue;
      vus.add(k); pile.push({ r: nr, c: nc });
    }
  }
  return vus.size;
}
// Ce qu'UN mur de plus pourrait encore couter a p -- la menace qui reste en reserve.
function menace(s, p, poseur) {
  if (s.walls[poseur] <= 0) return 0;
  const base = dist(s, p); let pire = 0;
  for (const o of ['h', 'v']) for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    if (!R.canPlaceWall(s, poseur, o, r, c)) continue;
    const t = R.deState(R.serState(s)); R.applyWall(t, o, r, c);
    const d = dist(t, p);
    if (d != null && d - base > pire) pire = d - base;
  }
  return pire;
}
// Combien de murs FORTS il me reste apres celui-ci: un coup qui garde des menaces vaut mieux
// qu'un coup qui les depense. Path ne compte que les murs en main, jamais ce qu'ils peuvent faire.
function optionsFortes(s, p, poseur, seuil) {
  if (s.walls[poseur] <= 0) return 0;
  const base = dist(s, p); let n = 0;
  for (const o of ['h', 'v']) for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    if (!R.canPlaceWall(s, poseur, o, r, c)) continue;
    const t = R.deState(R.serState(s)); R.applyWall(t, o, r, c);
    const d = dist(t, p);
    if (d != null && d - base >= seuil) n++;
  }
  return n;
}
// Le mur est-il DEVANT l'adversaire, entre lui et son but, ou derriere lui (donc perdu) ?
function devant(s, a) {
  const adv = 1 - s.turn;
  const but = s.pawns[adv].r <= 4 ? 0 : 8;          // vers quel bord il court
  const pr = s.pawns[adv].r;
  return but === 0 ? (a.r < pr ? 1 : 0) : (a.r >= pr ? 1 : 0);
}
// Un mur qui s'appuie sur un mur deja pose ou sur un bord travaille avec eux.
function appuye(s, a) {
  const k = (r, c) => R.key(r, c);
  if (a.r <= 0 || a.r >= 7 || a.c <= 0 || a.c >= 7) return 1;     // touche un bord
  const voisins = a.orient === 'h'
    ? [[a.r, a.c - 2], [a.r, a.c + 2], [a.r, a.c - 1], [a.r, a.c + 1]]
    : [[a.r - 2, a.c], [a.r + 2, a.c], [a.r - 1, a.c], [a.r + 1, a.c]];
  for (const [r, c] of voisins) if (s.hWalls.has(k(r, c)) || s.vWalls.has(k(r, c))) return 1;
  return 0;
}

function traits(s, a) {
  const moi = s.turn, adv = 1 - moi;
  const d0moi = dist(s, moi), d0adv = dist(s, adv);
  const t = R.deState(R.serState(s));
  R.applyWall(t, a.orient, a.r, a.c);
  const d1moi = dist(t, moi), d1adv = dist(t, adv);
  if (d1moi == null || d1adv == null) return null;
  return {
    gain: (d1adv - d0adv) - (d1moi - d0moi),   // ce que Path voit, pour l'essentiel
    allongeAdv: d1adv - d0adv,
    coutMoi: d1moi - d0moi,
    largeurAdv: largeur(t, adv),               // couloir adverse apres le mur: etroit = fragile
    largeurMoi: largeur(t, moi),
    menaceAdv: menace(t, adv, moi),            // ce qu'un mur de PLUS pourrait encore leur couter
    menaceMoi: menace(t, moi, adv),            // ... et ce qu'ils peuvent encore me couter
    appuye: appuye(s, a),
    versAdv: Math.abs(a.r - s.pawns[adv].r) + Math.abs(a.c - s.pawns[adv].c),
    devant: devant(s, a),
    optionsAdv: optionsFortes(t, adv, moi, 1),      // menaces qu'il me reste contre lui
    optionsFortesAdv: optionsFortes(t, adv, moi, 2),
    deuxMurs: (d1adv - d0adv) + menace(t, adv, moi), // ce que DEUX murs lui couteraient en tout
    rang: a.r,
  };
}

const SRC = process.env.SRC || 'blunder.json';
const cas = JSON.parse(fs.readFileSync(SRC, 'utf8')).cas;
const duo = cas.filter(c => !c.memeCoup && c.pathKind === 'wall' && c.ishtarKind === 'wall');
const lignes = [];
for (const c of duo) {
  const s = deserialise(c.pos);
  const tP = traits(s, murDetour(c.pathMove));
  const tI = traits(s, murIshtar(c.ishtarMove));
  if (!tP || !tI) { console.error('position illisible', c.pos, c.pathMove, c.ishtarMove); continue; }
  lignes.push({ concede: c.concede, P: tP, I: tI });
}
// Mode donnees: rendre les traits bruts pour une analyse conditionnelle en aval.
if (process.env.DUMP === '1') { console.log(JSON.stringify(lignes)); process.exit(0); }
console.log(`${lignes.length} positions ou les deux veulent un mur, mais pas le meme\n`);
// Sans ce garde-fou, un fichier sans aucun desaccord de mur plante sur lignes[0] -- et une
// analyse lancee sans personne devant doit rendre un message, pas une pile d'appels.
if (!lignes.length) { console.log('aucun cas a analyser dans ' + SRC); process.exit(0); }
const cles = Object.keys(lignes[0].P);
// Test du signe: sur les cas ou la caracteristique DIFFERE, combien de fois l'arbitre est-il
// plus haut ? Sous l'hypothese qu'elle ne compte pas, c'est pile ou face. On donne la
// probabilite d'un ecart au moins aussi marque par hasard -- sans ca on lit du bruit comme un
// resultat, ce qui est precisement l'erreur a ne pas refaire ici.
function binom(n, k) { let r = 1; for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1); return r; }
function pSigne(haut, bas) {
  const n = haut + bas; if (!n) return 1;
  const m = Math.max(haut, bas); let p = 0;
  for (let k = m; k <= n; k++) p += binom(n, k);
  return Math.min(1, 2 * p / Math.pow(2, n));     // bilateral
}
console.log('caracteristique        Path   arbitre     ecart   arbitre+ / arbitre-   p');
const tri = cles.map(k => {
  const mP = lignes.reduce((a, l) => a + l.P[k], 0) / lignes.length;
  const mI = lignes.reduce((a, l) => a + l.I[k], 0) / lignes.length;
  const haut = lignes.filter(l => l.I[k] > l.P[k]).length;
  const bas = lignes.filter(l => l.I[k] < l.P[k]).length;
  return { k, mP, mI, haut, bas, p: pSigne(haut, bas) };
}).sort((a, b) => a.p - b.p);
for (const t of tri) {
  const etoile = t.p < 0.01 ? '  <<<<' : t.p < 0.05 ? '  <<' : '';
  console.log(`${t.k.padEnd(20)} ${t.mP.toFixed(2).padStart(6)} ${t.mI.toFixed(2).padStart(9)} ${(t.mI - t.mP).toFixed(2).padStart(9)}   ${String(t.haut).padStart(3)} / ${String(t.bas).padStart(3)}        ${t.p.toFixed(3)}${etoile}`);
}
