const BASE=new URL(self.registration.scope).pathname.replace(/\/$/,'');
const SCOPE_CACHE='ciel-cup-'+encodeURIComponent(BASE);
const CACHE=SCOPE_CACHE+'-v2.0.10';
const at=p=>BASE+p;
const ASSETS=['/offline.html','/assets/ciel.png','/assets/ciel-white.png','/assets/accredite.png','/favicon.svg','/assets/icon-192.png','/assets/theme.js','/assets/eliminated-stamp.png'].map(at);
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(SCOPE_CACHE+'-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==self.location.origin||!u.pathname.startsWith(BASE+'/'))return;
 const path=u.pathname.slice(BASE.length);
 if(path.startsWith('/api/')&&path!=='/api/cup')return;
 if(/^\/(?:administration|admin|connexion|creer-compte|mon-compte|notifications|deconnexion|installation|compte|app|_app|index\.php)(?:\/|$)/.test(path))return;
 if(path.endsWith('.mp4')||r.headers.has('range'))return;
 if(r.mode==='navigate'){
  e.respondWith(fetch(r).then(response=>{if(response.status===200&&response.type==='basic'&&response.headers.get('X-CIEL-Private')!=='1'&&!response.redirected&&new URL(response.url).pathname===u.pathname){const clone=response.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(r,clone)));}return response;}).catch(async()=>{const cached=await caches.match(r);return cached||await caches.match(at('/offline.html'));}));return;
 }
 if(path==='/api/cup'){
  e.respondWith(fetch(r,{cache:'no-store'}).then(response=>{if(response.status===200&&response.type==='basic'&&response.headers.get('X-CIEL-Private')!=='1'){const clone=response.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(r,clone)));}return response;}).catch(async()=>{const cached=await caches.match(r);if(cached){const headers=new Headers(cached.headers);headers.set('X-CIEL-Stale','1');return new Response(cached.body,{status:cached.status,headers});}return new Response(JSON.stringify({error:'OFFLINE'}),{status:503,headers:{'Content-Type':'application/json'}});}));return;
 }
 if(path.endsWith('.js')||path.endsWith('.css')){
  e.respondWith(fetch(r).then(response=>{if(response.status===200&&response.type==='basic'){const copy=response.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(r,copy)));}return response;}).catch(()=>caches.match(r)));return;
 }
 if(path.startsWith('/assets/')||path==='/favicon.svg')e.respondWith(caches.match(r).then(cached=>cached||fetch(r).then(response=>{if(response.status===200&&response.type==='basic'){const copy=response.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(r,copy)));}return response;})));
});

// Les alertes sont reçues par le navigateur même lorsque toutes les pages sont fermées.
async function notificationState(payload){
 try{return await new Promise(resolve=>{
  const request=indexedDB.open('ciel-push-'+encodeURIComponent(BASE),2);
  request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('seen'))db.createObjectStore('seen',{keyPath:'id'});if(!db.objectStoreNames.contains('latest'))db.createObjectStore('latest',{keyPath:'tag'});};
  request.onerror=()=>resolve({payload,quiet:false});
  request.onsuccess=()=>{const db=request.result,tx=db.transaction(['seen','latest'],'readwrite'),seen=tx.objectStore('seen'),latest=tx.objectStore('latest');let selected=payload,quiet=false;
   const read=seen.get(payload.id);read.onsuccess=()=>{const last=latest.get(payload.tag);last.onsuccess=()=>{quiet=!!read.result||(payload.kind!=='test'&&!!last.result&&last.result.revision>=payload.revision);if(quiet&&last.result?.payload)selected=last.result.payload;seen.put({id:payload.id,at:Date.now()});if(!quiet)latest.put({tag:payload.tag,revision:payload.revision,payload});};};
   const cursor=seen.openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c){if(c.value.at<Date.now()-7*86400000)c.delete();c.continue();}};
   tx.oncomplete=()=>{db.close();resolve({payload:selected,quiet});};tx.onerror=()=>{db.close();resolve({payload,quiet:false});};
  };
 });}catch{return {payload,quiet:false};}
}
function pushTarget(value){
 try{const url=new URL(typeof value==='string'?value:at('/direct'),self.location.origin);if(url.origin!==self.location.origin)return new URL(at('/direct'),self.location.origin);const path=url.pathname.slice(BASE.length);if(!url.pathname.startsWith(BASE+'/')||!['/direct','/resultats','/notifications','/planning','/matchs','/reglement'].includes(path))return new URL(at('/direct'),self.location.origin);return url;}catch{return new URL(at('/direct'),self.location.origin);}
}
self.addEventListener('push',event=>{
 let p;try{p=event.data?.json();}catch{return;}
 if(!p||typeof p.id!=='string'||!/^[a-f0-9]{64}$/.test(p.id)||typeof p.title!=='string'||typeof p.body!=='string'||typeof p.tag!=='string'||p.tag.length>140||!['live','goal','score','correction','finished','yellow','red','injury','incident_update','incident_cancel','postponed','schedule','test'].includes(p.kind)||!Number.isSafeInteger(p.revision)||p.revision<0)return;
 event.waitUntil((async()=>{const state=await notificationState(p),message=state.payload;await self.registration.showNotification(message.title.slice(0,180),{body:message.body.slice(0,500),icon:at('/assets/icon-192.png'),badge:at('/assets/icon-192.png'),tag:typeof message.tag==='string'?message.tag.slice(0,140):'ciel-score',renotify:!state.quiet,...(state.quiet?{silent:true}:{}),lang:['fr','en','ar'].includes(message.lang)?message.lang:'fr',dir:message.lang==='ar'?'rtl':'ltr',data:{id:message.id,url:pushTarget(message.targetUrl??message.url).href}});})());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const target=pushTarget(event.notification.data?.url);
 event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const client of windows){const url=new URL(client.url);if(url.origin===self.location.origin&&url.pathname.startsWith(BASE+'/')){await client.navigate(target.href);await client.focus();return;}}await self.clients.openWindow(target.href);})());
});
