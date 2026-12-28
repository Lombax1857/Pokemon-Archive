/* The Heart Gauge, purifying, and the Shadow Monitor. */
module.exports=({test,assert,Cloud,device,until,base,inStep})=>{
/* the first Pokémon of a run that is (or isn't) in shadow */
const one=(p,shadow=true)=>p.evaluate(s=>DATA.playthroughs.flatMap(r=>r.party).find(m=>m.species&&!!m.shadow===s).uid,shadow);
const rec=(p,u)=>p.evaluate(u=>JSON.parse(JSON.stringify(findRec(u).rec)),u);
const bars=p=>p.evaluate(()=>[...document.querySelectorAll('.hgset button')].filter(b=>b.classList.contains('on')).length);
const plate=(p,u)=>p.evaluate(u=>{const e=document.querySelector(`#v-parties .slot[data-uid="${u}"]`);return {purple:e.classList.contains('isShadow'),bars:e.querySelector('.hg')?+e.querySelector('.hg').style.getPropertyValue('--n'):null,tag:(e.querySelector('.flags')||{textContent:''}).textContent};},u);

test('shadow: tapping the gauge drains it, on the page and on the plate, and it is saved',async()=>{
  const c=await device(); let p=await c.open(); const u=await one(p); await p.evaluate(u=>openMon(u),u);
  assert.equal(await bars(p),5); assert.match(await p.textContent('.hgtxt'),/tightly shut/); assert.equal((await rec(p,u)).heart,undefined,'a full gauge is not written down');
  await p.click('[data-bar="5"]'); assert.equal(await bars(p),4); assert.match(await p.textContent('.hgtxt'),/opening up/);
  await p.click('[data-bar="2"]'); assert.equal(await bars(p),2); assert.match(await p.textContent('.hgtxt'),/nearly open/); assert.deepEqual(await plate(p,u),{purple:true,bars:2,tag:(await plate(p,u)).tag});
  await p.waitForTimeout(300); await p.close(); p=await c.open(); assert.equal((await rec(p,u)).heart,2); await p.evaluate(u=>openMon(u),u); assert.equal(await bars(p),2);
  await p.click('[data-bar="5"]'); assert.equal(await bars(p),5); assert.equal((await rec(p,u)).heart,undefined); assert.deepEqual(p.errors,[]); await c.close(); });

test('shadow: an empty gauge offers to purify, which turns the plate green and can be undone',async()=>{
  const c=await device(), p=await c.open(), u=await one(p); await p.evaluate(u=>openMon(u),u);
  await p.click('[data-bar="1"]'); await p.click('[data-bar="1"]'); assert.equal(await bars(p),0); assert.equal(await p.textContent('#hgPure'),'Purify'); assert.match(await p.textContent('.hgtxt'),/Undo the final lock/);
  await p.click('#hgPure'); await until(()=>p.evaluate(()=>!!document.querySelector('#hgBack')),'the page to change'); assert.equal((await rec(p,u)).pure,true);
  let now=await plate(p,u); assert.equal(now.purple,false); assert.match(now.tag,/Purified/); assert.equal(await p.evaluate(()=>sheet.dataset.kind),'info');
  await p.click('#dUndo'); await until(()=>p.evaluate(()=>!!document.querySelector('.hgset')),'the gauge to come back'); const r=await rec(p,u); assert.equal(r.pure,undefined); assert.equal(r.heart,0); assert.equal((await plate(p,u)).purple,true);
  assert.deepEqual(p.errors,[]); await c.close(); });

test('shadow: an ordinary Pokémon has no gauge, and unmarking one forgets it',async()=>{
  const c=await device(), p=await c.open(); await p.evaluate(u=>openMon(u),await one(p,false)); assert.equal(await p.evaluate(()=>!!document.querySelector('.hgset')),false);
  const u=await one(p); await p.evaluate(u=>{ setHeart([u],1); openMon(u,true); $('f_sh').value=''; return $('f_save').onclick(); },u);
  const r=await rec(p,u); assert.equal(r.shadow,false); assert.ok(!('heart' in r)&&!('pure' in r)); await c.close(); });

test('shadow: the gauge goes with a Pokémon to the Pool and back',async()=>{
  const c=await device(), p=await c.open(), u=await one(p);
  const r=await p.evaluate(u=>{ setHeart([u],0); const {rec,run}=findRec(u), sp=rec.species; ensureInPool(rec); const slot=run.party.indexOf(rec); run.party[slot]=blankMon();
    const inPool=DATA.pool.find(x=>x.species===sp), back=toParty(inPool); run.party[slot]=back; const there=inPool.heart, here=back.heart;
    setHeart([back.uid],null,true); ensureInPool(back); const again=DATA.pool.find(x=>x.species===sp); return [there,here,again.heart,again.pure]; },u);
  assert.deepEqual(r,[0,0,null,true].map(x=>x===null?undefined:x)); await c.close(); });

test('shadow: the monitor lists everyone in shadow, sorts, searches and purifies them all',async()=>{
  const c=await device(), p=await c.open(); await p.click('#toShadow'); assert.equal(await p.evaluate(()=>location.hash),'#shadow');
  const all=await p.evaluate(()=>shadowList().length), shown=()=>p.evaluate(()=>[...document.querySelectorAll('.mrow')].map(e=>e.dataset.uid)); assert.ok(all>78); assert.equal((await shown()).length,all);
  const u=(await shown())[7]; await p.evaluate(u=>{ setHeart([u],1); render(); },u); await p.click('[data-mon="heart"]'); assert.equal((await shown())[0],u,'the one closest to purifying comes first');
  await p.click('.mrow'); assert.equal(await p.evaluate(()=>sheet.dataset.mon),u); await p.click('#shClose');
  await p.fill('#q','dragonite'); await p.waitForTimeout(400); assert.equal((await shown()).length,1); await p.fill('#q',''); await p.waitForTimeout(400);
  await p.click('#editBtn'); await p.click('#monAll'); await p.click('#mOk'); assert.equal(await p.evaluate(()=>nInShadow()),0); assert.match(await p.textContent('.count'),new RegExp(all+' of '+all+' purified'));
  await p.click('#dUndo'); assert.equal(await p.evaluate(()=>nInShadow()),all); assert.equal((await rec(p,u)).heart,1,'and each gauge is as it was'); assert.deepEqual(p.errors,[]); await c.close(); });

test('shadow: gauges set on two devices both arrive',async()=>{
  const cloud=new Cloud(base('A')), a=await device(inStep(cloud)), b=await device(inStep(cloud)), pa=await a.open(), pb=await b.open(), u=await one(pa), v=await pa.evaluate(u=>shadowList().map(x=>x.m.uid).find(x=>x!==u),u);
  await pa.evaluate(u=>setHeart([u],3)&&1,u); await until(()=>cloud.pushes===1,'the first'); await pb.evaluate(v=>setHeart([v],null,true)&&1,v); await until(()=>cloud.pushes===2,'the second');
  const all=cloud.doc.playthroughs.flatMap(r=>r.party); assert.equal(all.find(m=>m.uid===u).heart,3); assert.equal(all.find(m=>m.uid===v).pure,true); assert.equal((await rec(pb,u)).heart,3); await a.close(); await b.close(); });

test('shadow: nonsense in a file is ignored',async()=>{
  const c=await device({archive:base('A',d=>{ const m=d.playthroughs[0].party; m[0].heart='<b>'; m[1].heart=99; m[2].heart=-4; m[3].pure='yes'; m[4].heart=2.4; })}), p=await c.open();
  assert.deepEqual(await p.evaluate(()=>DATA.playthroughs[0].party.slice(0,5).map(m=>[m.heart??null,m.pure??null])),[[null,null],[null,null],[0,null],[null,null],[2,null]]); assert.deepEqual(p.errors,[]); await c.close(); });

test('shadow: the pages of a Pokémon lead to each other',async()=>{
  const c=await device(), p=await c.open(), u=await one(p); await p.evaluate(u=>openMon(u),u); const kind=()=>p.evaluate(()=>sheet.dataset.kind);
  await p.click('[data-pg="rib"]'); assert.equal(await kind(),'rib'); await p.click('[data-pg="vgc"]'); assert.equal(await kind(),'vgc'); await p.click('[data-pg="info"]'); assert.equal(await p.evaluate(()=>sheet.dataset.mon),u);
  await p.evaluate(()=>vgcSheet(LEGENDS[0].species)); assert.equal(await p.evaluate(()=>document.querySelectorAll('#pgTabs button').length),1,'a legend has no info or ribbon page here'); assert.deepEqual(p.errors,[]); await c.close(); });

test('shadow: a look-up that lands while the art is moving shows it once',async()=>{
  let land; const slow=new Promise(r=>land=r), c=await device({slow}), p=await c.open(), u=await one(p);
  await p.evaluate(u=>{ const i=document.querySelector(`[data-uid="${u}"] .spr`); i.onerror=null; i.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40"/></svg>'); return i.decode(); },u);
  const seen=p.evaluate(async u=>{ openMon(u); let worst=0; for(let i=0;i<45;i++){ await new Promise(r=>requestAnimationFrame(r)); const art=sheet.querySelector('.viewer img'); worst=Math.max(worst,document.querySelectorAll('.flyer').length+(getComputedStyle(art).visibility==='visible'?1:0)); } return [worst,document.querySelectorAll('.flyer').length,getComputedStyle(sheet.querySelector('.viewer img')).visibility]; },u);
  await p.waitForTimeout(80); land(); const [worst]=await seen; assert.equal(worst,1); await until(()=>p.evaluate(()=>!document.querySelector('.flyer')&&getComputedStyle(sheet.querySelector('.viewer img')).visibility==='visible'),'the art to settle'); await c.close(); });
};
