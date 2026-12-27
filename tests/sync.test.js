/* Saving, importing and keeping two devices in step. */
module.exports=({test,assert,Cloud,device,until,nick,rename,cloudNick,base,inStep})=>{

test('sync: just looking at a Pokémon sends nothing',async()=>{
  const cloud=new Cloud(base('A')), c=await device(inStep(cloud)), p=await c.open();
  await p.evaluate(()=>openMon(DATA.playthroughs[0].party[1].uid)); await p.waitForTimeout(8000);      // longer than the automatic push waits
  assert.ok(await p.evaluate(()=>Object.keys(DATA.baseStats).length>0),'base stats were looked up');
  assert.equal(await p.evaluate(()=>SYNC.pending),false); assert.equal(cloud.pushes,0); await c.close(); });

test('sync: edits on two devices both survive',async()=>{
  const cloud=new Cloud(base('A')), a=await device(inStep(cloud)), b=await device(inStep(cloud)), phone=await a.open(), pc=await b.open();
  await rename(phone,'FROM PHONE',0,0); await until(()=>cloud.pushes===1,'the phone to push by itself');
  await rename(pc,'FROM PC',1,0); await until(()=>cloud.pushes===2,'the PC to push by itself');
  assert.equal(cloudNick(cloud,0,0),'FROM PHONE'); assert.equal(cloudNick(cloud,1,0),'FROM PC');
  await phone.evaluate(()=>pollRemote()); await until(async()=>await nick(phone,1,0)==='FROM PC','the phone to hear about it');
  assert.equal(await nick(phone,0,0),'FROM PHONE'); assert.equal(await nick(pc,0,0),'FROM PHONE');
  assert.equal(await pc.evaluate(()=>SYNC.pending),false); assert.deepEqual(pc.errors.concat(phone.errors),[]); await a.close(); await b.close(); });

test('sync: edits made offline are merged when the connection returns',async()=>{
  const cloud=new Cloud(base('A')), c=await device(inStep(cloud)); let p=await c.open(); cloud.down=true;
  await rename(p,'OFFLINE',2,3); await p.waitForTimeout(500); await p.close();
  cloud.set(base('B',d=>{d.playthroughs[0].party[0].nick='REMOTE';})); cloud.down=false;
  p=await c.open(); await until(()=>cloud.pushes===1,'the merged copy to be sent');
  assert.equal(await nick(p,2,3),'OFFLINE'); assert.equal(await nick(p,0,0),'REMOTE');
  assert.equal(cloudNick(cloud,2,3),'OFFLINE'); assert.equal(cloudNick(cloud,0,0),'REMOTE'); await c.close(); });

for(const side of ['cloud','here']) test('sync: the same Pokémon changed twice asks, then keeps '+side,async()=>{
  const cloud=new Cloud(base('A')), c=await device(inStep(cloud)), p=await c.open(); cloud.down=true;
  await rename(p,'MINE'); await rename(p,'ONLY HERE',4,4); await p.waitForTimeout(450);
  cloud.set(base('B',d=>{d.playthroughs[0].party[0].nick='THEIRS'; d.playthroughs[5].party[5].nick='ONLY THERE';})); cloud.down=false;
  await p.evaluate(()=>pollRemote()); await p.click('#dPull');
  assert.match(await p.textContent('#modalBox'),/MINE or THEIRS in Crystal/); assert.equal(await nick(p),'MINE','nothing changes before the answer');
  await p.click(side==='cloud'?'#w_cloud':'#w_here'); await until(()=>cloud.pushes===1,'the result to be sent');
  const want=side==='cloud'?'THEIRS':'MINE';
  assert.equal(await nick(p),want); assert.equal(cloudNick(cloud),want);
  for(const [r,s,n] of [[4,4,'ONLY HERE'],[5,5,'ONLY THERE']]){ assert.equal(await nick(p,r,s),n); assert.equal(cloudNick(cloud,r,s),n); }
  assert.ok(await p.evaluate(()=>!!backupInfo),'the replaced copy is kept'); await c.close(); });

test('sync: Pull in the "newer data" prompt works',async()=>{
  const cloud=new Cloud(base('B',d=>{d.playthroughs[0].party[0].nick='REMOTE';})), c=await device(inStep(cloud,{auto:false})), p=await c.open();
  await until(()=>p.isVisible('#dPull'),'the prompt'); assert.equal(await nick(p),base().playthroughs[0].party[0].nick);
  await p.click('#dPull'); await until(async()=>await nick(p)==='REMOTE','the pull');
  await p.waitForTimeout(2600); assert.equal(await p.isVisible('#dPull'),false); await c.close(); });

test('sync: manual Pull keeps unsent edits, and can drop them on request',async()=>{
  const cloud=new Cloud(base('B',d=>{d.playthroughs[0].party[0].nick='REMOTE';})), c=await device(inStep(cloud,{auto:false})), p=await c.open();
  await rename(p,'UNSENT',3,3); await p.evaluate(()=>syncPull());
  assert.equal(await nick(p),'REMOTE'); assert.equal(await nick(p,3,3),'UNSENT'); assert.equal(cloud.pushes,0);
  await p.evaluate(()=>syncPull()); await p.click('#mOk'); await until(async()=>await nick(p,3,3)!=='UNSENT','the cloud copy'); await c.close(); });

test('sync: a new device takes the cloud copy, it never replaces it',async()=>{
  for(const auto of [true,false]){
    const cloud=new Cloud(base('B',d=>{d.playthroughs[0].party[0].nick='REAL';})), c=await device({cloud}), p=await c.open();
    await p.evaluate(auto=>{ syncSettings(); $('s_tok').value='TEST'; $('s_gist').value='https://gist.github.com/someone/abc123'; $('s_auto').checked=auto; return $('s_save').onclick(); },auto);
    if(!auto){ await p.evaluate(()=>syncPush()); }
    await until(async()=>await nick(p)==='REAL','the cloud copy'); assert.equal(await p.evaluate(()=>SYNC.gist),'abc123');
    assert.equal(cloudNick(cloud),'REAL'); await c.close(); } });

test('sync: a device with its own unsynced archive is asked which to use',async()=>{
  const cloud=new Cloud(base('B',d=>{d.playthroughs[0].party[0].nick='REAL';})), c=await device({cloud,archive:base('X',d=>{d.playthroughs[0].party[0].nick='OTHER';})}), p=await c.open();
  await p.evaluate(()=>{ Object.assign(SYNC,{token:'TEST',gist:'abc123',auto:true}); return pollRemote(); });
  assert.equal(await nick(p),'OTHER'); assert.equal(cloud.pushes,0); await p.click('#dPull'); await p.click('#w_cloud');
  await until(async()=>await nick(p)==='REAL','the choice'); await p.evaluate(()=>restoreBackup()); assert.equal(await nick(p),'OTHER'); await c.close(); });

test('sync: creating a gist raises no false alarm',async()=>{
  const cloud=new Cloud(), c=await device({cloud}), p=await c.open();
  await p.evaluate(()=>{ syncSettings(); $('s_tok').value='TEST'; return $('s_create').onclick(); });
  await p.evaluate(()=>{ $('s_close').click(); return pollRemote(); });
  assert.deepEqual(await p.evaluate(()=>[SYNC.gist,!!remoteDoc,SYNC.pending]),['newgist',false,false]); await c.close(); });

test('sync: a push whose reply is lost is recognised as our own',async()=>{
  const cloud=new Cloud(base('A')), c=await device(inStep(cloud)); let p=await c.open();
  cloud.loseReply=true; await rename(p,'SENT'); await p.evaluate(()=>save().then(()=>syncPush({quiet:true}))); assert.equal(cloudNick(cloud),'SENT');
  cloud.loseReply=false; await p.close(); p=await c.open(); await p.evaluate(()=>pollRemote());
  assert.equal(await p.evaluate(()=>!!remoteDoc||!!remoteClash),false); await until(()=>p.evaluate(()=>!SYNC.pending),'things to settle'); await c.close(); });

test('sync: records are not swapped under an open sheet',async()=>{
  const cloud=new Cloud(base('A')), c=await device(inStep(cloud)), p=await c.open();
  await p.evaluate(()=>{ openMon(DATA.playthroughs[0].party[0].uid,true); $('f_nick').value='TYPED'; });
  cloud.set(base('B',d=>{d.playthroughs[1].party[1].nick='REMOTE';})); await p.evaluate(()=>pollRemote());
  assert.notEqual(await nick(p,1,1),'REMOTE'); await p.evaluate(()=>$('f_save').onclick());
  await until(async()=>await nick(p,1,1)==='REMOTE','the update once the sheet closed'); assert.equal(await nick(p),'TYPED'); await c.close(); });

test('sync: upgrading from the old version keeps edits it never sent',async()=>{
  const old={token:'TEST',gist:'abc123',auto:true,lastSeen:'A',lastAt:'2026-01-01T00:00:00.000Z',etag:'"x"',pending:undefined,sending:undefined};
  const cloud=new Cloud(base('A')), c=await device({cloud,archive:base('2026-01-01T01:00:00.000Z',d=>{d.playthroughs[0].party[0].nick='UNSENT';}),sync:old}), p=await c.open();
  await until(()=>cloud.pushes===1,'the unsent edit'); assert.equal(cloudNick(cloud),'UNSENT'); assert.equal(await nick(p),'UNSENT'); await c.close(); });

test('sync: a damaged cloud copy is never taken, and can be replaced',async()=>{
  const cloud=new Cloud(base('A')), c=await device(inStep(cloud,{auto:false})), p=await c.open(); cloud.set({saved:'Z',playthroughs:[{game:'x'}]});
  await p.evaluate(()=>syncPull()); assert.equal(await p.evaluate(()=>DATA.playthroughs.length),48);
  await p.evaluate(()=>syncPush()); await p.click('#mOk'); await until(()=>cloud.pushes===1,'the replacement'); assert.equal(cloud.doc.playthroughs.length,48); await c.close(); });

test('save: an edit survives the app being closed straight away',async()=>{
  const c=await device(); let p=await c.open(); await rename(p,'QUICK'); await p.close(); p=await c.open(); assert.equal(await nick(p),'QUICK');
  await p.evaluate(()=>{ flush=()=>{}; }); await rename(p,'KILLED'); await p.waitForTimeout(150); await p.close(); p=await c.open(); assert.equal(await nick(p),'KILLED','no goodbye from the browser, as when a phone kills the app'); await c.close(); });

test('save: a stream of look-ups neither delays nor floods it',async()=>{
  const c=await device(), p=await c.open(); const r=await p.evaluate(async()=>{ let n=0; const set=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){ if(k.endsWith('archive:v1')) n++; return set.call(this,k,v); };
    for(let i=0;i<60;i++){ touchCache(); if(i===10) touch(); await new Promise(r=>setTimeout(r,60)); } return n; }); assert.ok(r>=2&&r<=4,r+' saves'); await c.close(); });

test('save: a second tab picks up the first one\'s edits instead of undoing them',async()=>{
  const c=await device({archive:base()}), a=await c.open(), b=await c.open();
  await rename(a,'FROM A',0,0); await until(async()=>await nick(b,0,0)==='FROM A','the other tab to notice');
  await rename(b,'FROM B',1,1); await b.waitForTimeout(500); const p=await c.open();
  assert.equal(await nick(p,0,0),'FROM A'); assert.equal(await nick(p,1,1),'FROM B'); await c.close(); });

test('save: a full disk is reported',async()=>{
  const c=await device(), p=await c.open(); await p.evaluate(()=>{ Storage.prototype.setItem=()=>{throw new Error('QuotaExceeded');}; touch(); });
  await until(()=>p.evaluate(()=>/could not save/i.test($('dock').textContent)),'the warning'); assert.ok(await p.evaluate(()=>$('moreBtn').classList.contains('alert'))); await c.close(); });

const importFile=async(p,body)=>{ const [f]=await Promise.all([p.waitForEvent('filechooser'),p.evaluate(()=>importJSON())]); await f.setFiles({name:'copy.json',mimeType:'application/json',buffer:Buffer.from(body)}); await p.waitForTimeout(200); };
test('import: asks first, then can be undone or restored',async()=>{
  const c=await device({archive:base()}), p=await c.open(), was=await nick(p);
  await importFile(p,JSON.stringify(base('2026-02-02T00:00:00.000Z',d=>{d.playthroughs[0].party[0].nick='IMPORTED';})));
  assert.match(await p.textContent('#modalBox'),/48 playthroughs/); assert.equal(await nick(p),was); await p.click('#mNo'); assert.equal(await nick(p),was);
  await importFile(p,JSON.stringify(base('C',d=>{d.playthroughs[0].party[0].nick='IMPORTED';}))); await p.click('#mOk'); assert.equal(await nick(p),'IMPORTED');
  await p.click('#dUndo'); assert.equal(await nick(p),was); await c.close(); });

test('import: junk changes nothing',async()=>{
  const c=await device({archive:base()}), p=await c.open();
  for(const junk of ['not json','[]','{"playthroughs":[{"game":"x"}]}','{"playthroughs":[],"pool":{}}']){ await importFile(p,junk); assert.match(await p.textContent('#dock'),/nothing was changed/); }
  assert.deepEqual(await p.evaluate(()=>[DATA.playthroughs.length,DATA.pool.length]),[48,291]);
  /* a sound archive with nonsense in its look-ups goes in whole, not halfway */
  await importFile(p,JSON.stringify(base('C',d=>{ d.playthroughs[0].party[0].nick='IMPORTED'; Object.assign(d,{base:{dexes:'abc',extra:5,maxDex:'x'},avail:[1],comp:'x',baseStats:7,altForms:{a:1},logos:[],gameMeta:null}); }))); await p.click('#mOk');
  assert.equal(await p.evaluate(()=>DATA.playthroughs[0].party[0].nick),'IMPORTED'); await p.waitForTimeout(400); assert.deepEqual(p.errors,[]); assert.match(await p.textContent('#saveTxt'),/Saved/); await c.close(); });

test('import: a hostile file cannot run code',async()=>{
  const c=await device({archive:base(),sync:{auto:false,pending:false},cloud:new Cloud(base('A'))}), p=await c.open(), x='"><img src=x onerror="window.__ran=1">';
  await importFile(p,JSON.stringify(base('C',d=>{ d.logos.Crystal='x" onerror="window.__ran=1" y="'; d.gameColors.Crystal={hex:x,accent:x,src:'manual'}; d.gameColors.Ruby={hex:'#123456',accent:x,src:x};
    Object.assign(d.playthroughs[0].party[0],{uid:x,dex:x,nick:x,species:x,t1:x,capture:x,nature:x,iv:[x,1,2,3,4,5],ev:[x]}); d.playthroughs[1].game=x; Object.assign(d.pool[0],{uid:x,formDex:x,species:x});
    d.gameMeta={Ruby:{gen:x,dex:x}}; d.comp={butterfree:{vgc:{m:[x],ev:[x],iv:[x],a:x},rib:{1:{m:x,src:x}}}}; d.baseStats={12:[x,1,1,1,1,1]}; d.altForms={venusaur:[{id:x,label:x,t1:x}]}; d.base.extra=[{name:x,label:x}]; d.avail[x]=['a']; })));
  await p.click('#mOk');
  await p.evaluate(async()=>{ const wait=()=>new Promise(r=>setTimeout(r,60)); for(const v of ['parties','pool','comp','stats','settings']){ show(v); await wait(); }
    for(const m of [DATA.playthroughs[0].party[0],DATA.playthroughs[1].party[0],DATA.pool[0]]) for(const edit of [false,true]){ openMon(m.uid,edit); await wait(); closeSheet(); }
    for(const f of [()=>vgcSheet('Butterfree'),()=>ribbonSheet('Butterfree',1),()=>runSheet(0),()=>runSheet(1)]){ f(); await wait(); closeSheet(); }
    toast(DATA.playthroughs[1].game,()=>{}); syncSettings(); await syncDiagnose($('s_note')); await wait(); });
  assert.equal(await p.evaluate(()=>window.__ran||0),0); assert.deepEqual(p.errors,[]); await c.close(); });

/* The merge is the one place where a mistake would lose work quietly, so it is run against a
   thousand random pairs of edits rather than a few chosen ones. */
test('merge: random edits on two devices never lose, double or invent anything',async()=>{
  const c=await device(), p=await c.open();
  const r=await p.evaluate(()=>{ let seed=7; const rnd=n=>{ seed=(seed*1103515245+12345)&0x7fffffff; return seed%n; };
    const small=()=>{ const s=JSON.parse(JSON.stringify(snapshot())); s.playthroughs=s.playthroughs.slice(0,5).concat(s.playthroughs.slice(-2)); s.pool=s.pool.slice(0,30); s.comp={butterfree:{rib:{1:{m:['Tackle']}},vgc:{a:'Compound Eyes'}}}; return s; };
    const B=small(), clone=o=>JSON.parse(JSON.stringify(o)), blank=()=>({uid:uid(),species:''}); let made=0;
    const ops=[ d=>{const m=any(d);if(m)m.nick='n'+(++made);}, d=>{const m=any(d);if(m){m.iv=[31,31,31,31,31,rnd(32)];}},
      d=>{const a=seat(d),b=seat(d);const t=a.p[a.i];a.p[a.i]=b.p[b.i];b.p[b.i]=t;}, d=>{const a=full(d),b=empty(d);if(a&&b){b.p[b.i]=a.p[a.i];a.p[a.i]=blank();}},
      d=>{const a=full(d);if(a)a.p[a.i]=blank();}, d=>{const b=empty(d),src=d.pool[rnd(d.pool.length)];if(b&&src&&!d.playthroughs.some(p=>p.party.some(m=>m.species===src.species)))b.p[b.i]={...src,uid:uid()};},
      d=>{const m=d.pool[rnd(d.pool.length)];if(m)m.nick='p'+(++made);}, d=>{if(d.pool.length)d.pool.splice(rnd(d.pool.length),1);}, d=>{d.pool.push({uid:uid(),species:'Added '+(++made),dex:1});},
      d=>{d.comp['s'+rnd(4)]={rib:{[1+rnd(9)]:{m:['m'+(++made)]}}};}, d=>{delete d.comp.butterfree;}, d=>{d.logos['L'+rnd(3)]='u'+(++made);},
      d=>{const r=d.playthroughs[rnd(d.playthroughs.length)];if(r)r.game='Run '+(++made);}, d=>{if(d.playthroughs.length>2)d.playthroughs.splice(rnd(d.playthroughs.length),1);},
      d=>{d.playthroughs.push({game:'New '+(++made),party:Array.from({length:6},blank)});} ];
    const seats=d=>d.playthroughs.flatMap(r=>r.party.map((m,i)=>({p:r.party,i,m}))), pick=a=>a[rnd(a.length)];
    const seat=d=>pick(seats(d)), full=d=>pick(seats(d).filter(s=>s.m.species)), empty=d=>pick(seats(d).filter(s=>!s.m.species)), any=d=>{const s=full(d);return s&&s.m;};
    const edit=n=>{ const d=clone(B); for(let i=0;i<n;i++) pick(ops)(d); return d; };
    const who=d=>d.playthroughs.flatMap(r=>r.party).filter(m=>m.species), count=(d,f)=>{const c={};who(d).forEach(m=>{const k=f(m);c[k]=(c[k]||0)+1;});return c;};
    const bad=[], say=(n,why)=>{ if(bad.length<5) bad.push('case '+n+': '+why); }, flat=d=>{const o={};pieces(cleanDoc(d)).forEach((v,k)=>o[k]=v.c);return o;}, eq=(a,b)=>canon(flat(a))===canon(flat(b));
    let clashes=0, clean=0;
    const healthy=(n,d,m,t,label)=>{ try{checkArchive(d);}catch(e){say(n,label+' is not an archive');}
      const cu=count(d,x=>x.uid), mu=count(m,x=>x.uid), tu=count(t,x=>x.uid);
      for(const k in cu) if(cu[k]>1) say(n,label+' seats '+k+' twice'); for(const k in mu) if(tu[k]&&!cu[k]) say(n,label+' lost '+who(m).find(x=>x.uid===k).species);
      for(const k in cu) if(!mu[k]&&!tu[k]) say(n,label+' invented someone'); if(new Set(d.playthroughs.map(p=>p.game)).size<d.playthroughs.length) say(n,label+' repeats a run'); };
    for(let n=0;n<1000;n++){ const m=edit(1+rnd(4)), t=edit(1+rnd(4));
      if(n<150){ const a=mergeArchives(B,B,t), b=mergeArchives(B,m,B); if(!a.doc||!eq(a.doc,t)||a.more) say(n,'only theirs changed, result differs'); if(!b.doc||!eq(b.doc,m)) say(n,'only mine changed, result differs'); }
      const r=mergeArchives(B,m,t);
      if(r.clash) clashes++; else { clean++; healthy(n,r.doc,m,t,'merge'); const fb=flat(B),fm=flat(m),ft=flat(t),fr=flat(r.doc);
        for(const k of new Set([...Object.keys(fm),...Object.keys(ft),...Object.keys(fb)])){ const want=(fm[k]||'')===(fb[k]||'')?ft[k]:fm[k]; if((fr[k]||'')!==(want||'')) say(n,k+' is '+fr[k]+' not '+want); } }
      for(const side of ['mine','theirs']){ const s=mergeArchives(B,m,t,side); if(!s.doc){say(n,side+' did not settle it');continue;} healthy(n,s.doc,m,t,side);
        if(!r.clash&&!eq(s.doc,r.doc)) say(n,side+' changed a clean merge'); } }
    return {bad,clashes,clean}; });
  assert.deepEqual(r.bad,[]); assert.ok(r.clashes>50&&r.clean>50,JSON.stringify(r)); await c.close(); });
};
