// sttt/ai.js — the three opponents, ported from the Python in assets/ and kept faithful to it.
//
//   Easy    a legal move at random.
//   Medium  four rules in order: take a small board, stop them taking one, send them to a full
//           board (which frees them — see the note below), otherwise anything that does not hand
//           them a small board on the spot.
//   Hard    alpha-beta with iterative deepening, a transposition table, killer moves, a history
//           table and an aspiration window — the same search the original calls "tryhard".
//
// Fidelity over improvement, deliberately. This is the opponent the game already had, and the
// place to find out it was worth changing is a measurement, not a hunch while porting. Two things
// in particular were copied rather than corrected, and both are marked below: Medium PREFERS to
// send the opponent to a full board, which in this game sets them free to play anywhere, and the
// Hard evaluation's last term has the sign one would not expect. They are the original's.
(function () {
  'use strict';
  const R = (typeof window !== 'undefined' ? window.STTT : null) || (typeof self !== 'undefined' ? self.STTT : null) || require('./rules.js');

  const INF = 1e9;
  const WON = INF / 2;                      // Python's INF//2, the score of a finished game
  const CENTRE = 4, CORNERS = [0, 2, 6, 8];

  // ---------- shared helpers ----------

  // The first cell that completes a line for `m` in board `b`, scanning 0..8, or -1. "First" is
  // part of the behaviour, not an implementation detail: Medium compares a candidate move against
  // this one cell, so a board with two winning cells only ever matches on the earlier of them.
  //
  // THE TEST IS "is there now a line", NOT "is there now a line of mine", and that is the
  // original's, reproduced on purpose. It matters because a won board stays playable here: once
  // any three-in-a-row exists in it, every empty cell answers yes, so the function returns cell 0
  // whatever `m` is. Medium then treats that as both a winning move and a blocking move, and the
  // Hard search hands it a +1000 ordering bonus it has not earned. Faithful to the Python, and
  // measured in tools/lab/stttbench.js — flagged rather than silently corrected.
  function winningCell(s, b, m) {
    const base = b * 9;
    for (let c = 0; c < 9; c++) {
      if (s.cells[base + c] !== 0) continue;
      s.cells[base + c] = m;
      const got = R.lineWinner(i => s.cells[base + i]) !== 0;
      s.cells[base + c] = 0;
      if (got) return c;
    }
    return -1;
  }

  // The same question asked properly: a cell that completes a line FOR `m`. Nothing in the ported
  // bot calls this; it is what the corrected variant uses, so the two can be played against each
  // other rather than argued about.
  function winningCellStrict(s, b, m) {
    if (s.own[b] !== 0) return -1;
    const base = b * 9;
    for (let c = 0; c < 9; c++) {
      if (s.cells[base + c] !== 0) continue;
      s.cells[base + c] = m;
      const got = R.lineWinner(i => s.cells[base + i]) === m;
      s.cells[base + c] = 0;
      if (got) return c;
    }
    return -1;
  }

  const pick = (list, rnd) => list[((rnd ? rnd() : Math.random()) * list.length) | 0];

  // ---------- Easy ----------
  function chooseEasy(s, rnd) {
    const moves = R.legalMoves(s);
    return moves.length ? pick(moves, rnd) : -1;
  }

  // ---------- Medium ----------
  function chooseMedium(s, rnd) {
    const moves = R.legalMoves(s);
    if (!moves.length) return -1;
    const me = s.turn + 1, opp = 2 - s.turn;

    // 1 and 2: take the small board, or deny it. Scanned in move order and returning the first
    // match, exactly as the original does.
    for (const mv of moves) if (winningCell(s, (mv / 9) | 0, me) === mv % 9) return mv;
    for (const mv of moves) if (winningCell(s, (mv / 9) | 0, opp) === mv % 9) return mv;

    // 3: moves that send them to a FULL board. Note this hands them a free choice of board —
    // the original prefers it anyway, and that is kept here on purpose.
    const sendsFull = moves.filter(mv => s.full[mv % 9]);
    if (sendsFull.length) return pick(sendsFull, rnd);

    // 4: anything that does not drop them into a board they can win immediately.
    const safe = moves.filter(mv => {
      const t = mv % 9;
      return s.full[t] || winningCell(s, t, opp) === -1;
    });
    return pick(safe.length ? safe : moves, rnd);
  }

  // Moyen, mais avec la question posee correctement. Meme code, un seul mot change: on demande
  // "cette case me donne-t-elle un alignement", et non "existe-t-il un alignement". De quoi
  // repondre par une mesure a la question de savoir si le defaut de l'original compte.
  function chooseMediumStrict(s, rnd) {
    const moves = R.legalMoves(s);
    if (!moves.length) return -1;
    const me = s.turn + 1, opp = 2 - s.turn;
    for (const mv of moves) if (winningCellStrict(s, (mv / 9) | 0, me) === mv % 9) return mv;
    for (const mv of moves) if (winningCellStrict(s, (mv / 9) | 0, opp) === mv % 9) return mv;
    const sendsFull = moves.filter(mv => s.full[mv % 9]);
    if (sendsFull.length) return pick(sendsFull, rnd);
    const safe = moves.filter(mv => {
      const t = mv % 9;
      return s.full[t] || winningCellStrict(s, t, opp) === -1;
    });
    return pick(safe.length ? safe : moves, rnd);
  }

  // ---------- Hard: evaluation ----------

  // A line of three small-board owners. Three is the game; two unopposed is most of the rest.
  function metaLine(s, L, me) {
    let a = 0, b = 0;
    for (let i = 0; i < 3; i++) { const v = s.own[L[i]]; if (v === 1) a++; else if (v === 2) b++; }
    const mine = me === 0 ? a : b, theirs = me === 0 ? b : a;
    if (mine === 3) return 20000;
    if (theirs === 3) return -20000;
    if (mine === 2 && theirs === 0) return 400;
    if (theirs === 2 && mine === 0) return -400;
    if (mine === 1 && theirs === 0) return 60;
    if (theirs === 1 && mine === 0) return -60;
    return 0;
  }

  function smallBoard(s, b, me) {
    const own = s.own[b], mk = me + 1, ok = 2 - me;
    if (own === mk) return 80;
    if (own === ok) return -80;
    const base = b * 9;
    let score = 0;
    for (let i = 0; i < R.LINES.length; i++) {
      const L = R.LINES[i];
      let m = 0, o = 0;
      for (let k = 0; k < 3; k++) { const v = s.cells[base + L[k]]; if (v === mk) m++; else if (v === ok) o++; }
      if (m > 0 && o === 0) score += m === 1 ? 2 : 6;
      else if (o > 0 && m === 0) score -= o === 1 ? 2 : 6;
    }
    if (s.cells[base + CENTRE] === mk) score += 2;
    if (s.cells[base + CENTRE] === ok) score -= 2;
    for (let i = 0; i < 4; i++) {
      const v = s.cells[base + CORNERS[i]];
      if (v === mk) score += 1; else if (v === ok) score -= 1;
    }
    return score;
  }

  function evaluate(s, me) {
    if (s.winner === me) return WON;
    if (s.winner !== null && s.winner !== 'draw') return -WON;
    let score = 0;
    for (let i = 0; i < R.LINES.length; i++) score += metaLine(s, R.LINES[i], me);
    for (let b = 0; b < 9; b++) score += 2.5 * smallBoard(s, b, me);
    // The original's last term. Read plainly it rewards the side NOT to move for being sent to a
    // full board, which is the opposite of what being set free is worth; it is reproduced as
    // written because this is the opponent the game shipped with. Changing it is a measurement,
    // not a porting decision.
    if (s.target >= 0 && s.full[s.target]) score += (s.turn !== me) ? 10 : -10;
    return score;
  }

  // ---------- Hard: ordering, hashing, search ----------
  let Z = null;
  function zobrist() {
    if (Z) return Z;
    // A small deterministic generator, so a position hashes the same on every machine and in
    // every session — a table keyed by a hash that moves between runs is a table of noise.
    let x = 1337 >>> 0;
    const next = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x; };
    const arr = n => { const a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = next() | 0; return a; };
    Z = { cell: [arr(81), arr(81)], own: [arr(9), arr(9)], target: arr(10), turn: arr(2),
          cell2: [arr(81), arr(81)], own2: [arr(9), arr(9)], target2: arr(10), turn2: arr(2) };
    return Z;
  }
  // Two 32-bit halves rather than one: 81 cells and nine owners put enough into the table that a
  // single 32-bit key collides often enough to matter, and a wrong best move read out of a
  // collision is the kind of fault that only shows up as "it played something strange once".
  function hash(s) {
    const z = zobrist();
    let lo = 0, hi = 0;
    for (let i = 0; i < 81; i++) {
      const v = s.cells[i];
      if (v) { lo ^= z.cell[v - 1][i]; hi ^= z.cell2[v - 1][i]; }
    }
    for (let b = 0; b < 9; b++) {
      const v = s.own[b];
      if (v) { lo ^= z.own[v - 1][b]; hi ^= z.own2[v - 1][b]; }
    }
    const t = s.target < 0 ? 9 : s.target;
    lo ^= z.target[t]; hi ^= z.target2[t];
    lo ^= z.turn[s.turn]; hi ^= z.turn2[s.turn];
    return ((lo >>> 0) * 4294967296) + (hi >>> 0);
  }

  function ordered(s, me, killers, hist, ply) {
    const moves = R.legalMoves(s);
    const mk = me + 1, ok = 2 - me;
    const kill = killers[ply];
    const scored = moves.map(mv => {
      const b = (mv / 9) | 0, c = mv % 9;
      let v = 0;
      if (kill && kill.has(mv)) v += 1200;
      v += hist[mv] || 0;
      if (winningCell(s, b, mk) === c) v += 1000;
      if (winningCell(s, b, ok) === c) v += 800;
      if (b === CENTRE) v += 40; else if (b === 0 || b === 2 || b === 6 || b === 8) v += 20;
      if (c === CENTRE) v += 30; else if (c === 0 || c === 2 || c === 6 || c === 8) v += 15;
      if (s.full[c]) v += 60;
      return { mv, v };
    });
    // A stable sort, so moves that score the same keep the order the board generated them in.
    // That is what makes the same position give the same move twice.
    scored.sort((a, b) => b.v - a.v);
    return scored.map(x => x.mv);
  }

  const EXACT = 0, LOWER = 1, UPPER = 2;
  function Timeout() {}

  function alphabeta(s, depth, alpha, beta, maximizing, me, deadline, tt, killers, hist, ply, ctl) {
    if (++ctl.n % 512 === 0 && Date.now() >= deadline) throw new Timeout();
    if (s.winner !== null || depth === 0) return { v: evaluate(s, me), mv: -1 };

    const key = hash(s) + ':' + depth;
    const hit = tt.get(key);
    if (hit) {
      if (hit.t === EXACT) return { v: hit.v, mv: hit.mv };
      if (hit.t === LOWER) alpha = Math.max(alpha, hit.v);
      else beta = Math.min(beta, hit.v);
      if (alpha >= beta) return { v: hit.v, mv: hit.mv };
    }

    const moves = ordered(s, me, killers, hist, ply);
    if (!moves.length) return { v: evaluate(s, me), mv: -1 };

    const a0 = alpha, b0 = beta;
    let best = -1, value;
    if (maximizing) {
      value = -INF;
      for (const mv of moves) {
        const n = R.clone(s);
        R.applyMove(n, (mv / 9) | 0, mv % 9);
        const r = alphabeta(n, depth - 1, alpha, beta, false, me, deadline, tt, killers, hist, ply + 1, ctl);
        if (r.v > value) { value = r.v; best = mv; }
        alpha = Math.max(alpha, value);
        if (alpha >= beta) { (killers[ply] || (killers[ply] = new Set())).add(mv); hist[mv] = (hist[mv] || 0) + depth * depth; break; }
      }
    } else {
      value = INF;
      for (const mv of moves) {
        const n = R.clone(s);
        R.applyMove(n, (mv / 9) | 0, mv % 9);
        const r = alphabeta(n, depth - 1, alpha, beta, true, me, deadline, tt, killers, hist, ply + 1, ctl);
        if (r.v < value) { value = r.v; best = mv; }
        beta = Math.min(beta, value);
        if (alpha >= beta) { (killers[ply] || (killers[ply] = new Set())).add(mv); hist[mv] = (hist[mv] || 0) + depth * depth; break; }
      }
    }
    tt.set(key, { t: value <= a0 ? UPPER : value >= b0 ? LOWER : EXACT, v: value, mv: best });
    return { v: value, mv: best };
  }

  function chooseHard(s, opts) {
    const o = opts || {};
    const me = s.turn;
    const budget = o.timeMs == null ? 1500 : o.timeMs;
    const maxDepth = o.maxDepth == null ? 40 : o.maxDepth;
    const deadline = Date.now() + budget;
    const tt = new Map(), killers = [], hist = {}, ctl = { n: 0 };
    let best = -1, guess = 0, depth = o.minDepth == null ? 2 : o.minDepth, reached = 0;
    const window = 200;
    while (depth <= maxDepth) {
      try {
        let alpha = guess - window, beta = guess + window, r;
        // Re-search wider when the result falls outside the window, as the original does.
        for (;;) {
          r = alphabeta(s, depth, alpha, beta, s.turn === me, me, deadline, tt, killers, hist, 0, ctl);
          if (r.v <= alpha) alpha -= window * 2;
          else if (r.v >= beta) beta += window * 2;
          else break;
        }
        if (r.mv >= 0) { best = r.mv; guess = r.v; reached = depth; }
        depth++;
      } catch (e) { if (e instanceof Timeout) break; throw e; }
      if (Date.now() >= deadline) break;
    }
    if (best < 0) { const m = R.legalMoves(s); best = m.length ? pick(m, o.rnd) : -1; }
    return { move: best, depth: reached, nodes: ctl.n, score: guess };
  }

  // The same search, one deepening step per call, so the page can breathe between them.
  //
  // A single alpha-beta call cannot be interrupted — it only returns when it returns — so the
  // place to hand the browser back is BETWEEN depths. That is nearly free: the transposition
  // table survives from one step to the next, so re-reaching depth 5 on the way to 6 is a table
  // read, not a search. Worst case the page is held for the length of the last depth alone
  // rather than the whole budget.
  function createHardSearch(s, opts) {
    const o = opts || {};
    const me = s.turn;
    const deadline = Date.now() + (o.timeMs == null ? 1500 : o.timeMs);
    const maxDepth = o.maxDepth == null ? 40 : o.maxDepth;
    const tt = new Map(), killers = [], hist = {}, ctl = { n: 0 };
    let best = -1, guess = 0, depth = o.minDepth == null ? 2 : o.minDepth, reached = 0, done = false;
    const window = 200;
    return {
      get best() { return best; },
      get depth() { return reached; },
      get nodes() { return ctl.n; },
      get done() { return done; },
      // true while there is more to do.
      step() {
        if (done) return false;
        if (depth > maxDepth || Date.now() >= deadline) { done = true; return false; }
        try {
          let alpha = guess - window, beta = guess + window, r;
          for (;;) {
            r = alphabeta(s, depth, alpha, beta, s.turn === me, me, deadline, tt, killers, hist, 0, ctl);
            if (r.v <= alpha) alpha -= window * 2;
            else if (r.v >= beta) beta += window * 2;
            else break;
          }
          if (r.mv >= 0) { best = r.mv; guess = r.v; reached = depth; }
          depth++;
        } catch (e) {
          if (!(e instanceof Timeout)) throw e;
          done = true; return false;
        }
        // A proven finish: nothing deeper can change it, so stop rather than burn the budget.
        if (Math.abs(guess) >= WON) { done = true; return false; }
        if (Date.now() >= deadline) { done = true; return false; }
        return true;
      },
      finish() {
        if (best < 0) { const m = R.legalMoves(s); best = m.length ? pick(m, o.rnd) : -1; }
        return { move: best, depth: reached, nodes: ctl.n, score: guess };
      },
    };
  }

  // One door for the UI. `level` is 0, 1, 2 — easy, medium, hard.
  function chooseMove(s, level, opts) {
    if (s.winner !== null) return -1;
    const o = opts || {};
    if (level <= 0) return chooseEasy(s, o.rnd);
    if (level === 1) return chooseMedium(s, o.rnd);
    return chooseHard(s, o).move;
  }

  const api = { chooseMove, chooseEasy, chooseMedium, chooseMediumStrict, chooseHard, createHardSearch, evaluate, winningCell, winningCellStrict, ordered, LEVELS: ['Easy', 'Medium', 'Hard'] };
  if (typeof window !== 'undefined') window.STTTAI = api;
  else if (typeof self !== 'undefined') self.STTTAI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
