/* The Archive — offline shell + sprite cache.
   Bump SHELL_V when index.html changes; old caches are dropped on activate. */
const BUILD='1ff0014';
const SHELL_V='archive-shell-'+BUILD;
const MEDIA_V='archive-media-v1';   // sprites never change, so this one persists
const SHELL=['./','./index.html','./manifest.webmanifest',
             './icon-192.png','./icon-512.png','./icon-maskable-512.png','./icon-180.png'];

self.addEventListener('install',e=>{
  e.waitUntil(caches.open(SHELL_V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(
    ks.filter(k=>k!==SHELL_V&&k!==MEDIA_V).map(k=>caches.delete(k))
  )).then(()=>self.clients.claim()));
});

const isMedia=u=>/raw\.githubusercontent\.com|i\.imgur\.com|fonts\.gstatic\.com|fonts\.googleapis\.com/.test(u);
const isLive =u=>/pokeapi\.co|data\.pkmn\.cc|generativelanguage\.googleapis\.com/.test(u);

self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET') return;                 // never touch API writes
  const url=req.url;

  if(isLive(url)) return;                        // always straight to the network

  // navigations: serve the cached shell when offline
  if(req.mode==='navigate'){
    e.respondWith(fetch(req).catch(()=>caches.match('./index.html')));
    return;
  }
  // sprites, ball art and fonts never change once fetched
  if(isMedia(url)){
    e.respondWith(caches.open(MEDIA_V).then(async c=>{
      const hit=await c.match(req);
      if(hit) return hit;
      try{ const res=await fetch(req);
           if(res&&(res.ok||res.type==='opaque')) c.put(req,res.clone());
           return res; }
      catch(err){ return hit||Response.error(); }
    }));
    return;
  }
  e.respondWith(caches.match(req).then(hit=>hit||fetch(req)));
});
