// Quatre caracteristiques ressortent, mais elles pourraient n'en etre qu'une: un mur loin du pion
// adverse allonge naturellement moins son chemin. Si "loin" ne survit pas a egalite d'allongement,
// alors il n'y a qu'un seul fait -- l'arbitre est moins gourmand -- et c'est lui qu'il faut
// corriger. S'il survit, la PLACE compte en plus, et c'est un second terme.
const fs = require('fs');
const SRC = process.env.SRC || 'blunder_tout.json';
// On relit les traits deja calcules si murfeat les a deposes, sinon on les recalcule.
const { execSync } = require('child_process');
process.env.SRC = SRC; process.env.DUMP = '1';
const lignes = JSON.parse(execSync('SRC=' + SRC + ' DUMP=1 node murfeat.js --json', { maxBuffer: 1 << 28 }).toString());

function signe(sel, cle) {
  const g = lignes.filter(sel);
  const h = g.filter(l => l.I[cle] > l.P[cle]).length;
  const b = g.filter(l => l.I[cle] < l.P[cle]).length;
  const n = h + b;
  let p = 1;
  if (n) {
    const C = (n, k) => { let r = 1; for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1); return r; };
    const m = Math.max(h, b); let q = 0;
    for (let k = m; k <= n; k++) q += C(n, k);
    p = Math.min(1, 2 * q / Math.pow(2, n));
  }
  return { n: g.length, h, b, p };
}

console.log(`${lignes.length} desaccords de mur\n`);
console.log('A EGALITE D ALLONGEMENT (les deux murs coutent le meme nombre de pas a l adversaire)');
const egal = l => l.P.allongeAdv === l.I.allongeAdv;
let r = signe(egal, 'versAdv');
console.log(`  cas: ${r.n}   mur de l arbitre plus LOIN du pion adverse: ${r.h} fois / plus pres: ${r.b}   p=${r.p.toFixed(4)}`);
const mE = lignes.filter(egal);
if (mE.length) {
  const mp = mE.reduce((a, l) => a + l.P.versAdv, 0) / mE.length;
  const mi = mE.reduce((a, l) => a + l.I.versAdv, 0) / mE.length;
  console.log(`  distance moyenne au pion adverse: Path ${mp.toFixed(2)}   arbitre ${mi.toFixed(2)}`);
}
console.log('\nA EGALITE DE DISTANCE (les deux murs sont aussi loin du pion adverse)');
const egalD = l => l.P.versAdv === l.I.versAdv;
r = signe(egalD, 'allongeAdv');
console.log(`  cas: ${r.n}   mur de l arbitre allonge PLUS: ${r.h} fois / moins: ${r.b}   p=${r.p.toFixed(4)}`);
const dE = lignes.filter(egalD);
if (dE.length) {
  const mp = dE.reduce((a, l) => a + l.P.allongeAdv, 0) / dE.length;
  const mi = dE.reduce((a, l) => a + l.I.allongeAdv, 0) / dE.length;
  console.log(`  allongement moyen: Path ${mp.toFixed(2)}   arbitre ${mi.toFixed(2)}`);
}
// Et le prix: les coups de Path les plus chers sont-ils les plus gourmands ?
console.log('\nCE QUE LA GOURMANDISE COUTE');
for (const [nom, sel] of [['mur de Path colle au pion (<=2)', l => l.P.versAdv <= 2],
                          ['mur de Path eloigne (>=5)', l => l.P.versAdv >= 5]]) {
  const g = lignes.filter(sel);
  if (!g.length) continue;
  const m = g.reduce((a, l) => a + l.concede, 0) / g.length;
  console.log(`  ${nom.padEnd(34)} ${String(g.length).padStart(3)} cas, concede ${m >= 0 ? '+' : ''}${m.toFixed(4)}`);
}
