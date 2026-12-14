// Les trois niveaux de Super Tic-Tac-Toe se classent-ils dans l'ordre annonce ?
//
// Un niveau est une promesse faite au joueur: Moyen doit battre Facile, Difficile doit battre
// Moyen. Rien ne garantit que ce soit vrai d'un portage -- ni, d'ailleurs, de l'original -- et
// c'est le genre de chose qu'on croit sur parole jusqu'au jour ou on la mesure.
//
// On mesure aussi la variante corrigee de `winningCell`: l'original repond "oui" des qu'un
// alignement EXISTE dans le petit plateau, quel qu'en soit le proprietaire, ce qui dans ce jeu
// est frequent puisqu'un plateau gagne reste jouable. Le portage reproduit ce comportement; ici
// on fait jouer les deux l'un contre l'autre plutot que d'en discuter.
//   node tools/lab/stttbench.js [parties]
const R = require('../../sttt/rules.js');
const A = require('../../sttt/ai.js');

const N = Number(process.argv[2] || 200);
const MS = Number(process.env.MS || 120);

function rng(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }

function coup(s, joueur, rnd) {
  if (joueur.kind === 'hard') return A.chooseHard(s, { timeMs: MS, rnd }).move;
  if (joueur.kind === 'strict') return A.chooseMediumStrict(s, rnd);
  return A.chooseMove(s, joueur.kind === 'easy' ? 0 : 1, { rnd });
}

function duel(a, b, parties) {
  let va = 0, vb = 0, nuls = 0;
  for (let g = 0; g < parties; g++) {
    const rnd = rng(1000 + g);
    const s = R.createState();
    // On alterne qui commence: le premier joueur a un avantage reel a ce jeu, et une comparaison
    // qui ne l'equilibre pas mesure surtout l'ordre de depart.
    const prem = g % 2 === 0 ? a : b, sec = g % 2 === 0 ? b : a;
    while (s.winner === null) {
      const mv = coup(s, s.turn === 0 ? prem : sec, rnd);
      if (mv < 0) break;
      R.applyMove(s, (mv / 9) | 0, mv % 9);
    }
    if (s.winner === 'draw' || s.winner === null) nuls++;
    else {
      const gagnant = s.winner === 0 ? prem : sec;
      if (gagnant === a) va++; else vb++;
    }
  }
  return { va, vb, nuls };
}

const easy = { kind: 'easy', nom: 'Facile' };
const medium = { kind: 'medium', nom: 'Moyen' };
const hard = { kind: 'hard', nom: 'Difficile' };
const strict = { kind: 'strict', nom: 'Moyen+' };   // Moyen, defaut d'origine corrige

console.log(`${N} parties par duel, Difficile a ${MS} ms par coup\n`);
for (const [a, b] of [[medium, easy], [strict, medium], [strict, easy], [hard, medium], [hard, easy]]) {
  const t = Date.now();
  const r = duel(a, b, N);
  const score = (r.va + r.nuls / 2) / N;
  console.log(`${a.nom.padEnd(10)} contre ${b.nom.padEnd(10)} : ${r.va} - ${r.vb} - ${r.nuls} nuls   ${a.nom} marque ${(100 * score).toFixed(1)}%   (${((Date.now() - t) / 1000).toFixed(0)} s)`);
}
