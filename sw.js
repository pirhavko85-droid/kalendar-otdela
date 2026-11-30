const CACHE='kalendar-otdela-v106';
const CORE=['./','./index.html','./manifest.json','./collaboration.js?v=1.11.56','./meeting-actions.js?v=1.11.56','./leave-extension.js','./leave-accounting.js','./event-draft.js?v=1.11.56','./event-card.js?v=1.11.56','./icons/calendar-3-64.png','./icons/calendar-3-180.png','./icons/calendar-3-192.png','./icons/calendar-3-512.png','./icons/calendar-3.svg'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(
    caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))
      .then(()=>self.clients.claim())
  );
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET') return;
  const url=new URL(req.url);
  // External model/runtime downloads keep their own cache; do not duplicate them.
  if(url.origin!==self.location.origin)return;
  // Snapshot polling uses a unique timestamp. Never retain thousands of copies
  // in CacheStorage: the verified offline copy already lives in the database.
  if(url.pathname.endsWith('/data.enc.json')){
    event.respondWith(fetch(req,{cache:'no-store'}));return;
  }
  if(req.mode==='navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/')){
    event.respondWith(
      fetch(req,{cache:'no-store'}).then(res=>{
        const clone=res.clone();
        caches.open(CACHE).then(c=>c.put(req,clone));
        return res;
      }).catch(()=>caches.match(req).then(r=>r||caches.match('./index.html')))
    );
    return;
  }
  event.respondWith(
    caches.match(req).then(cached=>cached || fetch(req).then(res=>{
      const clone=res.clone();
      caches.open(CACHE).then(c=>c.put(req,clone));
      return res;
    }))
  );
});


