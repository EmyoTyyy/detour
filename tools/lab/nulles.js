// Pourquoi 40 parties sur 64 finissent-elles nulles contre l'Ishtar le plus faible, alors que
// contre Ka il n'y en a AUCUNE sur 64 ?
//
// Deux explications possibles, et elles appellent des corrections opposees:
//   - Path atteint des positions gagnantes et n'arrive pas a conclure: il repete, la regle des
//     trois repetitions tombe, et une partie gagnee devient une demie. C'est un defaut a corriger.
//   - Les positions sont reellement equilibrees et la nulle est le resultat juste. Rien a faire.
//
// On tranche en demandant a un arbitre exterieur, a plusieurs moments de chaque partie nulle,
// quelle etait la probabilite de gain de Path. S'il etait devant et que ca finit nul, c'est le
// premier cas.
const fs = require('fs');
const L = require('./lib.js'), D = require('./duel.js');
const { Ishtar, parseMove, serialise, lireScore } = require('./qai.js');

const PAIRS = Number(process.env.PAIRS || 8);
const FROM = Number(process.env.FROM || 0), TO = Number(process.env.TO || PAIRS);
const ADV = Number(process.env.ADV || 3200);
const REF = Number(process.env.REF || 50000);
const NODES = Number(process.env.NODES || 500000);
const SEED = Number(process.env.SEED || 91);
const SORTIE = process.env.SORTIE || 'nulles.json';

const A = L.loadEngine(undefined, { weights: false });
const R = A.Rules, E = A.Engine;

(async () => {
  const Iadv = new Ishtar(ADV), Iref = new Ishtar(REF);
  const sorties = [];
  let nulles = 0, gagnees = 0, perdues = 0;
  for (let p = FROM; p < TO; p++) {
    const rnd = L.rng(SEED * 7919 + p);
    for (const pathDAbord of [true, false]) {
      const ouverture = [];
      const s = D.makeOpening(A, L.startState(R), 4, rnd, ouverture);
      if (s.winner != null) continue;
      const actions = [];
      const snaps = [];
      for (let ply = 0; ply < 300 && s.winner == null; ply++) {
        const aNous = (ply % 2 === 0) === pathDAbord;
        snaps.push(R.serState(s));
        let a;
        if (aNous) {
          const pos = E.fromRules(s);
          a = E.toAction(pos, E.analyse(pos, { budgetMs: 1e9, maxNodes: NODES }).best);
        } else {
          a = parseMove(await Iadv.bestMove(s, 300000));
        }
        actions.push({ a, nous: aNous });
        L.applyAction(R, s, a);
      }
      const nul = s.winner === 'draw';
      const gagne = s.winner != null && s.winner !== 'draw'
        && ((s.winner === 0) === pathDAbord);
      if (nul) nulles++; else if (gagne) gagnees++; else perdues++;
      if (!nul) { process.stderr.write(`\rpaire ${p + 1} nulles ${nulles} gagnees ${gagnees} perdues ${perdues}`); continue; }

      // Partie nulle: on interroge l'arbitre a plusieurs moments, toujours a un coup de Path.
      const n = snaps.length;
      const jalons = [...new Set([
        Math.floor(n * 0.4), Math.floor(n * 0.6), Math.floor(n * 0.8), n - 2, n - 1,
      ])].filter(i => i > 0 && i < n).sort((x, y) => x - y);
      const releves = [];
      for (const i of jalons) {
        const st = R.deState(snaps[i]);
        if (st.winner != null) continue;
        // root_score est du point de vue du joueur au trait. On veut celui de Path.
        const auTrait = (i % 2 === 0) === pathDAbord;
        await Iref.bestMove(st, 300000);
        const sc = lireScore(Iref.infos);
        if (sc == null) continue;
        releves.push({ ply: i, sur: n, wpPath: auTrait ? sc : 1 - sc });
      }
      sorties.push({ paire: p, pathDAbord, plies: n, releves });
      fs.writeFileSync(SORTIE, JSON.stringify({ adv: ADV, ref: REF, nodes: NODES, nulles, gagnees, perdues, parties: sorties }));
      process.stderr.write(`\rpaire ${p + 1} nulles ${nulles} gagnees ${gagnees} perdues ${perdues}`);
    }
  }
  process.stderr.write('\r');
  Iadv.close(); Iref.close();
  console.log(`contre Ishtar ${ADV}: ${gagnees} gagnees, ${perdues} perdues, ${nulles} nulles`);
  if (!sorties.length) { console.log('aucune nulle a examiner'); return; }
  const a80 = sorties.map(g => (g.releves.find(r => r.ply >= Math.floor(r.sur * 0.8)) || {}).wpPath).filter(x => x != null);
  const fin = sorties.map(g => (g.releves[g.releves.length - 1] || {}).wpPath).filter(x => x != null);
  const moy = a => a.reduce((x, y) => x + y, 0) / a.length;
  console.log(`  ${sorties.length} parties nulles examinees`);
  if (a80.length) console.log(`  probabilite de gain de Path aux 4/5 de la partie : ${moy(a80).toFixed(3)}`);
  if (fin.length) console.log(`  juste avant la nulle                              : ${moy(fin).toFixed(3)}`);
  const gagnant = fin.filter(x => x > 0.65).length;
  console.log(`  parties ou Path etait NETTEMENT devant (>0,65) et a quand meme fait nulle : ${gagnant} sur ${fin.length}`);
})().catch(e => { console.log('ERREUR', e.message); process.exit(1); });
