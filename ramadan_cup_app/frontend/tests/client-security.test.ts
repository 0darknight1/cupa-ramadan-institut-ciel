import test from 'node:test';
import assert from 'node:assert/strict';
import {siteUrl} from '../source/urls';
import {apiFetch} from '../source/api';
let base='/ramadan_cup',token='a'.repeat(64),calls:{url:string;options:RequestInit}[]=[];
(globalThis as any).document={querySelector:(selector:string)=>({content:selector.includes('app-base')?base:token})};
(globalThis as any).window={location:{origin:'http://localhost'}};
globalThis.fetch=async (url:any,options:RequestInit={})=>{calls.push({url:String(url),options});return new Response('{}',{status:200});};
test('les liens restent dans le sous-dossier local sans double préfixe',()=>{
 assert.equal(siteUrl('/tournoi'),'/ramadan_cup/tournoi');assert.equal(siteUrl('/ramadan_cup/tournoi'),'/ramadan_cup/tournoi');assert.equal(siteUrl('#competition'),'#competition');assert.equal(siteUrl('https://institut-ciel.ma/'),'https://institut-ciel.ma/');base='';assert.equal(siteUrl('/tournoi'),'/tournoi');base='/ramadan_cup';
});
test('le CSRF est attaché uniquement à une mutation de l’API administrateur',async()=>{
 calls=[];await apiFetch('/api/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});let c=calls[0];assert.equal(c.url,'http://localhost/ramadan_cup/api/admin');assert.equal(new Headers(c.options.headers).get('X-CSRF-Token'),token);assert.equal(c.options.redirect,'error');assert.equal(c.options.credentials,'same-origin');
 await apiFetch('/api/admin');await apiFetch('/api/contact',{method:'POST'});assert.equal(new Headers(calls[1].options.headers).get('X-CSRF-Token'),null);assert.equal(new Headers(calls[2].options.headers).get('X-CSRF-Token'),null);
});
test('aucun jeton ni appel n’est transmis à une origine différente',()=>{
 calls=[];assert.throws(()=>apiFetch('https://untrusted.example/api/admin' as any,{method:'POST'}),/ORIGIN_REJECTED/);assert.equal(calls.length,0);base='https://untrusted.example';assert.throws(()=>apiFetch('/api/admin',{method:'POST'}),/ORIGIN_REJECTED/);assert.equal(calls.length,0);base='/ramadan_cup';
});
test('une mutation sans session et jeton locaux est bloquée avant son envoi',()=>{
 calls=[];token='';assert.throws(()=>apiFetch('/api/admin',{method:'POST'}),/UNAUTHORIZED/);assert.equal(calls.length,0);token='a'.repeat(64);
});
