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
  for(const viewport of [PHONE,{width:1280,height:900}]){ const c=await device({viewport}), p=await c.open(); await p.evaluate(()=>window.scrollTo(0,400)); await p.waitForTimeout(200);
    const r=await p.evaluate(()=>{ const bar=document.querySelector('.topbar').getBoundingClientRect().bottom; return [bar,Math.min(...[...document.querySelectorAll('.run.open')].filter(e=>e.getBoundingClientRect().top<bar&&e.getBoundingClientRect().bottom>bar+80).map(e=>e.querySelector('.runhd').getBoundingClientRect().top))]; });
    assert.ok(Math.abs(r[0]-r[1])<=1.5,'bar ends at '+r[0]+', header starts at '+r[1]); await c.close(); } });

test('back: closes the dialog, then the sheet, then leaves',async()=>{
  const c=await device(), p=await c.open(); await openFirst(p); await p.click('#shEdit'); await p.click('#f_del'); assert.deepEqual([await on(p,'modal'),await on(p,'sheet')],[true,true]);
  await p.evaluate(()=>history.back()); await until(async()=>!await on(p,'modal'),'the dialog to close'); assert.equal(await on(p,'sheet'),true);
  await p.evaluate(()=>history.back()); await until(async()=>!await on(p,'sheet'),'the sheet to close'); assert.ok(await p.evaluate(()=>!!DATA));
  await p.evaluate(()=>history.back()); await until(()=>p.url()==='about:blank','the app to be left'); await c.close(); });

test('back: closing things by hand leaves no extra steps, however fast',async()=>{
  const c=await device(), p=await c.open(); for(let i=0;i<6;i++) await p.evaluate(()=>{ openMon(DATA.playthroughs[0].party[0].uid); closeSheet(); openMon(DATA.playthroughs[0].party[1].uid,true); confirmDlg('a','b','c',()=>{}); closeModal(); closeSheet(); });
  await p.waitForTimeout(500); assert.ok(p.url().startsWith('http'),'still in the app'); assert.equal(await p.evaluate(()=>!!(history.state&&history.state.overlay)),false);
  await openFirst(p); await p.click('#shClose'); await p.waitForTimeout(300); await p.evaluate(()=>history.back()); await until(()=>p.url()==='about:blank','one step to be enough'); await c.close(); });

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
  await p.keyboard.press('Escape'); await until(()=>p.evaluate(uid=>document.activeElement.dataset.uid===uid,uid),'focus to return'); await p.waitForTimeout(400);
  assert.equal(await p.evaluate(()=>{ const b=sheet.querySelector('button'); b.focus(); return document.activeElement===b; }),false,'a closed sheet cannot be focused'); await c.close(); });

test('text: names and type chips are readable whatever their colour',async()=>{
  const c=await device({offline:true}), p=await c.open(); const bad=await p.evaluate(()=>{ const ratio=(a,b)=>{const [x,y]=[a,b].map(h=>lightness(rgbOf(h))+.05).sort((m,n)=>n-m);return x/y;};
    const all=[...Object.values(DATA.typeColors),...Object.values(DATA.gameColors).map(g=>g.hex)]; return all.filter(h=>ratio(onDark(h),'#0f1a28')<4.4||ratio(h,ink(h,1))<4.2); }); assert.deepEqual(bad,[]);
  await p.evaluate(()=>vgcSheet('Garchomp')); assert.notEqual(await p.evaluate(()=>getComputedStyle(sheet.querySelector('.hname')).color),await p.evaluate(()=>{const e=document.createElement('i');e.style.color=tcol('Dragon');document.body.append(e);return getComputedStyle(e).color;})); await c.close(); });

test('text: the quiet grey is readable on every background',async()=>{
  const c=await device(), p=await c.open(); const worst=await p.evaluate(()=>{ const v=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim(), lum=h=>{const x=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(c=>c<=.03928?c/12.92:((c+.055)/1.055)**2.4);return .2126*x[0]+.7152*x[1]+.0722*x[2];};
    return Math.min(...['--ink2','--ink3'].flatMap(t=>['--bg','--surf','--surf2','--surf3'].map(b=>(lum(v(t))+.05)/(lum(v(b))+.05)))); }); assert.ok(worst>=4.5,'contrast '+worst.toFixed(2)); await c.close(); });
};
