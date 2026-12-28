/* Phones, the keyboard, the Back button and remembered settings. */
module.exports=({test,assert,device,until,Cloud,base,inStep})=>{
const PHONE={width:390,height:844}, on=(p,id)=>p.evaluate(id=>$(id).classList.contains('on'),id);
const openFirst=p=>p.click('[data-run="0"] .slot');

test('phone: the search box has room for a name',async()=>{
  for(const width of [360,390]){ const c=await device({viewport:{width,height:800}}), p=await c.open(); await p.fill('#q','Typhlosion');
    const r=await p.evaluate(()=>{ const i=$('q'), s=getComputedStyle(i), t=document.createElement('canvas').getContext('2d'); t.font=s.font; return [i.getBoundingClientRect().width-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight),t.measureText(i.value).width,parseFloat(s.fontSize)]; });
    assert.ok(r[0]>r[1],'room '+r[0]+' for '+r[1]); assert.ok(r[2]>=16,'smaller text makes an iPhone zoom in'); await c.close(); } });

test('phone: save and sync status can be seen, and trouble shows on the menu button',async()=>{
  const cloud=new Cloud(base('B',d=>{d.playthroughs[0].party[0].nick='REMOTE';})), c=await device({viewport:PHONE,...inStep(cloud,{auto:false})}), p=await c.open();
  await until(()=>p.evaluate(()=>$('moreBtn').classList.contains('alert')),'the dot'); await p.click('#moreBtn'); assert.ok(await p.isVisible('#saveChip2')); assert.match(await p.textContent('#syncChip2'),/Update ready/);
  await p.evaluate(()=>{closePops(); return syncPull();}); assert.equal(await p.evaluate(()=>$('moreBtn').classList.contains('alert')),false); assert.match(await p.textContent('#syncTxt2'),/Manual/); await c.close(); });

test('phone: every button in a long dialog can be reached',async()=>{
  const c=await device({viewport:{width:375,height:600},cloud:new Cloud(base('A'))}), p=await c.open(); await p.evaluate(()=>{ syncSettings(); $('s_tok').value='TEST'; $('s_gist').value='0123456789abcdef0123456789abcdef'; return $('s_test').onclick(); });
  await p.waitForTimeout(100); for(const id of ['s_save','s_create','s_test','s_close']) { await p.locator('#'+id).scrollIntoViewIfNeeded(); const b=await p.locator('#'+id).boundingBox(); assert.ok(b.y>=0&&b.y+b.height<=600,id+' at '+b.y); }
  await p.click('#s_close'); assert.equal(await on(p,'modal'),false); await c.close(); });

test('phone: nothing sits under the clock or the home bar',async()=>{
  const c=await device({viewport:PHONE}), p=await c.open(), cdp=await c.newCDPSession(p); await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:59,bottom:34}});
  await p.evaluate(()=>{ window.scrollTo(0,1500); toast('hello'); }); await p.waitForTimeout(400);
  const r=await p.evaluate(()=>{ const b=s=>document.querySelector(s).getBoundingClientRect(); return {search:b('#q').top,dock:b('#dock').bottom,nav:b('#rail').top}; }); assert.ok(r.search>=59,'search at '+r.search); assert.ok(r.dock<=r.nav,'message at '+r.dock+', menu at '+r.nav); await c.close(); });

test('layout: run headers stop below the search bar, not under it',async()=>{
  for(const viewport of [PHONE,{width:1280,height:900}]){ const c=await device({viewport}), p=await c.open(); let r; await until(async()=>{ r=await p.evaluate(async()=>{ const run=document.querySelector('[data-run="1"]'); window.scrollTo(0,window.scrollY+run.getBoundingClientRect().top+40);      // the run's top edge goes just past the top of the screen
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); return [document.querySelector('.topbar').getBoundingClientRect().bottom,run.querySelector('.runhd').getBoundingClientRect().top]; }); return Math.abs(r[0]-r[1])<=1.5; },'the header to line up with the bar',4000).catch(e=>{ throw new Error(e.message+': bar ends at '+r[0]+', header starts at '+r[1]); }); await c.close(); } });

test('sheets: a late answer does not reopen, replace or overwrite anything',async()=>{
  let go; const slow=new Promise(r=>go=r), c=await device({slow}), p=await c.open(); await openFirst(p); await p.click('#shClose');          // closed while its stats are on the way
  const p2=await c.open(); await openFirst(p2); await p2.click('#shEdit'); await p2.fill('#f_nick','HALF TYPED'); go(); await until(()=>p2.evaluate(()=>Object.keys(DATA.baseStats).length>0),'the late stats'); await p2.waitForTimeout(300);
  assert.equal(await on(p,'sheet'),false); assert.equal(await p2.inputValue('#f_nick'),'HALF TYPED');
  await p2.evaluate(async()=>{ let give; smoCache[5]=smoCache[6]=undefined; const real=smogonGen; smogonGen=()=>new Promise(r=>give=()=>r({Butterfree:{ou:{A:{moves:['Late']}}}})); ribbonSheet('Butterfree',5); const job=$('rb_smo').onclick(); ribbonSheet('Butterfree',6); give(); await job; smogonGen=real; });
  assert.equal(await p2.inputValue('#rb_m0'),'','Gen 5\'s answer must not land in Gen 6'); await c.close(); });

test('sheets: stats fill in where you are, and are there next time',async()=>{
  let go; const slow=new Promise(r=>go=r), c=await device({slow}), p=await c.open(); await openFirst(p); await p.evaluate(()=>{sheet.scrollTop=200;}); go(); await until(()=>p.evaluate(()=>/301|480/.test(sheet.textContent)),'the stats'); assert.equal(await p.evaluate(()=>sheet.scrollTop),200); await c.close(); });

test('layout: the page stays where it was, and a reload starts at the top',async()=>{
  for(const viewport of [PHONE,{width:1280,height:800}]){ const c=await device({viewport}), p=await c.open();
    /* scroll by hand, then note the first card on screen and where it sits */
    const down=async n=>{ await p.mouse.move(viewport.width/2,viewport.height/2); for(let i=0;i<n;i++){ await p.mouse.wheel(0,400); await p.waitForTimeout(16); } await p.waitForTimeout(400); };
    const mark=sel=>p.evaluate(sel=>{ const e=[...document.querySelectorAll(sel)].find(e=>e.getBoundingClientRect().top>70); e.dataset.uid&&(window.MARK=e.dataset.uid); return Math.round(e.getBoundingClientRect().top); },sel);
    const now=()=>p.evaluate(()=>Math.round(document.querySelector(`.page:not([hidden]) .slot[data-uid="${MARK}"]`).getBoundingClientRect().top));
    const same=async(was,what)=>{ await p.waitForTimeout(600); const n=await now(); assert.ok(Math.abs(n-was)<=3,what+' at '+viewport.width+'px: card moved from '+was+' to '+n); };
    await down(viewport.width<500?30:12); const at=await mark('#v-parties .slot'); assert.ok(await p.evaluate(()=>scrollY>2000));
    await p.evaluate(()=>{ openMon(MARK,true); $('f_nick').value='Moved?'; return $('f_save').onclick(); }); await same(at,'after saving');
    await p.evaluate(()=>openMon(MARK)); await p.waitForTimeout(300); await p.evaluate(()=>history.back()); await same(at,'after Back'); await p.click('#editBtn'); await same(at,'after Edit');
    await p.evaluate(()=>show('pool')); await down(12); const card=await mark('#v-pool .slot'); await p.evaluate(()=>render()); await same(card,'in the Pool');
    for(let i=0;i<2;i++){ await p.reload(); await p.waitForSelector('#v-pool .slot'); await p.waitForTimeout(700); assert.equal(await p.evaluate(()=>scrollY),0); } await c.close(); } });

test('layout: the opening effect plays on screen',async()=>{
  const c=await device({viewport:PHONE}), p=await c.open(); await p.reload({waitUntil:'commit'}); await p.waitForSelector('.run');
  const far=await p.evaluate(async()=>{ let far=0; for(const t0=performance.now();performance.now()-t0<900;await new Promise(r=>requestAnimationFrame(r))) far=Math.max(far,document.querySelector('.run').getBoundingClientRect().top); return far; }); assert.ok(far<PHONE.height,'the first run was drawn '+Math.round(far)+'px down'); await c.close(); });

test('back: closes the dialog, then the sheet, then leaves',async()=>{
  const c=await device(), p=await c.open(); await openFirst(p); await p.click('#shEdit'); await p.click('#f_del'); assert.deepEqual([await on(p,'modal'),await on(p,'sheet')],[true,true]);
  await p.evaluate(()=>history.back()); await until(async()=>!await on(p,'modal'),'the dialog to close'); assert.equal(await on(p,'sheet'),true);
  await p.evaluate(()=>history.back()); await until(async()=>!await on(p,'sheet'),'the sheet to close'); assert.ok(await p.evaluate(()=>!!DATA));
  await p.evaluate(()=>history.back()); await until(()=>p.url()==='about:blank','the app to be left'); await c.close(); });

test('back: closing things by hand leaves no extra steps, however fast',async()=>{
  const c=await device(), p=await c.open(); for(let i=0;i<6;i++) await p.evaluate(()=>{ openMon(DATA.playthroughs[0].party[0].uid); closeSheet(); openMon(DATA.playthroughs[0].party[1].uid,true); confirmDlg('a','b','c',()=>{}); closeModal(); closeSheet(); });
  await p.waitForTimeout(500); assert.ok(p.url().startsWith('http'),'still in the app'); assert.equal(await p.evaluate(()=>!!(history.state&&history.state.overlay)),false);
  await openFirst(p); await p.click('#shClose'); await p.waitForTimeout(300); await p.evaluate(()=>history.back()); await until(()=>p.url()==='about:blank','one step to be enough'); await c.close(); });

test('back: a reload with a sheet open leaves nothing behind',async()=>{
  const c=await device(), p=await c.open(); await openFirst(p); await p.reload(); await p.waitForSelector('.run'); await p.waitForTimeout(400); await p.evaluate(()=>{window.SAME=1;});
  await openFirst(p); await p.click('#shClose'); await p.waitForTimeout(500); assert.equal(await p.evaluate(()=>window.SAME),1,'closing it reloaded the app'); await openFirst(p); await p.evaluate(()=>history.back()); await until(async()=>!await on(p,'sheet'),'Back to close it'); assert.equal(await p.evaluate(()=>window.SAME),1); await c.close(); });

test('shortcuts: the home-screen links open their own page, and a reload stays there',async()=>{
  const c=await device(); for(const v of ['pool','comp','stats']){ const p=await c.open('#'+v); assert.equal(await p.evaluate(()=>view),v); await p.close(); }
  const p=await c.open(); await p.click('[data-v="settings"]'); await p.reload(); await p.waitForSelector('#v-settings .card'); await p.evaluate(()=>{location.hash='#pool';}); await until(()=>p.evaluate(()=>view==='pool'),'the link to work while open'); await c.close(); });

test('settings: display and rule choices are remembered',async()=>{
  const c=await device(); let p=await c.open(); await p.evaluate(()=>{ show('settings'); document.querySelector('[data-rule="strict"]').click(); $('autoTog').click(); $('depTog2').click(); document.querySelector('[data-era="3"]').click(); $('shinyTog').click(); show('parties'); document.querySelector('[data-chev="0"]').click(); }); await p.close(); p=await c.open();
  assert.deepEqual(await p.evaluate(()=>[addRule,autoAdd,showDeployed,era,shiny,document.querySelectorAll('.run.open').length,document.querySelector('[data-era="3"]').getAttribute('aria-pressed'),$('shinyTog').checked]),['strict',false,true,3,false,47,'true',false]); await c.close(); });

test('keyboard: runs fold, Pokémon swap, and focus stays put',async()=>{
  const c=await device(), p=await c.open(); await p.focus('[data-chev="1"]'); await p.keyboard.press('Enter'); assert.deepEqual(await p.evaluate(()=>[document.querySelector('[data-run="1"]').classList.contains('open'),document.activeElement.dataset.chev,document.activeElement.getAttribute('aria-expanded')]),[false,'1','false']);
  await p.click('#editBtn'); const [a,b]=await p.evaluate(()=>DATA.playthroughs[0].party.slice(0,2).map(m=>m.species)); await p.focus('[data-run="0"] [data-swap]'); await p.keyboard.press('Space'); assert.ok(await p.evaluate(()=>!!held)); assert.ok(await p.evaluate(()=>document.activeElement.matches('[data-swap]')));
  await p.focus('[data-run="0"] .cell:nth-child(2) [data-swap]'); await p.keyboard.press('Enter'); assert.deepEqual(await p.evaluate(()=>DATA.playthroughs[0].party.slice(0,2).map(m=>m.species)),[b,a]); await c.close(); });

test('keyboard: focus enters a sheet, cannot leave it, and returns to the card',async()=>{
  const c=await device(), p=await c.open(), uid=await p.evaluate(()=>DATA.playthroughs[0].party[2].uid); await p.focus(`.slot[data-uid="${uid}"]`); await p.keyboard.press('Enter'); await until(()=>on(p,'sheet'),'the sheet');
  for(let i=0;i<25;i++){ await p.keyboard.press('Tab'); assert.ok(await p.evaluate(()=>!document.activeElement.closest('.app')),'focus went behind the sheet'); }
  await p.keyboard.press('Escape'); await until(()=>p.evaluate(uid=>document.activeElement.dataset.uid===uid,uid),'focus to return'); 
  await until(()=>p.evaluate(()=>{ const b=sheet.querySelector('button'); b.focus(); return document.activeElement!==b; }),'the closed sheet to be out of reach'); await c.close(); });

test('text: names and type chips are readable whatever their colour',async()=>{
  const c=await device({offline:true}), p=await c.open(); const bad=await p.evaluate(()=>{ const ratio=(a,b)=>{const [x,y]=[a,b].map(h=>lightness(rgbOf(h))+.05).sort((m,n)=>n-m);return x/y;};
    const all=[...Object.values(DATA.typeColors),...Object.values(DATA.gameColors).map(g=>g.hex)]; return all.filter(h=>ratio(onDark(h),'#0f1a28')<4.4||ratio(h,ink(h,1))<4.2); }); assert.deepEqual(bad,[]);
  await p.evaluate(()=>vgcSheet('Garchomp')); assert.notEqual(await p.evaluate(()=>getComputedStyle(sheet.querySelector('.hname')).color),await p.evaluate(()=>{const e=document.createElement('i');e.style.color=tcol('Dragon');document.body.append(e);return getComputedStyle(e).color;})); await c.close(); });

test('text: every page is readable in its own colour',async()=>{
  const c=await device(), p=await c.open(); const low=await p.evaluate(()=>{
    const g=Object.assign(document.createElement('canvas'),{width:1,height:1}).getContext('2d',{willReadFrequently:true});
    const lum=v=>{ g.clearRect(0,0,1,1); g.fillStyle=v; g.fillRect(0,0,1,1); return lightness([...g.getImageData(0,0,1,1).data].slice(0,3)); };
    const out=[], look=(where,e)=>{ const box=document.createElement('i'); e.append(box); const v=n=>{ box.style.color='var('+n+')'; return lum(getComputedStyle(box).color); }, ratio=(a,b)=>{const [x,y]=[v(a)+.05,v(b)+.05].sort((m,n)=>n-m);return x/y;};
      for(const [a,b] of [...['--ink','--ink2','--ink3','--acc'].flatMap(a=>['--bg','--surf','--surf2'].map(b=>[a,b])),['--ink','--line'],['--on','--acc']]) if(ratio(a,b)<4.5) out.push(where+' '+a+' on '+b+' '+ratio(a,b).toFixed(2)); box.remove(); };
    for(const v of VIEWS){ document.body.dataset.view=v; look(v,document.body); }
    for(const k of ['','info','shadow','rib','vgc']){ sheet.dataset.kind=k; look('sheet '+k,sheet); } return out; }); assert.deepEqual(low,[]); await c.close(); });

test('text: names and details are readable on every plate',async()=>{
  const c=await device(), p=await c.open(); const low=await p.evaluate(()=>{
    const g=Object.assign(document.createElement('canvas'),{width:1,height:1}).getContext('2d',{willReadFrequently:true}), out=[];
    const lum=v=>{ g.clearRect(0,0,1,1); g.fillStyle=v; g.fillRect(0,0,1,1); return lightness([...g.getImageData(0,0,1,1).data].slice(0,3)); };
    for(const [name,html] of [['green','<b class="slot">'],['purple','<b class="slot isShadow">'],['held','<b class="slot picked">'],['held purple','<b class="slot isShadow picked">'],['out on a team','<div class="deployed"><b class="slot">'],['planned','<b class="compcard ready">'],['unplanned','<b class="compcard">']]){
      const d=document.createElement('div'); d.innerHTML=html; document.body.append(d); const e=d.querySelector('b'), i=document.createElement('i'); e.append(i); const v=n=>{ i.style.color=n; return lum(getComputedStyle(i).color); };
      for(const text of ['#fff','var(--sub)']) for(const fill of ['var(--p1)','var(--p2)']){ const r=(v(text)+.05)/(v(fill)+.05); if(r<4.5) out.push(name+' '+text+' on '+fill+' '+r.toFixed(2)); } d.remove(); }
    return out; }); assert.deepEqual(low,[]); await c.close(); });
};
