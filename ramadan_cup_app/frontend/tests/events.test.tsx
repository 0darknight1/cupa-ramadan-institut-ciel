import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {seedCup} from '../source/lib/seed';
import type {Cup,MatchEvent,Lang} from '../source/lib/types';
import {newMatchEvent,eventInputValue,orderedEvents,visibleScore,canApplyPublicCup,PUBLIC_REFRESH_MS} from '../source/lib/events';
import {publicCup} from '../source/lib/presentation';
import {playerStats} from '../source/lib/tournament';
import {CupContext,MatchDetail,Bracket} from '../source/components/cup-ui';
import MatchEditor from '../source/app/match-editor';
import LiveScores from '../source/app/live-scores';
import {text} from '../source/lib/i18n';
(globalThis as any).document={querySelector:()=>({content:''})};
const fresh=()=>structuredClone(seedCup) as Cup;
const event=(id:string,patch:Partial<MatchEvent>={}):MatchEvent=>({id,playerId:seedCup.teams[0].players[0].id,type:'goal',minute:null,occurredAt:null,recordedAt:null,...patch});
function render(cup:Cup,children:React.ReactNode,lang:Lang='fr'){
 return renderToStaticMarkup(<CupContext.Provider value={{cup,lang,t:text[lang],ready:true,update:()=>{},notify:()=>{},openMatch:()=>{}}}>{children}</CupContext.Provider>);
}
test('un événement reçoit un identifiant et une heure réelle sans imposer de minute',()=>{
 const a=newMatchEvent('player','injury','2026-11-28T12:34:56.000Z'),b=newMatchEvent('player');
 assert.notEqual(a.id,b.id);assert.equal(a.type,'injury');assert.equal(a.minute,null);assert.equal(a.recordedAt,null);assert.equal(a.occurredAt,'2026-11-28T12:34:56.000Z');
});
test('la saisie préfère l’heure de Casablanca fournie par le serveur puis la correction manuelle',()=>{
 const cup=publicCup(fresh()),e=event('one',{occurredAt:'2026-11-28T12:34:56.000Z'});
 cup.presentation![e.occurredAt!]={fr:{date:'28 nov.',full:'28 nov. 2026',time:'14:34',day:'2026-11-28',local:'2026-11-28T14:34:56'},en:{} as any,ar:{} as any};
 assert.equal(eventInputValue(e,'fr',cup.presentation),'2026-11-28T14:34:56');assert.equal(eventInputValue({...e,occurredLocal:'2026-11-28T22:00'},'fr',cup.presentation),'2026-11-28T22:00');assert.equal(eventInputValue(event('old'),'fr'),'');
});
test('l’ordre conserve les événements historiques sans inventer leurs heures',()=>{
 const rows=[event('unknown'),event('minute-40',{minute:40}),event('later',{occurredAt:'2026-11-28T22:00:00Z'}),event('minute-12',{minute:12}),event('earlier',{occurredAt:'2026-11-28T21:00:00Z'})];
 assert.deepEqual(orderedEvents(rows).map(e=>e.id),['earlier','later','minute-12','minute-40','unknown']);assert.equal(rows[0].id,'unknown');
});
test('le public voit seulement les scores validés et les directs publiés, sans heure de saisie privée',()=>{
 const cup=fresh(),match=cup.matches[0];Object.assign(match,{status:'live',validated:false,livePublished:false,homeScore:2,awayScore:0,events:[event('one',{recordedAt:'2026-11-28T22:00:00Z'})]});
 assert.equal(visibleScore(match),false);let shown=publicCup(cup).matches[0];assert.equal(shown.status,'scheduled');assert.equal(shown.homeScore,null);assert.deepEqual(shown.events,[]);
 match.livePublished=true;assert.equal(visibleScore(match),true);shown=publicCup(cup).matches[0];assert.equal(shown.homeScore,2);assert.equal(shown.events[0].recordedAt,null);assert.ok(match.events[0].recordedAt);
});
test('les blessures et le direct ne changent pas les statistiques finales',()=>{
 const cup=fresh(),player=cup.teams[0].players[0].id;cup.matches.forEach(m=>{m.events=[];m.validated=false;});
 const match=cup.matches[0];match.events=[event('goal'),event('og',{type:'own_goal'}),event('injury',{type:'injury'}),event('yellow',{type:'yellow'})];match.status='live';match.livePublished=true;
 assert.deepEqual(playerStats(cup,player),{goals:0,ownGoals:0,yellow:0,red:0});match.validated=true;assert.deepEqual(playerStats(cup,player),{goals:1,ownGoals:1,yellow:1,red:0});
});
test('les mises à jour ne remplacent jamais une révision récente par une ancienne',()=>{
 assert.equal(PUBLIC_REFRESH_MS,10000);assert.equal(canApplyPublicCup({revision:4},{revision:3}),false);assert.equal(canApplyPublicCup({revision:4},{revision:4}),true);assert.equal(canApplyPublicCup({revision:4},{revision:5}),true);
});
test('le formulaire expose la minute facultative, les blessures et la publication du direct dans les trois langues',()=>{
 const cup=fresh(),match=cup.matches[0];Object.assign(match,{status:'live',validated:false,livePublished:false,events:[event('one',{type:'injury',recordedAt:'2026-11-28T22:00:00Z',occurredAt:'2026-11-28T21:00:00Z'})]});
 for(const lang of ['fr','en','ar'] as Lang[]){const html=render(cup,<MatchEditor match={match} busy={false} onClose={()=>{}} onSave={()=>{}} error=""/>,lang);assert.ok(html.includes(text[lang].eventMinute));assert.ok(html.includes(text[lang].eventInjury));assert.ok(html.includes(text[lang].livePublish));assert.match(html,/type="datetime-local" step="1"/);const number=html.match(/<input[^>]*type="number"[^>]*min="0"[^>]*max="150"[^>]*>/)?.[0];assert.ok(number);assert.ok(!number.includes('required'));
 }
});
test('la page et la fiche de match affichent les scores provisoires et les blessures',()=>{
 const cup=fresh(),match=cup.matches[0];Object.assign(match,{status:'live',validated:false,livePublished:true,homeScore:2,awayScore:0,events:[event('one',{type:'injury',occurredAt:'2026-11-28T21:00:00Z'})]});
 const direct=render(cup,<LiveScores/>),detail=render(cup,<MatchDetail match={match} onClose={()=>{}}/>),bracket=render(cup,<Bracket/>);
 assert.ok(direct.includes('live-match-wrapper'));assert.ok(detail.includes(text.fr.liveProvisional));assert.ok(detail.includes(text.fr.eventInjury));assert.ok(detail.includes('2 – 0'));assert.ok(bracket.includes('<strong>2</strong>'));
});
