// Un livre d'ouvertures ecrit par un moteur PLUS FORT que Path.
//
// Pourquoi: la mesure du 2026-10-03 place la faiblesse de Path dans son JUGEMENT d'ouverture et
// non dans sa profondeur -- 30 % d'accord avec un arbitre exterieur sur les dix premiers coups
// contre 78 % apres le quarante-cinquieme, 0,071 de probabilite de gain concedee par coup, et
// vingt et une fois plus de temps contre Ishtar n'y change rien. Or le livre livre jusqu'ici
// (path/book.js) sort des recherches de Path lui-meme a 1200 ms: c'est sa propre opinion
// d'ouverture qui y est figee, c'est-a-dire exactement ce qui est faible.
//
// Ici chaque position est posee a Ishtar, qui bat Path. On n'ecrit que SON coup.
//
// Deux choix a connaitre:
//  - Ishtar ne rend qu'un coup (l'option multipv n'est pas honoree, verifie), donc le livre est
//    deterministe. C'est l'usage normal d'un livre, et c'est plus fort que d'y melanger les
//    seconds choix de Path.
//  - Le parcours est EN LARGEUR. En profondeur d'abord, un plafond de positions atteint en route
//    laisse une seule branche fouillee a fond et les autres vides; en largeur, il laisse un arbre
//    complet et moins profond, ce qui est exactement ce qu'on veut d'un livre.
//
//   PLIES=8 EXPAND=3 MAXPOS=1200 VISITS=50000 node tools/genbookishtar.js
const fs = require('fs');
const path = require('path');

global.window = {};
global.performance = { now: () => Number(process.hrtime.bigint()) / 1e6 };
const root = path.join(__dirname, '..');
eval(fs.readFileSync(path.join(root, 'rules.js'), 'utf8'));
eval(fs.readFileSync(path.join(root, 'path/engine.js'), 'utf8'));
const R = window.Rules, E = window.Engine;
const { Ishtar, parseMove, lireScore } = require(path.join(root, 'tools/lab/qai.js'));

const PLIES = Number(process.env.PLIES || 8);
const EXPAND = Number(process.env.EXPAND || 3);
const MAXPOS = Number(process.env.MAXPOS || 1200);
const VISITS = Number(process.env.VISITS || 50000);
const CANDS = Number(process.env.CANDS || 4);   // combien de coups on fait noter par l'arbitre
const OUT = process.env.OUT || path.join(root, 'path/bookplay.js');

const livre = {};
const vus = new Set();
let poses = 0, refus = 0;

function serState(s) { return R.serState(s); }
function cle(pos) { return pos.hashLo + ':' + pos.hashHi; }

(async () => {
  const I = new Ishtar(VISITS);
  const file = [{ snap: serState(R.createState({ rows: 9, cols: 9, players: 2 })), ply: 0 }];
  const t0 = Date.now();
  while (file.length && poses < MAXPOS) {
    const { snap, ply } = file.shift();
    if (ply >= PLIES) continue;
    const s = R.deState(snap);
    if (s.winner !== null) continue;
    const pos = E.fromRules(s);
    const k = cle(pos);
    if (vus.has(k)) continue;
    vus.add(k);

    // --- le coup retenu: Ishtar sert d'ARBITRE, pas de selectionneur.
    //
    // Lui demander son coup ne marche pas sur les positions symetriques: a la position de depart,
    // trois interrogations rendent h3h (0,413), f3h (0,319), h3h (0,419) -- toutes des murs, alors
    // que sa propre evaluation donne 0,91 au simple pas en avant. Sa recherche n'explore pas la
    // bonne branche, et prendre "la mieux notee de ses reponses" ne fait que choisir le meilleur
    // mauvais coup. La premiere generation ouvrait ainsi sur h2h, que Path classe 41e sur 131.
    //
    // En revanche son JUGEMENT est bon et stable: on lui fait donc noter la position APRES chaque
    // coup candidat, ce qui casse la symetrie. Mesure sur la position de depart, deux fois chacun:
    // apres e2 l'adversaire vaut 0,236 / 0,103; apres d1, 0,497 / 0,500; apres h3h, 0,751 / 0,758.
    // Le classement est net, reproductible, et il rejoint celui de Path a 4 M noeuds.
    //
    // Le score rendu est celui du joueur au trait, donc de l'ADVERSAIRE: on garde le candidat qui
    // le laisse le plus bas.
    const court = E.analyse(pos, { budgetMs: 250, maxNodes: 300000, rootAll: true });
    const cands = (court.moves || []).slice().sort((x, y) => y.score - x.score).slice(0, CANDS);
    let mv = null, a = null, meilleur = Infinity;
    for (const c of cands) {
      let act = null;
      try { act = E.toAction(pos, c.move); } catch (e) { continue; }
      if (!act) continue;
      const apres = R.cloneState(s);
      if (act.type === 'wall') R.applyWall(apres, act.orient, act.r, act.c);
      else R.applyMove(apres, act.to);
      // un coup qui gagne sur le champ n'a pas besoin d'arbitre
      if (apres.winner !== null) { mv = c.move; a = act; meilleur = -1; break; }
      let sc = null;
      try { await I.bestMove(apres, 300000); sc = lireScore(I.infos); } catch (e) { sc = null; }
      if (sc == null) continue;
      if (sc < meilleur) { meilleur = sc; mv = c.move; a = act; }
    }
    if (mv == null) { refus++; continue; }
    livre[k] = [mv];
    poses++;

    // --- les suites a explorer: les meilleurs coups selon Path, qui ne sert ici qu'a choisir
    //     QUELLES positions valent la peine d'etre demandees a Ishtar, pas ce qu'on y jouera.
    const classes = cands;
    const suites = [];
    // la reponse d'Ishtar en fait toujours partie: c'est la ligne principale du livre
    suites.push(a);
    for (let i = 0; i < classes.length && suites.length < EXPAND + 1; i++) {
      let act = null;
      try { act = E.toAction(pos, classes[i].move); } catch (e) { continue; }
      if (!act) continue;
      const deja = suites.some(x => JSON.stringify(x) === JSON.stringify(act));
      if (!deja) suites.push(act);
    }
    for (const act of suites) {
      const next = R.cloneState(s);
      if (act.type === 'wall') R.applyWall(next, act.orient, act.r, act.c);
      else R.applyMove(next, act.to);
      file.push({ snap: serState(next), ply: ply + 1 });
    }
    if (poses % 10 === 0) {
      const min = (Date.now() - t0) / 60000;
      process.stderr.write(`\r${poses}/${MAXPOS} positions  file ${file.length}  ${min.toFixed(1)} min  ` +
        `(~${(min / poses * MAXPOS).toFixed(0)} min au total)   `);
    }
  }
  I.close();
  process.stderr.write('\r');
  const entetes = [
    '// bookplay.js — le livre d\'ouvertures que Path JOUE.',
    '// GENERE par tools/genbookishtar.js — ne pas editer a la main.',
    '//',
    '// Chaque entree est le coup choisi par Ishtar (' + VISITS + ' visites), un moteur qui bat Path,',
    '// pour la position dont la cle est l\'empreinte Zobrist du moteur ("lo:hi").',
    '//',
    '// Distinct de book.js, qui reste ce qu\'il etait: book.js sert a ETIQUETER un coup "de livre"',
    '// dans la revue et contient tout ce qui tient dans 2 % du meilleur selon Path. Celui-ci dit',
    '// quoi JOUER, et ne contient qu\'un coup par position.',
    '//',
    '// ' + poses + ' positions, ' + PLIES + ' demi-coups de profondeur.',
    'var OpeningPlay = ' + JSON.stringify(livre) + ';',
    'if (typeof window !== "undefined") window.OpeningPlay = OpeningPlay;',
    'else if (typeof self !== "undefined") self.OpeningPlay = OpeningPlay;',
    '',
  ].join('\n');
  fs.writeFileSync(OUT, entetes);
  console.log(`${poses} positions ecrites dans ${OUT} (${refus} refusees), ${((Date.now() - t0) / 60000).toFixed(1)} min`);
})().catch(e => { console.log('ERREUR', e.message); process.exit(1); });
