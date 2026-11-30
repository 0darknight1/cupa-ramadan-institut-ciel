'use client';
import {useEffect,useRef,useState} from 'react';
import {Bell,BellOff,CheckCircle2,Send} from 'lucide-react';
import {useCup,Notice} from '@/components/cup-ui';
import {siteUrl} from '@/urls';
import {pushText,pushError} from '@/lib/push-text';
import {applicationServerKey,appleMobile,pushBrowserSupport,pushRequest,pushToken,readPushDevice,savePushDevice,standalone,type PushStatus} from '@/lib/push-client';
export default function NotificationsPage(){
 const {lang}=useCup();const t=pushText[lang];const [status,setStatus]=useState<PushStatus|null>(null);const [busy,setBusy]=useState(true);const [active,setActive]=useState(false);const [blocked,setBlocked]=useState(false);const [supported,setSupported]=useState(true);const [needsInstall,setNeedsInstall]=useState(false);const [error,setError]=useState('');const [message,setMessage]=useState('');const registration=useRef<ServiceWorkerRegistration|null>(null);
 useEffect(()=>{let stopped=false;setBusy(true);setError('');(async()=>{
  const support=pushBrowserSupport();const apple=appleMobile()&&!standalone();setSupported(support);setNeedsInstall(apple);setBlocked(support&&Notification.permission==='denied');
  const state=await pushRequest('/api/push/status');if(stopped)return;setStatus(state);
  if(support&&!apple){const reg=await navigator.serviceWorker.register(siteUrl('/sw.js'),{updateViaCache:'none'});await navigator.serviceWorker.ready;if(stopped)return;registration.current=reg;const sub=await reg.pushManager.getSubscription();const saved=readPushDevice();
   if(sub&&saved&&sub.endpoint===saved.endpoint&&Notification.permission==='granted'&&state.enabled){await pushRequest('/api/push/subscribe',state.csrf,{subscription:{endpoint:sub.endpoint,keys:sub.toJSON().keys},token:saved.token,lang});if(!stopped)setActive(true);}else if(!stopped)setActive(false);
  }
 })().catch(e=>{if(!stopped)setError(pushError(e instanceof Error?e.message:'',lang));}).finally(()=>{if(!stopped)setBusy(false);});return()=>{stopped=true;};},[lang]);
 async function enable(){if(!status||!registration.current)return;setBusy(true);setError('');setMessage('');try{
  // L’autorisation est demandée directement dans le clic, avant tout appel réseau.
  const permission=await Notification.requestPermission();if(permission!=='granted'){setBlocked(permission==='denied');setMessage(t.denied);return;}
  let sub=await registration.current.pushManager.getSubscription();
  if(sub?.options.applicationServerKey){const current=new Uint8Array(sub.options.applicationServerKey),expected=new Uint8Array(applicationServerKey(status.publicKey));if(current.length!==expected.length||current.some((n,i)=>n!==expected[i])){await sub.unsubscribe();sub=null;}}
  const saved=readPushDevice();if(sub&&(!saved||saved.endpoint!==sub.endpoint)){await sub.unsubscribe();sub=null;}const token=sub&&saved?.endpoint===sub.endpoint?saved.token:pushToken();
  sub??=await registration.current.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:applicationServerKey(status.publicKey)});
  const device={endpoint:sub.endpoint,token};savePushDevice(device);
  await pushRequest('/api/push/subscribe',status.csrf,{subscription:{endpoint:sub.endpoint,keys:sub.toJSON().keys},token,lang});setActive(true);setMessage(t.enabled);
 }catch(e){setError(pushError(e instanceof Error?e.name==='NotAllowedError'?e.name:e.message:'',lang));}finally{setBusy(false);}}
 async function disable(){if(!status)return;setBusy(true);setError('');setMessage('');try{
  const sub=await registration.current?.pushManager.getSubscription();const saved=readPushDevice();let failure:unknown=null;
  try{if(saved)await pushRequest('/api/push/unsubscribe',status.csrf,saved);}catch(e){if(!(e instanceof Error&&e.message==='PUSH_SUBSCRIPTION_NOT_OWNED'))failure=e;}
  if(sub)await sub.unsubscribe();setActive(false);
  if(failure)throw failure;savePushDevice(null);setMessage(t.removed);
 }catch(e){setError(pushError(e instanceof Error?e.message:'',lang));}finally{setBusy(false);}}
 async function test(){if(!status)return;const saved=readPushDevice();if(!saved)return;setBusy(true);setError('');try{await pushRequest('/api/push/test',status.csrf,saved);setMessage(t.testSent);}catch(e){setError(pushError(e instanceof Error?e.message:'',lang));}finally{setBusy(false);}}
 return <div className="container page-content"><section className="panel push-card"><div className="push-heading"><Bell size={32}/><div><h2>{t.title}</h2><p>{t.intro}</p></div></div>{needsInstall?<Notice>{t.iphone}</Notice>:!supported?<Notice>{t.unsupported}</Notice>:blocked?<Notice tone="warning">{t.blocked}</Notice>:status&&!status.enabled?<Notice>{t.disabled}</Notice>:<p className="push-state">{active?<CheckCircle2 size={18}/>:<BellOff size={18}/>} {busy?t.loading:active?t.active:t.inactive}</p>}{error&&<Notice tone="error">{error}</Notice>}{message&&<p className="push-message" role="status">{message}</p>}<div className="push-actions">{active?<><button className="btn btn-navy" disabled={busy} onClick={test}><Send size={15}/>{t.test}</button><button className="btn btn-ghost" disabled={busy} onClick={disable}><BellOff size={15}/>{t.disable}</button></>:<button className="btn btn-red" disabled={busy||!supported||needsInstall||blocked||!status?.enabled} onClick={enable}><Bell size={15}/>{t.enable}</button>}{!active&&readPushDevice()&&<button className="btn btn-ghost" disabled={busy} onClick={disable}>{t.disable}</button>}</div><p className="muted-text push-help">{t.privacy}</p><p className="muted-text push-help">{t.timing}</p></section></div>;
}
