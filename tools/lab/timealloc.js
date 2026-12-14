// Repartir son temps vaut-il mieux que le repartir egalement ? A BUDGET TOTAL EGAL.
//
// C'est la seule comparaison qui veut dire quelque chose. Donner plus de temps a la version
// adaptative et la voir gagner ne prouverait rien du tout: on aurait mesure "reflechir plus
// longtemps est meilleur", ce qu'on sait deja. Ici chaque camp recoit la MEME banque de noeuds
// pour toute la partie; ils ne different que par la facon de la depenser.
//
// A = adaptatif : phase (course / ouverture / milieu), position (mal parti = plus long, gain
//     prouve = plus court), adversaire (effet faible).
// B = uniforme  : la banque divisee en parts egales.
//
//   PAIRS=16 BANK=20000000 node timealloc.js
const L = require('./lib.js'), D = require('./duel.js');
const A = L.loadEngine(undefined, { weights: false });
const E = A.Engine, R = A.Rules;

const PAIRS = Number(process.env.PAIRS || 16);
const SEED = Number(process.env.SEED || 404);
const BANK = Number(process.env.BANK || 20000000);   // noeuds pour toute la partie, par camp
const PARTS = Number(process.env.PARTS || 40);       // en combien de coups on prevoit de la depenser
const FLOOR = Number(process.env.FLOOR || 40000);    // jamais moins que ca, meme banque vide

// La meme regle que dans le jeu (app.js: timeFactor), rejouee ici sur l'etat des regles.
function facteur(s, mem) {
  let f = 1;
  const murs = s.walls.reduce((a, b) => a + b, 0);
  const ply = mem.ply;
  if (murs === 0) f *= 0.35;
  // Ouverture: aucune reduction. Les positions du livre sortent sans recherche dans le jeu, et
  // celles qui n'y sont pas sont justement ou Path se trompe le plus (30 % d'accord avec
  // l'arbitre sur les dix premiers coups, 0,071 concede par coup).
  else if (ply < 6) f *= 1.0;
  else if (murs <= 4) f *= 0.95;
  else f *= 1.2;
  if (mem.wp != null) {
    // Mal parti: on cherche nettement plus longtemps, c'est le seul endroit ou le reglage a
    // le droit de peser. Bien parti: on ne rogne presque plus. Une partie gagnee se perd tres
    // bien en jouant trop vite, et l'economie ne valait pas ce risque.
    if (mem.proven && mem.wp < 0.5) f *= 0.5;   // perdu ET prouve: on l'accepte
    else if (mem.wp < 0.35) f *= 1.9;
    else if (mem.wp < 0.45) f *= 1.4;
    else if (mem.wp > 0.80) f *= 0.92;
    else if (mem.wp > 0.65) f *= 0.96;
  }
  if (mem.opp.length >= 3) {
    const moy = mem.opp.reduce((a, b) => a + b, 0) / mem.opp.length;
    if (moy < 0.02) f *= 1.1; else if (moy > 0.10) f *= 0.93;
  }
  // Centre sur 1. Sans cela la table ci-dessus ne repartit pas le temps, elle en AJOUTE:
  // trois coups d'ouverture a 0,8, une vingtaine de milieu a 1,2 et le reste a 0,95 font une
  // moyenne de 1,12, et la mesure l'a confirme -- 113 % des noeuds de la version uniforme,
  // ce qui rendait la comparaison nulle et avait allonge les parties de 13 %. Le milieu de
  // partie doit gagner son temps sur l'ouverture et la finale, pas sur l'horloge.
  f /= 1.12;
  return Math.max(0.33, Math.min(2.0, f));
}

function neuf() { return { wp: null, proven: false, opp: [], banque: BANK, ply: 0, total: 0, coups: 0 }; }

function joue(snap, adaptatifPremier) {
  const s = R.deState(snap);
  const first = s.turn;
  E.clearTable();
  const mem = [neuf(), neuf()];
  // quel siege joue en adaptatif
  const siegeA = adaptatifPremier ? first : 1 - first;
  for (let ply = 0; ply < 300; ply++) {
    if (s.winner != null) {
      if (s.winner === 'draw') return { gagnant: 'nulle', mem };
      return { gagnant: s.winner === siegeA ? 'A' : 'B', mem };
    }
    const seat = s.turn, m = mem[seat];
    m.ply = ply;
    const part = Math.floor(BANK / PARTS);
    // ASSERVISSEMENT. Les trois series precedentes etaient nulles parce que l'adaptatif depensait
    // 10 a 18 % de noeuds de plus: on ne mesurait plus la repartition mais la quantite. Ici le
    // camp adaptatif vise la MEME depense moyenne par coup que le camp uniforme, mesuree sur la
    // partie en cours, et rattrape son retard ou son avance sur environ quatre coups. Il garde
    // donc toute liberte de donner plus a un coup -- a condition de le reprendre sur un autre.
    let voulu;
    if (seat === siegeA) {
      const memU = mem[1 - siegeA];
      const ref = memU.coups ? memU.total / memU.coups : part;
      const dette = m.total - ref * m.coups;
      const corr = Math.max(0.5, Math.min(1.5, 1 - dette / (ref * 4)));
      voulu = Math.round(part * facteur(s, m) * corr);
    } else voulu = part;
    const budget = Math.max(FLOOR, Math.min(voulu, m.banque));
    const pos = E.fromRules(s);
    const r = E.analyse(pos, { budgetMs: 1e9, maxNodes: budget, rootAll: true });
    m.banque -= (r.nodes || budget); m.total += (r.nodes || budget); m.coups++;
    // ce que l'adversaire a laisse filer, vu de ce siege
    const wp = E.evalToWinProb(r.score);
    if (m.wp != null) { m.opp.push(Math.max(0, wp - m.wp)); if (m.opp.length > 6) m.opp.shift(); }
    m.wp = wp; m.proven = !!r.proven;
    L.applyAction(R, s, E.toAction(pos, r.best));
  }
  return { gagnant: 'inachevee', mem };
}

(async () => {
  let a = 0, b = 0, n = 0, inach = 0;
  let noeudsA = 0, noeudsB = 0, coupsA = 0, coupsB = 0;
  const paires = [];
  const t0 = Date.now();
  for (let p = 0; p < PAIRS; p++) {
    const rnd = L.rng(SEED * 7919 + p);
    const base = D.makeOpening(A, L.startState(R), 4, rnd);
    if (base.winner != null) continue;
    const snap = R.serState(base);
    let sc = 0;
    for (const premier of [true, false]) {
      const g = joue(snap, premier);
      if (g.gagnant === 'A') { a++; sc += 1; }
      else if (g.gagnant === 'B') b++;
      else if (g.gagnant === 'nulle') { n++; sc += 0.5; }
      else { inach++; sc += 0.5; }
      const sa = premier ? 0 : 1;
      noeudsA += g.mem[sa].total; coupsA += g.mem[sa].coups;
      noeudsB += g.mem[1 - sa].total; coupsB += g.mem[1 - sa].coups;
      process.stderr.write(`\rpaire ${p + 1}/${PAIRS}  adaptatif ${a} - uniforme ${b}`);
    }
    paires.push(sc / 2);
  }
  process.stderr.write('\r');
  const parties = a + b + n + inach;
  const score = parties ? (a + (n + inach) / 2) / parties : 0;
  const r = { a, b, draws: n + inach, games: parties, score, pairs: paires };
  console.log(`Repartition du temps, a banque egale (${BANK} noeuds par camp et par partie)`);
  console.log(`  adaptatif ${a} - uniforme ${b}${n ? ' - nulles ' + n : ''}${inach ? ' - inachevees ' + inach : ''} sur ${parties}`);
  console.log(`  l'adaptatif marque ${(score * 100).toFixed(1)}% +/- ${D.band(r).toFixed(1)}   ${D.elo(score).toFixed(0)} Elo`);
  console.log(`  noeuds reellement depenses: adaptatif ${(noeudsA / 1e6).toFixed(1)} M, uniforme ${(noeudsB / 1e6).toFixed(1)} M` +
    `   (${(noeudsA / Math.max(1, noeudsB) * 100).toFixed(0)} %) <= doit rester proche de 100 %`);
  console.log(`  ${(coupsA / Math.max(1, parties)).toFixed(0)} coups par camp et par partie, ${((Date.now() - t0) / 60000).toFixed(1)} min`);
})();
