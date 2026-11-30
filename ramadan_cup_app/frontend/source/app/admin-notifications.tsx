'use client';
import {useEffect,useState} from 'react';
import {Bell,BellOff,RefreshCw} from 'lucide-react';
import {useCup,Notice} from '@/components/cup-ui';
import Link from '@/components/site-link';
import {pushRequest,type PushStatus} from '@/lib/push-client';
import {pushText,pushError} from '@/lib/push-text';
export default function AdminNotifications(){const {lang,notify}=useCup();const t=pushText[lang];const [status,setStatus]=useState<PushStatus|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 async function load(){try{setStatus(await pushRequest('/api/push/admin'));}catch(e){setError(pushError(e instanceof Error?e.message:'',lang));}}
 useEffect(()=>{void load();},[]);
 async function change(action:'enable'|'disable'|'send'){if(!status)return;setBusy(true);setError('');try{setStatus(await pushRequest('/api/push/admin',status.csrf,{action}));notify(t.saved);}catch(e){setError(pushError(e instanceof Error?e.message:'',lang));}finally{setBusy(false);}}
 return <section className="panel push-card"><div className="push-heading"><Bell size={30}/><div><h2>{t.title}</h2><p>{t.adminIntro}</p></div></div>{error&&<Notice tone="error">{error}</Notice>}{status?.runtimeIssues?.length?<Notice tone="warning">{t.runtime} : {status.runtimeIssues.join(', ')}</Notice>:null}{status&&<><p className="push-state">{status.enabled?t.adminEnabled:t.adminDisabled}</p><div className="push-stats">{([[t.subscribers,status.subscribers],[t.pending,status.pending],[t.sent,status.sent],[t.failed,status.failed]] as const).map(([label,value])=><div key={label}><strong>{value??0}</strong><span>{label}</span></div>)}</div><div className="push-actions"><button className="btn btn-navy" disabled={busy||!!status.runtimeIssues?.length} onClick={()=>change(status.enabled?'disable':'enable')}>{status.enabled?<BellOff size={15}/>:<Bell size={15}/>} {status.enabled?t.adminDisable:t.adminEnable}</button><button className="btn btn-ghost" disabled={busy||!status.enabled} onClick={()=>change('send')}><RefreshCw size={15}/>{t.adminSend}</button><button className="btn btn-ghost" disabled={busy} onClick={load}><RefreshCw size={15}/></button><Link className="arrow-link" href="/notifications">{t.test} →</Link></div>{!status.installed&&<p className="push-help">{t.migration}</p>}<h3 className="push-cron-title">Hostinger · Cron</h3><p>{t.cron}</p><label className="field"><span>{t.cronPath}</span><input readOnly value={status.workerPath??''} onFocus={e=>e.currentTarget.select()}/></label><p className="muted-text push-help">{t.cronHelp}</p></>}</section>;
}
