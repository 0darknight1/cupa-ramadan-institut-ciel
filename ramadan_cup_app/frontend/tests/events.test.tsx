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
test('le formulaire expose la minute facultative, les blessures, les remplacements et la publication du direct dans les trois langues',()=>{
 const cup=fresh(),match=cup.matches[0];Object.assign(match,{status:'live',validated:false,livePublished:false,events:[event('one',{type:'injury',recordedAt:'2026-11-28T22:00:00Z',occurredAt:'2026-11-28T21:00:00Z'})]});
 for(const lang of ['fr','en','ar'] as Lang[]){const html=render(cup,<MatchEditor match={match} busy={false} onClose={()=>{}} onSave={()=>{}} error=""/>,lang);assert.ok(html.includes(text[lang].eventMinute));assert.ok(html.includes(text[lang].eventInjury));assert.ok(html.includes('value="substitution"'));assert.ok(html.includes(text[lang].livePublish));assert.match(html,/type="datetime-local" step="1"/);const number=html.match(/<input[^>]*type="number"[^>]*min="0"[^>]*max="(?:150|240)"[^>]*>/)?.[0];assert.ok(number);assert.ok(!number.includes('required'));
 }
});
test('un remplacement s’affiche dans la chronologie et les compositions publiques sans modifier les statistiques',()=>{
 const cup=fresh(),match=cup.matches[0],home=cup.teams.find(tm=>tm.id===match.home)!;
 const pOut=home.players[0],pIn=home.players[1];
 cup.matches.forEach(m=>{m.events=[];m.validated=false;});
 Object.assign(match,{status:'live',validated:true,livePublished:true,homeScore:0,awayScore:0,
  events:[event('sub1',{type:'substitution',playerId:pOut.id,playerInId:pIn.id,teamId:home.id,minute:58,period:'second_half',occurredAt:'2026-11-28T21:58:00Z'})],
  lineups:{home:{fieldSize:1,starters:[pOut.id],initialBench:[pIn.id],onField:[pIn.id],bench:[pOut.id],validated:true},away:{fieldSize:1,starters:[],initialBench:[],onField:[],bench:[],validated:false}}
 });
 assert.deepEqual(playerStats(cup,pOut.id),{goals:0,ownGoals:0,yellow:0,red:0});
 assert.deepEqual(playerStats(cup,pIn.id),{goals:0,ownGoals:0,yellow:0,red:0});
 const detailFr=render(cup,<MatchDetail match={match} onClose={()=>{}}/>,'fr');
 assert.ok(detailFr.includes('Remplacement'));
 assert.ok(detailFr.includes('Sortant'));
 assert.ok(detailFr.includes('Entrant'));
 assert.ok(detailFr.includes('Sur le terrain'));
 assert.ok(detailFr.includes('Remplaçants'));
 const detailAr=render(cup,<MatchDetail match={match} onClose={()=>{}}/>,'ar');
 assert.ok(detailAr.includes('تبديل'));
 assert.ok(detailAr.includes('خارج'));
 assert.ok(detailAr.includes('داخل'));
 const detailEn=render(cup,<MatchDetail match={match} onClose={()=>{}}/>,'en');
 assert.ok(detailEn.includes('Substitution'));
 assert.ok(detailEn.includes('Out'));
 assert.ok(detailEn.includes('In'));
});
test('la page et la fiche de match affichent les scores provisoires et les blessures',()=>{
 const cup=fresh(),match=cup.matches[0];Object.assign(match,{status:'live',validated:false,livePublished:true,homeScore:2,awayScore:0,events:[event('one',{type:'injury',occurredAt:'2026-11-28T21:00:00Z'})]});
 const direct=render(cup,<LiveScores/>),detail=render(cup,<MatchDetail match={match} onClose={()=>{}}/>),bracket=render(cup,<Bracket/>);
 assert.ok(direct.includes('live-match-wrapper'));assert.ok(detail.includes(text.fr.liveProvisional));assert.ok(detail.includes(text.fr.eventInjury));assert.ok(detail.includes('2 – 0'));assert.ok(bracket.includes('<strong>2</strong>'));
});
test('page Live : deux matchs simultanés, pause à la mi-temps, fin/validation et absence de match en direct (FR/AR/EN)',()=>{
 const cup=fresh();
 cup.matches.forEach(m=>{m.status='scheduled';m.validated=false;m.livePublished=false;m.events=[];});
 // 1. Aucun match en direct -> message exact requis
 const emptyFr=render(cup,<LiveScores/>,'fr');
 assert.ok(emptyFr.includes('Aucun match en direct pour le moment.'));
 assert.ok(!emptyFr.includes('live-broadcast-card'));
 const emptyAr=render(cup,<LiveScores/>,'ar');
 assert.ok(emptyAr.includes('لا توجد مباراة مباشرة في الوقت الحالي.'));

 // 2. Deux matchs simultanés : m0 en mi-temps (pause), m1 en 2e mi-temps avec +4 min temps additionnel ; m2 reste programmé
 const m0=cup.matches[0],m1=cup.matches[1],m2=cup.matches[2];
 const t0Home=cup.teams.find(tm=>tm.id===m0.home)!,t1Home=cup.teams.find(tm=>tm.id===m1.home)!,t2Home=cup.teams.find(tm=>tm.id===m2.home)!;
 Object.assign(m0,{status:'live',validated:false,livePublished:true,homeScore:1,awayScore:1,venue:'Terrain A',timing:{regulationMinutes:40,firstHalfMinutes:20,secondHalfMinutes:20,firstHalfAddedMinutes:2,secondHalfAddedMinutes:0,periodState:'half_time',running:false,periodStartedAt:null,periodElapsedSec:0,firstHalfFinalSec:1200,secondHalfFinalSec:0}});
 Object.assign(m1,{status:'live',validated:false,livePublished:true,homeScore:3,awayScore:2,venue:'Terrain B',timing:{regulationMinutes:40,firstHalfMinutes:20,secondHalfMinutes:20,firstHalfAddedMinutes:0,secondHalfAddedMinutes:4,periodState:'second_half',running:false,periodStartedAt:null,periodElapsedSec:900,firstHalfFinalSec:1200,secondHalfFinalSec:0}});
 const liveFr=render(cup,<LiveScores/>,'fr');
 assert.equal((liveFr.match(/live-broadcast-card/g)||[]).length,2);
 assert.ok(liveFr.includes(t0Home.name));
 assert.ok(liveFr.includes(t1Home.name));
 assert.ok(!liveFr.includes(t2Home.name));
 assert.ok(liveFr.includes('Mi-temps'));
 assert.ok(liveFr.includes('Deuxième mi-temps'));
 assert.ok(liveFr.includes('Terrain A'));
 assert.ok(liveFr.includes('Terrain B'));
 assert.ok(liveFr.includes('Temps additionnel : +4 min'));
 assert.ok(liveFr.includes('Voir le match'));
 assert.ok(liveFr.includes('2 matchs en cours'));

 // 3. Fin et validation de m0 -> quitte Live, seul m1 reste
 Object.assign(m0,{status:'finished',validated:true,livePublished:false});
 const afterVal=render(cup,<LiveScores/>,'fr');
 assert.equal((afterVal.match(/live-broadcast-card/g)||[]).length,1);
 assert.ok(!afterVal.includes(t0Home.name));
 assert.ok(afterVal.includes(t1Home.name));
 assert.ok(afterVal.includes('1 match en cours'));
});
