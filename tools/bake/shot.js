// Une image du shader, avec N accumulations, dans un PNG. Sert a regler avant d'enfourner.
const http = require('http'), fs = require('fs');
const PORT = 9230;
const W = +(process.env.W || 1024), H = +(process.env.H || 1024);
const T = +(process.env.T || 0), ACC = +(process.env.ACC || 60), OUT = process.env.OUT || 'bh.png';
const put = p => new Promise((res, rej) => { const q = http.request({ host:'127.0.0.1', port:PORT, path:p, method:'PUT' }, r => {
  let b=''; r.on('data',d=>b+=d); r.on('end',()=>res(b)); }); q.on('error',rej); q.end(); });
const get = p => new Promise((res, rej) => { http.get({ host:'127.0.0.1', port:PORT, path:p }, r => {
  let b=''; r.on('data',d=>b+=d); r.on('end',()=>res(b)); }).on('error', rej); });
(async () => {
  // Un onglet qui reste ouvert garde son contexte graphique. Au bout de quelques-uns, Chrome
  // refuse d'en donner un de plus et la page se retrouve sans WebGL, sans rien dire d'utile.
  try {
    for (const t of JSON.parse(await get('/json/list'))) {
      if (t.type === 'page' && t.url.indexOf('about:blank') !== 0) await put('/json/close/' + t.id);
    }
  } catch (e) {}
  // Chrome garde la page en cache pour toute la duree de l'instance: sans ce jeton, un onglet
  // neuf reservait la version d'avant la derniere modification.
  const url = `http://127.0.0.1:8731/tools/bake/index.html?w=${W}&h=${H}&v=${Date.now()}` + (process.env.Q || '');
  const t = JSON.parse(await put('/json/new?' + encodeURIComponent(url)));
  const WebSocket = require('ws');
  const ws = new WebSocket(t.webSocketDebuggerUrl, { perMessageDeflate:false, maxPayload: 256*1024*1024 });
  let id=0; const waiting=new Map();
  const send=(m,p)=>new Promise(r=>{const i=++id; waiting.set(i,r); ws.send(JSON.stringify({id:i,method:m,params:p}));});
  ws.on('message', m => { const o=JSON.parse(m);
    if (o.method==='Runtime.exceptionThrown') console.log('PAGE-ERR ' + ((o.params.exceptionDetails.exception||{}).description || o.params.exceptionDetails.text));
    if (o.method==='Runtime.consoleAPICalled') console.log('PAGE-LOG ' + (o.params.args||[]).map(a=>a.value||a.description).join(' '));
    if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id); } });
  await new Promise(r=>ws.on('open',r));
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
  await new Promise(r=>setTimeout(r,1500));
  const p = await send('Runtime.evaluate',{expression:'window.__pret',awaitPromise:true,returnByValue:true});
  console.log('page: ' + String(p.result.result.value).slice(0, 1600));
  if (String(p.result.result.value).startsWith('ERREUR')) process.exit(1);
  const t0 = Date.now();
  const r = await send('Runtime.evaluate',{expression:`window.__image(${T}, ${ACC}, ${process.env.TUILES || 0})`,awaitPromise:true,returnByValue:true});
  if (r.result.exceptionDetails) { console.log('ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0,400)); process.exit(1); }
  console.log('rendu ' + JSON.stringify(r.result.result.value) + ' en ' + ((Date.now()-t0)/1000).toFixed(1) + 's');
  for (const n of ['A','B','C','D']) {
    const q = await send('Runtime.evaluate',{expression:`JSON.stringify(window.__sonde('${n}'))`,returnByValue:true});
    console.log('  tampon ' + q.result.result.value);
  }
  const img = await send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(OUT, Buffer.from(img.result.data,'base64'));
  await put('/json/close/'+t.id); ws.close(); process.exit(0);
})();
