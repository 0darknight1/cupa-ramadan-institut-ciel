import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
if(process.env.CIEL_ALLOW_DESTRUCTIVE_TESTS!=='1')throw Error('Activez explicitement les tests sur une base jetable : CIEL_ALLOW_DESTRUCTIVE_TESTS=1.');
const base=process.env.CIEL_TEST_BASE_URL;if(!base)throw Error('CIEL_TEST_BASE_URL requis.');
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests réservés à une base locale jetable.');
const setupKey=process.env.CIEL_TEST_SETUP_KEY;if(!setupKey)throw Error('Renseignez CIEL_TEST_SETUP_KEY avec la clé de votre base locale vide.');
const originBase=new URL(base).origin,prefix=new URL(base).pathname.replace(/\/$/,'');
const at=path=>prefix+path;
let cookie='',token='',cup;
let password='Local-Test-'+randomUUID();const email='admin-test@example.com';
async function req(path,{method='GET',data,form,auth=true,csrf=true,origin=originBase,cookieOverride,storeCookie=true,extraHeaders={},raw,contentType}={}){
 const headers={...extraHeaders};const usedCookie=cookieOverride??cookie;if(auth&&usedCookie)headers.Cookie=usedCookie;
 if(method!=='GET')headers.Origin=origin;
 if(data){headers['Content-Type']='application/json';if(csrf)headers['X-CSRF-Token']=token;}
 if(form)headers['Content-Type']='application/x-www-form-urlencoded';
 if(contentType)headers['Content-Type']=contentType;
 const body=raw??(data?JSON.stringify(data):form?new URLSearchParams(form).toString():undefined);
 if(body!==undefined)headers['Content-Length']=Buffer.byteLength(body);
 const url=new URL(base+path),client=url.protocol==='https:'?https:http;
 const r=await new Promise((resolve,reject)=>{
  const q=client.request(url,{method,headers,ca:process.env.CIEL_TEST_CA?readFileSync(process.env.CIEL_TEST_CA):undefined},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{const h=new Headers();for(const [k,v]of Object.entries(res.headers))for(const value of Array.isArray(v)?v:[v])if(value!==undefined)h.append(k,String(value));resolve({status:res.statusCode,headers:h,text:Buffer.concat(chunks).toString()});});
  });q.on('error',reject);if(body!==undefined)q.write(body);q.end();
 });
 if(auth&&storeCookie){const c=r.headers.getSetCookie().find(v=>/^(?:__Host-CIEL_|CIEL_LOCAL_)/.test(v));if(c)cookie=c.split(';')[0];}
 let json;try{json=JSON.parse(r.text);}catch{}
 return {...r,json};
}
async function state(){const r=await req('/api/admin');assert.equal(r.status,200);assert.equal(r.json.isAdmin,true);cup=r.json.cup;return r.json;}
async function mutate(data){const r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,...data}});assert.equal(r.status,200,JSON.stringify(r.json));cup=r.json.cup;return r.json;}
function player(first,last,number){return {id:randomUUID(),firstName:first,lastName:last,number,role:number===1?'goalkeeper':'player'};}
function team(name,short){return {id:randomUUID(),name,short,color:'#34469c',players:[player(short,'Gardien',1),player(short,'Joueur',2)]};}
let initialised=false;
let A=team('Équipe Alpha','ALP'),B=team('Équipe Bravo','BRA');
await test('Hostinger : installation, sécurité et gestion sur PHP/MariaDB',async t=>{
 await t.test('installateur fermé tant que son activation n’est pas explicite',async()=>{
  const configPath=process.env.CIEL_TEST_CONFIG_PATH;if(!configPath)throw Error('Configuration de test isolée requise.');const original=readFileSync(configPath,'utf8');
  try{writeFileSync(configPath,original.replace('"setup_enabled": true','"setup_enabled": false'));const r=await req('/installation');assert.equal(r.status,403);assert.match(r.text,/installateur est désactivé/);}finally{writeFileSync(configPath,original);}
 });
 await t.test('installation protégée et compte sans mot de passe prédéfini',async()=>{
  let r=await req('/');assert.equal(r.status,303);assert.equal(r.headers.get('location'),at('/installation'));r=await req('/installation');assert.equal(r.status,200);const csrf=r.text.match(/name="csrf" value="([a-f0-9]+)"/)[1];
  r=await req('/installation',{method:'POST',form:{csrf,setup_key:'wrong',name:'Admin CIEL',email,password,confirmation:password,mode:'empty'}});assert.match(r.text,/Clé d’installation incorrecte/);
  r=await req('/installation',{method:'POST',form:{csrf,setup_key:setupKey,name:'Admin CIEL',email,password,confirmation:password,mode:'empty'}});assert.equal(r.status,303,r.text);assert.equal(r.headers.get('location'),at('/administration'));
  r=await req('/administration');assert.equal(r.status,200);assert.equal(r.headers.get('x-ciel-private'),'1');token=r.text.match(/name="csrf-token" content="([a-f0-9]+)"/)[1];
  const a=await state();assert.equal(a.cup.teams.length,0);assert.equal(a.cup.matches.length,7);assert.equal(a.cup.settings.demo,false);assert.equal(a.cup.settings.registrationEnabled,false);
  assert.equal((await req('/installation')).status,403);initialised=true;
 });
 if(!initialised)return;
 await t.test('identité, CSRF, origine et révisions vérifiées côté serveur',async()=>{
  let r=await req('/api/admin',{auth:false});assert.deepEqual(r.json,{isAdmin:false});
  r=await req('/api/admin',{method:'POST',auth:false,data:{action:'awards',revision:1}});assert.equal(r.status,401);
  r=await req('/api/admin',{method:'POST',csrf:false,data:{action:'awards',revision:1}});assert.equal(r.status,403);
  r=await req('/api/admin',{method:'POST',origin:'https://elsewhere.example',data:{action:'awards',revision:1}});assert.equal(r.status,403);
  r=await req('/api/admin',{method:'POST',data:{action:'awards',revision:999,awards:cup.awards}});assert.equal(r.status,409);
 });
 await t.test('équipes distinctes et homonymes autorisés, identifiants et maillots protégés',async()=>{
  await mutate({action:'team',team:A});await mutate({action:'team',team:B});
  let r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'team',team:{...A,id:randomUUID()}}});assert.equal(r.json.error,'DUPLICATE_TEAM');
  r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'team',team:{...A,id:randomUUID(),name:'Autre équipe'}}});assert.equal(r.json.error,'INVALID_FIELDS');
  const homonyms={...B,players:B.players.map(p=>({...p,firstName:A.players[0].firstName,lastName:A.players[0].lastName}))};await mutate({action:'team',team:homonyms});
  assert.equal(cup.teams.find(t=>t.id===B.id).players[0].firstName,A.players[0].firstName);
  r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'team',team:{...homonyms,players:homonyms.players.map(p=>({...p,number:1}))}}});assert.equal(r.json.error,'INVALID_FIELDS');
  assert.equal((await req('/api/cup')).json.teams.length,2);
 });
 await t.test('inscriptions et approbations acceptent les homonymes sans confondre les joueurs',async()=>{
  const settings={...cup.settings,registrationEnabled:true,registrationOpen:new Date(Date.now()-3600000).toISOString(),registrationClose:new Date(Date.now()+3600000).toISOString()};await mutate({action:'settings',settings});
  const players=[player('Ciel','Même nom',1),player('Ciel','Même nom',2)];let r=await req('/api/register',{method:'POST',auth:false,data:{name:'Équipe Ciel',players}});assert.equal(r.status,201,JSON.stringify(r.json));const id=r.json.id;
  assert.equal((await req('/api/cup')).json.teams.length,2);
  r=await req('/api/register',{method:'POST',auth:false,data:{name:'Autre Ciel',players}});assert.equal(r.status,201);
  assert.equal((await state()).registrations.length,2);await mutate({action:'registration',id,status:'approved'});assert.equal(cup.teams.length,3);assert.equal((await state()).registrations.find(r=>r.id===id).status,'approved');
  r=await req('/api/register',{method:'POST',auth:false,data:{name:'Encore Ciel',players}});assert.equal(r.status,201);const registrations=(await state()).registrations;const ids=registrations.flatMap(r=>r.players.map(p=>p.id));assert.equal(new Set(ids).size,ids.length);
 });
 await t.test('historique public modifiable et images HTTPS validées',async()=>{
  const intro={fr:'Notre histoire de test',ar:'تاريخ البطولة',en:'Our test history'};const history=[{id:'edition-test',title:'2027',text:intro,image:'https://example.com/photo.jpg'}];await mutate({action:'history',intro,history});
  const r=await req('/api/cup');assert.equal(r.json.settings.intro.fr,intro.fr);assert.equal(r.json.settings.history[0].id,'edition-test');
  const bad=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'history',intro,history:[{...history[0],image:'javascript:alert(1)'}]}});assert.equal(bad.json.error,'INVALID_FIELDS');
 });
 await t.test('brouillons privés, score cohérent et qualification explicite',async()=>{
  const m={...cup.matches.find(m=>m.id==='q1'),home:A.id,away:B.id,homeScore:1,awayScore:0,events:[{playerId:A.players[1].id,type:'goal',minute:12}],status:'finished',validated:false};await mutate({action:'match',match:m});
  let pub=(await req('/api/cup')).json.matches.find(m=>m.id==='q1');assert.equal(pub.homeScore,null);assert.deepEqual(pub.events,[]);
  let r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'winner',id:'q1',winnerId:A.id}});assert.equal(r.status,400);
  r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'match',match:{...m,homeScore:2,validated:true}}});assert.equal(r.status,400);
  await mutate({action:'match',match:{...m,validated:true}});assert.equal(cup.matches.find(m=>m.id==='s1').home,null);
  await mutate({action:'winner',id:'q1',winnerId:A.id});assert.equal(cup.matches.find(m=>m.id==='s1').home,A.id);
  pub=(await req('/api/cup')).json.matches.find(m=>m.id==='q1');assert.equal(pub.homeScore,1);assert.equal(pub.winnerId,A.id);
 });
 await t.test('correction du vainqueur et remise à zéro des tours suivants',async()=>{
  const m={...cup.matches.find(m=>m.id==='q1'),homeScore:0,awayScore:1,events:[{playerId:B.players[1].id,type:'goal',minute:20}]};let r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'match',match:m}});assert.equal(r.status,409);
  await mutate({action:'match',match:m,acknowledgeReset:true});assert.equal(cup.bracketPublished,false);assert.equal(cup.matches.find(m=>m.id==='s1').home,null);
  await mutate({action:'winner',id:'q1',winnerId:B.id});assert.equal(cup.matches.find(m=>m.id==='s1').home,B.id);await mutate({action:'publishBracket'});assert.equal(cup.bracketPublished,true);
 });
 await t.test('messages stockés dans la boîte de réception et marqués lus',async()=>{
  let r=await req('/api/contact',{method:'POST',auth:false,data:{name:'Test visiteur',email:'test@example.com',message:'Une question sur le tournoi de test.'}});assert.equal(r.status,201);
  const a=await state();assert.equal(a.messages.length,1);assert.equal(a.messages[0].read,0);await mutate({action:'readMessage',id:a.messages[0].id});assert.equal((await state()).messages[0].read,1);
 });
 await t.test('conflits concurrents et fermeture des inscriptions',async()=>{
  const payload={revision:cup.revision,action:'awards',awards:{...cup.awards,team:B.id}};
  const results=await Promise.all([req('/api/admin',{method:'POST',data:payload}),req('/api/admin',{method:'POST',data:payload})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);await state();
  await mutate({action:'settings',settings:{...cup.settings,registrationEnabled:false}});
  const r=await req('/api/register',{method:'POST',auth:false,data:{name:'Trop tard',players:[player('Late','Un',1),player('Late','Deux',2)]}});assert.equal(r.json.error,'REGISTRATION_CLOSED');
 });
 await t.test('liens et ressources, routes inconnues et répertoire privé',async()=>{
  for(const path of ['/','/histoire','/tournoi','/equipes','/planning','/resultats','/goleador','/recompenses','/contact','/inscription','/notifications','/administration'])assert.equal((await req(path)).status,200,path);
  assert.equal((await req('/admin')).headers.get('location'),at('/administration'));assert.equal((await req('/a-propos')).headers.get('location'),at('/histoire'));
  assert.equal((await req('/page-absente')).status,404);assert.equal((await req('/equipes/absente')).status,404);assert.equal((await req('/_app/seed.json')).status,403);assert.equal((await req('/_app/config.php')).status,403);
  assert.equal((await req('/assets/application-v1.6.0.js')).status,200);assert.equal((await req('/assets/ramadan-night.mp4')).status,200);
 });
 await t.test('déconnexion, reconnexion et renouvellement du jeton de session',async()=>{
  let r=await req('/deconnexion');const csrf=r.text.match(/name="csrf" value="([a-f0-9]+)"/)[1];r=await req('/deconnexion',{method:'POST',form:{csrf}});assert.equal(r.status,303);assert.equal((await req('/api/admin')).json.isAdmin,false);
  r=await req('/admin/connexion');const loginCsrf=r.text.match(/name="csrf" value="([a-f0-9]+)"/)[1];r=await req('/admin/connexion',{method:'POST',form:{csrf:loginCsrf,email,password:'wrong'}});assert.match(r.text,/mot de passe incorrect/);
  r=await req('/admin/connexion',{method:'POST',form:{csrf:loginCsrf,email,password}});assert.equal(r.status,303);
  r=await req('/administration');const newToken=r.text.match(/name="csrf-token" content="([a-f0-9]+)"/)[1];assert.notEqual(newToken,token);token=newToken;assert.equal((await state()).displayName,'Admin CIEL');
 });
 await t.test('fichiers privés, scripts d’assets et sauvegardes refusés par Apache',async()=>{
  for(const path of ['/app/config.php','/_app/seed.json','/app/seed.json','/.htaccess','/.user.ini','/database/schema.sql','/source/main.tsx','/tools/reset.php','/assets/evil.php','/backup.sql','/backup.zip']){
   const r=await req(path);assert.ok([403,404].includes(r.status),path+' : '+r.status);assert.ok(!r.text.includes('<?php'));
  }
 });
 await t.test('en-têtes, cookie sécurisé, chemin de base et absence de secret public',async()=>{
  const r=await req('/administration');assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.match(r.headers.get('x-frame-options'),/DENY/);assert.equal(r.headers.get('x-content-type-options'),'nosniff');
  assert.equal(r.headers.get('x-powered-by'),null);assert.match(r.text,new RegExp('name="app-base" content="'+prefix+'"'));assert.ok(r.text.includes('src="'+at('/assets/application-v1.6.0.js')+'"'));assert.ok(!r.text.includes(setupKey));assert.ok(!r.text.includes(password));
  if(new URL(base).protocol==='https:'){assert.match(r.headers.get('strict-transport-security'),/max-age=/);assert.ok(cookie.startsWith('__Host-CIEL_'));}else assert.equal(r.headers.get('strict-transport-security'),null);
  let login=await req('/admin/connexion',{cookieOverride:'',storeCookie:false});const c=login.headers.getSetCookie().find(v=>/^(?:__Host-CIEL_|CIEL_LOCAL_)/.test(v));assert.match(c,/HttpOnly/i);assert.match(c,/SameSite=Lax/i);assert.match(c,/Path=\//i);assert.doesNotMatch(c,/Domain=/i);if(new URL(base).protocol==='https:')assert.match(c,/Secure/i);
  const name=c.split('=')[0];const fixed=name+'=fixedattackeridentifier1234567890';login=await req('/admin/connexion',{cookieOverride:fixed,storeCookie:false});assert.notEqual(login.headers.getSetCookie().find(v=>v.startsWith(name+'=')).split(';')[0],fixed);
 });
 await t.test('JSON invalide, requêtes volumineuses et origine tierce refusés',async()=>{
  let r=await req('/api/contact',{method:'POST',auth:false,raw:'not-json',contentType:'application/json'});assert.equal(r.status,400);
  r=await req('/api/contact',{method:'POST',auth:false,raw:'{}',contentType:'text/plain'});assert.equal(r.status,415);
  r=await req('/api/contact',{method:'POST',auth:false,raw:'x'.repeat(100001),contentType:'application/json'});assert.equal(r.status,413);
  r=await req('/api/admin',{method:'POST',extraHeaders:{'Sec-Fetch-Site':'same-site'},data:{revision:cup.revision,action:'awards',awards:cup.awards}});assert.equal(r.status,403);
  r=await req('/api/cup',{method:'POST',data:{}});assert.equal(r.status,405);
  r=await req('/api/admin',{method:'OPTIONS',auth:false,origin:'https://untrusted.example'});assert.equal(r.status,405);assert.equal(r.headers.get('access-control-allow-origin'),null);
  r=await req('/api/contact',{method:'POST',auth:false,raw:'x'.repeat(131073),contentType:'application/json'});assert.equal(r.status,413);
 });
 await t.test('SQL paramétré et balises neutralisées dans le bootstrap HTML',async()=>{
  const attackTeam={...team('Test SQL \' OR 1=1 --','SQL')};await mutate({action:'team',team:attackTeam});assert.ok(cup.teams.some(t=>t.id===attackTeam.id));
  const intro={fr:'<script>alert("test")</script>',en:'<img src=x onerror=alert(1)>',ar:'اختبار'};await mutate({action:'history',intro,history:cup.settings.history});const r=await req('/histoire');assert.ok(!r.text.includes('<script>alert'));assert.ok(!r.text.includes('<img src=x'));
  const data=JSON.parse(r.text.match(/<script id="cup-bootstrap" type="application\/json">(.*?)<\/script>/s)[1]);assert.equal(data.settings.intro.fr,intro.fr);
 });
 let LH=team('Live Home','LHM'),LA=team('Live Away','LAW'),firstRecorded;
 await t.test('buts, cartons et blessures : heure manuelle et horodatage serveur automatique',async()=>{
  await mutate({action:'team',team:LH});await mutate({action:'team',team:LA});
  const before=Date.now()-2000,goalId='goal-'+randomUUID(),yellowId='yellow-'+randomUUID(),injuryId='injury-'+randomUUID();
  const match={...cup.matches.find(m=>m.id==='q2'),home:LH.id,away:LA.id,homeScore:1,awayScore:0,status:'scheduled',validated:false,livePublished:false,events:[
   {id:goalId,playerId:LH.players[1].id,type:'goal',minute:null,occurredLocal:'2026-11-28T12:34:56',recordedAt:'2001-01-01T00:00:00.000Z'},
   {id:yellowId,playerId:LH.players[0].id,type:'yellow',minute:23,occurredAt:'2026-11-28T12:01:02.000Z'},
   {id:injuryId,playerId:LA.players[1].id,type:'injury'}
  ]};await mutate({action:'match',match});
  const saved=cup.matches.find(m=>m.id==='q2');assert.match(saved.events[0].occurredAt,/^2026-11-28T\d\d:34:56\.000Z$/);assert.equal(saved.events[0].minute,null);assert.equal(saved.events[2].minute,null);assert.equal(saved.events[2].type,'injury');
  for(const event of saved.events){assert.ok(Date.parse(event.recordedAt)>=before&&Date.parse(event.recordedAt)<=Date.now()+2000);assert.ok(!Object.hasOwn(event,'occurredLocal'));}
  assert.ok(Date.parse(saved.events[2].occurredAt)>=before);firstRecorded=saved.events[0].recordedAt;
  assert.equal(cup.presentation[saved.events[0].occurredAt].fr.local,'2026-11-28T12:34:56');
  assert.equal(cup.presentation[saved.events[0].occurredAt].fr.preciseTime,'12:34:56');
  const pub=(await req('/api/cup')).json.matches.find(m=>m.id==='q2');assert.deepEqual(pub.events,[]);assert.equal(pub.homeScore,null);await state();assert.equal(cup.matches.find(m=>m.id==='q2').events[0].recordedAt,firstRecorded);
 });
 await t.test('une correction manuelle conserve l’heure de saisie et refuse les dates ou joueurs invalides',async()=>{
  const current=cup.matches.find(m=>m.id==='q2');const events=current.events.map((e,i)=>i===0?{...e,occurredLocal:'2026-11-28T12:35:00',recordedAt:'2040-01-01T00:00:00.000Z',minute:24}:e);await mutate({action:'match',match:{...current,events}});
  const saved=cup.matches.find(m=>m.id==='q2');assert.equal(saved.events[0].recordedAt,firstRecorded);assert.equal(cup.presentation[saved.events[0].occurredAt].fr.local,'2026-11-28T12:35:00');assert.equal(saved.events[0].minute,24);
  for(const [patch,code] of [[{occurredLocal:'2026-02-30T21:00'},'INVALID_EVENT_TIME'],[{type:'other'},'INVALID_FIELDS'],[{playerId:A.players[0].id},'PLAYER_NOT_IN_MATCH']]){
   const r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'match',match:{...saved,events:saved.events.map((e,i)=>i===0?{...e,...patch}:e)}}});assert.equal(r.status,400);assert.equal(r.json.error,code);
  }
  let r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'match',match:{...saved,events:[saved.events[0],saved.events[0]]}}});assert.equal(r.json.error,'INVALID_FIELDS');
  const foreign=cup.matches.find(m=>m.id==='q1').events[0].id;r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'match',match:{...saved,events:[{...saved.events[0],id:foreign}]}}});assert.equal(r.json.error,'INVALID_FIELDS');
 });
 await t.test('publication d’un score provisoire et de ses événements pendant le match',async()=>{
  const match={...cup.matches.find(m=>m.id==='q2'),homeScore:2,awayScore:0};
  let r=await req('/api/admin',{method:'POST',auth:false,data:{revision:cup.revision,action:'live',match}});assert.equal(r.status,401);
  r=await req('/api/admin',{method:'POST',csrf:false,data:{revision:cup.revision,action:'live',match}});assert.equal(r.status,403);
  await mutate({action:'live',match});const saved=cup.matches.find(m=>m.id==='q2');assert.equal(saved.status,'live');assert.equal(saved.livePublished,true);assert.equal(saved.validated,false);assert.equal(saved.winnerId,null);assert.ok(saved.liveUpdatedAt);
  let pub=(await req('/api/cup')).json.matches.find(m=>m.id==='q2');assert.equal(pub.homeScore,2);assert.equal(pub.awayScore,0);assert.equal(pub.events.length,3);assert.ok(pub.events.some(e=>e.type==='injury'));assert.ok(pub.events.every(e=>e.recordedAt===null));assert.equal(pub.events[0].occurredAt,saved.events[0].occurredAt);
  assert.equal(cup.matches.find(m=>m.id==='s1').away,null);r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'winner',id:'q2',winnerId:LH.id}});assert.equal(r.status,400);
  assert.equal((await req('/direct')).status,200);await mutate({action:'live',match:{...saved,homeScore:3}});pub=(await req('/api/cup')).json.matches.find(m=>m.id==='q2');assert.equal(pub.homeScore,3);
 });
 await t.test('arrêt du direct, détails de buts complets et validation finale séparée',async()=>{
  let saved=cup.matches.find(m=>m.id==='q2');await mutate({action:'match',match:{...saved,livePublished:false}});let pub=(await req('/api/cup')).json.matches.find(m=>m.id==='q2');assert.equal(pub.homeScore,null);assert.deepEqual(pub.events,[]);assert.equal(pub.status,'scheduled');
  saved=cup.matches.find(m=>m.id==='q2');await mutate({action:'live',match:{...saved,homeScore:2}});saved=cup.matches.find(m=>m.id==='q2');
  let r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'live',match:{...saved,homeScore:0}}});assert.equal(r.json.error,'LIVE_GOALS_EXCEED_SCORE');
  r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'live',match:{...saved,homePenalties:4,awayPenalties:3}}});assert.equal(r.json.error,'LIVE_PENALTIES_NOT_ALLOWED');
  r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'match',match:{...saved,status:'finished',validated:true}}});assert.equal(r.status,400);
  const second={id:'goal-'+randomUUID(),playerId:LH.players[1].id,type:'goal',minute:null};await mutate({action:'match',match:{...saved,status:'finished',validated:true,events:[...saved.events,second]}});saved=cup.matches.find(m=>m.id==='q2');assert.equal(saved.livePublished,false);assert.equal(saved.validated,true);assert.equal(saved.events.filter(e=>e.type==='goal').length,2);assert.equal(saved.events.filter(e=>e.type==='injury').length,1);assert.equal(saved.winnerId,null);
  pub=(await req('/api/cup')).json.matches.find(m=>m.id==='q2');assert.equal(pub.homeScore,2);assert.equal(pub.events.length,4);assert.equal(cup.matches.find(m=>m.id==='s1').away,null);await mutate({action:'winner',id:'q2',winnerId:LH.id});assert.equal(cup.matches.find(m=>m.id==='s1').away,LH.id);
 });
 await t.test('changement du mot de passe, révocation des anciennes sessions et journal privé',async()=>{
  const oldCookie=cookie,oldToken=token;cookie='';let r=await req('/admin/connexion');let csrf=r.text.match(/name="csrf" value="([a-f0-9]+)"/)[1];r=await req('/admin/connexion',{method:'POST',form:{csrf,email,password}});assert.equal(r.status,303);const secondCookie=cookie;cookie=oldCookie;
  r=await req('/compte');csrf=r.text.match(/name="csrf" value="([a-f0-9]+)"/)[1];const next='Changed-Test-'+randomUUID();r=await req('/compte',{method:'POST',form:{csrf,current_password:password,password:next,confirmation:next}});assert.equal(r.status,200);assert.match(r.text,/autres sessions ont été invalidées/);assert.match(r.text,/auth.password_changed/);password=next;
  assert.equal((await req('/api/admin',{cookieOverride:oldCookie,storeCookie:false})).json.isAdmin,false);assert.equal((await req('/api/admin',{cookieOverride:secondCookie,storeCookie:false})).json.isAdmin,false);
  r=await req('/api/admin',{method:'POST',data:{revision:cup.revision,action:'awards',awards:cup.awards}});assert.equal(r.status,403);assert.equal(token,oldToken);
  r=await req('/administration');token=r.text.match(/name="csrf-token" content="([a-f0-9]+)"/)[1];await state();
 });
 await t.test('expiration de session et limitation des tentatives de connexion',async()=>{
  const directory=process.env.CIEL_TEST_SESSION_DIR;if(!directory)throw Error('CIEL_TEST_SESSION_DIR requis pour ce test local isolé.');
  const sid=cookie.slice(cookie.indexOf('=')+1);assert.match(sid,/^[a-zA-Z0-9,-]+$/);const path=join(directory,'sess_'+sid);let content=readFileSync(path,'utf8');content=content.replace(/last_active\|i:\d+;/,'last_active|i:'+(Math.floor(Date.now()/1000)-1801)+';');writeFileSync(path,content);assert.equal((await req('/api/admin')).json.isAdmin,false);
  let r=await req('/admin/connexion');let csrf=r.text.match(/name="csrf" value="([a-f0-9]+)"/)[1];r=await req('/admin/connexion',{method:'POST',form:{csrf,email,password}});assert.equal(r.status,303);const sid2=cookie.slice(cookie.indexOf('=')+1);const path2=join(directory,'sess_'+sid2);writeFileSync(path2,readFileSync(path2,'utf8').replace(/signed_in\|i:\d+;/,'signed_in|i:'+(Math.floor(Date.now()/1000)-28801)+';'));assert.equal((await req('/api/admin')).json.isAdmin,false);r=await req('/admin/connexion');csrf=r.text.match(/name="csrf" value="([a-f0-9]+)"/)[1];for(let i=0;i<6;i++)r=await req('/admin/connexion',{method:'POST',form:{csrf,email:'absent@example.com',password:'wrong'}});assert.match(r.text,/Trop de tentatives/);
 });
 await t.test('les erreurs de connexion MySQL ne révèlent aucun détail interne',async()=>{
  const path=process.env.CIEL_TEST_CONFIG_PATH,original=readFileSync(path,'utf8');try{
   const altered=original.replace(/"db_password": "[^"]*"/,'"db_password": "unavailable-test-password"');assert.notEqual(altered,original);writeFileSync(path,altered);const r=await req('/api/cup',{auth:false});assert.equal(r.status,503);assert.equal(r.json.error,'STORAGE_ERROR');assert.ok(!/SQLSTATE|PDOException|stack|php on line|mysql:host/i.test(r.text));
  }finally{writeFileSync(path,original);}
 });
});
