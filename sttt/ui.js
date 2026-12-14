// sttt/ui.js — Super Tic-Tac-Toe on the page: its menu, its board, its opponent, its room.
//
// A second game sharing one site. It keeps to its own files and its own screens, and borrows only
// what genuinely belongs to the page rather than to either game: which screen is showing, the
// message bar, the player's name, the sound (all four through window.Detour), and the connection
// (window.Net, which carries whatever object you hand it and has never known what a Quoridor move
// is). Nothing here reaches into the Quoridor code, and nothing there reaches in here.
//
// One deliberate departure from the Python original: there, both sides draw an X and are told
// apart by colour alone. Here it is X and O. Colour-blindness aside, two X's on one board is a
// thing you have to decode rather than read, and the game already asks enough of you.
(function () {
  'use strict';
  const R = window.STTT, AI = window.STTTAI;
  const $ = s => document.querySelector(s);
  const bridge = () => window.Detour || {};
  const show = id => (bridge().showScreen || (() => {}))(id);
  const toast = m => (bridge().toast || (() => {}))(m);
  const sfx = n => { try { (bridge().sfx || (() => {}))(n); } catch (e) { /* le son n'est jamais critique */ } };

  const LEVELS = [
    { key: 0, name: 'Easy', note: 'plays at random' },
    { key: 1, name: 'Medium', note: 'takes a board, and stops you taking one' },
    { key: 2, name: 'Hard', note: 'searches ahead — the original’s "tryhard"' },
  ];
  const HARD_MS = 1500;

  // Toute la partie en cours. `mode` vaut 'bot', 'local' ou 'net'; `seat` est le camp que nous
  // tenons (0 ou 1), et vaut -1 quand les deux sont a nous, comme en jeu a deux sur un ecran.
  let G = null;
  let search = null, searchTimer = null, botTimer = null;

  // ---------- la partie ----------

  function newGame(mode, opts) {
    stopThinking();
    const o = opts || {};
    G = {
      mode: mode,
      level: o.level == null ? 1 : o.level,
      seat: mode === 'local' ? -1 : (o.seat == null ? 0 : o.seat),
      names: o.names || null,
      net: o.net || null,
      s: R.createState(),
      last: -1,
      thinking: false,
      over: false,
    };
    render();
    show('sttt-game');
    maybeBot();
  }

  const myTurn = () => G && G.s.winner === null && (G.seat < 0 || G.s.turn === G.seat);
  const seatName = p => {
    if (G.names && G.names[p]) return G.names[p];
    if (G.mode === 'bot') return p === G.seat ? 'You' : LEVELS[G.level].name;
    if (G.mode === 'local') return p === 0 ? 'Player 1' : 'Player 2';
    return p === G.seat ? 'You' : 'Opponent';
  };

  function play(b, c, fromRemote) {
    if (!G || G.s.winner !== null) return false;
    if (!R.isLegal(G.s, b, c)) return false;
    const mine = G.s.turn === G.seat || G.seat < 0;
    if (!fromRemote && !mine) return false;
    R.applyMove(G.s, b, c);
    G.last = b * 9 + c;
    sfx(G.s.winner !== null ? 'win' : 'move');
    if (!fromRemote && G.mode === 'net' && G.net) {
      try { window.Net.send({ type: 'sttt-move', b: b, c: c }); } catch (e) { /* la coupure se voit ailleurs */ }
    }
    render();
    if (G.s.winner !== null) finish(); else maybeBot();
    return true;
  }

  function finish() {
    G.over = true;
    stopThinking();
    const w = G.s.winner;
    let line;
    if (w === 'draw') line = 'Drawn — every board full.';
    else if (G.seat < 0) line = seatName(w) + ' wins.';
    else line = w === G.seat ? 'You win.' : seatName(w) + ' wins.';
    setStatus(line);
    render();
  }

  // ---------- l'adversaire ----------

  function stopThinking() {
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
    if (botTimer) { clearTimeout(botTimer); botTimer = null; }
    search = null;
    if (G) G.thinking = false;
  }

  function maybeBot() {
    if (!G || G.mode !== 'bot' || G.s.winner !== null) return;
    if (G.s.turn === G.seat) return;
    G.thinking = true;
    render();
    if (G.level < 2) {
      // Facile et Moyen repondent instantanement, ce qui est desagreable: on attend comme le fait
      // l'original, pour qu'un coup ait l'air joue plutot qu'affiche.
      const wait = 350 + Math.random() * 500;
      botTimer = setTimeout(() => {
        botTimer = null;
        if (!G || G.s.winner !== null) return;
        const mv = AI.chooseMove(G.s, G.level);
        G.thinking = false;
        if (mv >= 0) play((mv / 9) | 0, mv % 9, true);
      }, wait);
      return;
    }
    // Difficile: un palier de profondeur par tour de boucle, en rendant la main entre deux, sinon
    // la page se fige le temps du budget entier et les clics se perdent.
    search = AI.createHardSearch(G.s, { timeMs: HARD_MS });
    const tick = () => {
      searchTimer = null;
      if (!search || !G || G.s.winner !== null) return;
      const more = search.step();
      setStatus(seatName(1 - G.seat) + ' is thinking… depth ' + search.depth);
      if (more) { searchTimer = setTimeout(tick, 0); return; }
      const r = search.finish();
      search = null; G.thinking = false;
      if (r.move >= 0) play((r.move / 9) | 0, r.move % 9, true);
    };
    searchTimer = setTimeout(tick, 60);
  }

  // ---------- le plateau ----------

  let built = false;
  function build() {
    const host = $('#sttt-board');
    if (!host || built) return;
    host.innerHTML = '';
    for (let b = 0; b < 9; b++) {
      const sq = document.createElement('div');
      sq.className = 'sttt-sq'; sq.dataset.b = String(b);
      for (let c = 0; c < 9; c++) {
        const cell = document.createElement('button');
        cell.className = 'sttt-cell';
        cell.type = 'button';
        cell.dataset.b = String(b); cell.dataset.c = String(c);
        cell.setAttribute('aria-label', R.nameMove(b, c));
        sq.appendChild(cell);
      }
      // Le rond qui recouvre un plateau gagne. Dessine une fois, montre ou cache ensuite:
      // r = 40 sur un cadran de 100, donc un diametre de 80% du petit plateau.
      const big = document.createElement('span');
      big.className = 'sttt-own';
      big.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">'
        + '<circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" stroke-width="3.6" /></svg>';
      sq.appendChild(big);
      host.appendChild(sq);
    }
    host.addEventListener('click', onClick);
    built = true;
  }

  function onClick(e) {
    const cell = e.target.closest('.sttt-cell');
    if (!cell || !G || G.s.winner !== null) return;
    const b = Number(cell.dataset.b), c = Number(cell.dataset.c);
    if (!myTurn()) return toast(G.mode === 'bot' ? 'Not your turn yet' : 'Waiting for your opponent');
    if (!R.isLegal(G.s, b, c)) {
      // Dire LAQUELLE des deux raisons, parce que les deux se corrigent differemment: une case
      // prise se voit, un plateau impose ne se devine pas.
      if (G.s.cells[b * 9 + c] !== 0) return toast('That square is taken');
      return toast('You must play in the highlighted board');
    }
    play(b, c, false);
  }

  // La marque ne dit pas QUI, elle dit A QUEL NIVEAU on est: une croix dans les petits morpions,
  // un rond pour le morpion du dessus. Les deux camps se lisent a la couleur, comme dans
  // l'original. C'est volontaire et c'est ce qui rend les deux echelles distinctes d'un coup
  // d'oeil -- neuf croix et un rond, et on sait tout de suite lequel des deux plateaux on lit.
  const CROIX = '✕';

  function render() {
    if (!G) return;
    build();
    const s = G.s;
    const open = s.winner === null ? R.openBoards(s) : [];
    const openSet = new Set(open);
    const free = open.length > 1;          // envoye sur un plateau plein: on joue ou l'on veut
    const host = $('#sttt-board');
    if (!host) return;
    host.classList.toggle('sttt-over', s.winner !== null);
    const squares = host.children;
    for (let b = 0; b < 9; b++) {
      const sq = squares[b];
      const own = s.own[b];
      sq.classList.toggle('own0', own === 1);
      sq.classList.toggle('own1', own === 2);
      sq.classList.toggle('sttt-open', openSet.has(b) && !free && myTurnish());
      sq.classList.toggle('sttt-anyopen', openSet.has(b) && free && myTurnish());
      sq.classList.toggle('sttt-shut', !openSet.has(b) && s.winner === null);
      sq.lastChild.classList.toggle('on', !!own);
      for (let c = 0; c < 9; c++) {
        const cell = sq.children[c], v = s.cells[b * 9 + c];
        cell.textContent = v ? CROIX : '';
        cell.classList.toggle('p0', v === 1);
        cell.classList.toggle('p1', v === 2);
        cell.classList.toggle('last', G.last === b * 9 + c);
        // PAS `disabled`. Un bouton desactive n'emet aucun evenement, donc appuyer dessus ne
        // donne rien et n'explique rien -- exactement le defaut corrige sur le bouton de tournoi.
        // Ici c'est pire: la raison du refus n'est pas devinable (case prise, ou mauvais plateau),
        // et c'est justement ce qu'un debutant a besoin qu'on lui dise. Les cases restent donc
        // cliquables et repondent; seule leur allure dit qu'elles ne sont pas offertes.
        const jouable = s.winner === null && openSet.has(b) && v === 0;
        cell.classList.toggle('shut', !jouable);
        cell.setAttribute('aria-disabled', jouable ? 'false' : 'true');
      }
    }
    paintHud();
  }
  // Les plateaux ouverts ne s'allument que quand c'est a nous: sinon le surlignage dit a
  // l'adversaire ou il doit jouer sur notre ecran, ce qui n'aide personne et clignote sans arret.
  const myTurnish = () => !G || G.seat < 0 || G.s.turn === G.seat;

  function paintHud() {
    const s = G.s;
    for (const p of [0, 1]) {
      const el = $('#sttt-p' + p);
      if (!el) continue;
      el.textContent = CROIX + '  ' + seatName(p);
      el.classList.toggle('on', s.winner === null && s.turn === p);
      el.classList.toggle('won', s.winner === p);
    }
    if (s.winner !== null) return;
    if (G.thinking) return;                 // la recherche ecrit sa propre ligne
    const open = R.openBoards(s);
    const ou = open.length > 1 ? 'any board' : 'highlighted board';
    // A deux sur un ecran les deux camps sont a nous, donc "your move" ne dit rien: ce qu'il faut
    // lire, c'est QUI doit jouer. Ailleurs c'est l'inverse, et "Crosses to play" quand on EST les
    // croix fait chercher un adversaire qui n'existe pas.
    if (G.seat < 0) setStatus(seatName(s.turn) + ' to play — ' + ou);
    else if (myTurn()) setStatus('Your move — ' + ou);
    else setStatus(seatName(s.turn) + ' to play');
    const u = $('#sttt-undo');
    if (u) u.disabled = G.mode === 'net' || !s.history.length;
  }
  function setStatus(t) { const e = $('#sttt-status'); if (e) e.textContent = t; }

  // ---------- la salle ----------

  function netEvent(ev) {
    switch (ev.type) {
      case 'open':
        if (G && G.net && G.net.host) {
          // L'hote decide des camps et l'annonce: sans cela chacun se croit premier.
          window.Net.send({ type: 'sttt-hello', seat: 1 - G.seat, name: (bridge().myName || (() => 'Player'))() });
          G.net.joined = true;
          setStatus('Opponent connected.');
          render();
        } else {
          window.Net.send({ type: 'sttt-hi', name: (bridge().myName || (() => 'Player'))() });
        }
        break;
      case 'data': onNetData(ev.msg); break;
      case 'close':
        if (G && G.mode === 'net') { toast('Your opponent disconnected'); setStatus('Opponent disconnected.'); }
        break;
      case 'error': toast('Connection problem'); break;
      default: break;
    }
  }

  function onNetData(m) {
    if (!m || !G) return;
    if (m.type === 'sttt-hello') {
      // Nous rejoignons: l'hote nous donne notre camp et son nom.
      G.seat = m.seat === 0 ? 0 : 1;
      G.names = []; G.names[1 - G.seat] = m.name || 'Opponent';
      G.names[G.seat] = (bridge().myName || (() => 'You'))();
      setStatus('Connected.');
      render();
      return;
    }
    if (m.type === 'sttt-hi') {
      G.names = G.names || [];
      G.names[1 - G.seat] = m.name || 'Opponent';
      G.names[G.seat] = (bridge().myName || (() => 'You'))();
      render();
      return;
    }
    if (m.type === 'sttt-move') {
      // Un coup qui arrive doit etre legal ICI: deux plateaux qui divergent valent mieux arretes
      // qu'entretenus, et c'est le genre de chose qui n'arrive que lorsqu'on croit l'avoir evitee.
      if (!R.isLegal(G.s, m.b, m.c)) { toast('Out-of-step move ignored'); return; }
      play(m.b, m.c, true);
      return;
    }
    if (m.type === 'sttt-again') { G.s = R.createState(); G.last = -1; G.over = false; render(); toast('New game'); }
  }

  async function hostRoom() {
    if (!window.Net) return toast('Online play is unavailable');
    try {
      const code = await window.Net.host(netEvent);
      newGame('net', { seat: 0, net: { host: true, code: code, joined: false } });
      setStatus('Room ' + code + ' — waiting for an opponent…');
      paintCode(code);
    } catch (e) { toast('Could not reach the server'); }
  }
  async function joinRoom(code) {
    if (!window.Net) return toast('Online play is unavailable');
    if (!code || code.length < 4) return toast('Enter the 4-character code');
    try {
      await window.Net.join(code.toUpperCase(), netEvent);
      newGame('net', { seat: 1, net: { host: false, code: code.toUpperCase() } });
      setStatus('Connecting…');
      paintCode(code.toUpperCase());
    } catch (e) { toast('No room with that code'); }
  }
  function paintCode(code) {
    const el = $('#sttt-code');
    if (!el) return;
    el.hidden = !code;
    el.textContent = code ? 'Room ' + code : '';
  }

  function leave() {
    stopThinking();
    if (G && G.mode === 'net') { try { window.Net.close(); } catch (e) { /* deja fermee */ } }
    G = null;
    paintCode(null);
    show('sttt-menu');
  }

  // ---------- le cablage ----------

  function openMenu() {
    stopThinking();
    if (G && G.mode === 'net') { try { window.Net.close(); } catch (e) { /* deja fermee */ } }
    G = null;
    show('sttt-menu');
  }

  function wire() {
    // Les niveaux sont ecrits dans la page, pas fabriques ici: le menu est un dessin autant
    // qu'une liste, et un dessin dont trois cases sur neuf n'existent qu'apres le javascript
    // s'affiche de travers le temps qu'il arrive.
    for (const b of document.querySelectorAll('[data-level]')) {
      b.addEventListener('click', () => newGame('bot', { level: Number(b.dataset.level), seat: 0 }));
    }
    const on = (sel, ev, fn) => { const e = $(sel); if (e) e.addEventListener(ev, fn); };
    on('#sttt-how', 'click', () => {
      const p = $('#sttt-howto'), b = $('#sttt-how');
      if (!p) return;
      p.hidden = !p.hidden;
      b.setAttribute('aria-expanded', p.hidden ? 'false' : 'true');
    });
    on('#sttt-two', 'click', () => newGame('local', {}));
    on('#sttt-host', 'click', hostRoom);
    on('#sttt-join', 'submit', e => { e.preventDefault(); joinRoom(($('#sttt-code-in') || {}).value || ''); });
    // Le retour est un LIEN vers le site: on ne l'intercepte pas, on fait juste le menage avant
    // que la page parte. Appeler preventDefault ici casserait l'ouverture dans un nouvel onglet,
    // le clic du milieu et le menu contextuel, qu'un <a> donne gratuitement.
    on('#sttt-back', 'click', () => { stopThinking(); if (G && G.mode === 'net') { try { window.Net.close(); } catch (er) {} } G = null; });
    on('#sttt-quit', 'click', leave);
    on('#sttt-undo', 'click', () => {
      if (!G || G.mode === 'net' || !G.s.history.length) return;
      stopThinking();
      // Contre une machine on retire DEUX demi-coups, le sien et le notre: en retirer un seul
      // rendrait la main a la machine, qui rejouerait aussitot, et le bouton n'aurait rien fait.
      let back = R.undo(G.s);
      if (G.mode === 'bot' && back && back.history.length && back.turn !== G.seat) back = R.undo(back);
      if (!back) return;
      G.s = back; G.over = false;
      G.last = back.history.length ? (back.history[back.history.length - 1].b * 9 + back.history[back.history.length - 1].c) : -1;
      render();
    });
    on('#sttt-again', 'click', () => {
      if (!G) return;
      stopThinking();
      if (G.mode === 'net') { G.s = R.createState(); G.last = -1; G.over = false; render(); try { window.Net.send({ type: 'sttt-again' }); } catch (e) {} return; }
      newGame(G.mode, { level: G.level, seat: G.seat, names: G.names });
    });
    // La connexion doit tomber si la page part, sinon la salle reste ouverte cote serveur et
    // l'autre joueur attend quelqu'un qui est deja ailleurs.
    window.addEventListener('pagehide', () => { try { window.Net.close(); } catch (e) { /* deja fermee */ } });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();

  window.STTTUI = { newGame, openMenu, play, state: () => G };
})();
