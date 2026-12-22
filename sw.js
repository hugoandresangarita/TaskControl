const CACHE='taskcontrol-shell-v3.0.0';
const paths=['./','./index.html','./style.css?v=3.0','./app.mjs?v=3.0','./core.mjs?v=3.0','./spark.mjs?v=3.0','./native-reminders.mjs?v=3.0','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(paths.map(p=>new Request(new URL(p,self.registration.scope),{cache:'reload'})));await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('taskcontrol-shell-')&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.endsWith('firebase-config.js')||u.pathname.endsWith('demo-data.json'))return;
 const route=paths.find(p=>new URL(p,self.registration.scope).pathname===u.pathname);
 if(!route&&e.request.mode!=='navigate')return;
 e.respondWith((async()=>{const c=await caches.open(CACHE);try{const r=await fetch(new Request(e.request,{cache:'no-store'}));if(!r.ok)throw Error('HTTP '+r.status);if(route)await c.put(e.request,r.clone());return r}catch(err){const offline=await c.match(e.request)||((e.request.mode==='navigate')?await c.match(new URL('./index.html',self.registration.scope).href):null);return offline||Response.error()}})());
});
