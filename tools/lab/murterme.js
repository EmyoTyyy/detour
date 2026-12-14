// Le terme candidat, essaye HORS du moteur avant d'y toucher.
//
// Le fait mesure: a allongement egal, l'arbitre pose son mur plus loin du pion adverse, 65 fois
// contre 18. Un mur colle au pion est un mur presque depense -- l'adversaire le depasse et il ne
// travaille plus. On ajoute donc a l'evaluation une penalite sur MES murs proches de leur pion,
// quantite qui se lit sur la position seule (pas sur le coup joue), donc utilisable au fond de la
// recherche comme ailleurs.
//
// Le test: sur les 179 desaccords, Path classe-t-il enfin le mur de l'arbitre au-dessus du sien ?
// On balaie le poids. Un poids qui n'inverse rien ne sert a rien; un poids qui inverse TOUT a
// seulement remplace une erreur par une autre, donc on regarde aussi ce que ca coute ailleurs.
const fs = require('fs');
const L = require('./lib.js');
const A = L.loadEngine(undefined, { weights: false });
const R = A.Rules, E = A.Engine;

const colOf = t => t.charCodeAt(0) - 97;
function deserialise(txt) {
  const [h, v, pawns, left, tour] = txt.split('/').map(x => x.trim());
  const s = R.createState({ size: 9, walls: 10, players: 2 });
  const paires = str => (str.match(/[a-i][1-9]/g) || []);
  for (const t of paires(h)) s.hWalls.add(R.key(9 - Number(t[1]), colOf(t)));
  for (const t of paires(v)) s.vWalls.add(R.key(9 - Number(t[1]), colOf(t)));
  s.pawns = paires(pawns).map(t => ({ r: 9 - Number(t[1]), c: colOf(t) }));
  s.walls = left.split(/\s+/).map(Number);
  s.turn = Number(tour) - 1;
  return s;
}
const murDetour = t => ({ type: 'wall', orient: t[2], r: 8 - Number(t[1]), c: colOf(t) });
const murIshtar = t => ({ type: 'wall', orient: t[2] === 'h' ? 'h' : 'v', r: 9 - Number(t[1]), c: colOf(t) });

// La quantite candidate, lue sur la position: mes murs, et leur proximite au pion adverse.
// Proche = presque depense. On somme une decroissance, donc deux murs colles pesent plus qu'un.
function murDepense(s, moi) {
  const adv = 1 - moi, pr = s.pawns[adv].r, pc = s.pawns[adv].c;
  let t = 0;
  for (const ens of [s.hWalls, s.vWalls]) for (const k of ens) {
    const i = k.indexOf(','), r = +k.slice(0, i), c = +k.slice(i + 1);
    const d = Math.abs(r - pr) + Math.abs(c - pc);
    if (d <= 4) t += (5 - d) / 4;          // 1 au contact, 0 a quatre pas
  }
  return t;
}

const cas = JSON.parse(fs.readFileSync(process.env.SRC || 'blunder_tout.json', 'utf8')).cas;
const duo = cas.filter(c => !c.memeCoup && c.pathKind === 'wall' && c.ishtarKind === 'wall');

// Pour chaque desaccord: l'evaluation de Path apres chaque mur, et la quantite candidate.
const data = [];
for (const c of duo) {
  const s = deserialise(c.pos);
  const moi = s.turn;
  const lire = (a) => {
    const t = R.deState(R.serState(s));
    try { R.applyWall(t, a.orient, a.r, a.c); } catch (e) { return null; }
    let pos; try { pos = E.fromRules(t); } catch (e) { return null; }
    // evaluate() rend le score du joueur au trait, qui est l'adversaire apres notre mur: on
    // renverse pour rester du point de vue de Path.
    return { ev: -E.evaluate(pos), dep: murDepense(t, moi) };
  };
  const P = lire(murDetour(c.pathMove)), I = lire(murIshtar(c.ishtarMove));
  if (!P || !I) continue;
  data.push({ P, I, concede: c.concede });
}
console.log(`${data.length} desaccords lisibles\n`);
const base = data.filter(d => d.I.ev > d.P.ev).length;
console.log(`sans rien changer, Path prefere deja le mur de l arbitre dans ${base} cas sur ${data.length} (${(100 * base / data.length).toFixed(0)} %)`);
console.log(`murs depenses -- moyenne apres le mur de Path ${(data.reduce((a, d) => a + d.P.dep, 0) / data.length).toFixed(2)}, apres celui de l arbitre ${(data.reduce((a, d) => a + d.I.dep, 0) / data.length).toFixed(2)}\n`);
// Pourquoi le poids ne change rien au-dela de 5: dans la plupart des cas l'evaluation de Path
// rend EXACTEMENT le meme score pour les deux murs. Elle ne les distingue pas du tout, donc la
// moindre penalite tranche. C'est le fait central, et il se compte.
const ex = data.filter(d => d.I.ev === d.P.ev).length;
const ecarts = data.map(d => Math.abs(d.I.ev - d.P.ev)).sort((a, b) => a - b);
console.log(`l evaluation donne le MEME score aux deux murs dans ${ex} cas sur ${data.length} (${(100 * ex / data.length).toFixed(0)} %)`);
console.log(`ecart median entre les deux murs: ${ecarts[ecarts.length >> 1]} points (un pas de chemin vaut ${E.W.dist})\n`);
console.log('poids   Path prefere le mur de l arbitre   gain de probabilite recupere');
for (const k of [0, 5, 10, 15, 20, 25, 30, 40, 60, 80, 120]) {
  const mieux = data.filter(d => (d.I.ev - k * d.I.dep) > (d.P.ev - k * d.P.dep));
  // ce que ces renversements valent: la probabilite concedee qu'ils rendent
  const gain = mieux.reduce((a, d) => a + d.concede, 0);
  const tot = data.reduce((a, d) => a + d.concede, 0);
  console.log(`${String(k).padStart(5)}   ${String(mieux.length).padStart(4)} / ${data.length}  (${(100 * mieux.length / data.length).toFixed(0).padStart(3)} %)        ${gain.toFixed(2).padStart(6)} sur ${tot.toFixed(2)}`);
}
