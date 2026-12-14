// contour/look.js — la matiere.
//
// Trois choses, toutes "de quoi c'est fait" plutot que "comment ca bouge":
//   * la palette du site, lue a l'execution pour que le plateau suive le theme;
//   * les materiaux, qui sont de vraies photos de bois et de pierre (Poly Haven, CC0 -- voir
//     assets/CREDITS.md). Du bois dessine au canvas, ca reste du bois dessine;
//   * deux petites textures de lueur, pour les etincelles et les faisceaux de sortie.

import * as THREE from 'three';

// ---- la palette du site -----------------------------------------------------------------------
//
// On ne lit PAS la variable telle qu'elle est ecrite. La feuille du site definit par exemple
// --bg: color-mix(in srgb, #c0552f 7%, #f5f2ee), et THREE.Color ne sait pas lire color-mix():
// il garde alors sa couleur par defaut, le blanc, sans rien dire. On laisse donc le NAVIGATEUR
// resoudre la couleur -- il sait le faire pour n'importe quelle notation -- en la posant sur un
// element et en relisant sa valeur calculee.
const probe = document.createElement('span');
probe.style.display = 'none';

// Le navigateur ne rend pas toujours rgb(): une couleur issue d'un color-mix revient en notation
// color(srgb r v b), avec des composantes de 0 a 1, que THREE.Color ne lit pas non plus. Sans ce
// second cas tout tombait sur la valeur de repli -- sombre -- et le plateau sortait presque noir
// sur un site en clair.
function parseCss(c) {
  if (!c) return null;
  const m = /^color\(srgb\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/.exec(c);
  if (m) return new THREE.Color().setRGB(+m[1], +m[2], +m[3], THREE.SRGBColorSpace);
  if (/^rgba?\(/.test(c)) return new THREE.Color(c);
  return null;
}
function resolve(varName, fallback) {
  try {
    if (!probe.isConnected) document.body.appendChild(probe);
    probe.style.color = '';
    probe.style.color = `var(${varName})`;
    const got = parseCss(getComputedStyle(probe).color);
    if (got) return got;
  } catch (e) { /* theme introuvable: on prend la valeur de repli */ }
  return new THREE.Color(fallback);
}
export function palette() {
  const p = {
    me: resolve('--me', '#ff5c3b'),
    opp: resolve('--opp', '#4e9fff'),
    base: resolve('--surface', '#161c28'),
    line: resolve('--line', '#39465c'),
    accent: resolve('--accent', '#ff5c3b'),
    good: resolve('--good', '#5ac46a'),
    danger: resolve('--danger', '#e2483a'),
    bg: resolve('--bg', '#0f1420'),
  };
  const hsl = {};
  p.base.getHSL(hsl);
  p.dark = hsl.l <= 0.5;
  return p;
}

// setHSL prend par defaut l'espace de TRAVAIL de Three, c'est-a-dire du lineaire -- pas du sRGB
// comme une couleur CSS. Sans le troisieme argument, une clarte de 0.29 ressort a 0.58 a l'ecran,
// delavee: c'est ce qui donnait au plateau son aspect de plastique blanc, et aucun reglage de
// lumiere ne pouvait le rattraper.
const hsl = {};
export function hslColor(h, s, l) {
  return new THREE.Color().setHSL(h, s, l, THREE.SRGBColorSpace);
}

// ---- les textures -----------------------------------------------------------------------------
//
// Trois fichiers par matiere: la couleur, le relief, et un troisieme qui emballe l'occlusion,
// la rugosite et le metal dans les canaux rouge, vert et bleu d'une meme image. Three sait lire
// un canal different par usage, donc c'est un telechargement au lieu de trois.
const loader = new THREE.TextureLoader();
const texCache = new Map();
function tex(file, srgb) {
  const key = file + (srgb ? '|s' : '');
  let t = texCache.get(key);
  if (!t) {
    t = loader.load(new URL('assets/' + file, import.meta.url).href);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    texCache.set(key, t);
  }
  return t;
}
const matCache = new Map();
export function maps(name) {
  let m = matCache.get(name);
  if (!m) {
    m = { map: tex(name + '_diff.jpg', true), arm: tex(name + '_arm.jpg'), nor: tex(name + '_nor.jpg') };
    matCache.set(name, m);
  }
  return m;
}

// Chaque matiere de plateau: ses images, sa rugosite de base, et l'echelle de teinte qui dit la
// hauteur. "plain" n'a pas d'images -- c'est le plateau qui suit les couleurs du site.
export const SURFACES = {
  // `uv`: quelle part de la texture tient sur une case. Une image d'un metre de bois
  // ecrasee sur une case de quatre centimetres donne un fil plus fin qu'un pixel: a l'ecran, du
  // carton. Un tiers de l'image par case remet le fil a une taille qui se voit.
  wood:  { tex: 'oak',   rough: 0.95, normal: 0.7, uv: 0.30 },
  stone: { tex: 'stone', rough: 1.0,  normal: 1.1, uv: 0.42 },
  plain: null,
};
export function surface(kind) {
  const s = SURFACES[kind];
  if (!s) return null;
  return Object.assign({}, s, maps(s.tex));
}

// La hauteur, dite par la couleur. Un plateau "uni" n'a pas de texture a teinter: lui prend la
// vraie rampe du theme.
// Les quatre paliers, mesures plutot que devines. La courbe de rendu ecrase les hautes
// lumieres: en repartissant les niveaux a intervalles egaux dans le CALCUL, les deux plus hauts
// finissaient a douze points de clarte l'un de l'autre A L'ECRAN, et le relief ne se lisait plus
// en haut du plateau. Ces valeurs-la donnent quatre marches egales une fois affichees.
const RAMP_LIGHT = [0.275, 0.44, 0.71, 1.29];
const RAMP_DARK = [0.185, 0.31, 0.50, 0.86];
// Le plateau "uni" n'a ni texture, ni occlusion, ni relief de surface pour l'assombrir: a clarte
// nominale egale il sort bien plus clair que le bois. Il lui faut donc sa propre echelle, elle
// aussi mesuree a l'ecran.
const PLAIN_LIGHT = [0.307, 0.379, 0.475, 0.632];
const PLAIN_DARK = [0.209, 0.308, 0.409, 0.522];
function rampAt(ramp, t) {
  const x = Math.max(0, Math.min(1, t)) * (ramp.length - 1);
  const i = Math.min(ramp.length - 2, Math.floor(x));
  return ramp[i] + (ramp[i + 1] - ramp[i]) * (x - i);
}

export function levelTint(kind, h, hMin, span, pal) {
  const t = span > 0 ? (h - hMin) / span : 0;
  if (kind === 'plain') {
    pal.base.getHSL(hsl);
    const s = Math.min(0.5, hsl.s + 0.06);
    return hslColor(hsl.h, s, rampAt(pal.dark ? PLAIN_DARK : PLAIN_LIGHT, t));
  }
  // Sur une vraie texture on ne remplace pas la couleur, on la MULTIPLIE: le bois reste du bois,
  // mais les creux sont dans l'ombre et les sommets ont pris le soleil. Au-dessus de 1 la
  // multiplication eclaircit, ce qui est permis en lineaire.
  const v = rampAt(pal.dark ? RAMP_DARK : RAMP_LIGHT, t);
  // Les sommets sont un rien plus chauds, les creux un rien plus froids: c'est ce que fait la
  // lumiere du jour sur un relief, et ca aide a lire les quatre niveaux d'un coup d'oeil.
  return new THREE.Color(v * (1 + t * 0.05), v, v * (1 - t * 0.04));
}

// Teindre du bois n'est pas le peindre: une couleur de joueur sombre multipliee par une texture
// sombre donne du noir. On remonte donc la clarte et la saturation de la teinte avant de s'en
// servir, pour obtenir un bois TEINTE plutot qu'un bois eteint.
export function stain(c, l = 0.58) {
  c.getHSL(hsl);
  return hslColor(hsl.h, Math.min(1, hsl.s * 0.9 + 0.28), l).multiplyScalar(1.5);
}

// Une couleur additive sombre ne brille pas. Les lueurs prennent la teinte du theme, mais
// toujours avec assez de clarte pour se voir.
export function glowOf(c, floor = 0.58) {
  c.getHSL(hsl);
  return hslColor(hsl.h, Math.max(0.45, hsl.s), Math.max(floor, hsl.l));
}

// ---- les lueurs -------------------------------------------------------------------------------
let glow = null, beam = null;
export function glowTexture() {
  if (glow) return glow;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  glow = new THREE.CanvasTexture(c);
  return glow;
}
// Le faisceau est transparent en haut et dense en bas: la lumiere parait sortir du sol.
export function beamTexture() {
  if (beam) return beam;
  const c = document.createElement('canvas');
  c.width = 4; c.height = 128;
  const g = c.getContext('2d');
  const r = g.createLinearGradient(0, 0, 0, 128);
  r.addColorStop(0, 'rgba(255,255,255,0)');
  r.addColorStop(1, 'rgba(255,255,255,.9)');
  g.fillStyle = r;
  g.fillRect(0, 0, 4, 128);
  beam = new THREE.CanvasTexture(c);
  return beam;
}
