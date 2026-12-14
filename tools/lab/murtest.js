// Le terme vaut-il quelque chose sur des positions qui n'ont PAS servi a le regler ?
//
// On ne joue pas des parties: on compare deux Path, l'un avec le terme, l'autre sans, sur les
// memes positions, et c'est l'arbitre exterieur qui dit lequel a mieux joue. C'est l'instrument
// de blunder.js, retourne vers une question interne -- et c'est le seul juge admissible ici,
// puisque la mesure a etabli que l'accord de Path avec lui-meme ne prouve rien.
//
// Graines 900+: aucune position de blunder_tout.json ne vient de la.
//   PARTIES=6 K=40 node murtest.js
const fs = require('fs');
const L = require('./lib.js'), D = require('./duel.js');
const { Ishtar, parseMove, serialise, lireScore } = require('./qai.js');

const PARTIES = Number(process.env.PARTIES || 6);
const K = Number(process.env.K || 40);
const REF = Number(process.env.REF || 50000);
const ADV = Number(process.env.ADV || 50000);
const NODES = Number(process.env.NODES || 500000);
const SEED = Number(process.env.SEED || 900);
const SORTIE = process.env.SORTIE || 'murtest.json';

// Deux moteurs distincts: une seule instance voudrait dire une seule table de transposition, et
// la variante qui joue en second lirait les entrees payees par l'autre.
const Abase = L.loadEngine(undefined, { weights: false });
const Aterme = L.loadEngine(undefined, { weights: false });
Abase.Engine.W.near = 0;
Aterme.Engine.W.near = K;
const R = Abase.Rules;
const nomCase = (r, c) => String.fromCharCode(97 + c) + (9 - r);
const nomAction = (a) => a.type === 'move' ? nomCase(a.to.r, a.to.c)
  : String.fromCharCode(97 + a.c) + (8 - a.r) + a.orient;

const coupDe = (A, s) => {
  const p = A.Engine.fromRules(s);
  const r = A.Engine.analyse(p, { budgetMs: 1e9, maxNodes: NODES });
  return A.Engine.toAction(p, r.best);
};

(async () => {
  const Iadv = new Ishtar(ADV), Iref = new Ishtar(REF);
  const cas = [];
  let mieux = 0, pire = 0, egal = 0, somme = 0;
  for (let g = 0; g < PARTIES; g++) {
    const rnd = L.rng(SEED * 7919 + g);
    const s = D.makeOpening(Abase, L.startState(R), 4 + (g % 5), rnd, []);
    if (s.winner != null) continue;
    const pathDAbord = g % 2 === 0;
    for (let ply = 0; ply < 160 && s.winner == null; ply++) {
      const aNous = (ply % 2 === 0) === pathDAbord;
      if (!aNous) {
        const v = await Iadv.bestMove(s, 300000);
        L.applyAction(R, s, parseMove(v));
        continue;
      }
      const aB = coupDe(Abase, s), aT = coupDe(Aterme, s);
      if (nomAction(aB) === nomAction(aT)) { egal++; L.applyAction(R, s, aB); continue; }
      // Les deux ne sont pas d'accord: on demande a l'arbitre de noter les deux suites.
      const note = async (a) => {
        const t = R.deState(R.serState(s)); L.applyAction(R, t, a);
        if (t.winner != null) return t.winner === 'draw' ? 0.5 : 0;   // du point de vue de l'adversaire
        await Iref.bestMove(t, 300000);
        return lireScore(Iref.infos);
      };
      const sB = await note(aB), sT = await note(aT);
      if (sB == null || sT == null) { L.applyAction(R, s, aB); continue; }
      const gagne = sB - sT;            // >0: le terme laisse l'adversaire moins bien place
      somme += gagne;
      if (gagne > 0.005) mieux++; else if (gagne < -0.005) pire++;
      cas.push({ partie: g, ply, pos: serialise(s), base: nomAction(aB), terme: nomAction(aT),
                 scoreBase: sB, scoreTerme: sT, gagne,
                 kindBase: aB.type, kindTerme: aT.type });
      // On continue la partie sur le coup de REFERENCE: la ligne reste celle de Path tel qu'il
      // est aujourd'hui, sinon on compare deux variantes sur deux parties differentes.
      L.applyAction(R, s, aB);
      fs.writeFileSync(SORTIE, JSON.stringify({ k: K, ref: REF, nodes: NODES, cas }));
      process.stderr.write(`\rpartie ${g + 1}/${PARTIES} coup ${ply}  desaccords ${cas.length}  terme mieux ${mieux} / pire ${pire}`);
    }
  }
  process.stderr.write('\r');
  Iadv.close(); Iref.close();
  const n = cas.length;
  console.log(`terme near=${K}, arbitre a ${REF} visites, ${PARTIES} parties`);
  console.log(`  positions ou les deux Path jouent pareil : ${egal}`);
  console.log(`  desaccords : ${n}`);
  if (n) {
    console.log(`  le terme fait MIEUX ${mieux} fois, PIRE ${pire} fois, egal ${n - mieux - pire}`);
    console.log(`  probabilite de gain recuperee en moyenne par desaccord : ${(somme / n >= 0 ? '+' : '')}${(somme / n).toFixed(4)}`);
    const C = (a, b) => { let r = 1; for (let i = 0; i < b; i++) r = r * (a - i) / (i + 1); return r; };
    const m = Math.max(mieux, pire), t = mieux + pire;
    let p = 0; for (let i = m; i <= t; i++) p += C(t, i);
    console.log(`  p (test du signe, bilateral) : ${Math.min(1, 2 * p / Math.pow(2, t)).toFixed(4)}`);
  }
})().catch(e => { console.log('ERREUR', e.message); process.exit(1); });
