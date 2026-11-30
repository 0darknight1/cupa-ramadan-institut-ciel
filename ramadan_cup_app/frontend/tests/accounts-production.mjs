import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
if(process.env.CIEL_ALLOW_DESTRUCTIVE_TESTS!=='1')throw Error('Tests réservés à une base locale jetable.');
const base=process.env.CIEL_TEST_BASE_URL,configPath=process.env.CIEL_TEST_CONFIG_PATH,client=process.env.CIEL_TEST_MYSQL_CLIENT;
if(!base||!configPath||!client||new URL(base).hostname!=='localhost')throw Error('Configuration locale isolée requise.');
const origin=new URL(base).origin,prefix=new URL(base).pathname.replace(/\/$/,''),dbname='rc_hostinger_accounts_feature_test';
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
await test('Comptes visiteurs et lien administrateur séparés',async t=>{
 try{
  sql(`DROP DATABASE IF EXISTS ${dbname}; CREATE DATABASE ${dbname} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT SELECT,INSERT,UPDATE,DELETE ON ${dbname}.* TO '${dbuser}'@'127.0.0.1';`);
  sql(`USE ${dbname};\n`+readFileSync(new URL('../../database/schema.sql',import.meta.url),'utf8'));
  writeFileSync(configPath,"<?php return json_decode(<<<'CONFIG_JSON'\n"+JSON.stringify({app_env:'production',app_url:base,db_host:'127.0.0.1',db_port:Number(port),db_name:dbname,db_user:dbuser,db_password:dbpassword,setup_enabled:true,local_install_enabled:false,setup_key:process.env.CIEL_TEST_SETUP_KEY})+"\nCONFIG_JSON,true);\n");
  await t.test('installation neuve : huit tables, compte admin et accès privé',async()=>{
   let r=await owner.request('/installation');r=await owner.request('/installation',{form:{csrf:token(r),setup_key:process.env.CIEL_TEST_SETUP_KEY,name:'Owner CIEL',email:adminEmail,password:adminPassword,confirmation:adminPassword,mode:'demo'}});location(r,'/administration');
   assert.equal(sql(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='${dbname}'`),'8');
   assert.equal(JSON.parse((await owner.request('/api/admin')).text).isAdmin,true);
   const anonymous=agent();r=await anonymous.request('/administration');location(r,'/admin/connexion');r=await anonymous.request('/compte');location(r,'/admin/connexion');
  });
  await t.test('mise à jour de sept tables en production : import explicite, état et mot de passe conservés',async()=>{
   const before=sql(`SELECT CONCAT(revision,':',SHA2(data,256)) FROM ${dbname}.rc_state; SELECT password_hash FROM ${dbname}.rc_admins;`);
   sql(`DROP TABLE ${dbname}.rc_members;`);
   let r=await owner.request('/deconnexion');r=await owner.request('/deconnexion',{form:{csrf:token(r)}});location(r,'/');
   r=await visitor.request('/creer-compte');assert.equal(r.status,503);assert.match(r.text,/ne sont pas encore activés/);
   assert.equal(sql(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='${dbname}' AND TABLE_NAME='rc_members'`),'0');
   r=await login(owner,'/admin/connexion',adminEmail,'incorrect-password');assert.match(r.text,/mot de passe incorrect/);
   assert.equal(sql(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='${dbname}' AND TABLE_NAME='rc_members'`),'0');
   r=await login(owner,'/admin/connexion',adminEmail,adminPassword);location(r,'/administration');
   assert.equal(sql(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='${dbname}'`),'7');
   r=await owner.request('/compte');assert.match(r.text,/comptes visiteurs ne sont pas encore activés/);
   const migration=readFileSync(new URL('../../database/upgrade-1.3-to-1.4.sql',import.meta.url),'utf8');
   sql(`USE ${dbname};\n`+migration);sql(`USE ${dbname};\n`+migration);
   assert.equal(sql(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='${dbname}'`),'8');
   assert.equal(sql(`SELECT CONCAT(revision,':',SHA2(data,256)) FROM ${dbname}.rc_state; SELECT password_hash FROM ${dbname}.rc_admins;`),before);
   r=await owner.request('/compte');assert.match(r.text,/Votre lien administrateur/);assert.ok(r.text.includes(base+'/admin/connexion'));
  });
  await t.test('inscription : CSRF, origine, mot de passe et rôle imposés côté serveur',async()=>{
   let r=await visitor.request('/creer-compte');const csrf=token(r);
   const form={csrf,name:'Visiteur CIEL',email:memberEmail,password:memberPassword,confirmation:memberPassword};
   r=await visitor.request('/creer-compte',{form:{...form,csrf:'0'.repeat(64)}});assert.equal(r.status,403);
   r=await visitor.request('/creer-compte',{form,originOverride:'https://untrusted.example'});assert.equal(r.status,403);
   r=await visitor.request('/creer-compte',{form:{...form,role:'admin'}});assert.equal(r.status,400);
   r=await visitor.request('/creer-compte',{form:{...form,password:'short',confirmation:'short'}});assert.equal(r.status,400);
   r=await visitor.request('/creer-compte',{form:{...form,confirmation:'does-not-match'}});assert.equal(r.status,400);
   assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_members`),'0');
   const oldCookie=visitor.cookie;r=await visitor.request('/creer-compte',{form:{...form,email:memberEmail.toUpperCase()}});location(r,'/mon-compte?lang=fr');assert.notEqual(visitor.cookie,oldCookie);
   assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_admins`),'1');assert.equal(sql(`SELECT email FROM ${dbname}.rc_members`),memberEmail);
   const hash=sql(`SELECT password_hash FROM ${dbname}.rc_members`);assert.match(hash,/^\$2y\$12\$/);assert.notEqual(hash,memberPassword);
  });
  await t.test('un compte visiteur ne peut ni ouvrir ni modifier l’administration',async()=>{
   let r=await visitor.request('/api/admin');assert.deepEqual(JSON.parse(r.text),{isAdmin:false});
   r=await visitor.request('/api/admin',{data:{action:'awards',revision:1,awards:{}}});assert.equal(r.status,401);
   r=await visitor.request('/administration');location(r,'/admin/connexion');
   r=await visitor.request('/compte');location(r,'/admin/connexion');
   const impostor=agent();r=await login(impostor,'/admin/connexion',memberEmail,memberPassword);assert.match(r.text,/mot de passe incorrect/);
   assert.deepEqual(JSON.parse((await impostor.request('/api/admin')).text),{isAdmin:false});
   r=await visitor.request('/');assert.equal(r.headers['x-ciel-private'],'1');assert.match(r.headers['cache-control'],/no-store/);assert.match(r.text,/<meta name="member-name" content="Visiteur CIEL">/);assert.ok(!r.text.includes(memberPassword));assert.ok(!r.text.includes(memberEmail));
   r=await visitor.request('/mon-compte');assert.equal(r.status,200);assert.match(r.text,/Inscrire mon équipe/);assert.match(r.text,/name="current_password"/);
  });
  await t.test('doublon normalisé refusé et connexions admin/visiteur indépendantes',async()=>{
   const another=agent();let r=await another.request('/creer-compte');r=await another.request('/creer-compte',{form:{csrf:token(r),name:'Autre visiteur',email:memberEmail.toUpperCase(),password:memberPassword,confirmation:memberPassword}});assert.equal(r.status,409);assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_members`),'1');
   r=await login(another,'/connexion',adminEmail,adminPassword);assert.equal(r.status,401);
   r=await login(another,'/connexion',memberEmail,'wrong-password');assert.equal(r.status,401);
   r=await login(another,'/connexion',memberEmail,memberPassword);location(r,'/mon-compte?lang=fr');assert.deepEqual(JSON.parse((await another.request('/api/admin')).text),{isAdmin:false});
  });
  await t.test('formulaires FR/EN/AR et langue conservée après connexion',async()=>{
   for(const [lang,title,dir] of [['fr','Créer un compte','ltr'],['en','Create an account','ltr'],['ar','إنشاء حساب','rtl']]){
    const r=await agent().request('/creer-compte?lang='+lang);assert.equal(r.status,200);assert.ok(r.text.includes(`<html lang="${lang}" dir="${dir}">`));assert.ok(r.text.includes(title));assert.match(r.text,new RegExp(`name="lang" value="${lang}"`));
   }
   const other=agent();let r=await other.request('/connexion?lang=ar');r=await other.request('/connexion?lang=ar',{form:{csrf:token(r),lang:'ar',email:memberEmail,password:memberPassword}});location(r,'/mon-compte?lang=ar');
   r=await other.request('/mon-compte?lang=ar');assert.match(r.text,/<html lang="ar" dir="rtl">/);
  });
  await t.test('mot de passe protégé et révocation des autres sessions',async()=>{
   const second=agent();let r=await login(second,'/connexion',memberEmail,memberPassword);location(r,'/mon-compte?lang=fr');
   r=await visitor.request('/mon-compte');const csrf=token(r);const next='Updated-'+randomUUID();
   const form={csrf,current_password:memberPassword,password:next,confirmation:next};
   r=await visitor.request('/mon-compte',{form:{...form,current_password:'wrong'}});assert.equal(r.status,400);
   r=await visitor.request('/mon-compte',{form:{...form,csrf:'0'.repeat(64)}});assert.equal(r.status,403);
   const oldCookie=visitor.cookie;r=await visitor.request('/mon-compte',{form});location(r,'/mon-compte?lang=fr&updated=1');assert.notEqual(visitor.cookie,oldCookie);
   r=await second.request('/mon-compte');location(r,'/connexion?lang=fr');
   r=await login(agent(),'/connexion',memberEmail,memberPassword);assert.equal(r.status,401);
   r=await login(second,'/connexion',memberEmail,next);location(r,'/mon-compte?lang=fr');
   const directory=process.env.CIEL_TEST_SESSION_DIR;assert.ok(directory);const sid=second.cookie.split('=')[1];const file=join(directory,'sess_'+sid);writeFileSync(file,readFileSync(file,'utf8').replace(/member_last_active\|i:\d+;/,'member_last_active|i:'+(Math.floor(Date.now()/1000)-1801)+';'));
   r=await second.request('/mon-compte');location(r,'/connexion?lang=fr');
   r=await visitor.request('/deconnexion');r=await visitor.request('/deconnexion',{form:{csrf:token(r)}});location(r,'/');r=await visitor.request('/mon-compte');location(r,'/connexion?lang=fr');
   assert.equal(JSON.parse((await owner.request('/api/admin')).text).isAdmin,true);
  });
  await t.test('limitation des tentatives et aucune création de compte par GET',async()=>{
   const a=agent();let r=await a.request('/connexion');const csrf=token(r);
   for(let i=0;i<6;i++)r=await a.request('/connexion',{form:{csrf,email:'nobody@example.com',password:'wrong-password'}});
   assert.equal(r.status,429);const before=sql(`SELECT COUNT(*) FROM ${dbname}.rc_members`);r=await a.request('/creer-compte?email=get@example.com&password=test');assert.equal(r.status,200);assert.equal(sql(`SELECT COUNT(*) FROM ${dbname}.rc_members`),before);
   r=await a.request('/app/accounts.php');assert.equal(r.status,403);r=await a.request('/database/upgrade-1.3-to-1.4.sql');assert.equal(r.status,403);
  });
 }finally{writeFileSync(configPath,backup);sql(`DROP DATABASE IF EXISTS ${dbname};`);}
});
