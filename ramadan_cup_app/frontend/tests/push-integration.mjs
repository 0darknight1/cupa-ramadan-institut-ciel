import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import {randomUUID,randomBytes,generateKeyPairSync} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
if(process.env.CIEL_ALLOW_DESTRUCTIVE_TESTS!=='1')throw Error('Tests réservés à une base locale jetable.');
const base=process.env.CIEL_TEST_BASE_URL,configPath=process.env.CIEL_TEST_CONFIG_PATH,client=process.env.CIEL_TEST_MYSQL_CLIENT;
if(!base||!configPath||!client||new URL(base).hostname!=='localhost')throw Error('Configuration locale isolée requise.');
const origin=new URL(base).origin,prefix=new URL(base).pathname.replace(/\/$/,''),dbname='rc_push_feature_test';
const port=String(process.env.CIEL_TEST_MYSQL_PORT||33079),backup=readFileSync(configPath);
const dbuser=process.env.CIEL_TEST_DB_USER,dbpassword=process.env.CIEL_TEST_DB_PASSWORD;
assert.ok(dbuser&&dbpassword,'Compte MySQL de test requis');
const adminEmail='owner@example.com',adminPassword='Admin-'+randomUUID();
const memberEmail='visitor@example.com',memberPassword='Visitor-'+randomUUID();
function sql(statement){return execFileSync(client,['--no-defaults','--protocol=TCP','-h','127.0.0.1','-P',port,'-u','root','-N','-e',statement],{encoding:'utf8'}).trim();}
function agent(){let cookie='';return {
 get cookie(){return cookie;},
 async request(path,{form,data,originOverride=origin,headers:extra={}}={}){
  const headers={...extra};if(cookie)headers.Cookie=cookie;
  const body=form?new URLSearchParams(form).toString():data?JSON.stringify(data):undefined;
  if(body!==undefined){headers.Origin=originOverride;headers['Content-Type']=form?'application/x-www-form-urlencoded':'application/json';headers['Content-Length']=Buffer.byteLength(body);}
  const r=await new Promise((resolve,reject)=>{const q=https.request(base+path,{method:body===undefined?'GET':'POST',headers,ca:readFileSync(process.env.CIEL_TEST_CA)},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,text:Buffer.concat(chunks).toString()}));});q.on('error',reject);if(body!==undefined)q.write(body);q.end();});
  for(const c of r.headers['set-cookie']??[])if(/^__Host-CIEL_/.test(c)){assert.match(c,/Secure/i);assert.match(c,/HttpOnly/i);cookie=c.split(';')[0];}
  return r;
 }
};}
const owner=agent(),visitor=agent();
function token(r){const m=r.text.match(/name="csrf" value="([a-f0-9]{64})"/);assert.ok(m,'CSRF form field');return m[1];}
function location(r,path){assert.equal(r.status,303,r.text);assert.equal(r.headers.location,prefix+path);}
async function login(a,path,email,password){const r=await a.request(path);return a.request(path,{form:{csrf:token(r),email,password}});}
let cup,adminCsrf,visitorCsrf;
async function mutate(data){const r=await owner.request('/api/admin',{data:{...data,revision:cup.revision},headers:{'X-CSRF-Token':adminCsrf}});assert.equal(r.status,200,r.text);const body=JSON.parse(r.text);cup=body.cup;assert.equal(body.pushWarning,false);return body;}
const parsed=r=>JSON.parse(r.text);
function keyPair(){const {publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});const jwk=publicKey.export({format:'jwk'});return Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]).toString('base64url');}
const devices=['fr','en','ar'].map(lang=>({endpoint:'https://fcm.googleapis.com/fcm/send/ciel-test-'+randomUUID(),keys:{p256dh:keyPair(),auth:randomBytes(16).toString('base64url')},token:randomBytes(32).toString('base64url'),lang}));
const countEvents=()=>Number(sql(`SELECT COUNT(*) FROM ${dbname}.rc_push_events`));
await test('Notifications des scores : publication, droits et file Web Push',async t=>{
 try{
  sql(`DROP DATABASE IF EXISTS ${dbname}; CREATE DATABASE ${dbname} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT SELECT,INSERT,UPDATE,DELETE ON ${dbname}.* TO '${dbuser}'@'127.0.0.1';`);
  sql(`USE ${dbname};\n`+readFileSync(new URL('../../database/schema.sql',import.meta.url),'utf8'));
  writeFileSync(configPath,"<?php return json_decode(<<<'CONFIG_JSON'\n"+JSON.stringify({app_env:'production',app_url:base,db_host:'127.0.0.1',db_port:Number(port),db_name:dbname,db_user:dbuser,db_password:dbpassword,setup_enabled:true,local_install_enabled:false,setup_key:process.env.CIEL_TEST_SETUP_KEY})+"\nCONFIG_JSON,true);\n");
  await t.test('activation réservée à l’admin, migration explicite sans droits CREATE',async()=>{
   let r=await owner.request('/installation');r=await owner.request('/installation',{form:{csrf:token(r),setup_key:process.env.CIEL_TEST_SETUP_KEY,name:'Owner CIEL',email:adminEmail,password:adminPassword,confirmation:adminPassword,mode:'empty'}});location(r,'/administration');
   r=await owner.request('/administration');adminCsrf=r.text.match(/name="csrf-token" content="([a-f0-9]+)"/)[1];cup=parsed(await owner.request('/api/admin')).cup;
   r=await visitor.request('/api/push/status');assert.equal(r.status,200);visitorCsrf=parsed(r).csrf;assert.equal(parsed(r).enabled,false);assert.equal(r.headers['x-ciel-private'],'1');assert.match(r.headers['cache-control'],/no-store/);
   assert.equal((await visitor.request('/api/push/admin')).status,401);
   r=await owner.request('/api/push/admin',{data:{action:'enable'}});assert.equal(r.status,403);
   r=await owner.request('/api/push/admin',{data:{action:'enable'},headers:{'X-CSRF-Token':adminCsrf},originOverride:'https://bad.example'});assert.equal(r.status,403);
   r=await owner.request('/api/push/admin',{data:{action:'enable'},headers:{'X-CSRF-Token':adminCsrf}});assert.equal(r.status,503);assert.equal(parsed(r).error,'PUSH_MIGRATION_REQUIRED');
   const migration=readFileSync(new URL('../../database/upgrade-1.4-to-1.5.sql',import.meta.url),'utf8');sql(`USE ${dbname};\n`+migration);sql(`USE ${dbname};\n`+migration);
   assert.equal(sql(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='${dbname}'`),'12');
   r=await owner.request('/api/push/admin',{data:{action:'enable'},headers:{'X-CSRF-Token':adminCsrf}});assert.equal(r.status,200,r.text);assert.equal(parsed(r).enabled,true);assert.equal(parsed(r).runtimeIssues.length,0);assert.equal(Buffer.from(parsed(r).publicKey,'base64url').length,65);
   const privateKey=sql(`SELECT private_key FROM ${dbname}.rc_push_settings WHERE id=1`);assert.ok(!r.text.includes(privateKey));
   r=await visitor.request('/api/push/status');assert.equal(parsed(r).enabled,true);assert.equal(parsed(r).subscribers,undefined);assert.ok(!r.text.includes(privateKey));
  });
  await t.test('abonnements protégés par CSRF, origine et destinations de confiance',async()=>{
   const d=devices[0],body={subscription:{endpoint:d.endpoint,keys:d.keys},token:d.token,lang:d.lang};
   let r=await visitor.request('/api/push/subscribe',{data:body});assert.equal(r.status,403);
   r=await visitor.request('/api/push/subscribe',{data:body,headers:{'X-CSRF-Token':visitorCsrf},originOverride:'https://bad.example'});assert.equal(r.status,403);
   for(const endpoint of ['https://localhost/private','http://fcm.googleapis.com/path','https://fcm.googleapis.com.evil.example/path','https://fcm.googleapis.com@127.0.0.1/path','https://fcm.googleapis.com:8080/path','https://web.push.apple.com/path#fragment']){
    r=await visitor.request('/api/push/subscribe',{data:{...body,subscription:{...body.subscription,endpoint}},headers:{'X-CSRF-Token':visitorCsrf}});assert.equal(r.status,400,endpoint+' '+r.text);
   }
   r=await visitor.request('/api/push/subscribe',{data:{...body,subscription:{...body.subscription,keys:{...d.keys,p256dh:randomBytes(65).toString('base64url')}}},headers:{'X-CSRF-Token':visitorCsrf}});assert.equal(r.status,400);
   r=await visitor.request('/api/push/subscribe',{data:{...body,role:'admin'},headers:{'X-CSRF-Token':visitorCsrf}});assert.equal(r.status,400);
   assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_push_subscriptions`),'0');
   for(const d of devices){r=await visitor.request('/api/push/subscribe',{data:{subscription:{endpoint:d.endpoint,keys:d.keys},token:d.token,lang:d.lang},headers:{'X-CSRF-Token':visitorCsrf}});assert.equal(r.status,200,r.text);}
   assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_push_subscriptions`),'3');
   r=await visitor.request('/api/push/subscribe');assert.equal(r.status,405);
  });
  await t.test('un appareil ne peut ni reprendre ni supprimer l’abonnement d’un autre',async()=>{
   const d=devices[0],bad=randomBytes(32).toString('base64url');
   let r=await visitor.request('/api/push/subscribe',{data:{subscription:{endpoint:d.endpoint,keys:d.keys},token:bad,lang:'ar'},headers:{'X-CSRF-Token':visitorCsrf}});assert.equal(r.status,403);
   r=await visitor.request('/api/push/unsubscribe',{data:{endpoint:d.endpoint,token:bad},headers:{'X-CSRF-Token':visitorCsrf}});assert.equal(r.status,403);
   r=await visitor.request('/api/push/test',{data:{endpoint:d.endpoint,token:bad},headers:{'X-CSRF-Token':visitorCsrf}});assert.equal(r.status,403);
   assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_push_subscriptions`),'3');
   assert.deepEqual(parsed(await visitor.request('/api/admin')),{isAdmin:false});
  });
  let A,B;
  await t.test('les brouillons et les sauvegardes ordinaires n’envoient rien',async()=>{
   function player(first,last,n){return {id:randomUUID(),firstName:first,lastName:last,number:n,role:n===1?'goalkeeper':'player'};}
   A={id:randomUUID(),name:'Équipe Alpha',short:'ALP',color:'#34469c',players:[player('Alpha','Gardien',1),player('Alpha','Joueur',2)]};B={id:randomUUID(),name:'Équipe Bravo',short:'BRA',color:'#34469c',players:[player('Bravo','Gardien',1),player('Bravo','Joueur',2)]};
   await mutate({action:'team',team:A});await mutate({action:'team',team:B});
   const m={...cup.matches.find(m=>m.id==='q1'),home:A.id,away:B.id,homeScore:3,awayScore:0,status:'scheduled',livePublished:false,validated:false,events:[]};await mutate({action:'match',match:m});assert.equal(countEvents(),0);
   await mutate({action:'awards',awards:cup.awards});assert.equal(countEvents(),0);
  });
  await t.test('chaque nouveau but publié produit une alerte avec son joueur et sa minute',async()=>{
   let m={...cup.matches.find(m=>m.id==='q1'),status:'live',livePublished:true,homeScore:0,awayScore:0,events:[]};await mutate({action:'live',match:m});assert.equal(countEvents(),1);assert.equal(sql(`SELECT kind FROM ${dbname}.rc_push_events`),'live');assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_push_queue`),'3');
   await mutate({action:'live',match:{...cup.matches.find(m=>m.id==='q1')}});assert.equal(countEvents(),1);
   const goal=n=>({playerId:A.players[1].id,type:'goal',minute:n,occurredAt:new Date().toISOString()});
   m={...cup.matches.find(m=>m.id==='q1'),homeScore:1,events:[goal(12)]};await mutate({action:'live',match:m});assert.equal(countEvents(),2);const event=JSON.parse(sql(`SELECT data FROM ${dbname}.rc_push_events ORDER BY revision DESC LIMIT 1`));assert.equal(event.kind,'goal');assert.equal(event.minute,12);assert.equal(event.player,'Alpha Joueur');assert.equal(event.number,2);
   m={...cup.matches.find(m=>m.id==='q1'),homeScore:3,events:[...cup.matches.find(m=>m.id==='q1').events,goal(17),goal(23)]};await mutate({action:'live',match:m});assert.equal(countEvents(),4);assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_push_events WHERE revision=${cup.revision} AND kind='goal'`),'2');
   m={...cup.matches.find(m=>m.id==='q1'),homeScore:2,events:cup.matches.find(m=>m.id==='q1').events.slice(0,2)};await mutate({action:'live',match:m});assert.equal(countEvents(),6);assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_push_events WHERE revision=${cup.revision} AND kind='incident_cancel'`),'1');
   const data=sql(`SELECT data FROM ${dbname}.rc_push_events`);assert.ok(!data.includes('recordedAt'));assert.ok(!data.includes('password'));assert.ok(!data.includes('events'));
  });
  await t.test('cartons et blessures alertent sans changer le score ; corrections et annulations restent distinctes',async()=>{
   const incident=(type,minute)=>({playerId:B.players[1].id,type,minute,occurredAt:new Date().toISOString()});
   let m={...cup.matches.find(m=>m.id==='q1'),events:[...cup.matches.find(m=>m.id==='q1').events,incident('yellow',25),incident('red',30),incident('injury',32)]};await mutate({action:'live',match:m});assert.equal(countEvents(),9);assert.equal(sql(`SELECT GROUP_CONCAT(kind ORDER BY kind) FROM ${dbname}.rc_push_events WHERE revision=${cup.revision}`),'injury,red,yellow');
   await mutate({action:'live',match:{...cup.matches.find(m=>m.id==='q1')}});assert.equal(countEvents(),9);
   m={...cup.matches.find(m=>m.id==='q1'),events:cup.matches.find(m=>m.id==='q1').events.map(e=>e.type==='yellow'?{...e,minute:26}:e)};await mutate({action:'live',match:m});assert.equal(countEvents(),10);assert.equal(JSON.parse(sql(`SELECT data FROM ${dbname}.rc_push_events ORDER BY revision DESC LIMIT 1`)).incidentType,'yellow');
   m={...cup.matches.find(m=>m.id==='q1'),events:cup.matches.find(m=>m.id==='q1').events.filter(e=>e.type!=='injury')};await mutate({action:'live',match:m});assert.equal(countEvents(),11);assert.equal(sql(`SELECT kind FROM ${dbname}.rc_push_events ORDER BY revision DESC LIMIT 1`),'incident_cancel');
  });
  await t.test('fin de match séparée du vainqueur et absence de doublons',async()=>{
   const m={...cup.matches.find(m=>m.id==='q1'),status:'finished',livePublished:false,validated:true};await mutate({action:'match',match:m});assert.equal(countEvents(),12);assert.equal(sql(`SELECT kind FROM ${dbname}.rc_push_events ORDER BY revision DESC LIMIT 1`),'finished');assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_push_queue`),'36');
   await mutate({action:'match',match:{...cup.matches.find(m=>m.id==='q1')}});assert.equal(countEvents(),12);
   await mutate({action:'winner',id:'q1',winnerId:A.id});assert.equal(countEvents(),12);
   let r=await owner.request('/api/admin',{data:{action:'awards',revision:cup.revision-1,awards:cup.awards},headers:{'X-CSRF-Token':adminCsrf}});assert.equal(r.status,409);assert.equal(countEvents(),12);
  });
  await t.test('un report et un changement de terrain sont annoncés sans publier un score brouillon',async()=>{
   const C={...A,id:randomUUID(),name:'Équipe Charlie',short:'CHA',players:A.players.map(p=>({...p,id:randomUUID()}))},D={...B,id:randomUUID(),name:'Équipe Delta',short:'DEL',players:B.players.map(p=>({...p,id:randomUUID()}))};await mutate({action:'team',team:C});await mutate({action:'team',team:D});
   let match={...cup.matches.find(m=>m.id==='q2'),home:C.id,away:D.id};await mutate({action:'match',match});assert.equal(countEvents(),12);
   match={...cup.matches.find(m=>m.id==='q2'),status:'postponed',homeScore:8,awayScore:5};await mutate({action:'match',match});assert.equal(countEvents(),13);const postponed=JSON.parse(sql(`SELECT data FROM ${dbname}.rc_push_events ORDER BY revision DESC LIMIT 1`));assert.equal(postponed.kind,'postponed');assert.equal(postponed.homeScore,null);
   match={...cup.matches.find(m=>m.id==='q2'),status:'scheduled',venue:'Terrain CIEL 2'};await mutate({action:'match',match});assert.equal(countEvents(),14);assert.equal(sql(`SELECT kind FROM ${dbname}.rc_push_events ORDER BY revision DESC LIMIT 1`),'schedule');
  });
  await t.test('chiffrement Web Push, réponses réseau et reprise de la file testés sans envoi externe',async()=>{
   const out=execFileSync(process.env.CIEL_TEST_PHP,['-c',process.env.CIEL_TEST_PHP_INI,new URL('./push-worker.php',import.meta.url).pathname],{encoding:'utf8',env:process.env});assert.match(out,/push worker assertions passed/);console.log(out.trim());
   assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_push_queue WHERE status=0`),'0');
  });
  await t.test('test personnel, suspension, réactivation sans rotation et désabonnement',async()=>{
   const d=devices[0];let r=await visitor.request('/api/push/test',{data:{endpoint:d.endpoint,token:d.token},headers:{'X-CSRF-Token':visitorCsrf}});assert.equal(r.status,200);assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_push_queue WHERE status=0`),'1');
   const fingerprint=sql(`SELECT SHA2(CONCAT(public_key,private_key),256) FROM ${dbname}.rc_push_settings WHERE id=1`);
   r=await owner.request('/api/push/admin',{data:{action:'disable'},headers:{'X-CSRF-Token':adminCsrf}});assert.equal(r.status,200);assert.equal(parsed(r).enabled,false);assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_push_queue WHERE status=0`),'0');
   r=await visitor.request('/api/push/subscribe',{data:{subscription:{endpoint:d.endpoint,keys:d.keys},token:d.token,lang:'fr'},headers:{'X-CSRF-Token':visitorCsrf}});assert.equal(r.status,503);
   r=await owner.request('/api/push/admin',{data:{action:'enable'},headers:{'X-CSRF-Token':adminCsrf}});assert.equal(r.status,200);assert.equal(parsed(r).enabled,true);assert.equal(sql(`SELECT SHA2(CONCAT(public_key,private_key),256) FROM ${dbname}.rc_push_settings WHERE id=1`),fingerprint);
   for(let i=0;i<2;i++){r=await visitor.request('/api/push/unsubscribe',{data:{endpoint:d.endpoint,token:d.token},headers:{'X-CSRF-Token':visitorCsrf}});assert.equal(r.status,200);}
   assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_push_subscriptions`),'2');
   assert.equal((await visitor.request('/notifications')).status,200);assert.equal((await visitor.request('/ramadan_cup_app/bin/send-push.php')).status,403);
  });
  await t.test('une panne de la file ne fait pas perdre le score publié',async()=>{
   const before=countEvents(),revision=cup.revision;
   sql(`CREATE TRIGGER ${dbname}.ciel_test_queue_failure BEFORE INSERT ON ${dbname}.rc_push_events FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='simulated queue failure';`);
   try{
    const match={...cup.matches.find(m=>m.id==='q1'),homeScore:3,events:[...cup.matches.find(m=>m.id==='q1').events,{playerId:A.players[1].id,type:'goal',minute:29,occurredAt:new Date().toISOString()}]};
    const r=await owner.request('/api/admin',{data:{action:'match',match,revision},headers:{'X-CSRF-Token':adminCsrf}});assert.equal(r.status,200,r.text);assert.equal(parsed(r).pushWarning,true);cup=parsed(r).cup;assert.equal(cup.revision,revision+1);assert.equal(cup.matches.find(m=>m.id==='q1').homeScore,3);assert.equal(countEvents(),before);assert.equal(parsed(await visitor.request('/api/cup')).matches.find(m=>m.id==='q1').homeScore,3);
   }finally{sql(`DROP TRIGGER ${dbname}.ciel_test_queue_failure;`);}
  });
 }finally{writeFileSync(configPath,backup);sql(`DROP DATABASE IF EXISTS ${dbname};`);}
});
