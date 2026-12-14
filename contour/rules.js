// contour/rules.js — le modele pur de Contour. Aucun DOM, aucun rendu.
//
// Contour est une implementation personnelle d'un jeu de course sur relief: un plateau 10x10
// ou chaque case a une hauteur, et ou la distance se compte en effort plutot qu'en cases.
// Les mecaniques viennent du releve de regles range dans assets/, recoupe avec le texte officiel
// du jeu dont il s'inspire. Rien de ce fichier n'est repris d'ailleurs: le code et les mots sont
// les notres, seules les mecaniques -- qui ne s'approprient pas -- sont communes.
//
// Trois points ou la transcription video se trompait, et qui changent le jeu:
//
//   * "attaquer vers le bas" se juge depuis la case ou la piece a COMMENCE SON TOUR, pas
//     depuis la case d'ou elle frappe. La FAQ officielle insiste la-dessus.
//   * une attaque perdante n'est pas une attaque ratee: elle est ILLEGALE, on ne peut pas
//     la jouer du tout.
//   * a egalite de points, la partie est NULLE.
//
// Trois valeurs n'ont pas pu etre verifiees dans les fichiers du site; elles sont isolees ici
// sous ASSUMPTIONS, chacune en une constante, pour qu'une correction soit un seul nombre.

(function (root) {
  'use strict';

  const N = 10;                      // 10x10, officiel
  const MAX_STEP = 2;                // deux cases voisines ne different jamais de plus de 2
  const MOVE_FLAT = 1;               // un pas a plat coute 1
  const EMPTY = -1;

  // La monnaie unique du jeu: deplacement + force = 6, toujours. Le deplacement est le nombre
  // de cotes de la base, la force le nombre de pointes du sommet.
  const TYPES = {
    explorer: { move: 5, str: 1 },
    vanguard: { move: 4, str: 2 },
    sentinel: { move: 3, str: 3 },
  };

  // ---- ASSUMPTIONS: non trouvees dans les fichiers officiels -------------------------------
  // 1. L'amplitude du relief. Le texte officiel ne la donne pas, mais le remake MIT cite dans
  //    assets/traversal-rules.md tire ses points de controle dans 0..3,4 puis arrondit: ses
  //    hauteurs vont donc de 0 a 3. C'est le seul chiffre concret qui existe, on le suit.
  const H_MIN = 0, H_MAX = 3;
  // 2. Le cout pour sortir du plateau depuis la derniere rangee. La video dit qu'il faut un point
  //    de mouvement en reserve; c'est la lecture naturelle (sortir est un pas de plus) mais elle
  //    n'est pas dans le texte officiel.
  const EXIT_COST = 1;
  // 3. L'Explorer peut-il sauter PAR-DESSUS une case occupee ? Le texte officiel ne dit rien
  //    ("ignoring height cost"), mais le seul element dont on dispose -- le remake libre cite
  //    dans assets/traversal-rules.md -- le bloque. On suit ce seul indice.
  const LEAP_OVER_PIECES = false;
  // ------------------------------------------------------------------------------------------

  // La limite de coups est un REGLAGE de partie sur le site officiel: son libelle porte un
  // {{count}}, donc le site affiche la limite de la partie en cours. 200 coups simples est la
  // valeur lue sur la capture et celle du remake; ce n'est qu'un defaut.
  const MOVE_LIMIT = 200;

  const sq = (r, c) => r * N + c;
  const rowOf = s => (s / N) | 0;
  const colOf = s => s - ((s / N) | 0) * N;
  const inside = (r, c) => r >= 0 && r < N && c >= 0 && c < N;
  const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

  // Le cout d'ENTRER dans une case: a plat 1, sinon l'ecart de hauteur + 1. Monter et descendre
  // coutent pareil -- une falaise reste une falaise dans les deux sens.
  function stepCost(h, from, to) {
    const d = Math.abs(h[to] - h[from]);
    return d === 0 ? MOVE_FLAT : d + MOVE_FLAT;
  }

  // ---- le plateau --------------------------------------------------------------------------

  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // On tire un relief puis on le REPARE jusqu'a ce que la regle des 2 tienne partout, plutot que
  // de rejeter et recommencer: reparer converge, rejeter ne converge pas des que le plateau
  // grandit. On rabat chaque voisin trop ecarte vers la case courante, et on recommence tant
  // qu'il reste une infraction.
  function legalise(h) {
    for (let pass = 0; pass < 200; pass++) {
      let changed = false;
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const a = sq(r, c);
          for (const [dr, dc] of ORTHO) {
            const nr = r + dr, nc = c + dc;
            if (!inside(nr, nc)) continue;
            const b = sq(nr, nc), d = h[b] - h[a];
            if (d > MAX_STEP) { h[b] = h[a] + MAX_STEP; changed = true; }
            else if (d < -MAX_STEP) { h[b] = h[a] - MAX_STEP; changed = true; }
          }
        }
      }
      if (!changed) break;
    }
    for (let i = 0; i < h.length; i++) h[i] = Math.max(H_MIN, Math.min(H_MAX, h[i]));
    return h;
  }

  // Quelques styles de terrain, comme le jeu officiel en propose. Le relief exact est toujours
  // inedit: c'est tout l'interet du jeu, il n'y a pas d'ouverture a apprendre.
  const TERRAINS = ['random', 'flat', 'peaks', 'valley', 'ridges', 'plateaus', 'basin'];

  function makeBoard(seed, terrain) {
    const rnd = mulberry(seed >>> 0);
    const h = new Int8Array(N * N);
    const mode = TERRAINS.indexOf(terrain) >= 0 ? terrain : 'random';
    const mid = (H_MIN + H_MAX) / 2;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        let v;
        switch (mode) {
          case 'flat': v = H_MIN; break;
          case 'peaks': v = rnd() < 0.18 ? H_MAX : (rnd() < 0.3 ? mid : H_MIN); break;
          case 'valley': v = Math.abs(c - (N - 1) / 2) / ((N - 1) / 2) * H_MAX; break;
          case 'ridges': v = (r % 3 === 0 ? H_MAX : H_MIN) * (0.5 + rnd() * 0.5); break;
          case 'plateaus': v = Math.round(rnd() * 2) * (H_MAX / 2); break;
          case 'basin': v = H_MAX - Math.hypot(r - (N - 1) / 2, c - (N - 1) / 2) / 6 * H_MAX; break;
          default: v = rnd() * (H_MAX + 1);
        }
        h[sq(r, c)] = Math.max(H_MIN, Math.min(H_MAX, Math.round(v)));
      }
    }
    // Les deux rangees de depart restent plates: sinon la mise en place elle-meme donne un
    // avantage a celui dont la rangee est haute, avant qu'un seul coup ne soit joue.
    for (let c = 0; c < N; c++) { h[sq(0, c)] = H_MIN; h[sq(N - 1, c)] = H_MIN; }
    return legalise(h);
  }

  // ---- la mise en place --------------------------------------------------------------------

  // L'ordre vient du schema officiel releve dans assets/traversal-rules.md: Sentinel, Vanguard,
  // Explorer, Explorer, Vanguard, Sentinel sur les colonnes 2..7. Les lentes aux ailes, les
  // rapides au centre -- l'inverse de ce que j'avais suppose. L'ordre est un palindrome, donc
  // les deux camps lisent la meme chose de gauche a droite et se font face en miroir.
  const SETUP = ['sentinel', 'vanguard', 'explorer', 'explorer', 'vanguard', 'sentinel'];
  const SETUP_COL0 = 2;

  // Joueur 0 part de la rangee 0 et sort par la rangee 9; joueur 1 l'inverse.
  const homeRow = p => (p === 0 ? 0 : N - 1);
  const goalRow = p => (p === 0 ? N - 1 : 0);

  function createState(opts) {
    const o = opts || {};
    const seed = (o.seed === undefined ? (Math.random() * 1e9) | 0 : o.seed) >>> 0;
    const s = {
      n: N,
      seed,
      terrain: o.terrain || 'random',
      h: makeBoard(seed, o.terrain),
      at: new Int16Array(N * N).fill(EMPTY),   // index de piece, ou -1
      pieces: [],
      turn: 0,
      score: [0, 0],
      finished: 0,                              // combien de pieces ont traverse en tout
      winner: null,                             // null | 0 | 1 | 'draw'
      reason: null,
      moves: 0,
      moveLimit: o.moveLimit === undefined ? MOVE_LIMIT : o.moveLimit,
      history: [],
    };
    for (let p = 0; p < 2; p++) {
      for (let i = 0; i < SETUP.length; i++) {
        const square = sq(homeRow(p), SETUP_COL0 + i);
        s.pieces.push({ type: SETUP[i], owner: p, sq: square, alive: true, done: false });
        s.at[square] = s.pieces.length - 1;
      }
    }
    return s;
  }

  const pieceAt = (s, square) => (s.at[square] === EMPTY ? null : s.pieces[s.at[square]]);
  const moveOf = pc => TYPES[pc.type].move;
  const strOf = pc => TYPES[pc.type].str;

  // ---- les deplacements --------------------------------------------------------------------

  // Dijkstra sur le budget de mouvement. Trois regles officielles sont portees ici:
  //   * on ne traverse aucune piece, amie ou ennemie -- une case occupee n'est jamais un relais;
  //   * une case ennemie reste une DESTINATION (c'est l'attaque), jamais un passage;
  //   * on ne revient pas sur sa case de depart pendant le tour. On l'interdit completement,
  //     y compris en passage: "revenir dessus" se lit comme y remettre le pied.
  function costMap(s, idx) {
    const pc = s.pieces[idx];
    const budget = moveOf(pc), start = pc.sq, h = s.h;
    const dist = new Int16Array(N * N).fill(32767);
    const seen = new Uint8Array(N * N);
    dist[start] = 0;
    // file a seaux: les couts sont de petits entiers, donc pas besoin d'un tas.
    const buckets = [];
    const push = (v, d) => { (buckets[d] || (buckets[d] = [])).push(v); };
    push(start, 0);
    for (let d = 0; d <= budget; d++) {
      const b = buckets[d];
      if (!b) continue;
      for (let k = 0; k < b.length; k++) {
        const cur = b[k];
        if (seen[cur] || dist[cur] !== d) continue;
        seen[cur] = 1;
        const r = rowOf(cur), c = colOf(cur);
        for (const [dr, dc] of ORTHO) {
          const nr = r + dr, nc = c + dc;
          if (!inside(nr, nc)) continue;
          const nx = sq(nr, nc);
          if (nx === start) continue;                       // jamais de retour a la case depart
          const nd = d + stepCost(h, cur, nx);
          if (nd > budget || nd >= dist[nx]) continue;
          const occ = pieceAt(s, nx);
          // Une case occupee par un allie est fermee; par un ennemi elle est atteignable mais
          // ne sert pas de relais, donc on l'enregistre sans jamais la developper.
          if (occ && occ.owner === pc.owner) continue;
          dist[nx] = nd;
          if (!occ) push(nx, nd);
        }
      }
    }
    return dist;
  }

  // Les deux coups speciaux de l'Explorer. Officiellement ils partent de sa case de depart et ne
  // se combinent PAS avec un deplacement normal: ce sont des coups entiers a eux seuls.
  function explorerSpecials(s, idx) {
    const pc = s.pieces[idx];
    if (pc.type !== 'explorer') return [];
    const out = [], r = rowOf(pc.sq), c = colOf(pc.sq);
    for (const [dr, dc] of DIAG) {                          // un pas en diagonale, relief ignore
      const nr = r + dr, nc = c + dc;
      if (!inside(nr, nc)) continue;
      const nx = sq(nr, nc), occ = pieceAt(s, nx);
      if (occ && occ.owner === pc.owner) continue;
      out.push({ to: nx, special: 'diagonal', cost: 0 });
    }
    for (const [dr, dc] of ORTHO) {                         // un bond de 2 cases, relief ignore
      const mr = r + dr, mc = c + dc, nr = r + dr * 2, nc = c + dc * 2;
      if (!inside(nr, nc)) continue;
      if (!LEAP_OVER_PIECES && pieceAt(s, sq(mr, mc))) continue;
      const nx = sq(nr, nc), occ = pieceAt(s, nx);
      if (occ && occ.owner === pc.owner) continue;
      out.push({ to: nx, special: 'leap', cost: 0 });
    }
    return out;
  }

  // ---- le combat -----------------------------------------------------------------------------

  const adjacent = square => {
    const r = rowOf(square), c = colOf(square), out = [];
    for (const [dr, dc] of ORTHO) if (inside(r + dr, c + dc)) out.push(sq(r + dr, c + dc));
    return out;
  };

  // En defense, chaque ami colle au defenseur n'ajoute QU'UN point. La defense colmate.
  function defenceStrength(s, targetSq) {
    const def = pieceAt(s, targetSq);
    if (!def) return 0;
    let v = strOf(def);
    for (const a of adjacent(targetSq)) {
      const p = pieceAt(s, a);
      if (p && p.owner === def.owner) v += 1;
    }
    return v;
  }

  // En attaque, chaque ami colle a la CIBLE ajoute toute sa force. L'attaque compose.
  // `fromSq` est la case ou l'attaquant a commence son tour: c'est elle, et pas la case d'ou il
  // frappe, qui decide du bonus de hauteur. C'est le point que la transcription rate.
  function attackStrength(s, idx, targetSq, pathCost) {
    const pc = s.pieces[idx];
    let v = strOf(pc);
    const hs = s.h[pc.sq], ht = s.h[targetSq];
    if (hs > ht) v += 1;
    else if (hs < ht) v -= 1;
    for (const a of adjacent(targetSq)) {
      const p = pieceAt(s, a);
      if (p && p.owner === pc.owner && p !== pc) v += strOf(p);
    }
    // La fureur du Vanguard: il doit DEVOIR depenser ses quatre points, par le plus court chemin.
    if (pc.type === 'vanguard' && pathCost === moveOf(pc)) v += 1;
    return v;
  }

  // ---- les coups legaux ------------------------------------------------------------------------

  // Un coup: { from, to, kind: 'move'|'attack'|'exit', cost, special? }
  function legalMoves(s, idx) {
    if (s.winner !== null) return [];
    const pc = s.pieces[idx];
    if (!pc || !pc.alive || pc.done || pc.owner !== s.turn) return [];
    const out = [], dist = costMap(s, idx), budget = moveOf(pc);

    for (let t = 0; t < N * N; t++) {
      const d = dist[t];
      if (d === 32767 || t === pc.sq) continue;
      const occ = pieceAt(s, t);
      if (!occ) { out.push({ from: pc.sq, to: t, kind: 'move', cost: d }); continue; }
      if (occ.owner === pc.owner) continue;
      // Une attaque perdante est INTERDITE, pas perdue: on ne la propose pas.
      if (attackStrength(s, idx, t, d) >= defenceStrength(s, t)) {
        out.push({ from: pc.sq, to: t, kind: 'attack', cost: d });
      }
    }

    for (const sp of explorerSpecials(s, idx)) {
      const occ = pieceAt(s, sp.to);
      if (!occ) out.push({ from: pc.sq, to: sp.to, kind: 'move', cost: 0, special: sp.special });
      else if (attackStrength(s, idx, sp.to, 0) >= defenceStrength(s, sp.to)) {
        out.push({ from: pc.sq, to: sp.to, kind: 'attack', cost: 0, special: sp.special });
      }
    }

    // Sortir: atteindre la rangee d'arrivee et avoir encore de quoi faire un pas de plus.
    const gr = goalRow(pc.owner);
    for (let c = 0; c < N; c++) {
      const t = sq(gr, c);
      const d = t === pc.sq ? 0 : dist[t];
      if (d === 32767) continue;
      if (pieceAt(s, t) && t !== pc.sq) continue;
      if (d + EXIT_COST <= budget) out.push({ from: pc.sq, to: t, kind: 'exit', cost: d + EXIT_COST });
    }
    return out;
  }

  function allMoves(s) {
    const out = [];
    for (let i = 0; i < s.pieces.length; i++) {
      const pc = s.pieces[i];
      if (pc.alive && !pc.done && pc.owner === s.turn) for (const m of legalMoves(s, i)) { m.piece = i; out.push(m); }
    }
    return out;
  }

  // ---- jouer un coup ---------------------------------------------------------------------------

  function applyMove(s, mv) {
    const idx = mv.piece, pc = s.pieces[idx];
    s.history.push({ piece: idx, from: pc.sq, to: mv.to, kind: mv.kind, special: mv.special || null });
    s.at[pc.sq] = EMPTY;

    if (mv.kind === 'attack') {
      const victim = pieceAt(s, mv.to);
      victim.alive = false; victim.sq = -1;            // definitivement retiree du jeu
      s.at[mv.to] = idx; pc.sq = mv.to;
    } else if (mv.kind === 'exit') {
      pc.done = true; pc.sq = -1;
      s.score[pc.owner] += strOf(pc);
      s.finished++;
      // Un Sentinel qui traverse LE PREMIER, de n'importe quel camp, termine la partie sur le champ.
      if (s.finished === 1 && pc.type === 'sentinel') {
        s.winner = pc.owner; s.reason = 'sentinel';
      } else if (s.finished >= 2) {
        s.winner = s.score[0] === s.score[1] ? 'draw' : (s.score[0] > s.score[1] ? 0 : 1);
        s.reason = 'crossed';
      }
    } else {
      s.at[mv.to] = idx; pc.sq = mv.to;
    }

    s.moves++;
    if (s.winner === null) {
      s.turn = 1 - s.turn;
      if (!allMoves(s).length) {                      // un camp sans coup passe la main
        s.turn = 1 - s.turn;
        if (!allMoves(s).length) { s.winner = 'draw'; s.reason = 'stuck'; }
      }
      if (s.winner === null && s.moves >= s.moveLimit) applyMoveLimit(s);
    }
    return s;
  }

  // A la limite de coups: le score d'abord; sinon celui dont la piece est la plus proche de
  // l'arrivee, comptee en rangees; sinon la piece la plus forte; sinon nulle.
  function applyMoveLimit(s) {
    s.reason = 'limit';
    if (s.score[0] !== s.score[1]) { s.winner = s.score[0] > s.score[1] ? 0 : 1; return; }
    if (s.score[0] > 0) { s.winner = 'draw'; return; }
    const best = [null, null];
    for (const pc of s.pieces) {
      if (!pc.alive || pc.done) continue;
      const left = Math.abs(goalRow(pc.owner) - rowOf(pc.sq));
      const cur = best[pc.owner];
      if (!cur || left < cur.left || (left === cur.left && strOf(pc) > cur.str)) {
        best[pc.owner] = { left, str: strOf(pc) };
      }
    }
    const a = best[0], b = best[1];
    if (!a && !b) s.winner = 'draw';
    else if (!a) s.winner = 1;
    else if (!b) s.winner = 0;
    else if (a.left !== b.left) s.winner = a.left < b.left ? 0 : 1;
    else if (a.str !== b.str) s.winner = a.str > b.str ? 0 : 1;
    else s.winner = 'draw';
  }

  function clone(s) {
    const c = Object.assign({}, s);
    c.h = s.h.slice(); c.at = s.at.slice();
    c.score = s.score.slice();
    c.pieces = s.pieces.map(p => Object.assign({}, p));
    c.history = s.history.slice();
    return c;
  }

  const api = {
    N, TYPES, TERRAINS, MAX_STEP, H_MIN, H_MAX, EXIT_COST, MOVE_LIMIT, SETUP,
    sq, rowOf, colOf, stepCost, makeBoard, legalise,
    createState, clone, pieceAt, moveOf, strOf, homeRow, goalRow,
    costMap, legalMoves, allMoves, applyMove,
    attackStrength, defenceStrength, adjacent, explorerSpecials,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CONTOUR = api;
})(typeof self !== 'undefined' ? self : this);
