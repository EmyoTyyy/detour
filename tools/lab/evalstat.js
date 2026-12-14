// Quel terme de l'evaluation de Path porte le biais ?
//
// Le scan dit que Path se croit devant alors qu'un arbitre exterieur le met derriere bien plus
// souvent que l'inverse. Ici on cherche DE QUOI cet ecart depend: s'il suit les murs en main, c'est
// qu'ils sont surevalues; s'il suit l'avance de distance, c'est le terme de course; s'il ne suit
// rien, c'est un bruit general et il n'y a pas de nombre a corriger.
const fs = require('fs');
const d = JSON.parse(fs.readFileSync(process.argv[2] || 'evalscan.json', 'utf8'));
const cas = d.cas.filter(c => c.kaWp != null && c.pathWp != null);
if (!cas.length) { console.log('aucune donnee'); process.exit(0); }

// L'ecart, toujours du point de vue du joueur au trait: positif = Path est trop optimiste.
// Ka ne rend PAS une probabilite: son score va de -1 a +1 (269 valeurs negatives sur 821),
// comme la valeur d'un reseau facon AlphaZero. Path, lui, rend une probabilite entre 0 et 1.
// Les comparer directement -- ce que faisait la premiere version -- donnait un ecart moyen de
// +0,395 qui n'etait que la difference d'echelle, et des ecarts de 1,058 impossibles entre deux
// probabilites. On ramene donc Ka sur la meme echelle.
for (const c of cas) {
  c.kaWp = (c.kaWp + 1) / 2;
  c.ecart = c.pathWp - c.kaWp;
  c.mursTotal = c.mursMoi + c.mursAdv;
  c.mursDiff = c.mursMoi - c.mursAdv;
  c.avance = c.distAdv - c.distMoi;      // positif = Path est devant a la course
}
const moy = a => a.reduce((x, y) => x + y, 0) / a.length;
const ec = cas.map(c => c.ecart);
console.log(`=== ${cas.length} positions, arbitre Ka a ${d.visits} visites ===`);
console.log(`ecart moyen (Path moins l arbitre) : ${moy(ec).toFixed(3)}   ` +
  `trop optimiste ${(100 * cas.filter(c => c.ecart > 0.1).length / cas.length).toFixed(0)} %   ` +
  `trop pessimiste ${(100 * cas.filter(c => c.ecart < -0.1).length / cas.length).toFixed(0)} %`);
console.log('');

function coupe(nom, f, tranches) {
  console.log('--- ' + nom + ' ---');
  for (const [lo, hi, label] of tranches) {
    const sl = cas.filter(c => { const v = f(c); return v >= lo && v <= hi; });
    if (sl.length < 10) continue;
    console.log('  ' + label.padEnd(22) + String(sl.length).padStart(5) + ' positions   ecart moyen ' +
      moy(sl.map(c => c.ecart)).toFixed(3));
  }
  console.log('');
}
coupe('selon les murs que Path a en main', c => c.mursMoi,
  [[8, 10, '8 a 10 murs'], [5, 7, '5 a 7'], [2, 4, '2 a 4'], [0, 1, '0 ou 1']]);
coupe('selon la difference de murs', c => c.mursDiff,
  [[2, 10, 'Path en a 2 de plus'], [1, 1, '1 de plus'], [0, 0, 'autant'], [-10, -1, 'Path en a moins']]);
coupe('selon l avance a la course', c => c.avance,
  [[3, 99, 'Path devant de 3+'], [1, 2, 'devant de 1-2'], [0, 0, 'a egalite'], [-2, -1, 'derriere de 1-2'], [-99, -3, 'derriere de 3+']]);
coupe('selon la phase', c => c.ply,
  [[0, 10, 'coups 0-10'], [11, 25, '11-25'], [26, 45, '26-45'], [46, 999, '46+']]);

// correlation simple de l ecart avec chaque grandeur
function corr(f) {
  const xs = cas.map(f), ys = ec;
  const mx = moy(xs), my = moy(ys);
  let n = 0, dx = 0, dy = 0;
  for (let i = 0; i < xs.length; i++) { n += (xs[i] - mx) * (ys[i] - my); dx += (xs[i] - mx) ** 2; dy += (ys[i] - my) ** 2; }
  return dx && dy ? n / Math.sqrt(dx * dy) : 0;
}
console.log('--- correlation de l ecart avec chaque grandeur (−1 a +1) ---');
for (const [nom, f] of [['murs en main', c => c.mursMoi], ['difference de murs', c => c.mursDiff],
  ['avance a la course', c => c.avance], ['phase (numero du coup)', c => c.ply],
  ['distance restante', c => c.distMoi]]) {
  console.log('  ' + nom.padEnd(26) + corr(f).toFixed(3));
}
console.log('');
console.log('Lecture: une correlation nette (au-dela de 0,3 en valeur absolue) designe le terme a');
console.log('corriger. Tout en dessous de 0,15 veut dire que le biais ne tient a aucune de ces');
console.log('grandeurs, et qu il faudra chercher ailleurs plutot que de tripoter un nombre au hasard.');
