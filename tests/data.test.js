/* What the archive says about Pokémon: availability, forms, rules and counts.
   showdown.json holds, for every species in the archive, its Showdown name and what it can do:
   1 = Sword/Shield accepts it, 2 = Scarlet/Violet accepts it, 4 = Mega Evolution, 8 = Gigantamax.
   It was generated from Pokémon Showdown's data (@pkmn/dex 0.11.3). */
const SHOWDOWN=require('./showdown.json');
module.exports=({test,assert,device,until,base,DATA,CORS})=>{
const online=p=>until(()=>p.evaluate(()=>LIVE),'PokéAPI');

test('data: every species agrees with Showdown',async()=>{
  const c=await device({offline:true}), p=await c.open();
  const mine=await p.evaluate(()=>speciesIndex(false).filter(r=>r.dex).map(r=>[r.species,(r.swsh?1:0)+(r.sv?2:0)+(r.mega?4:0)+(r.gmax?8:0)]));
  assert.ok(mine.length>500); assert.deepEqual(mine.filter(([sp,f])=>SHOWDOWN[sp][1]!==f),[]);
  const names=await p.evaluate(()=>speciesIndex(true).filter(r=>r.dex).map(r=>[r.species,smoKeys(r.species)])), real=new Set(Object.values(SHOWDOWN).map(v=>v[0]));
  assert.deepEqual(names.filter(([sp,k])=>k.find(x=>real.has(x))!==SHOWDOWN[sp][0]),[]);
  assert.deepEqual(await p.evaluate(()=>speciesIndex(false).filter(r=>r.dex&&!inSwitchEra(r)).map(r=>r.species)),[],'everything in the archive is in some Switch game'); await c.close(); });

const LISTS={'lumiose-city':['swellow','raticate','rotom'],hyperspace:['fearow'],'kalos-central':['pikachu'],'kalos-coastal':['heliolisk'],'kalos-mountain':['sableye']};
test('data: lists the archive lacks are fetched once, and only add to the Z-A ticks',async()=>{
  const log=[], c=await device({dexes:LISTS,log}); let p=await c.open(); const za=()=>p.evaluate(()=>Object.fromEntries(speciesIndex(false).map(r=>[r.species,!!r.za]))), was=Object.fromEntries([...DATA.playthroughs.flatMap(p=>p.party),...DATA.pool].map(r=>[r.species,!!r.za]));
  await online(p); const now=await za(); for(const s in was) if(was[s]) assert.ok(now[s],s+' lost its Z-A tick'); assert.ok(now.Swellow&&now.Fearow&&now['Heat Rotom']); assert.equal(now['Alolan Raticate'],was['Alolan Raticate'],'a species list says nothing about regional forms');
  assert.deepEqual(log.filter(u=>/^pokedex\/[a-z]/.test(u)).sort(),Object.keys(LISTS).map(n=>'pokedex/'+n).sort()); await until(()=>p.evaluate(()=>$('saveTxt').textContent==='Saved'),'the lists to be saved'); log.length=0;
  p=await c.open(); await online(p); assert.deepEqual(log.filter(u=>/^pokedex\/[a-z]/.test(u)),[]); await c.close(); });

test('data: a refresh that half fails keeps the old lists',async()=>{
  const c=await device({failDex:['galar','paldea']}), p=await c.open(), count=()=>p.evaluate(()=>['swsh','pla','sv','za'].map(k=>DATA.pool.filter(r=>r[k]).length)); await online(p);
  const was=await count(); await p.evaluate(()=>enrich(true)); assert.deepEqual(await count(),was); assert.match(await p.textContent('#dock'),/didn't load/); await c.close(); });

test('data: the Pokédex rule knows its games, and never blocks on a list it lacks',async()=>{
  for(const dexes of [LISTS,{}]){ const c=await device({dexes}), p=await c.open(); await online(p);
    const ask=(g,s)=>p.evaluate(([g,s])=>{ addRule='strict'; return addBlock(DATA.playthroughs.find(p=>p.game===g),speciesIndex(true).find(r=>r.species===s)); },[g,s]);
    assert.match(await ask('Sword','Hisuian Arcanine')||'',/isn't in the Sword/); assert.equal(await ask('Sword','Butterfree'),null);
    if(dexes===LISTS){ assert.equal(await ask('X','Heliolisk'),null); assert.equal(await ask('X','Sableye'),null); assert.match(await ask('X','Butterfree')||'',/isn't in the X/); assert.equal(await ask('Legends Z-A','Fearow'),null); }
    else assert.equal(await ask('X','Butterfree'),null); await c.close(); } });

test('data: a newly released species is Generation 10',async()=>{
  const c=await device({newmon:true}), p=await c.open(); await until(()=>p.evaluate(()=>DATA.pool.some(r=>r.dex===1030)),'the new species');
  const r=await p.evaluate(()=>{ const m=DATA.pool.find(r=>r.dex===1030), run=g=>DATA.playthroughs.find(p=>p.game===g); return [m.uid,m.t1,m.firstGen,addBlock(run('Scarlet'),m),addBlock(run('Winds'),m)]; });
  assert.deepEqual(r,['new1030','Grass','Generation 10','Newmon is Generation 10 — Scarlet is Generation 9.',null]); await c.close(); });

const smogon=(o,gens=[9])=>u=>u.includes('data.pkmn.cc')?{status:200,headers:{...CORS,'content-type':'application/json'},body:JSON.stringify(gens.some(g=>u.endsWith('gen'+g+'.json'))?o:{})}:null;
test('data: Smogon sets come from the right format and the right form',async()=>{
  const s=m=>({A:{moves:[m]}}), c=await device({route:smogon({Butterfree:{doublesou:s('doubles'),pu:s('pu'),ou:s('ou'),vgc2024:s('old vgc'),vgc2025:s('new vgc')},Venusaur:{ou:s('singles')},
    'Rotom-Heat':{uu:s('heat')},'Urshifu-Rapid-Strike':{vgc2025:s('water')},Tauros:{ou:s('wrong one')},'Farfetch’d':{zu:s('leek')}})}), p=await c.open();
  const get=(n,d)=>p.evaluate(([n,d])=>smogonSet(9,n,d).then(r=>r&&[r.moves[0],r.singles]),[n,d]);
  assert.deepEqual(await get('Butterfree',false),['ou',false]); assert.deepEqual(await get('Butterfree',true),['new vgc',false]); assert.deepEqual(await get('Venusaur',true),['singles',true]);
  assert.deepEqual(await get('Heat Rotom',false),['heat',false]); assert.deepEqual(await get('Rapid Strike Urshifu',true),['water',false]); assert.deepEqual(await get("Farfetch'd",false),['leek',false]); assert.equal(await get('Paldean Tauros',false),null);
  await p.evaluate(()=>{ vgcSheet('Venusaur'); return $('vg_smo').onclick(); }); assert.match(await p.textContent('#vg_src'),/a singles set/); await c.close(); });

test('data: a form gets its own base stats',async()=>{
  const c=await device(), p=await c.open(); await online(p); assert.deepEqual(await p.evaluate(()=>fetchStats(DATA.pool.concat(...DATA.playthroughs.map(p=>p.party)).find(r=>r.species==='Heat Rotom'))),[105,105,105,105,105,105]); await c.close(); });

test('data: Analytics counts each species once, Parties only filled slots',async()=>{
  const c=await device(), p=await c.open(); const r=await p.evaluate(()=>{ const n=sel=>[...document.querySelectorAll(sel)], stat=(v,l)=>+n('#v-'+v+' .stat').find(s=>s.lastElementChild.textContent===l).firstElementChild.textContent; const members=stat('parties','Party members'); show('stats');
    return {members,dated:speciesIndex(false).filter(r=>r.dex||genOf(r)).length,species:speciesIndex(false).length,filled:DATA.playthroughs.flatMap(p=>p.party).filter(m=>m.species).length,distinct:stat('stats','Distinct species'),gens:n('#v-stats .panels .card:first-child .bv').reduce((t,e)=>t+parseInt(e.firstChild.data),0)}; });
  assert.equal(r.members,r.filled); assert.equal(r.distinct,r.species); assert.equal(r.gens,r.dated); await c.close(); });
};
