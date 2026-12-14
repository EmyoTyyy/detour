// sttt/rules.js — Super Tic-Tac-Toe: the board, the one rule that makes it a game, and nothing else.
//
// Nine small boards in a 3x3 grid. Win a small board by the usual three in a row; win the game by
// owning three small boards in a row. The rule that turns noughts and crosses into something worth
// playing: THE CELL YOU PLAY SENDS YOUR OPPONENT TO THE MATCHING BOARD. Play the top-right cell of
// any board and they must answer in the top-right board. Every move is therefore two decisions at
// once — what it does here, and where it puts them next.
//
// Two details are easy to get wrong, and this file follows the Python original in assets/ exactly:
//
//   * A board that has already been WON is still playable while it has empty cells. Its owner is
//     settled and never changes, but moves still land there — and, more to the point, a cell in it
//     still sends the opponent somewhere. Several published versions close a won board instead;
//     this one does not, and that changes which moves exist.
//   * You are sent to a FULL board, not a won one, you may play anywhere. "Full" means no empty
//     cell at all, owner or no owner.
//
// No DOM, no timers: the UI and the bot both sit on top of this, and so does the test harness.
(function () {
  'use strict';

  // Cells and boards share one numbering, 0..8 reading left to right, top to bottom. That is what
  // makes the central rule a single assignment: the cell index you played IS the board index they
  // must answer in.
  const LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],      // rows
    [0, 3, 6], [1, 4, 7], [2, 5, 8],      // columns
    [0, 4, 8], [2, 4, 6],                 // diagonals
  ];
  const EMPTY = 0;
  const mark = p => p + 1;                 // player 0/1 -> 1/2 in the arrays
  const owner = m => m - 1;                // and back

  function createState() {
    return {
      cells: new Int8Array(81),            // [board * 9 + cell]: 0 empty, 1 first player, 2 second
      own: new Int8Array(9),               // 0 nobody, 1 or 2 the settled owner of that board
      full: new Uint8Array(9),             // no empty cell left — this is what frees the next move
      target: -1,                          // the board they must play in; -1 means anywhere
      turn: 0,
      winner: null,                        // null while playing, then 0, 1, or 'draw'
      history: [],                         // {b, c, p}, enough to replay the whole game
    };
  }

  const cellAt = (s, b, c) => s.cells[b * 9 + c];

  // Does this set of nine hold three in a row for `m`? Used for the small boards and, with the
  // owners read as cells, for the game itself — the two levels are the same shape.
  function lineWinner(read) {
    for (let i = 0; i < LINES.length; i++) {
      const L = LINES[i], v = read(L[0]);
      if (v !== EMPTY && read(L[1]) === v && read(L[2]) === v) return v;
    }
    return EMPTY;
  }

  function refresh(s, b) {
    const base = b * 9;
    // The owner is settled ONCE. A board that is already won keeps its first winner even though
    // play continues in it, so a later line by the other side changes nothing.
    if (s.own[b] === EMPTY) s.own[b] = lineWinner(i => s.cells[base + i]);
    let full = 1;
    for (let i = 0; i < 9; i++) if (s.cells[base + i] === EMPTY) { full = 0; break; }
    s.full[b] = full;
  }

  // Where the player to move may go. One board when they were sent somewhere with room left,
  // otherwise every board that still has a free cell.
  function openBoards(s) {
    if (s.target >= 0 && !s.full[s.target]) return [s.target];
    const out = [];
    for (let b = 0; b < 9; b++) if (!s.full[b]) out.push(b);
    return out;
  }

  function isLegal(s, b, c) {
    if (s.winner !== null) return false;
    if (b < 0 || b > 8 || c < 0 || c > 8) return false;
    if (s.cells[b * 9 + c] !== EMPTY) return false;
    if (s.target >= 0 && !s.full[s.target] && b !== s.target) return false;
    return true;
  }

  // Moves as single numbers b*9+c: the bot sorts and hashes a lot of them, and a pair of objects
  // per move at every node is the kind of allocation that decides how deep it gets.
  function legalMoves(s) {
    const out = [];
    if (s.winner !== null) return out;
    const boards = openBoards(s);
    for (let i = 0; i < boards.length; i++) {
      const b = boards[i], base = b * 9;
      for (let c = 0; c < 9; c++) if (s.cells[base + c] === EMPTY) out.push(base + c);
    }
    return out;
  }

  function applyMove(s, b, c) {
    if (!isLegal(s, b, c)) return false;
    const p = s.turn;
    s.cells[b * 9 + c] = mark(p);
    s.history.push({ b: b, c: c, p: p });
    refresh(s, b);
    const w = lineWinner(i => s.own[i]);
    if (w !== EMPTY) s.winner = owner(w);
    else {
      let any = false;
      for (let i = 0; i < 9; i++) if (!s.full[i]) { any = true; break; }
      if (!any) s.winner = 'draw';          // every board full and no line: nobody wins
    }
    // The cell played names the next board. Being sent to a full one frees you completely —
    // note it is FULL that frees you, not won, which is why a won board still traps you.
    s.target = s.full[c] ? -1 : c;
    s.turn = 1 - p;
    return true;
  }

  function clone(s) {
    const n = createState();
    n.cells.set(s.cells); n.own.set(s.own); n.full.set(s.full);
    n.target = s.target; n.turn = s.turn; n.winner = s.winner;
    n.history = s.history.slice();
    return n;
  }

  // Replaying from the move list is the only way a position is ever rebuilt — over the wire, out
  // of storage, or stepping back through a finished game. One path, so there is one thing to be
  // right, and an illegal move in a saved game shows up here rather than quietly changing it.
  function fromMoves(moves) {
    const s = createState();
    for (let i = 0; i < (moves || []).length; i++) {
      const m = moves[i];
      if (!applyMove(s, m.b, m.c)) return null;
    }
    return s;
  }
  const toMoves = s => s.history.map(m => ({ b: m.b, c: m.c }));

  function undo(s) {
    if (!s.history.length) return s;
    const moves = s.history.slice(0, -1).map(m => ({ b: m.b, c: m.c }));
    return fromMoves(moves);
  }

  // "e5" style naming, board then cell, both 1..9 reading like a phone keypad in reverse — it is
  // only ever shown to a person, so it reads row/column rather than an index.
  const rc = i => [(i / 3) | 0, i % 3];
  function nameMove(b, c) {
    const [br, bc] = rc(b), [sr, sc] = rc(c);
    return String.fromCharCode(65 + bc) + (br + 1) + String.fromCharCode(97 + sc) + (sr + 1);
  }

  const api = { LINES, createState, legalMoves, openBoards, isLegal, applyMove, clone, fromMoves, toMoves, undo, cellAt, nameMove, lineWinner };
  if (typeof window !== 'undefined') window.STTT = api;
  else if (typeof self !== 'undefined') self.STTT = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
