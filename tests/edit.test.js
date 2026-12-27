/* Editing, moving, undoing, and the ribbon and VGC sheets. */
module.exports=({test,assert,device,until,base,DATA,CORS})=>{
const run=(p,g)=>p.evaluate(g=>DATA.playthroughs.findIndex(x=>x.game===g),g);
const pool=p=>p.evaluate(()=>JSON.stringify(DATA.pool.map(r=>[r.uid,r.species,r.nick||''])));
const say=p=>p.textContent('#dock');
/* open the editor on a record, fill fields in, press Apply */
const edit=(p,uid,fields)=>p.evaluate(([uid,f])=>{ openMon(uid,true); for(const k in f){ const e=$(k); if(e.type==='checkbox') e.checked=f[k]; else e.value=f[k]; } return $('f_save').onclick(); },[uid,fields]);
const rec=(p,uid)=>p.evaluate(uid=>JSON.parse(JSON.stringify(findRec(uid).rec)),uid);
const first=(p,r=0,s=0)=>p.evaluate(([r,s])=>DATA.playthroughs[r].party[s].uid,[r,s]);
const online=p=>until(()=>p.evaluate(()=>LIVE),'PokéAPI');

test('undo: a deleted Pool entry comes back in its own place',async()=>{
  const c=await device(), p=await c.open(), was=await pool(p);
  await p.evaluate(()=>{ openMon(DATA.pool[5].uid,true); $('f_del').click(); $('mOk').click(); }); assert.notEqual(await pool(p),was);
  await p.click('#dUndo'); assert.equal(await pool(p),was); await c.close(); });

test('undo: Send to Pool takes back only what it did',async()=>{
  const c=await device(), p=await c.open(), was=await pool(p);
  for(const inPool of [true,false]){
    const uid=await p.evaluate(yes=>{ const have=new Set(DATA.pool.map(x=>slug(x.species))); const m=DATA.playthroughs.flatMap(x=>x.party).find(m=>m.nick&&have.has(slug(m.species))===yes); openMon(m.uid,true); $('f_move').click(); return m.uid; },inPool);
    assert.notEqual(await pool(p),was); await p.click('#dUndo'); assert.equal(await pool(p),was); assert.ok((await rec(p,uid)).species); }
  await c.close(); });

test('move: "Add here" moves the same Pokémon, details and all',async()=>{
  const c=await device(), p=await c.open(), uid=await first(p,2,0), was=await rec(p,uid); assert.ok(was.nick&&was.nature&&was.iv&&was.capture);
  await p.evaluate(uid=>pick(uid),uid); await p.evaluate(i=>placeInto(i),await run(p,'Waves'));
  assert.deepEqual(await rec(p,uid),was); assert.equal(await p.evaluate(uid=>findRec(uid).run.game,uid),'Waves'); assert.equal(await p.evaluate(()=>DATA.playthroughs[2].party[0].species),'');
  await p.click('#dUndo'); assert.equal(await p.evaluate(uid=>findRec(uid).run.game,uid),await p.evaluate(()=>DATA.playthroughs[2].game)); await c.close(); });

test('move: a trip through the Pool keeps nickname, nature, IVs and Z-A',async()=>{
  const c=await device(), p=await c.open();
  const r=await p.evaluate(()=>{ const m=DATA.playthroughs.flatMap(x=>x.party).find(m=>m.za&&m.nick&&m.iv&&!isRestricted(m.species)), want=[m.species,m.nick,m.nature,m.iv,m.capture,true];
    openMon(m.uid,true); $('f_move').click(); const e=DATA.pool.find(x=>slug(x.species)===slug(m.species)); addRule='off';
    pick(e.uid); placeInto(DATA.playthroughs.findIndex(x=>x.game==='Winds')); const n=DATA.playthroughs.find(x=>x.game==='Winds').party.find(x=>slug(x.species)===slug(m.species)); return [want,[n.species,n.nick,n.nature,n.iv,n.capture,n.za]]; });
  assert.deepEqual(r[1],r[0]); await c.close(); });

test('edit: a new species brings its own number, typing and availability',async()=>{
  const c=await device(), p=await c.open(); await online(p); const uid=await first(p), was=await rec(p,uid);
  await edit(p,uid,{f_sp:'pikachu'}); const r=await rec(p,uid);
  assert.deepEqual([r.species,r.dex,r.t1,r.t2,r.firstGen,r.finalGen],['Pikachu',25,'Electric','','Generation 1','Generation 1']);
  assert.deepEqual([r.nick,r.nature,r.iv,r.capture],[was.nick,was.nature,was.iv,was.capture],'what belongs to the individual stays');
  assert.deepEqual([r.swsh,r.sv],await p.evaluate(()=>{const o={species:'Pikachu',dex:25};applyLive(o);return [o.swsh,o.sv];}));
  assert.deepEqual(r.avManual,DATA.playthroughs.flatMap(x=>x.party).find(m=>m.species==='Pikachu').avManual,'hand-set flags are Pikachu\'s, not Typhlosion\'s'); await c.close(); });

test('edit: filling an empty slot looks the species up',async()=>{
  const c=await device(), p=await c.open(); await online(p); const uid=await p.evaluate(()=>DATA.playthroughs.find(x=>x.game==='Winds').party.find(m=>!m.species).uid);
  await edit(p,uid,{f_sp:'Quilava'}); const r=await rec(p,uid); assert.deepEqual([r.dex,r.t1,r.firstGen],[156,'Fire','Generation 2']);
  await edit(p,uid,{f_sp:'Hisuian Arcanine'}); const h=await rec(p,uid); assert.deepEqual([h.dex,h.t1,h.t2,h.firstGen],[59,'Fire','Rock','Generation 8']); assert.ok(h.formDex>10000); await c.close(); });

test('edit: offline, it says what it could not find instead of keeping the old species\' data',async()=>{
  const c=await device({offline:true}), p=await c.open(), uid=await first(p);
  await edit(p,uid,{f_sp:'Quilava'}); assert.deepEqual(await rec(p,uid).then(r=>[r.dex,r.t1]),[156,'']);
  await edit(p,uid,{f_sp:'Butterfree'}); assert.deepEqual(await rec(p,uid).then(r=>[r.dex,r.t1,r.t2]),[12,'Bug','Flying']);
  await edit(p,uid,{f_sp:'Nosuchmon'}); assert.deepEqual(await rec(p,uid).then(r=>[r.dex,r.t1]),[null,'']); assert.match(await say(p),/wasn’t found/); await c.close(); });

test('edit: what is typed by hand wins, and only that is pinned',async()=>{
  const c=await device(), p=await c.open(); await online(p); const uid=await first(p);
  await edit(p,uid,{f_sp:'Pikachu',f_dex:'999',f_t2:'Fairy'}); assert.deepEqual(await rec(p,uid).then(r=>[r.dex,r.t2]),[999,'Fairy']);
  const b=await first(p,1,1); await edit(p,b,{f_nick:'Just a name'}); assert.equal(JSON.stringify((await rec(p,b)).avManual||null),JSON.stringify(base().playthroughs[1].party[1].avManual||null));
  const was=(await rec(p,b)).sv; await edit(p,b,{f_av_sv:!was}); assert.equal((await rec(p,b)).avManual.sv,!was); await p.evaluate(()=>applyCached()); assert.equal((await rec(p,b)).sv,!was); await c.close(); });

test('edit: IVs left blank stay unknown',async()=>{
  const c=await device(), p=await c.open(), uid=await first(p); await edit(p,uid,{f_iv0:'31',f_iv1:'',f_iv2:'0',f_iv3:'',f_iv4:'',f_iv5:''});
  assert.deepEqual((await rec(p,uid)).iv,[31,null,0,null,null,null]); await p.evaluate(uid=>openMon(uid),uid); assert.match(await p.textContent('#sheet'),/31 \/ \? \/ 0 \/ \? \/ \? \/ \?/); await c.close(); });

test('rules: one Ultra Beast, Paradox or Rotom per party, however it gets there',async()=>{
  const c=await device(), p=await c.open(); await online(p); const w=await run(p,'Winds');
  const [a,b]=await p.evaluate(w=>{ const r=DATA.playthroughs[w].party; r[1]=toParty(DATA.pool.concat(...DATA.playthroughs.map(x=>x.party)).find(m=>m.species==='Rotom')); return [r[1].uid,r[2].uid]; },w);
  await edit(p,b,{f_sp:'Iron Valiant'}); assert.match(await say(p),/already has Rotom/); assert.equal((await rec(p,b)).species,'');
  await p.evaluate(([a,b])=>{ closeSheet(); pick(a); pick(b); },[a,b]); assert.equal(await p.evaluate(w=>DATA.playthroughs[w].party[2].species,w),'Rotom','reordering its own party is fine'); await c.close(); });

test('edit: a look-up that finishes late cannot write into another sheet',async()=>{
  const c=await device(), p=await c.open(); await online(p); const [a,b]=[await first(p),await first(p,1,0)], was=await rec(p,b);
  await p.evaluate(async([a,b])=>{ openMon(a,true); $('f_sp').value='Quilava'; const slow=$('f_save').onclick(); openMon(b,true); await slow; },[a,b]);
  assert.deepEqual(await rec(p,b),was); assert.equal((await rec(p,a)).species,base().playthroughs[0].party[0].species); await c.close(); });

test('keys: "/" can be typed, and still jumps to the search box otherwise',async()=>{
  const c=await device(), p=await c.open(); await p.evaluate(()=>runSheet(0)); await p.fill('#r_url',''); await p.focus('#r_url'); await p.keyboard.type('https://x.test/a.png');
  assert.equal(await p.inputValue('#r_url'),'https://x.test/a.png'); await p.evaluate(()=>closeSheet()); await p.evaluate(()=>document.activeElement.blur()); await p.keyboard.press('/');
  assert.equal(await p.evaluate(()=>document.activeElement.id),'q'); assert.equal(await p.inputValue('#q'),''); await c.close(); });

const sets=o=>(u=>u.includes('data.pkmn.cc')?{status:200,headers:{...CORS,'content-type':'application/json'},body:JSON.stringify(u.endsWith('gen9.json')||u.endsWith('gen5.json')?o:{})}:null);
test('ribbons: "fill all" waits for the answer',async()=>{
  const c=await device({route:sets({Butterfree:{ou:{Lead:{moves:['Sleep Powder']}}}})}), p=await c.open(); await p.evaluate(()=>{ show('comp'); $('compFillAll').click(); }); await p.waitForTimeout(300);
  assert.deepEqual(await p.evaluate(()=>[ribRunning,Object.keys(packComp(DATA.comp)).length]),[false,0]); await p.click('#mNo'); await p.waitForTimeout(200); assert.equal(await p.evaluate(()=>ribRunning),false);
  await p.evaluate(()=>$('compFillAll').click()); await p.click('#mOk'); await until(()=>p.evaluate(()=>!ribRunning&&!!compRead('Butterfree').rib),'the fill'); assert.deepEqual(await p.evaluate(()=>Object.keys(compRead('Butterfree').rib)),['5','9']); await c.close(); });

test('ribbons: "replace all" picks better formats and drops moves borrowed from another form',async()=>{
  const set=(...m)=>({A:{moves:m}}), data={Butterfree:{'1v1':set('Odd'),ou:set('Good')},Tauros:{pu:set('Body Slam','Iron Head')},Arcanine:{uu:set('Flare Blitz')}};
  const c=await device({route:u=>u.includes('data.pkmn.cc')?{status:200,headers:{...CORS,'content-type':'application/json'},body:JSON.stringify(/gen[89]\.json$/.test(u)?data:{})}:null}), p=await c.open();
  const r=await p.evaluate(async()=>{ const old=(sp,g,m,src)=>setRib(sp,g,{m,i:'',a:'',src});
    old('Butterfree',9,['Odd'],'Smogon gen9 1v1 \u00b7 A'); old('Paldean Tauros',9,['Body Slam','Iron Head'],'Smogon gen9 pu \u00b7 A');            // what the old version stored
    old('Hisuian Arcanine',8,['Flare Blitz','My own pick'],'Smogon gen8 uu \u00b7 A'); old('Hisuian Goodra',8,['Typed'],'manual');          // changed or typed by hand: not ours to remove
    await fillEveryRibbon(null,true); const m=(sp,g)=>((compRead(sp).rib||{})[g]||{m:null}).m; return [m('Butterfree',9)[0],m('Paldean Tauros',9),m('Hisuian Arcanine',8)[1],m('Hisuian Goodra',8)[0]]; });
  assert.deepEqual(r,['Good',null,'My own pick','Typed']); await c.close(); });

test('ribbons: a league cleared and typed in again is saved',async()=>{
  const c=await device(), p=await c.open(), type=m=>p.evaluate(m=>{ $('rb_m0').value=m; $('rb_save').click(); },m);
  await p.evaluate(()=>ribbonSheet('Butterfree',5)); await type('Gust'); await p.evaluate(()=>$('rb_clear').click()); await p.waitForTimeout(900); await type('Tackle'); assert.equal(await p.inputValue('#rb_m0'),'Tackle');
  await p.waitForTimeout(500); const q=await c.open(); assert.equal(await q.evaluate(()=>compRead('Butterfree').rib[5].m[0]),'Tackle'); await c.close(); });

test('VGC: a set with only a nature and notes is kept',async()=>{
  const c=await device(), p=await c.open(); await p.evaluate(()=>{ vgcSheet('Butterfree'); $('vg_nat').value='Timid'; $('vg_notes').value='lead'; $('vg_save').click(); }); await p.waitForTimeout(500);
  const q=await c.open(); assert.deepEqual(await q.evaluate(()=>{const v=compRead('Butterfree').vgc; return [v.nat,v.notes];}),['Timid','lead']); await c.close(); });

test('VGC: a filled-in spread replaces the old one, IVs included',async()=>{
  const c=await device({route:sets({Butterfree:{vgc2025:{A:{moves:['a','b','c','d'],evs:{hp:4,atk:252,spe:252},ivs:{spa:0},nature:'Jolly'}}}})}), p=await c.open();
  await p.evaluate(()=>{ vgcSheet('Butterfree'); [252,0,0,252,4,0].forEach((v,i)=>$('ev'+i).value=v); return $('vg_smo').onclick(); });
  assert.deepEqual(await p.evaluate(()=>[0,1,2,3,4,5].map(i=>[+$('ev'+i).value,+$('vi'+i).value])),[[4,31],[252,31],[0,31],[0,0],[0,31],[252,31]]);
  const total=n=>p.evaluate(n=>{ vgcSheet('Butterfree'); n.forEach((v,i)=>$('ev'+i).value=v); $('vg_save').click(); return $('dock').textContent; },n);
  assert.match(await total([252,252,8,0,0,0]),/more than 510/); assert.match(await total([252,252,6,0,0,0]),/VGC set saved/); await c.close(); });

test('runs: a picked colour stays, an untouched one comes from the ball',async()=>{
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#008000"/></svg>';
  const c=await device({route:u=>u.includes('ball.test')?{status:200,headers:{...CORS,'content-type':'image/svg+xml'},body:svg}:null}); let p=await c.open();
  const save=(i,url,hex)=>p.evaluate(([i,u,h])=>{ runSheet(i); $('r_url').value=u; if(h) $('r_hex').value=h; return $('r_save').onclick(); },[i,url,hex]);
  await save(0,'https://ball.test/a.svg','#ff0000'); await save(1,'https://ball.test/b.svg'); const colours=()=>p.evaluate(()=>[0,1].map(i=>gcol(DATA.playthroughs[i].game)));
  assert.deepEqual(await colours(),['#ff0000','#008000']); await p.waitForTimeout(500); p=await c.open(); await p.waitForTimeout(500); assert.deepEqual(await colours(),['#ff0000','#008000']); await c.close(); });

test('runs and Pool: no second copy under the same name',async()=>{
  const c=await device(), p=await c.open(); await p.evaluate(()=>{ runSheet(null); $('r_name').value='crystal'; return $('r_save').onclick(); }); assert.match(await say(p),/already a run called/); assert.equal(await p.evaluate(()=>DATA.playthroughs.length),48);
  await p.evaluate(()=>{ closeSheet(); EDIT=true; show('pool'); $('addPool').click(); $('mIn').value='butterfree'; $('mOk').click(); }); await p.waitForTimeout(200); assert.match(await say(p),/Butterfree is already in the archive/); assert.equal(await p.evaluate(()=>DATA.pool.length),291); await c.close(); });
};
