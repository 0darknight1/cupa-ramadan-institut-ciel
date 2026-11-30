import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {IDBFactory} from 'fake-indexeddb';
const source=readFileSync(new URL('../../../public_html/sw.js',import.meta.url),'utf8');
function worker(base='/ramadan_cup'){
 const handlers={},notifications=[],opened=[],navigated=[];let windows=[];
 const self={location:{origin:'https://cup.example.com'},registration:{scope:'https://cup.example.com'+base+'/',showNotification:async(title,options)=>{notifications.push({title,...options});}},addEventListener:(name,fn)=>{handlers[name]=fn;},clients:{matchAll:async()=>windows,openWindow:async url=>{opened.push(url);}},skipWaiting:()=>{}};
 vm.runInNewContext(source,{self,URL,indexedDB:new IDBFactory(),console});
 return {notifications,opened,navigated,setWindows(value){windows=value;},async push(payload){let done;handlers.push({data:{json:()=>payload},waitUntil:p=>{done=p;}});await done;},async click(notification){let done,closed=false;handlers.notificationclick({notification:{data:notification.data,close(){closed=true;}},waitUntil:p=>{done=p;}});await done;assert.equal(closed,true);}};
}
const payload=(id,revision,extra={})=>({id:id.repeat(64),revision,kind:'goal',tag:'ciel-match-q1',lang:'fr',title:'Ramadan Cup · But !',body:'Alpha 1 – 0 Bravo',url:'/ramadan_cup/direct',...extra});
test('un push affiche la notification sans aucune page ouverte et ouvre le direct au clic',async()=>{
 const w=worker();await w.push(payload('a',3));assert.equal(w.notifications.length,1);const n=w.notifications[0];assert.equal(n.body,'Alpha 1 – 0 Bravo');assert.equal(n.renotify,true);assert.equal(n.icon,'/ramadan_cup/assets/icon-192.png');assert.equal(n.data.url,'https://cup.example.com/ramadan_cup/direct');await w.click(n);assert.deepEqual(w.opened,['https://cup.example.com/ramadan_cup/direct']);
});
test('les doublons sont silencieux et un score retardé ne remplace pas un score plus récent',async()=>{
 const w=worker();await w.push(payload('a',3));await w.push(payload('a',3));assert.equal(w.notifications[1].silent,true);assert.equal(w.notifications[1].renotify,false);
 await w.push(payload('b',5,{body:'Alpha 2 – 0 Bravo'}));await w.push(payload('c',4,{body:'Alpha 1 – 1 Bravo'}));assert.equal(w.notifications[3].body,'Alpha 2 – 0 Bravo');assert.equal(w.notifications[3].silent,true);assert.equal(w.notifications[3].tag,w.notifications[2].tag);
});
test('les liens externes et les chemins privés sont remplacés par une destination sûre',async()=>{
 for(const url of ['https://evil.example/','/ramadan_cup/api/admin','//evil.example/','/other-project/direct']){const w=worker();await w.push(payload('a',1,{url}));assert.equal(w.notifications[0].data.url,'https://cup.example.com/ramadan_cup/direct');}
});
test('un clic réutilise une fenêtre de la même application et conserve le chemin de base',async()=>{
 const w=worker();let focused=false;const navigated=[];w.setWindows([{url:'https://cup.example.com/other-project/',navigate:()=>{throw Error('Wrong application');}},{url:'https://cup.example.com/ramadan_cup/histoire',navigate:async url=>{navigated.push(url);},focus:async()=>{focused=true;}}]);await w.push(payload('a',10,{kind:'finished',url:'/ramadan_cup/resultats'}));await w.click(w.notifications[0]);assert.equal(focused,true);assert.deepEqual(navigated,['https://cup.example.com/ramadan_cup/resultats']);assert.equal(w.opened.length,0);
});
test('le worker gère la racine du domaine, l’arabe et refuse les charges mal formées',async()=>{
 const w=worker('');await w.push(payload('a',1,{lang:'ar',url:'/resultats'}));assert.equal(w.notifications[0].dir,'rtl');assert.equal(w.notifications[0].icon,'/assets/icon-192.png');assert.equal(w.notifications[0].data.url,'https://cup.example.com/resultats');await w.push({id:'invalid',title:'fake',body:'fake',revision:2});await w.push({id:'b'.repeat(64),title:'fake',body:'fake',revision:2});assert.equal(w.notifications.length,1);
});

test('les cartons et blessures d’une même publication sont tous signalés et ouvrent la bonne rencontre',async()=>{
 const w=worker();for(const [i,kind] of ['yellow','red','injury'].entries())await w.push(payload(['a','b','c'][i],20,{kind,tag:'ciel-incident-'+i,body:kind+' · Joueur #2',url:'/ramadan_cup/direct?match=q1'}));assert.equal(w.notifications.length,3);assert.ok(w.notifications.every(n=>n.renotify&&!n.silent));await w.click(w.notifications[2]);assert.deepEqual(w.opened,['https://cup.example.com/ramadan_cup/direct?match=q1']);
});
test('le report ouvre le planning et une annulation remplace son événement sans alerter deux fois',async()=>{
 const w=worker();await w.push(payload('a',3,{kind:'yellow',tag:'ciel-incident-1'}));await w.push(payload('b',4,{kind:'incident_cancel',tag:'ciel-incident-1',body:'Carton annulé'}));await w.push(payload('b',4,{kind:'incident_cancel',tag:'ciel-incident-1'}));assert.equal(w.notifications[1].body,'Carton annulé');assert.equal(w.notifications[1].renotify,true);assert.equal(w.notifications[2].silent,true);await w.push(payload('c',5,{kind:'postponed',url:'/ramadan_cup/planning?match=q2'}));assert.equal(w.notifications[3].data.url,'https://cup.example.com/ramadan_cup/planning?match=q2');
});

test('une alerte compatible avec les anciens abonnés conserve sa destination détaillée après mise à jour',async()=>{
 const w=worker();await w.push(payload('a',8,{kind:'score',incidentKind:'postponed',url:'/ramadan_cup/direct?match=q2',targetUrl:'/ramadan_cup/planning?match=q2'}));assert.equal(w.notifications[0].data.url,'https://cup.example.com/ramadan_cup/planning?match=q2');await w.push(payload('b',9,{kind:'score',targetUrl:'https://evil.example/'}));assert.equal(w.notifications[1].data.url,'https://cup.example.com/ramadan_cup/direct');
});
