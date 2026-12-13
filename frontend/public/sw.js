const CACHE='krishi-static-v3';
const SHELL=['/','/offline.html','/manifest.webmanifest','/icon.svg','/icons/icon-192.png','/icons/icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('krishi-static-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  // API responses are intentionally network-only; private farmer data never enters Cache Storage.
  if(url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
  if(request.mode==='navigate'){
    // The built React shell is safe to serve offline; private API data is never
    // cached, and the app still requires the backend for live or personal data.
    event.respondWith(fetch(request).catch(async()=>{
      if(url.pathname==='/guides'||url.pathname.startsWith('/guides/'))return await caches.match('/offline.html');
      return await caches.match('/')||await caches.match('/offline.html');
    }));
    return;
  }
  if(!url.pathname.startsWith('/assets/')&&!['/','/manifest.webmanifest','/offline.html','/sw.js','/icon.svg','/icons/icon-192.png','/icons/icon-512.png'].includes(url.pathname))return;
  event.respondWith(caches.match(request).then(hit=>hit||fetch(request).then(response=>{
    if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));}
    return response;
  })));
});
