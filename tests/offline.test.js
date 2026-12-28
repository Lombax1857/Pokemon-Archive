/* The service worker: offline use, cached pictures and noticing updates. These run against a
   copy of the app on a small server of their own, with the sprite host moved to localhost. */
const fs=require('fs'), os=require('os'), path=require('path'), http=require('http');
module.exports=({test,assert,serve,until,browser,ROOT})=>{
const PICTURE='<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#fff"/><rect x="15" y="15" width="10" height="10" fill="#c00"/></svg>';
async function site(balls=true){
  const s={dir:fs.mkdtempSync(path.join(os.tmpdir(),'archive-')),delay:0,sprites:200,asked:0};
  const host=http.createServer((q,r)=>{ s.asked++; r.writeHead(s.sprites,{'access-control-allow-origin':'*','cache-control':'no-store',...(s.sprites===200?{'content-type':'image/svg+xml'}:{})}); r.end(s.sprites===200?PICTURE:''); });
  await new Promise(r=>host.listen(0,r));
  for(const f of fs.readdirSync(ROOT)) if(/\.(html|js|png|webmanifest)$/.test(f)) fs.copyFileSync(path.join(ROOT,f),path.join(s.dir,f));
  if(balls) fs.cpSync(path.join(ROOT,'balls'),path.join(s.dir,'balls'),{recursive:true});
  const page=path.join(s.dir,'index.html'); fs.writeFileSync(path.join(s.dir,'notes.html'),'<title>something else</title>');
  s.edit=f=>fs.writeFileSync(page,f(fs.readFileSync(page,'utf8')));
  s.edit(t=>t.replace(/const SB='[^']+'/,`const SB='http://localhost:${host.address().port}/raw.githubusercontent.com/'`));
  const web=await serve(s.dir,(q,r,u)=>{ if(u!=='/'||!s.delay) return false; const now=fs.readFileSync(page); setTimeout(()=>{ r.writeHead(200,{'content-type':'text/html'}); r.end(now); },s.delay); return true; });
  s.url=`http://localhost:${web.port}/`; s.ctx=await browser().newContext();
  s.open=async()=>{ const p=await s.ctx.newPage(); await p.goto(s.url); await p.waitForFunction(()=>navigator.serviceWorker.controller&&document.querySelector('.run'),null,{timeout:15000}); return p; };
  s.end=async()=>{ await s.ctx.close(); web.close(); host.close(); fs.rmSync(s.dir,{recursive:true,force:true}); };
  return s; }
/* how many of a run show their proper shiny art, not a fallback */
const team=(p,run,want)=>p.evaluate(async([run,want])=>{ document.querySelector(`[data-run="${run}"]`).scrollIntoView(); let n=0;
  for(let i=0;i<(want?80:10)&&(!want||n!==want);i++){ await new Promise(r=>setTimeout(r,100)); n=[...document.querySelectorAll(`[data-run="${run}"] .spr`)].filter(i=>i.naturalWidth>0&&i.src.includes('/shiny/')).length; } return n; },[run,want]);

test('offline: a sprite that failed once is asked for again',async()=>{
  const s=await site(); s.sprites=429; const p=await s.open(); await p.reload(); assert.equal(await team(p,0),0);
  s.sprites=200; await p.reload(); assert.equal(await team(p,0,6),6); await s.end(); });

test('offline: the app\'s own ball art shows without a connection, and may be missing',async()=>{
  const drawn=p=>p.evaluate(()=>Promise.all(Object.values(DATA.logos).filter(u=>u.startsWith('balls/')).map(async u=>!!await sampleBall(u))));
  const s=await site(), p=await s.open(); await s.ctx.setOffline(true); await p.reload(); await p.waitForSelector('.run'); assert.deepEqual(await drawn(p),[true,true,true]); await s.end();
  const t=await site(false), q=await t.open(); await t.ctx.setOffline(true); await q.reload(); await q.waitForSelector('.run'); assert.deepEqual(await drawn(q),[false,false,false]); await t.end(); });

test('offline: pictures are kept at their real size, and work without a connection',async()=>{
  const s=await site(), p=await s.open(), used=()=>p.evaluate(async()=>(await navigator.storage.estimate()).usage), was=await used(); await p.reload();
  for(let i=0;i<12;i++) assert.equal(await p.evaluate(async i=>{ document.querySelector(`[data-run="${i}"]`).scrollIntoView(); await new Promise(r=>setTimeout(r,150)); return 1; },i),1);
  const kept=await p.evaluate(async()=>(await (await caches.open('archive-media-v2')).keys()).length); assert.ok(kept>40,kept+' pictures kept');
  assert.ok(await used()-was<5e6,'a few tiny pictures take megabytes'); s.sprites=500; await p.reload(); assert.equal(await team(p,0,6),6); await s.end(); });

test('offline: opens in the newest version seen online, whatever sw.js says',async()=>{
  const s=await site(); let p=await s.open(); s.edit(t=>t.replace(/const BUILD='[^']+'/,"const BUILD='uploaded later'"));
  await p.reload(); assert.equal(await p.evaluate(()=>BUILD),'uploaded later'); await p.waitForTimeout(400);
  await p.goto(s.url+'notes.html'); await p.waitForTimeout(300);                                  // another file must not take the app's place
  await s.ctx.setOffline(true); await p.goto(s.url); assert.equal(await p.evaluate(()=>BUILD),'uploaded later'); assert.ok(await p.evaluate(()=>DATA.playthroughs.length)); await s.end(); });

test('offline: a slow connection shows the saved copy',async()=>{
  const s=await site(), p=await s.open(); await p.reload(); s.delay=9000; const t=Date.now(); await p.goto(s.url); await p.waitForSelector('.run'); assert.ok(Date.now()-t<6000,(Date.now()-t)+' ms'); await s.end(); });

test('updates: a new page is noticed, an unchanged one is not',async()=>{
  const s=await site(), p=await s.open(); await p.evaluate(()=>{ const e=document.createElement('style'); e.textContent='/* a browser extension */'; document.head.append(e); show('settings'); $('s_update').click(); });
  await until(()=>p.evaluate(()=>/latest version/.test($('dock').textContent)),'the answer'); s.edit(t=>t.replace('Party add rule','Party rule'));
  await p.evaluate(()=>$('s_update').click()); await until(()=>p.isVisible('#swUp'),'the reload button',15000); await Promise.all([p.waitForEvent('load'),p.click('#swUp')]); await p.waitForSelector('#v-settings .card'); assert.match(await p.textContent('#v-settings'),/Party rule/); await s.end(); });

test('sprites: white boxes are cut out of Gen 1 and 2 art, cached or not',async()=>{
  const s=await site(), p=await s.open(); const cut=()=>p.evaluate(async()=>{ era=2; render(); for(let i=0;i<60;i++){ await new Promise(r=>setTimeout(r,100)); const n=[...document.querySelectorAll('[data-run="0"] .spr')].filter(i=>i.src.startsWith('data:')).length; if(n) return n; } return 0; });
  /* the stand-in host has every picture, so ask only for the white-backed ones */
  s.edit(t=>t.replace("    if(e.tr) out.push(b+'shiny/transparent/'+id+'.png');\n",'')); await p.reload(); assert.ok(await cut()>0,'first time'); await p.reload(); assert.ok(await cut()>0,'from the cache'); await s.end(); });
};
