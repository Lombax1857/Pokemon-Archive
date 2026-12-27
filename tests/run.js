/* Browser tests for The Archive.

     npm install --no-save playwright && npx playwright install chromium
     node tests/run.js              every test
     node tests/run.js sync undo    only those whose name contains one of these words

   The app is served straight from this folder. GitHub, PokéAPI and Smogon are stood in for,
   so nothing leaves the machine and no real token is needed. */
const http=require('http'), fs=require('fs'), path=require('path'), assert=require('assert');
const {chromium}=require('playwright');
const ROOT=path.join(__dirname,'..');
const tests=[]; const test=(name,fn)=>tests.push({name,fn});
module.exports={test,assert,ROOT};

/* ---- the app's own files ---- */
const TYPES={'.html':'text/html','.js':'text/javascript','.png':'image/png','.webmanifest':'application/manifest+json'};
const serve=(dir=ROOT,hook)=>new Promise(done=>{ const s=http.createServer((q,r)=>{
  const u=decodeURIComponent(q.url.split('?')[0]); if(hook&&hook(q,r,u)) return;
  fs.readFile(path.join(dir,u==='/'?'index.html':u),(e,b)=>{ if(e){r.writeHead(404);return r.end();}
    r.writeHead(200,{'content-type':TYPES[path.extname(u==='/'?'a.html':u)]||'application/octet-stream','cache-control':'no-store'}); r.end(b); });
  }).listen(0,()=>done({port:s.address().port,close:()=>s.close()})); });

/* ---- a stand-in for one GitHub gist, conditional requests included ---- */
const FILE='pokemon-archive.json', CORS={'access-control-allow-origin':'*','access-control-expose-headers':'ETag'};
class Cloud{
  constructor(doc){ this.doc=doc||null; this.rev=1; this.pushes=0; this.down=false; this.loseReply=false; }
  set(doc){ this.doc=JSON.parse(JSON.stringify(doc)); this.rev++; }
  async route(r){ const q=r.request(), json=(o,h)=>r.fulfill({status:200,headers:{...CORS,'content-type':'application/json',...h},body:JSON.stringify(o)});
    if(this.down) return r.abort();
    if(q.url().endsWith('/user')) return json({login:'someone'});
    if(q.method()==='GET'){ const etag='"r'+this.rev+'"';
      if(q.headers()['if-none-match']===etag) return r.fulfill({status:304,headers:{...CORS,etag}});
      return json({files:this.doc?{[FILE]:{content:JSON.stringify(this.doc)}}:{}},{etag}); }
    this.set(JSON.parse(JSON.parse(q.postData()).files[FILE].content)); this.pushes++;
    return this.loseReply?r.abort():json({id:'newgist'}); }
}

/* ---- a stand-in for PokéAPI, just big enough ---- */
const DATA=(()=>{ const s=fs.readFileSync(path.join(ROOT,'index.html'),'utf8'), a=s.indexOf('const DATA = ')+13; return JSON.parse(s.slice(a,s.indexOf('\n};',a)+2)); })();
const hy=s=>s.toLowerCase().replace(/[.'’:]/g,'').replace(/\s+/g,'-');
const EXTRA={quilava:[156,'fire'],pikachu:[25,'electric'],cyndaquil:[155,'fire'],newmon:[1030,'grass']};
const SPECIES={}; [...DATA.playthroughs.flatMap(p=>p.party),...DATA.pool,...DATA.legends].forEach(r=>{ if(r.dex&&!r.formDex) SPECIES[hy(r.species)]=[r.dex,(r.t1||'').toLowerCase(),(r.t2||'').toLowerCase()]; });
Object.assign(SPECIES,EXTRA); const BYID={}; for(const n in SPECIES) BYID[SPECIES[n][0]]=n;
const FORMS={'arcanine-hisui':[10230,59,'fire','rock'],'rotom-heat':[10008,479,'electric','fire']};
const ref=(name,kind,id)=>({name,url:`https://pokeapi.co/api/v2/${kind}/${id}/`});
function pokeapi(url,opt){ const p=url.split('/api/v2/')[1], json=o=>({status:200,headers:{...CORS,'content-type':'application/json'},body:JSON.stringify(o)});
  if(opt.offline) return null;
  if(p.startsWith('pokemon-species?')) return json({results:Object.entries(SPECIES).filter(([n])=>opt.newmon||n!=='newmon').map(([n,v])=>ref(n,'pokemon-species',v[0]))});
  if(p.startsWith('pokemon?')) return json({results:Object.entries(FORMS).map(([n,v])=>ref(n,'pokemon',v[0]))});
  if(p.startsWith('pokedex?')) return json({results:DATA.baseSeed.dexes.map(n=>ref(n,'pokedex',1))});
  const dex=/^pokedex\/([a-z-]+)$/.exec(p); if(dex){ if((opt.failDex||[]).includes(dex[1])) return null;
    const list=(opt.dexes||{})[dex[1]]||DATA.availSeed['d_'+dex[1]]; return list?json({pokemon_entries:list.map(n=>({pokemon_species:{name:n}}))}):{status:404,headers:CORS,body:''}; }
  const mon=/^pokemon\/([a-z0-9-]+)$/.exec(p); if(mon){ const k=mon[1], f=FORMS[k]||Object.values(FORMS).find(v=>String(v[0])===k), name=SPECIES[k]?k:BYID[k];
    if(!f&&!name) return {status:404,headers:CORS,body:''};
    const [id,sp,t1,t2]=f||[SPECIES[name][0],SPECIES[name][0],SPECIES[name][1],SPECIES[name][2]];
    return json({id,species:ref(BYID[sp],'pokemon-species',sp),types:[t1,t2].filter(Boolean).map(t=>({type:{name:t}})),
      stats:['hp','attack','defense','special-attack','special-defense','speed'].map(n=>({base_stat:f?105:80,stat:{name:n}}))}); }
  return {status:404,headers:CORS,body:''}; }

/* ---- a device: its own storage, its own page ---- */
let browser, site;
const KEY='pkarchive:archive:v1', SKEY='pkarchive:archive:sync';
async function device(opt={}){
  const c=await browser.newContext({serviceWorkers:'block',viewport:opt.viewport||{width:1280,height:900},hasTouch:!!opt.touch});
  await c.route('**/*',async r=>{ const u=r.request().url();
    if(u.startsWith('http://localhost')) return r.continue();
    if(u.startsWith('https://api.github.com/')&&opt.cloud) return opt.cloud.route(r);
    if(u.includes('pokeapi.co')){ if(opt.log) opt.log.push(u.split('/api/v2/')[1]); if(opt.slow&&/\/pokemon\//.test(u)) await opt.slow; const a=pokeapi(u,opt); return a?r.fulfill(a):r.abort(); }
    if(opt.route){ const a=opt.route(u,r); if(a) return r.fulfill(a); }
    return r.abort(); });
  const seed={}; if(opt.archive) seed[KEY]=JSON.stringify(opt.archive);
  if(opt.sync) seed[SKEY]=JSON.stringify({token:'TEST',gist:'abc123',auto:true,lastSeen:'',lastAt:'',sending:'',pending:false,...opt.sync});
  Object.assign(seed,opt.store||{});
  if(Object.keys(seed).length) await c.addInitScript(o=>{ if(sessionStorage.seeded||localStorage.seeded) return; localStorage.seeded='1'; for(const k in o) localStorage.setItem(k,o[k]); },seed);
  c.open=async(hash='')=>{ const p=await c.newPage(); p.errors=[]; p.on('pageerror',e=>p.errors.push(e.message));
    p.on('dialog',d=>d.accept()); await p.goto(`http://localhost:${site.port}/${hash}`); await p.waitForFunction(()=>document.querySelector('.run,.grid,.compgrid,.gamelist,.panels')); await p.waitForTimeout(opt.settle||250); return p; };
  return c; }
const copy=o=>JSON.parse(JSON.stringify(o));
const until=async(f,what,ms=12000)=>{ const t=Date.now(); for(;;){ if(await f()) return; if(Date.now()-t>ms) throw new Error('timed out waiting for '+what); await new Promise(r=>setTimeout(r,60)); } };
const nick=(p,run=0,slot=0)=>p.evaluate(([r,s])=>DATA.playthroughs[r].party[s].nick,[run,slot]);
const rename=(p,to,run=0,slot=0)=>p.evaluate(([to,r,s])=>{ openMon(DATA.playthroughs[r].party[s].uid,true); $('f_nick').value=to; return $('f_save').onclick(); },[to,run,slot]);
const cloudNick=(c,run=0,slot=0)=>c.doc.playthroughs[run].party[slot].nick;
let BASE;                                 // a saved archive to start devices from
const base=(saved='2026-01-01T00:00:00.000Z',edit)=>{ const d=copy(BASE); d.saved=saved; if(edit) edit(d); return d; };
/* two devices that last agreed on version A */
const inStep=(cloud,sync)=>({cloud,archive:base('A'),sync:{lastSeen:'A',lastAt:new Date().toISOString(),...sync},store:{'pkarchive:archive:shared':JSON.stringify(base('A'))}});
Object.assign(module.exports,{Cloud,device,serve,copy,until,nick,rename,cloudNick,base,inStep,DATA,KEY,SKEY,CORS,browser:()=>browser});

/* ---- run ---- */
if(require.main===module) (async()=>{
  for(const f of fs.readdirSync(__dirname).filter(f=>f.endsWith('.test.js')).sort()) require('./'+f)(module.exports);
  const want=process.argv.slice(2), list=tests.filter(t=>!want.length||want.some(w=>t.name.includes(w)));
  /* the second line of defence: a request the stand-ins miss has nowhere to go */
  browser=await chromium.launch({args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost']}); site=await serve();
  const c=await device(), p=await c.open(); BASE=await p.evaluate(()=>snapshot()); await c.close();
  let failed=0; const queue=list.slice(), t0=Date.now();
  const worker=async()=>{ for(let t;(t=queue.shift());){ const s=Date.now();
    try{ await Promise.race([t.fn(),new Promise((_,no)=>setTimeout(()=>no(new Error('took longer than 40 s')),40000))]); console.log('ok    '+t.name+'  ('+(Date.now()-s)+' ms)'); }
    catch(e){ failed++; console.log('FAIL  '+t.name+'\n      '+String(e.message||e).split('\n').slice(0,14).join('\n      ')); } } };
  await Promise.all(Array.from({length:4},worker));
  await browser.close(); site.close();
  console.log(`\n${list.length-failed} of ${list.length} passed in ${((Date.now()-t0)/1000).toFixed(0)} s`);
  process.exit(failed?1:0);
})();
