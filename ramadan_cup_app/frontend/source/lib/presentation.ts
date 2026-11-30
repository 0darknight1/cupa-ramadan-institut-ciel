import type {Cup,DatePresentation,Lang} from './types';
import {locale} from './i18n';
import {isLiveScore} from './events';
// PHP supplies these labels in production. The development helper uses the
// server runtime timezone database; clients prefer the supplied presentation.
export function presentCup(cup:Cup,extraDates:string[]=[]):Cup{
 const eventDates=cup.matches.flatMap(match=>[match.liveUpdatedAt,...match.events.flatMap(event=>[event.occurredAt,event.recordedAt])]).filter((value):value is string=>!!value);
 const dates=[...new Set([cup.settings.registrationOpen,cup.settings.registrationClose,...cup.matches.map(m=>m.date),...extraDates,...eventDates])];
 const presentation:DatePresentation={};
 for(const date of dates){
  presentation[date]={} as DatePresentation[string];const d=new Date(date),options={timeZone:'Africa/Casablanca'};
  const parts=new Intl.DateTimeFormat('en-GB',{...options,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',numberingSystem:'latn'}).formatToParts(d);
  const part=(key:string)=>parts.find(p=>p.type===key)?.value??'';
  const day=`${part('year')}-${part('month')}-${part('day')}`,preciseTime=`${part('hour')}:${part('minute')}:${part('second')}`;
  for(const lang of ['fr','en','ar'] as Lang[])presentation[date][lang]={date:new Intl.DateTimeFormat(locale[lang],{...options,day:'2-digit',month:'short'}).format(d),full:new Intl.DateTimeFormat(locale[lang],{...options,day:'2-digit',month:'short',year:'numeric'}).format(d),time:preciseTime.slice(0,5),day,local:`${day}T${preciseTime}`,preciseTime};
 }
 return {...cup,presentation,generatedAt:Date.now()};
}
export function publicCup(cup:Cup):Cup{
 return presentCup({...cup,matches:cup.matches.map(match=>{
  if(!match.validated&&!isLiveScore(match))return {...match,status:match.status==='live'?'scheduled':match.status,homeScore:null,awayScore:null,homePenalties:null,awayPenalties:null,events:[],winnerId:null};
  return {...match,events:match.events.map(event=>({...event,recordedAt:null}))};
 })});
}
