const CACHE='taskcontrol-shell-v1.2.0';
const paths=['./','./index.html','./style.css','./app.mjs','./core.mjs','./spark.mjs','./native-reminders.mjs','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(paths))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('taskcontrol-shell-')&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.endsWith('firebase-config.js')||u.pathname.endsWith('demo-data.json'))return;const allowed=paths.some(p=>new URL(p,self.registration.scope).pathname===u.pathname);if(!allowed)return;e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}return r}).catch(()=>caches.match(e.request)))});
