import type {DatePresentation,Lang,Match,MatchEvent} from './types';
import {locale} from './i18n';
export function newMatchEvent(playerId:string,type:MatchEvent['type']='goal',now=new Date().toISOString()):MatchEvent{
  return {id:crypto.randomUUID(),playerId,type,minute:null,occurredAt:now,recordedAt:null};
}
export function eventInputValue(event:MatchEvent,lang:Lang,presentation?:DatePresentation):string{
  if(event.occurredLocal!==undefined&&event.occurredLocal!==null)return event.occurredLocal;
  if(!event.occurredAt)return '';
  const local=presentation?.[event.occurredAt]?.[lang]?.local;if(local)return local;
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Casablanca',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',numberingSystem:'latn'}).formatToParts(new Date(event.occurredAt));
  const value=(name:string)=>parts.find(p=>p.type===name)?.value??'';
  return `${value('year')}-${value('month')}-${value('day')}T${value('hour')}:${value('minute')}:${value('second')}`;
}
export function eventMomentLabel(value:string,lang:Lang,presentation?:DatePresentation):string{
  const labels=presentation?.[value]?.[lang];
  if(labels)return `${labels.full} · ${labels.preciseTime??labels.time}`;
  return new Intl.DateTimeFormat(locale[lang],{timeZone:'Africa/Casablanca',year:'numeric',month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(value));
}
export function isLiveScore(match:Match):boolean{return match.status==='live'&&match.livePublished===true&&!match.validated;}
export function visibleScore(match:Match):boolean{return match.validated||isLiveScore(match);}
export function orderedEvents(events:MatchEvent[]):MatchEvent[]{
  return events.map((event,index)=>({event,index})).sort((a,b)=>{
    if(a.event.occurredAt&&b.event.occurredAt)return Date.parse(a.event.occurredAt)-Date.parse(b.event.occurredAt)||a.index-b.index;
    if(!a.event.occurredAt&&!b.event.occurredAt&&a.event.minute!==null&&b.event.minute!==null)return a.event.minute-b.event.minute||a.index-b.index;
    if(Boolean(a.event.occurredAt)!==Boolean(b.event.occurredAt))return a.event.occurredAt?-1:1;
    if((a.event.minute!==null)!==(b.event.minute!==null))return a.event.minute!==null?-1:1;
    return a.index-b.index;
  }).map(x=>x.event);
}
export function canApplyPublicCup(previous:{revision:number},incoming:{revision:number}):boolean{return incoming.revision>=previous.revision;}
export const PUBLIC_REFRESH_MS=10000;
export const LIVE_REFRESH_MS=5000;
