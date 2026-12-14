// contour/ui.js — ce qui relie les regles au plateau 3D.
//
// Le moteur (rules.js) ne sait rien de l'ecran et la vue (view3d.js) ne sait rien des regles.
// Tout ce qui les fait se parler tient ici: on clique une piece, on demande ses coups legaux,
// on les pose sur le relief, on en joue un.

import { createView } from './view3d.js';
import { load as loadCfg, buildPanel } from './settings.js';
import { maps } from './look.js';

const R = window.CONTOUR;
const $ = s => document.querySelector(s);

let view = null, game = null, selected = null, moves = [];
let busy = false;                       // une animation joue: les clics attendent
let terrain = 'random';
const cfg = loadCfg();

// ---- petites commodites ----------------------------------------------------------------------
let toastT;
function toast(msg) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 1800);
}
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(e => e.classList.toggle('is-active', e.id === id));
}
const NAMES = { explorer: 'Explorer', vanguard: 'Vanguard', sentinel: 'Sentinel' };
const side = p => (p === 0 ? 'Red' : 'Blue');

// ---- le menu -----------------------------------------------------------------------------------
const PRETTY = {
  random: 'Mixed', flat: 'Flat', peaks: 'Peaks', valley: 'Valley',
  ridges: 'Ridges', plateaus: 'Plateaus', basin: 'Basin',
};
function buildTerrainPicker() {
  const host = $('#ctr-terrain');
  if (!host) return;
  host.innerHTML = '';
  for (const t of R.TERRAINS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = PRETTY[t] || t;
    b.dataset.terrain = t;
    b.className = t === terrain ? 'on' : '';
    b.addEventListener('click', () => {
      terrain = t;
      [...host.children].forEach(c => c.classList.toggle('on', c.dataset.terrain === t));
    });
    host.appendChild(b);
  }
}
const randSeed = () => String((Math.random() * 1e9) | 0);

// ---- les reglages ------------------------------------------------------------------------------
// Un seul panneau, atteignable du menu comme de la partie: les reglages se voient mieux sur une
// vraie partie que sur une description.
function openCfg() { $('#ctr-cfg').classList.add('is-active'); }
function closeCfg() { $('#ctr-cfg').classList.remove('is-active'); }

// ---- la partie -----------------------------------------------------------------------------------
function start() {
  const raw = ($('#ctr-seed').value || '').trim();
  const seed = /^\d+$/.test(raw) ? Number(raw) : (Math.random() * 1e9) | 0;
  $('#ctr-seed').value = String(seed);
  game = R.createState({ seed, terrain });
  selected = null; moves = []; busy = false;
  showScreen('ctr-game');
  if (!view) view = createView($('#ctr-canvas'), R, { pick }, cfg);
  view.start(game);
  view.resetCamera(game);
  paint();
}

function paint() {
  const s = game;
  const alive = p => s.pieces.filter(x => x.owner === p && x.alive && !x.done).length;
  for (const p of [0, 1]) {
    const el = $('#ctr-p' + p);
    el.className = 'ctr-side ' + (p === 0 ? 'me' : 'opp') + (s.turn === p && s.winner === null ? ' turn' : '');
    el.textContent = `${side(p)} · ${s.score[p]} pt · ${alive(p)} left`;
  }
  const st = $('#ctr-status');
  if (s.winner === null) {
    st.textContent = `${side(s.turn)} to play` + (s.finished === 1 ? ' — one piece has crossed, the next one ends it' : '');
  } else if (s.winner === 'draw') {
    st.textContent = s.reason === 'stuck' ? 'Draw — nobody can move' : `Draw, ${s.score[0]}–${s.score[1]}`;
  } else {
    const why = s.reason === 'sentinel' ? 'Sentinel crossed first'
      : s.reason === 'limit' ? 'move limit'
      : `${s.score[0]}–${s.score[1]}`;
    st.textContent = `${side(s.winner)} wins — ${why}`;
  }
}

function select(i) {
  const pc = game.pieces[i];
  if (!pc || !pc.alive || pc.done) return;
  if (pc.owner !== game.turn) {
    // Jamais un clic muet: on dit pourquoi. C'est la seule facon d'apprendre les regles en jouant.
    toast(`That's ${side(pc.owner)}'s piece`);
    return;
  }
  selected = i;
  moves = R.legalMoves(game, i);
  view.showMoves(game, moves, i);
  const t = NAMES[pc.type];
  toast(moves.length
    ? `${t} — ${R.TYPES[pc.type].move} movement, ${R.TYPES[pc.type].str} strength`
    : `${t} has nowhere to go`);
}

function play(mv) {
  mv.piece = selected;
  // Ce qu'il faut retenir AVANT que les regles s'appliquent: la vue animera une piece qui n'est
  // deja plus la ou l'etat la dit.
  const victim = mv.kind === 'attack' ? game.at[mv.to] : -1;
  const victimName = victim >= 0 ? NAMES[game.pieces[victim].type] : null;
  const info = { piece: selected, kind: mv.kind, to: mv.to, special: mv.special || null, victim };

  R.applyMove(game, mv);
  selected = null; moves = [];
  view.clearMoves();
  paint();                               // l'etat se lit tout de suite, l'effet suit
  busy = true;
  view.playMove(game, info, () => {
    busy = false;
    paint();
    if (victimName) toast(`${victimName} captured`);
    else if (mv.kind === 'exit') toast('Crossed — ' + (game.finished === 1 ? 'one more ends the game' : 'that ends it'));
  });
}

// Cliquer une case joue le coup le moins cher qui y mene -- l'Explorer peut souvent l'atteindre
// de deux facons. Jamais une sortie: celle-la a sa propre marque, posee derriere le bord, parce
// qu'elle partage sa case d'arrivee avec un pas normal et que le clic devait pouvoir choisir.
function cheapestTo(sq) {
  let best = null;
  for (const m of moves) {
    if (m.to !== sq || m.kind === 'exit') continue;
    if (!best || m.cost < best.cost) best = m;
  }
  return best;
}

function pick(hit) {
  if (busy || !game || game.winner !== null) return;
  if (hit.move) return play(hit.move);
  if (hit.piece !== undefined) {
    // Une piece ennemie sur une case ou l'on peut frapper: c'est une attaque, pas une selection.
    const atk = cheapestTo(game.pieces[hit.piece].sq);
    if (atk) return play(atk);
    return select(hit.piece);
  }
  if (hit.sq !== undefined) {
    const mv = cheapestTo(hit.sq);
    if (mv) return play(mv);
    selected = null; moves = []; view.clearMoves();
  }
}

// ---- cablage -------------------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  // Les images de matiere partent pendant qu'on lit le menu: sans ca le plateau apparait en
  // aplat une demi-seconde, puis le bois arrive -- on voit le decor s'habiller.
  try {
    maps(cfg.surface === 'stone' ? 'stone' : 'oak');
    if (cfg.background === 'table' || cfg.background === 'room') maps('walnut');
    if (cfg.background === 'room') maps('wool');
  } catch (e) { /* pas de quoi empecher le jeu de demarrer */ }
  buildTerrainPicker();
  $('#ctr-seed').value = randSeed();
  $('#ctr-reroll').addEventListener('click', () => { $('#ctr-seed').value = randSeed(); });
  $('#ctr-play').addEventListener('click', start);
  $('#ctr-how').addEventListener('click', () => {
    const p = $('#ctr-howto'), b = $('#ctr-how');
    p.hidden = !p.hidden;
    b.setAttribute('aria-expanded', p.hidden ? 'false' : 'true');
  });
  // Changer de forme ou de surface refait les maillages: la selection en cours n'a plus de
  // marques a l'ecran, donc elle ne doit plus exister ici non plus.
  buildPanel($('#ctr-cfg-rows'), cfg, () => {
    if (!view) return;
    view.applySettings(cfg, game);
    selected = null; moves = [];
  });
  $('#ctr-config').addEventListener('click', openCfg);
  $('#ctr-set').addEventListener('click', openCfg);
  $('#ctr-cfg-close').addEventListener('click', closeCfg);
  $('#ctr-cfg').addEventListener('click', e => { if (e.target === $('#ctr-cfg')) closeCfg(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCfg(); });
  $('#ctr-view').addEventListener('click', () => view && view.resetCamera(game));
  $('#ctr-again').addEventListener('click', () => { $('#ctr-seed').value = randSeed(); start(); });
  $('#ctr-quit').addEventListener('click', () => { showScreen('ctr-menu'); });
  window.addEventListener('detour:theme', () => view && view.retheme(game));
  // De quoi piloter la page depuis un test, sans rien exposer d'utile autrement.
  window.CTRUI = { start, pick, state: () => game, moves: () => moves, select, cfg, busy: () => busy, view: () => view };
});
