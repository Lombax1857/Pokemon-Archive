/* Three romhacks were replaced by new ones. Archives saved before that must come across whole. */
module.exports=({test,assert,Cloud,device,until,copy,nick,rename,cloudNick,base})=>{
const SWAPS=[['Moon Black 2','Vivid Carnelian','balls/vivid-carnelian.png'],['Wilting Y','Primal Shadow','balls/primal-shadow.png'],['Supernova Sun','Radiant Citrine','balls/radiant-citrine.png']];
/* an archive as the previous version saved it */
const before=(saved,edit)=>base(saved,d=>{ delete d.swapped;
  SWAPS.forEach(([was,now],i)=>{ d.playthroughs.find(p=>p.game===now).game=was; delete d.logos[now]; delete d.gameColors[now];
    d.logos[was]='https://i.imgur.com/old'+i+'.png'; d.gameColors[was]={hex:'#123456',accent:null,src:'ball'}; });
  if(edit) edit(d); });
const at=(d,g)=>d.playthroughs.findIndex(p=>p.game===g);
const doc=p=>p.evaluate(()=>JSON.parse(JSON.stringify(snapshot())));
const asked=p=>p.evaluate(()=>overlayOpen());

test('swap: an archive from before it keeps its teams, order and rules',async()=>{
  const old=before('A',d=>{ d.playthroughs[at(d,'Wilting Y')].party[2].nick='MINE'; d.playthroughs[0].party[0].capture='Wilting Y'; d.pool[3].capture='Supernova Sun'; d.gameMeta={'Moon Black 2':{gen:4,dex:'kanto'}}; });
  const c=await device({archive:old}); let p=await c.open();
  for(let again=0;again<2;again++){ const now=await doc(p), want=copy(old);
    SWAPS.forEach(([was,g])=>{ want.playthroughs[at(want,was)].game=g; }); want.playthroughs[0].party[0].capture='Primal Shadow';
    const bare=d=>d.playthroughs.map(r=>[r.game,r.party.map(m=>[m.uid,m.species,m.nick||'',m.nature||'',m.capture||'',m.iv||null])]);
    assert.deepEqual(bare(now),bare(want)); assert.equal(now.pool[3].capture,'Radiant Citrine'); assert.equal(now.pool.length,old.pool.length);
    assert.deepEqual(now.gameMeta,{'Vivid Carnelian':{gen:4,dex:'kanto'}});
    for(const [was,g,art] of SWAPS){ assert.equal(now.logos[g],art); assert.ok(!(was in now.logos)&&!(was in now.gameColors),was+' is gone from the lists'); assert.notEqual(now.gameColors[g].hex,'#123456'); }
    assert.deepEqual(await p.evaluate(()=>['Vivid Carnelian','Primal Shadow','Radiant Citrine'].map(runGenOf)),[4,6,7]);
    await rename(p,'EDITED',5,1); await p.waitForTimeout(300); await p.close(); old.playthroughs[5].party[1].nick='EDITED'; p=await c.open(); }
  assert.deepEqual(p.errors,[]); await c.close(); });

test('swap: a run renamed back by hand stays that way',async()=>{
  const c=await device({archive:before('A')}); let p=await c.open();
  await p.evaluate(()=>{ runSheet(DATA.playthroughs.findIndex(x=>x.game==='Primal Shadow')); $('r_name').value='Wilting Y'; return $('r_save').onclick(); });
  await p.waitForTimeout(400); await p.close(); p=await c.open();
  const names=await p.evaluate(()=>DATA.playthroughs.map(x=>x.game)); assert.ok(names.includes('Wilting Y')); assert.ok(!names.includes('Primal Shadow')); assert.ok(names.includes('Radiant Citrine')); await c.close(); });

test('swap: one already renamed by hand gets the new ball and keeps its own color',async()=>{
  const c=await device({archive:before('A',d=>{ d.playthroughs[at(d,'Wilting Y')].game='Primal Shadow'; d.logos['Primal Shadow']=d.logos['Wilting Y']; d.gameColors['Primal Shadow']={hex:'#65ff00',accent:null,src:'manual'};
    d.playthroughs[at(d,'Supernova Sun')].game='Radiant Citrine'; d.logos['Radiant Citrine']='https://i.imgur.com/mine.png'; })}), p=await c.open(), now=await doc(p);
  assert.equal(now.logos['Primal Shadow'],'balls/primal-shadow.png'); assert.equal(now.gameColors['Primal Shadow'].hex,'#65ff00');
  assert.equal(now.logos['Radiant Citrine'],'https://i.imgur.com/mine.png','a ball chosen by hand is kept');
  assert.equal(now.playthroughs.length,new Set(now.playthroughs.map(r=>r.game)).size); await c.close(); });

test('swap: edits from before and after it merge without a question',async()=>{
  const cloud=new Cloud(before('A')), c=await device({cloud,archive:before('A'),sync:{lastSeen:'A',lastAt:new Date().toISOString()},store:{'pkarchive:archive:shared':JSON.stringify(before('A'))}}), p=await c.open(); cloud.down=true;
  const run=await p.evaluate(()=>DATA.playthroughs.findIndex(x=>x.game==='Primal Shadow'));
  await rename(p,'HERE',run,0); await p.waitForTimeout(400);
  cloud.set(before('B',d=>{ d.playthroughs[run].party[1].nick='THERE'; })); cloud.down=false;                          // from a device still on the old version
  await p.evaluate(()=>pollRemote()); await until(()=>cloud.pushes===1,'the merged copy to be sent');
  assert.equal(await asked(p),false); assert.equal(await nick(p,run,0),'HERE'); assert.equal(await nick(p,run,1),'THERE');
  assert.equal(cloud.doc.playthroughs[run].game,'Primal Shadow'); assert.equal(cloudNick(cloud,run,0),'HERE'); assert.equal(cloud.doc.playthroughs.length,48); await c.close(); });

test('swap: a device that never saw the last sync is not asked to choose',async()=>{
  const cloud=new Cloud(before('B')), c=await device({cloud,archive:before('A'),sync:{lastSeen:'A',lastAt:'2026-01-01T00:00:00.000Z',pending:true}}), p=await c.open();
  await p.evaluate(()=>pollRemote()); await until(()=>p.evaluate(()=>SYNC.lastSeen==='B'),'the two copies to be recognised as one');
  assert.equal(await asked(p),false); assert.equal(await p.evaluate(()=>!!remoteDoc),false); assert.ok(await p.evaluate(()=>DATA.playthroughs.some(x=>x.game==='Vivid Carnelian'))); await c.close(); });
};
