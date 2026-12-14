// OU, exactement, l'evaluation de Path se trompe-t-elle ? Assez de donnees pour le dire.
//
// Le scan d'aujourd'hui a trouve un defaut qui n'est pas du bruit: Path se croit devant alors que
// l'arbitre le met derriere dans 34 % des positions, contre 5 % dans l'autre sens. Un desequilibre
// de six contre un n'est pas une imprecision, c'est un TERME mal regle -- et un terme est un
// nombre. Reste a savoir lequel.
//
// On enregistre donc, position par position: ce que Path en pense, ce que l'arbitre en pense, et
// les quelques grandeurs qui pourraient expliquer l'ecart (phase, murs en main de chaque cote,
// distances, qui est au trait). Le matin, une regression dit laquelle porte l'erreur.
//
// L'arbitre est Ka, pas Ishtar: Ishtar passe la nuit sur le livre et les matchs, et Ka tourne sur
// un autre serveur. Il bat Path (12,5 % pour Path a 20000 visites) et rend un score.
//
//   PARTIES=40 VISITS=5000 node evalscan.js
const fs = require('fs');
const L = require('./lib.js'), D = require('./duel.js');
const { Ka, parseMove, nameAction } = require('./kaai.js');
const A = L.loadEngine(undefined, { weights: false });
const E = A.Engine, R = A.Rules;

const PARTIES = Number(process.env.PARTIES || 40);
const VISITS = Number(process.env.VISITS || 5000);
const NODES = Number(process.env.NODES || 500000);
const SEED = Number(process.env.SEED || 701);
const PAS = Number(process.env.PAS || 3);          // on echantillonne un coup sur trois
const SORTIE = process.env.SORTIE || 'evalscan.json';

const dist = (s, p) => { const dm = R.distanceMap(s, p); return dm.get(R.key(s.pawns[p].r, s.pawns[p].c)); };

(async () => {
  const cas = [];
  for (let g = 0; g < PARTIES; g++) {
    const rnd = L.rng(SEED * 7919 + g);
    const ouv = [];
    const base = D.makeOpening(A, L.startState(R), 4, rnd, ouv);
    if (base.winner != null) continue;
    const s = R.deState(R.serState(base));
    E.clearTable();
    const K = new Ka(VISITS);
    for (const a of ouv) K.push(a);
    try {
      for (let ply = 0; ply < 160 && s.winner == null; ply++) {
        const pos = E.fromRules(s);
        const r = E.analyse(pos, { budgetMs: 1e9, maxNodes: NODES, rootAll: true });
        if (ply % PAS === 0 && Math.abs(r.score) < 100000) {
          let sc = null;
          try { const t = await K.bestMove(300000); sc = Number((/score ([-\d.]+)/.exec(K.lastInfo || '') || [])[1]); }
          catch (e) { sc = null; }
          if (sc != null && !Number.isNaN(sc)) {
            const moi = s.turn;
            cas.push({
              g, ply, turn: moi,
              pathWp: E.evalToWinProb(r.score), pathScore: r.score, depth: r.depth,
              kaWp: sc,                                   // du point de vue du joueur au trait
              mursMoi: s.walls[moi], mursAdv: s.walls[1 - moi],
              distMoi: dist(s, moi), distAdv: dist(s, 1 - moi),
            });
          }
        }
        const a = E.toAction(pos, r.best);
        K.push(a);
        L.applyAction(R, s, a);
      }
    } catch (e) { /* une partie perdue n'arrete pas la nuit */ }
    K.close();
    fs.writeFileSync(SORTIE, JSON.stringify({ visits: VISITS, nodes: NODES, cas }, null, 1));
    process.stderr.write(`\rpartie ${g + 1}/${PARTIES}  ${cas.length} positions`);
  }
  process.stderr.write('\r');
  console.log(`${cas.length} positions ecrites dans ${SORTIE}`);
})().catch(e => { console.log('ERREUR', e.message); process.exit(1); });
