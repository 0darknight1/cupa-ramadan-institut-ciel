import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {act} from 'react';
import NotificationsPage from '../source/app/notifications-page';
import {CupContext} from '../source/components/cup-ui';
import {seedCup} from '../source/lib/seed';
import {text} from '../source/lib/i18n';
import {readPushDevice} from '../source/lib/push-client';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
async function setup({permission='default',ios=false,denies=false,wrongToken=false}:any={}){
 const dom=new JSDOM('<!doctype html><html><head><meta name="app-base" content=""></head><body><div id="root"></div></body></html>',{url:'https://cup.example.com/notifications'});
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage});Object.defineProperty(globalThis,'navigator',{configurable:true,value:dom.window.navigator});Object.defineProperty(dom.window,'isSecureContext',{value:true});dom.window.matchMedia=(()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}})) as any;
 if(ios)Object.defineProperty(dom.window.navigator,'userAgent',{value:'iPhone Safari',configurable:true});
 let permissionCalls=0,subscribeCalls=0,unsubscribeCalls=0,sub:any=null;const requests:any[]=[];let rejectOwned=wrongToken;
 const notifications={permission,requestPermission:async()=>{permissionCalls++;notifications.permission=denies?'denied':'granted';return notifications.permission;}};
 Object.defineProperty(dom.window,'Notification',{value:notifications});Object.assign(globalThis,{Notification:notifications});Object.defineProperty(dom.window,'PushManager',{value:class {}});
 const publicKey=Buffer.concat([Buffer.from([4]),Buffer.alloc(64,1)]).toString('base64url');
 const registration={pushManager:{getSubscription:async()=>sub,subscribe:async(options:any)=>{subscribeCalls++;assert.equal(notifications.permission,'granted');assert.equal(options.userVisibleOnly,true);assert.equal(new Uint8Array(options.applicationServerKey).length,65);sub={endpoint:'https://fcm.googleapis.com/fcm/send/test-'+subscribeCalls,options,toJSON:()=>({keys:{p256dh:publicKey,auth:Buffer.alloc(16,1).toString('base64url')}}),unsubscribe:async()=>{unsubscribeCalls++;sub=null;return true;}};return sub;}}};
 Object.defineProperty(dom.window.navigator,'serviceWorker',{value:{register:async()=>registration,ready:Promise.resolve(registration)},configurable:true});
 globalThis.fetch=async(url:any,options:any={})=>{const body=options.body?JSON.parse(options.body):null;requests.push({url:String(url),options,body});if(String(url).endsWith('/status'))return new Response(JSON.stringify({enabled:true,publicKey,csrf:'c'.repeat(64)}),{status:200});assert.equal(new Headers(options.headers).get('X-CSRF-Token'),'c'.repeat(64));assert.equal(options.credentials,'same-origin');if(rejectOwned&&(String(url).endsWith('/subscribe')||String(url).endsWith('/unsubscribe')))return new Response(JSON.stringify({error:'PUSH_SUBSCRIPTION_NOT_OWNED'}),{status:403});return new Response('{"ok":true}',{status:200});};
 const {createRoot}=await import('react-dom/client');const node=document.getElementById('root')!;const root=createRoot(node);
 await act(async()=>{root.render(<CupContext.Provider value={{cup:seedCup,lang:'fr',t:text.fr,ready:true,update(){},notify(){},openMatch(){}}}><NotificationsPage/></CupContext.Provider>);});
 const button=(label:string)=>Array.from(node.querySelectorAll('button')).find(b=>b.textContent?.includes(label)) as HTMLButtonElement;
 async function click(label:string){const b=button(label);assert.ok(b,label);assert.equal(b.disabled,false,label);await act(async()=>{b.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));});}
 return {node,requests,button,click,counts:()=>({permissionCalls,subscribeCalls,unsubscribeCalls}),acceptOwnership(){rejectOwned=false;},async close(){await act(async()=>root.unmount());dom.window.close();}};
}
test('aucune permission n’est demandée avant le clic ; activation et désabonnement fonctionnent',async()=>{
 const app=await setup();try{assert.equal(app.counts().permissionCalls,0);assert.equal(app.counts().subscribeCalls,0);assert.equal(app.button('Activer').disabled,false);await app.click('Activer');assert.equal(app.counts().permissionCalls,1);assert.equal(app.counts().subscribeCalls,1);assert.ok(readPushDevice()?.token);assert.match(app.node.textContent!,/notifications sont activées/);await app.click('Envoyer une notification de test');assert.ok(app.requests.some(r=>r.url.endsWith('/test')));await app.click('Désactiver');assert.equal(app.counts().unsubscribeCalls,1);assert.equal(readPushDevice(),null);assert.match(app.node.textContent!,/notifications sont désactivées/);}finally{await app.close();}
});
test('un refus de permission ne crée pas d’abonnement',async()=>{
 const app=await setup({denies:true});try{await app.click('Activer');assert.equal(app.counts().subscribeCalls,0);assert.equal(readPushDevice(),null);assert.match(app.node.textContent!,/notifications sont bloquées/);}finally{await app.close();}
});
test('un navigateur déjà bloqué ou un iPhone non installé ne redemande pas la permission',async()=>{
 for(const options of [{permission:'denied'},{ios:true}]){const app=await setup(options);try{assert.equal(app.button('Activer').disabled,true);assert.equal(app.counts().permissionCalls,0);if(options.ios)assert.match(app.node.textContent!,/écran d’accueil/);}finally{await app.close();}}
});
test('un abonnement dont la preuve locale a été perdue peut être réinitialisé sans supprimer celui d’un autre',async()=>{
 const app=await setup({wrongToken:true});try{await app.click('Activer');assert.match(app.node.textContent!,/ne correspond plus/);await app.click('Désactiver');assert.equal(app.counts().unsubscribeCalls,1);assert.equal(readPushDevice(),null);app.acceptOwnership();await app.click('Activer');assert.equal(app.counts().subscribeCalls,2);assert.match(app.node.textContent!,/notifications sont activées/);}finally{await app.close();}
});
