// Enfourne une suite d'images du shader. L'horloge est fausse (voir index.html), donc le
// resultat ne depend ni de la vitesse de la machine ni de la charge du moment.
//
// N images forment la boucle. RECOUVR images de plus sont rendues APRES la fin: elles servent
// au fondu qui recolle la fin au debut, pour un shader qui ne se repete pas tout seul.
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = 9230;
const W = +(process.env.W || 1024), H = +(process.env.H || 1024);
const N = +(process.env.N || 192), FPS = +(process.env.FPS || 24);
const RECOUVR = +(process.env.RECOUVR || 24);
const ACC = +(process.env.ACC || 60), T0 = +(process.env.T0 || 0);
const OUT = process.env.OUT || path.join(__dirname, 'out');
const Q = process.env.Q || '';
const put = p => new Promise((res, rej) => { const q = http.request({ host:'127.0.0.1', port:PORT, path:p, method:'PUT' }, r => {
  let b=''; r.on('data',d=>b+=d); r.on('end',()=>res(b)); }); q.on('error',rej); q.end(); });
const get = p => new Promise((res, rej) => { http.get({ host:'127.0.0.1', port:PORT, path:p }, r => {
  let b=''; r.on('data',d=>b+=d); r.on('end',()=>res(b)); }).on('error', rej); });
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  // Reprise: Chrome se fait parfois tuer en pleine cuisson. On garde ce qui est deja sorti du
  // four et on ne refait que ce qui manque. RESET=1 pour repartir de zero.
  if (process.env.RESET === '1')
    for (const f of fs.readdirSync(OUT)) if (/^f\d+\.png$/.test(f)) fs.unlinkSync(path.join(OUT, f));
  try { for (const t of JSON.parse(await get('/json/list')))
    if (t.type === 'page' && t.url.indexOf('about:blank') !== 0) await put('/json/close/' + t.id); } catch (e) {}
  const url = `http://127.0.0.1:8731/tools/bake/index.html?w=${W}&h=${H}&v=${Date.now()}` + Q;
  const t = JSON.parse(await put('/json/new?' + encodeURIComponent(url)));
  const WebSocket = require('ws');
  const ws = new WebSocket(t.webSocketDebuggerUrl, { perMessageDeflate:false, maxPayload: 256*1024*1024 });
  let id=0; const waiting=new Map();
  const send=(m,p)=>new Promise(r=>{const i=++id; waiting.set(i,r); ws.send(JSON.stringify({id:i,method:m,params:p}));});
  ws.on('message', m => { const o=JSON.parse(m);
    if (o.method==='Runtime.exceptionThrown') console.log('PAGE-ERR ' + ((o.params.exceptionDetails.exception||{}).description||''));
    if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id); } });
  ws.on('close', () => { console.log('Chrome a ferme la liaison'); process.exit(9); });
  await new Promise(r=>ws.on('open',r));
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
  await new Promise(r=>setTimeout(r,1500));
  const pret = await send('Runtime.evaluate',{expression:'window.__pret',awaitPromise:true,returnByValue:true});
  console.log('page: ' + pret.result.result.value);
  if (String(pret.result.result.value).startsWith('ERREUR')) process.exit(1);
  const total = N + RECOUVR, t0 = Date.now();
  const nom = i => path.join(OUT, 'f' + String(i).padStart(5, '0') + '.png');
  // Une image noire, c'est un dessin tue par le pilote: on la refait, on ne la garde pas.
  const bonne = i => { try { return fs.statSync(nom(i)).size > 50000; } catch (e) { return false; } };
  const LOT = +(process.env.LOT || 24);
  let faites = 0;
  for (let i = 0; i < total; i++) {
    if (bonne(i)) continue;
    if (faites >= LOT) { console.log('lot fini, il reste des images'); await put('/json/close/'+t.id); ws.close(); process.exit(7); }
    faites++;
    // La derniere image de la boucle doit tomber JUSTE avant de revenir sur la premiere: on
    // divise par N et non par N-1.
    const temps = T0 + (N / FPS) * (i / N);
    const r = await send('Runtime.evaluate',{expression:`window.__image(${temps}, ${ACC})`,awaitPromise:true,returnByValue:true});
    if (r.result.exceptionDetails) { console.log('ERR image ' + i); process.exit(1); }
    const img = await send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(nom(i), Buffer.from(img.result.data,'base64'));
    if (!bonne(i)) { console.log('image ' + i + ' noire: le dessin a ete tue'); await put('/json/close/'+t.id); ws.close(); process.exit(8); }
    const ecoule = (Date.now() - t0) / 1000;
    console.log(`  image ${i+1}/${total}  ${ecoule.toFixed(0)}s de lot`);
  }
  let manque = 0; for (let i = 0; i < total; i++) if (!bonne(i)) manque++;
  console.log(manque ? `incomplet: ${manque} images manquent` : `fini: ${total} images dans ${OUT}`);
  await put('/json/close/'+t.id); ws.close(); process.exit(manque ? 7 : 0);
})();
