// Les regles de Contour, verifiees contre le releve de regles et le texte officiel du jeu source.
//
// On vise d'abord les trois points ou la transcription de la video se trompe, parce que ce sont
// ceux qu'on implementerait de travers sans s'en apercevoir: le bonus de hauteur se juge depuis
// la case de DEPART DU TOUR, une attaque perdante est illegale, et l'egalite est une nulle.
const R = require('../../contour/rules.js');

let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS  ' + n); }
  else { fail++; console.log('FAIL  ' + n + (x === undefined ? '' : '   << ' + x)); }
};

// Un plateau nu qu'on remplit a la main: les tests de combat doivent poser le relief eux-memes.
function vide(hauteur) {
  const s = R.createState({ seed: 1, terrain: 'flat' });
  s.h.fill(hauteur === undefined ? 0 : hauteur);
  s.at.fill(-1);
  s.pieces = [];
  return s;
}
function pose(s, type, owner, r, c) {
  s.pieces.push({ type, owner, sq: R.sq(r, c), alive: true, done: false });
  s.at[R.sq(r, c)] = s.pieces.length - 1;
  return s.pieces.length - 1;
}
const coup = (s, i, r, c) => R.legalMoves(s, i).find(m => m.to === R.sq(r, c));

// ---- le plateau ----------------------------------------------------------------------------
{
  let pire = 0, bornes = true;
  for (const t of R.TERRAINS) {
    for (let seed = 1; seed <= 40; seed++) {
      const h = R.makeBoard(seed, t);
      for (let r = 0; r < R.N; r++) for (let c = 0; c < R.N; c++) {
        const a = h[R.sq(r, c)];
        if (a < R.H_MIN || a > R.H_MAX) bornes = false;
        if (r + 1 < R.N) pire = Math.max(pire, Math.abs(h[R.sq(r + 1, c)] - a));
        if (c + 1 < R.N) pire = Math.max(pire, Math.abs(h[R.sq(r, c + 1)] - a));
      }
    }
  }
  ok('deux cases voisines ne different jamais de plus de 2', pire <= R.MAX_STEP, 'ecart max ' + pire);
  ok('les hauteurs restent dans les bornes', bornes);
  ok('le plateau fait 10x10', R.N === 10 && R.makeBoard(1, 'random').length === 100);
}

// ---- les pieces ----------------------------------------------------------------------------
{
  const s = R.createState({ seed: 7 });
  ok('six pieces par joueur', s.pieces.filter(p => p.owner === 0).length === 6
    && s.pieces.filter(p => p.owner === 1).length === 6);
  const parType = o => ['explorer', 'vanguard', 'sentinel']
    .map(t => s.pieces.filter(p => p.owner === o && p.type === t).length).join(',');
  ok('deux exemplaires de chaque type', parType(0) === '2,2,2' && parType(1) === '2,2,2', parType(0));
  ok('deplacement + force = 6 pour chaque type',
    Object.values(R.TYPES).every(t => t.move + t.str === 6));
  ok('Explorer 5/1, Vanguard 4/2, Sentinel 3/3',
    R.TYPES.explorer.move === 5 && R.TYPES.explorer.str === 1 &&
    R.TYPES.vanguard.move === 4 && R.TYPES.vanguard.str === 2 &&
    R.TYPES.sentinel.move === 3 && R.TYPES.sentinel.str === 3);
  ok('les deux camps partent de rangees opposees',
    s.pieces.filter(p => p.owner === 0).every(p => R.rowOf(p.sq) === 0) &&
    s.pieces.filter(p => p.owner === 1).every(p => R.rowOf(p.sq) === 9));
  // L'ordre vient du schema officiel: les lentes aux ailes, les rapides au centre.
  ok('l ordre de depart est S V E E V S', (() => {
    const t = s.pieces.filter(p => p.owner === 0)
      .sort((a, b) => R.colOf(a.sq) - R.colOf(b.sq)).map(p => p.type[0].toUpperCase()).join('');
    return t === 'SVEEVS';
  })(), s.pieces.filter(p => p.owner === 0)
    .sort((a, b) => R.colOf(a.sq) - R.colOf(b.sq)).map(p => p.type[0].toUpperCase()).join(''));
  ok('les pieces occupent les colonnes 2 a 7', (() => {
    const c = s.pieces.filter(p => p.owner === 0).map(p => R.colOf(p.sq)).sort((a, b) => a - b);
    return c.join(',') === '2,3,4,5,6,7';
  })());
  ok('la mise en place est symetrique', (() => {
    const cols = o => s.pieces.filter(p => p.owner === o).map(p => R.colOf(p.sq)).sort((a, b) => a - b).join(',');
    const types = o => s.pieces.filter(p => p.owner === o)
      .sort((a, b) => R.colOf(a.sq) - R.colOf(b.sq)).map(p => p.type);
    const t0 = types(0);
    return cols(0) === cols(1) && t0.join(',') === t0.slice().reverse().join(',');
  })());
}

// ---- le cout du relief ---------------------------------------------------------------------
{
  const s = vide(0);
  ok('un pas a plat coute 1', R.stepCost(s.h, R.sq(0, 0), R.sq(0, 1)) === 1);
  s.h[R.sq(0, 1)] = 2;
  ok('monter de 2 coute 3 (ecart + 1)', R.stepCost(s.h, R.sq(0, 0), R.sq(0, 1)) === 3);
  ok('redescendre de 2 coute aussi 3', R.stepCost(s.h, R.sq(0, 1), R.sq(0, 0)) === 3);
  s.h[R.sq(0, 1)] = 1;
  ok('un ecart de 1 coute 2', R.stepCost(s.h, R.sq(0, 0), R.sq(0, 1)) === 2);
}

// ---- le deplacement ------------------------------------------------------------------------
{
  const s = vide(0);
  const sen = pose(s, 'sentinel', 0, 5, 5);
  const d = R.costMap(s, sen);
  ok('a plat, le Sentinel atteint 3 cases en ligne', d[R.sq(5, 8)] === 3 && d[R.sq(5, 9)] > 3);
  ok('il peut tourner en chemin', d[R.sq(6, 7)] === 3);
  ok('il ne revient pas sur sa case de depart',
    !R.legalMoves(s, sen).some(m => m.to === R.sq(5, 5)));

  const s2 = vide(0);
  const a = pose(s2, 'sentinel', 0, 5, 5);
  pose(s2, 'vanguard', 0, 5, 6);                       // un allie barre la route
  const d2 = R.costMap(s2, a);
  ok('on ne traverse pas un allie', d2[R.sq(5, 7)] > 3 || d2[R.sq(5, 7)] === 32767);
  ok('mais on le contourne', d2[R.sq(6, 6)] === 2);

  const s3 = vide(0);
  const b = pose(s3, 'sentinel', 0, 5, 5);
  pose(s3, 'explorer', 1, 5, 6);                       // un ennemi: destination, pas relais
  const d3 = R.costMap(s3, b);
  ok('une case ennemie est atteignable', d3[R.sq(5, 6)] === 1);
  ok('mais on ne la traverse pas', d3[R.sq(5, 7)] !== 2, String(d3[R.sq(5, 7)]));
}

// ---- l'Explorer ----------------------------------------------------------------------------
{
  const s = vide(0);
  s.h[R.sq(4, 5)] = 4;                                  // une falaise que personne ne franchit
  const ex = pose(s, 'explorer', 0, 5, 5);
  const sp = R.explorerSpecials(s, ex).map(m => m.special + '@' + R.rowOf(m.to) + ',' + R.colOf(m.to));
  ok('l Explorer a un pas en diagonale', sp.some(x => x.startsWith('diagonal')));
  ok('et un bond de deux cases', sp.some(x => x.startsWith('leap')));
  ok('le bond ignore le relief', R.legalMoves(s, ex).some(m => m.special === 'leap' && m.to === R.sq(3, 5)));
  ok('la diagonale ignore le relief', R.legalMoves(s, ex).some(m => m.special === 'diagonal' && m.to === R.sq(4, 4)));
  ok('les coups speciaux ne coutent pas de mouvement normal',
    R.legalMoves(s, ex).filter(m => m.special).every(m => m.cost === 0));
  const s2 = vide(0);
  const v = pose(s2, 'vanguard', 0, 5, 5);
  ok('seul l Explorer les a', R.explorerSpecials(s2, v).length === 0);
}

// ---- le combat -------------------------------------------------------------------------------
{
  // A force egale, l'attaquant l'emporte.
  const s = vide(0);
  const a = pose(s, 'sentinel', 0, 5, 5);
  pose(s, 'sentinel', 1, 5, 6);
  ok('a force egale l attaquant gagne', !!coup(s, a, 5, 6) && coup(s, a, 5, 6).kind === 'attack');

  // Une attaque perdante n'est pas proposee du tout.
  const s2 = vide(0);
  const ex = pose(s2, 'explorer', 0, 5, 5);
  pose(s2, 'sentinel', 1, 5, 6);
  ok('une attaque perdante est illegale', !coup(s2, ex, 5, 6));

  // Le bonus de hauteur se juge depuis la case de DEPART DU TOUR, pas depuis la case d'ou on
  // frappe. C'est l'erreur de la transcription. L'Explorer part d'une colline, redescend a
  // plat, puis attaque: il garde son +1 parce que son TOUR a commence en haut.
  const s3 = vide(0);
  s3.h[R.sq(5, 5)] = 2;
  const e3 = pose(s3, 'explorer', 0, 5, 5);
  pose(s3, 'vanguard', 1, 5, 8);
  const att = R.attackStrength(s3, e3, R.sq(5, 8), 4);
  ok('le bonus de hauteur vient de la case de depart du tour', att === 2, 'force ' + att);
  ok('et il rend l attaque possible', !!coup(s3, e3, 5, 8));

  // Depuis le plat vers la meme cible, l'Explorer ne peut rien.
  const s4 = vide(0);
  const e4 = pose(s4, 'explorer', 0, 5, 5);
  pose(s4, 'vanguard', 1, 5, 8);
  ok('sans la hauteur, la meme attaque est refusee', !coup(s4, e4, 5, 8));

  // Attaquer vers le haut coute un point.
  const s5 = vide(0);
  s5.h[R.sq(5, 6)] = 2;
  const v5 = pose(s5, 'vanguard', 0, 5, 5);
  pose(s5, 'explorer', 1, 5, 6);
  ok('attaquer vers le haut coute 1', R.attackStrength(s5, v5, R.sq(5, 6), 3) === 1);

  // En attaque, les allies colles a la CIBLE ajoutent toute leur force.
  const s6 = vide(0);
  const e6 = pose(s6, 'explorer', 0, 5, 5);
  pose(s6, 'vanguard', 0, 4, 6);
  pose(s6, 'sentinel', 1, 5, 6);
  ok('en attaque, un allie ajoute toute sa force', R.attackStrength(s6, e6, R.sq(5, 6), 1) === 3);
  ok('ce qui suffit a abattre le Sentinel', !!coup(s6, e6, 5, 6));

  // En defense, chaque ami n'ajoute qu'un point.
  const s7 = vide(0);
  pose(s7, 'sentinel', 1, 5, 6);
  pose(s7, 'explorer', 1, 4, 6);
  ok('en defense, un ami n ajoute que 1', R.defenceStrength(s7, R.sq(5, 6)) === 4);

  // La fureur du Vanguard: exactement quatre points, par le plus court chemin.
  const s8 = vide(0);
  const v8 = pose(s8, 'vanguard', 0, 5, 1);
  pose(s8, 'explorer', 1, 5, 5);
  ok('le Vanguard gagne +1 a bout de course', R.attackStrength(s8, v8, R.sq(5, 5), 4) === 3);
  ok('mais pas a portee plus courte', R.attackStrength(s8, v8, R.sq(5, 5), 3) === 2);
}

// ---- traverser et compter --------------------------------------------------------------------
{
  const s = vide(0);
  const ex = pose(s, 'explorer', 0, 8, 5);
  pose(s, 'vanguard', 1, 1, 5);                       // il faut un adversaire, sinon plus personne ne joue
  s.turn = 0;
  // Le moteur propose une sortie par CHAQUE colonne d'arrivee; la moins chere est droit devant.
  const sorties = R.legalMoves(s, ex).filter(m => m.kind === 'exit');
  const sortie = sorties.reduce((a, b) => (b.cost < a.cost ? b : a));
  ok('on peut sortir par la rangee d arrivee', sorties.length > 0);
  ok('la sortie la moins chere est droit devant', sortie.to === R.sq(9, 5), String(R.colOf(sortie.to)));
  ok('sortir demande un point de mouvement de plus', sortie.cost === 1 + R.EXIT_COST, String(sortie.cost));
  sortie.piece = ex; R.applyMove(s, sortie);
  ok('la piece sortie marque sa force', s.score[0] === 1, String(s.score[0]));
  ok('et quitte le plateau', s.pieces[ex].done && s.pieces[ex].sq === -1);
  ok('une seule piece sortie ne termine pas la partie', s.winner === null, String(s.winner));

  // Un Sentinel qui traverse le premier gagne sur le champ.
  const s2 = vide(0);
  const sen = pose(s2, 'sentinel', 1, 1, 5);
  pose(s2, 'explorer', 0, 8, 5);
  s2.turn = 1;
  const m2 = R.legalMoves(s2, sen).find(m => m.kind === 'exit');
  m2.piece = sen; R.applyMove(s2, m2);
  ok('le Sentinel qui traverse le premier gagne aussitot', s2.winner === 1 && s2.reason === 'sentinel',
    s2.winner + '/' + s2.reason);

  // La deuxieme traversee arrete tout, et l'egalite est une nulle.
  const s3 = vide(0);
  const a3 = pose(s3, 'vanguard', 0, 8, 4);
  const b3 = pose(s3, 'vanguard', 1, 1, 4);
  s3.turn = 0;
  let m = R.legalMoves(s3, a3).find(x => x.kind === 'exit'); m.piece = a3; R.applyMove(s3, m);
  ok('apres la premiere, la partie continue', s3.winner === null);
  m = R.legalMoves(s3, b3).find(x => x.kind === 'exit'); m.piece = b3; R.applyMove(s3, m);
  ok('la deuxieme traversee termine la partie', s3.reason === 'crossed');
  ok('a score egal, c est nulle', s3.winner === 'draw', String(s3.winner));

  // Scores differents: le plus haut gagne.
  const s4 = vide(0);
  const a4 = pose(s4, 'sentinel', 0, 8, 4);
  const b4 = pose(s4, 'explorer', 1, 1, 4);
  s4.turn = 1;                                        // l'Explorer sort d'abord: pas de Sentinel premier
  m = R.legalMoves(s4, b4).find(x => x.kind === 'exit'); m.piece = b4; R.applyMove(s4, m);
  m = R.legalMoves(s4, a4).find(x => x.kind === 'exit'); m.piece = a4; R.applyMove(s4, m);
  ok('le plus haut score gagne', s4.winner === 0 && s4.score[0] === 3 && s4.score[1] === 1,
    s4.score.join('-') + ' gagnant ' + s4.winner);
}

// ---- une partie entiere ------------------------------------------------------------------------
{
  let finies = 0, raisons = {};
  for (let seed = 1; seed <= 30; seed++) {
    const s = R.createState({ seed, moveLimit: 300 });
    let garde = 0;
    while (s.winner === null && garde++ < 2000) {
      const ms = R.allMoves(s);
      if (!ms.length) break;
      const mv = ms[(Math.random() * ms.length) | 0];
      R.applyMove(s, mv);
    }
    if (s.winner !== null) { finies++; raisons[s.reason] = (raisons[s.reason] || 0) + 1; }
  }
  ok('30 parties aleatoires vont toutes au bout', finies === 30, finies + '/30 ' + JSON.stringify(raisons));
}

console.log('\n' + (fail ? 'ECHECS: ' + fail : 'tout passe') + '  (' + pass + ' verifications)');
process.exit(fail ? 1 : 0);
