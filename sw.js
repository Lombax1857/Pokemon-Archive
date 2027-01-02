/* The Archive — offline shell + sprite cache.
   The saved page renews itself every time the app opens online, so uploading a new index.html
   is enough. Change BUILD (here and in index.html) when an icon or the manifest changes; old
   caches are dropped on activate. */
const BUILD='111b9b9';
const SHELL_V='archive-shell-'+BUILD;
const MEDIA_V='archive-media-v2';   // sprites never change, so this one persists; v1 could hold failed downloads
const PAGE='./index.html';
const SHELL=[PAGE,'./manifest.webmanifest',
             './icon-green-192.png','./icon-green-512.png','./icon-green-maskable-512.png','./icon-green-180.png'];
const BALLS=['./balls/vivid-carnelian.png','./balls/primal-shadow.png','./balls/radiant-citrine.png'];   // nice to have: a missing one must not stop the rest

self.addEventListener('install',e=>{
  // from the server itself: the browser's own cache can still be holding the previous version
  const fresh=u=>new Request(u,{cache:'reload'});
  e.waitUntil(caches.open(SHELL_V).then(c=>Promise.all([c.addAll(SHELL.map(fresh)),...BALLS.map(u=>c.add(fresh(u)).catch(()=>{}))])).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(
    ks.filter(k=>k!==SHELL_V&&k!==MEDIA_V).map(k=>caches.delete(k))
  )).then(()=>self.clients.claim()));
});

const isMedia=u=>/raw\.githubusercontent\.com|i\.imgur\.com|fonts\.gstatic\.com|fonts\.googleapis\.com/.test(u);
const isLive =u=>/pokeapi\.co|data\.pkmn\.cc|generativelanguage\.googleapis\.com|api\.github\.com|gist\.githubusercontent\.com/.test(u);
const isPage =u=>{const p=new URL(u).pathname, root=new URL('./',self.location).pathname; return p===root||p===root+'index.html';};

/* The newest version whenever there is a connection, and that becomes the offline copy. On a
   slow connection the saved copy appears after three seconds instead of a blank screen. */
function page(e){
  const saved=()=>caches.match(PAGE);
  const net=fetch(e.request).then(res=>{ if(res.ok){ const copy=res.clone();
    e.waitUntil(caches.open(SHELL_V).then(c=>c.put(PAGE,copy)).catch(()=>{})); } return res; });
  e.waitUntil(net.then(()=>{},()=>{}));
  return Promise.race([
    net.then(async res=>res.ok?res:(await saved())||res),
    new Promise(r=>setTimeout(r,3000)).then(saved).then(copy=>copy||net)
  ]).catch(async()=>(await saved())||Response.error());
}
/* What a plain <img> request brings back is "opaque": nobody can tell a picture from an error
   page, and Chrome books about 8 MB of storage for each one kept. Asked for as a CORS request
   the status shows, so only good copies are stored, and at their real size. */
async function media(e){
  const url=e.request.url, c=await caches.open(MEDIA_V), hit=await c.match(url);
  if(hit) return hit;
  let res;
  try{ res=await fetch(url,{mode:'cors',credentials:'omit'}); }
  catch(err){ return fetch(e.request); }            // offline, or a host that doesn't allow it
  if(res.ok) e.waitUntil(c.put(url,res.clone()).catch(()=>{}));
  return res;
}

self.addEventListener('fetch',e=>{
  const req=e.request, url=req.url;
  if(req.method!=='GET'||isLive(url)) return;       // API traffic always goes straight to the network
  if(req.mode==='navigate') e.respondWith(isPage(url)?page(e):fetch(req).catch(()=>caches.match(PAGE)));
  else if(isMedia(url)) e.respondWith(media(e));
  else e.respondWith(caches.match(req).then(hit=>hit||fetch(req)));
});
