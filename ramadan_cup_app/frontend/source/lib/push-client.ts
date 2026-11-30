import {siteUrl,appBase} from '../urls';
export type PushStatus={enabled:boolean;publicKey:string;csrf:string;installed?:boolean;runtimeIssues?:string[];subscribers?:number;pending?:number;sent?:number;failed?:number;workerPath?:string};
export type DeviceSubscription={endpoint:string;token:string};
export function pushStorageKey(){return 'ciel-push-device:'+appBase();}
export function readPushDevice():DeviceSubscription|null{try{const value=JSON.parse(localStorage.getItem(pushStorageKey())??'null');return value&&typeof value.endpoint==='string'&&typeof value.token==='string'?value:null;}catch{return null;}}
export function savePushDevice(value:DeviceSubscription|null){if(value)localStorage.setItem(pushStorageKey(),JSON.stringify(value));else localStorage.removeItem(pushStorageKey());}
export function pushToken(){return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');}
export function applicationServerKey(value:string):ArrayBuffer{const base64=value.replaceAll('-','+').replaceAll('_','/');return Uint8Array.from(atob(base64+'='.repeat((4-base64.length%4)%4)),c=>c.charCodeAt(0)).buffer;}
export async function pushRequest<T=PushStatus>(path:string,csrf?:string,data?:unknown):Promise<T>{
 if(!/^\/api\/push\/(?:status|admin|subscribe|unsubscribe|test)$/.test(path))throw Error('ORIGIN_REJECTED');
 const url=new URL(siteUrl(path),window.location.origin);if(url.origin!==window.location.origin)throw Error('ORIGIN_REJECTED');
 const headers=new Headers();if(data!==undefined){headers.set('Content-Type','application/json');if(!csrf)throw Error('CSRF_REJECTED');headers.set('X-CSRF-Token',csrf);}
 const response=await fetch(url,{method:data===undefined?'GET':'POST',headers,body:data===undefined?undefined:JSON.stringify(data),credentials:'same-origin',cache:'no-store',redirect:'error'});
 const body=await response.json();if(!response.ok)throw Error(body.error??'PUSH_ERROR');return body as T;
}
export function standalone(){return window.matchMedia('(display-mode: standalone)').matches||(navigator as Navigator&{standalone?:boolean}).standalone===true;}
export function appleMobile(){return /iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;}
export function pushBrowserSupport(){return window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;}
