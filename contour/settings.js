// contour/settings.js — les reglages de la scene, et le panneau qui les change.
//
// Tout est decrit par une liste: un reglage ajoute ici apparait dans le panneau sans une ligne
// d'interface de plus. Les choix sont ranges dans le navigateur, donc ils survivent a la partie.

import { STYLES, STYLE_NAMES } from './pieces.js';
import { DEATHS, DEATH_NAMES } from './fx.js';
import { BACKDROPS, BACKDROP_NAMES } from './backdrop.js';

const KEY = 'contour_look';

export const DEFAULTS = {
  shape: 'carved',
  background: 'table',
  surface: 'wood',
  moveAnim: true,
  shockwave: true,
  shadows: true,
  death: 'explode',
  beacons: true,
  costs: true,
};

const ONOFF = [[true, 'On'], [false, 'Off']];

export const ROWS = [
  { key: 'shape', label: 'Pieces', choices: STYLES.map(s => [s, STYLE_NAMES[s]]) },
  { key: 'background', label: 'Backdrop', choices: BACKDROPS.map(b => [b, BACKDROP_NAMES[b]]) },
  { key: 'surface', label: 'Board', choices: [['wood', 'Wood'], ['stone', 'Stone'], ['plain', 'Plain']] },
  { key: 'death', label: 'Capture', choices: DEATHS.map(d => [d, DEATH_NAMES[d]]) },
  { key: 'moveAnim', label: 'Moves glide', choices: ONOFF },
  { key: 'shockwave', label: 'Shockwave', choices: ONOFF },
  { key: 'shadows', label: 'Shadows', choices: ONOFF },
  { key: 'beacons', label: 'Exit lights', choices: ONOFF },
  { key: 'costs', label: 'Move costs', choices: ONOFF },
];

export function load() {
  const out = Object.assign({}, DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    for (const k in out) if (k in saved && typeof saved[k] === typeof out[k]) out[k] = saved[k];
  } catch (e) { /* rien de garde: les valeurs par defaut suffisent */ }
  return out;
}
export function save(cfg) {
  try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* mode prive: tant pis */ }
}

// Le panneau. `onChange(key, value)` est appele a chaque clic; c'est a l'appelant de decider ce
// qu'il faut refaire -- changer la forme des pieces coute un passage, changer une animation rien.
export function buildPanel(host, cfg, onChange) {
  host.innerHTML = '';
  for (const row of ROWS) {
    const line = document.createElement('div');
    line.className = 'cfg-row';
    const lab = document.createElement('span');
    lab.className = 'ctr-label';
    lab.textContent = row.label;
    line.appendChild(lab);
    const seg = document.createElement('div');
    seg.className = 'seg';
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', row.label);
    for (const [value, text] of row.choices) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.className = cfg[row.key] === value ? 'on' : '';
      b.setAttribute('aria-pressed', cfg[row.key] === value ? 'true' : 'false');
      b.addEventListener('click', () => {
        cfg[row.key] = value;
        [...seg.children].forEach((c, i) => {
          const sel = row.choices[i][0] === value;
          c.classList.toggle('on', sel);
          c.setAttribute('aria-pressed', sel ? 'true' : 'false');
        });
        save(cfg);
        onChange(row.key, value);
      });
      seg.appendChild(b);
    }
    line.appendChild(seg);
    host.appendChild(line);
  }
}
