import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {act} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CupContext,Bracket,MatchCard} from '../source/components/cup-ui';
import ThemeToggle from '../source/components/theme-toggle';
import {seedCup} from '../source/lib/seed';
import {text} from '../source/lib/i18n';
import {competitionState,latestMatchMinute,resolveTheme} from '../source/lib/design';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
function context(cup=structuredClone(seedCup),lang:'fr'|'en'|'ar'='fr'){return {cup,lang,t:text[lang],ready:true,update(){},notify(){},openMatch(){}};}
function domSetup(){const dom=new JSDOM('<!doctype html><html><head><meta name="app-base" content="/cup"><meta name="theme-color" content="#fff"></head><body><div id="root"></div></body></html>',{url:'https://cup.example.com/cup/tournoi'});Object.assign(globalThis,{window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,MutationObserver:dom.window.MutationObserver});Object.defineProperty(globalThis,'navigator',{configurable:true,value:dom.window.navigator});dom.window.matchMedia=(()=>({matches:false,addEventListener(){},removeEventListener(){}})) as any;return dom;}
test('un score provisoire ou un vainqueur non confirmé n’applique jamais le tampon',()=>{
 domSetup();const c=context(),m={...c.cup.matches[0],validated:false,winnerId:null,livePublished:true,status:'live' as const};const pending=renderToStaticMarkup(<CupContext.Provider value={c}><MatchCard match={m}/></CupContext.Provider>);assert.doesNotMatch(pending,/eliminated-stamp\.png/);const awaiting=renderToStaticMarkup(<CupContext.Provider value={c}><MatchCard match={{...m,validated:true,status:'finished'}}/></CupContext.Provider>);assert.doesNotMatch(awaiting,/eliminated-stamp\.png/);
});
test('le tampon concerne une seule équipe après confirmation, y compris un départage aux tirs au but',()=>{
 domSetup();const c=context(),m=c.cup.matches.find(m=>m.validated&&m.homePenalties!==null)!;const html=renderToStaticMarkup(<CupContext.Provider value={c}><MatchCard match={m}/></CupContext.Provider>);assert.equal((html.match(/class="eliminated-stamp/g)||[]).length,1);assert.match(html,/alt="Éliminée"/);assert.match(html,/Tirs au but/);assert.match(html,/score-row won/);assert.match(html,/score-row\s+lost/);assert.equal(competitionState(c.cup,m.winnerId!), 'qualified');
});
test('le direct affiche la dernière minute saisie sans inventer un chronomètre',()=>{
 const m={...seedCup.matches[0],events:[{playerId:'p',type:'goal' as const,minute:11},{playerId:'p',type:'yellow' as const,minute:null},{playerId:'p',type:'injury' as const,minute:27}]};assert.equal(latestMatchMinute(m),27);assert.equal(latestMatchMinute({...m,events:[]}),null);
});
test('le choix du thème privilégie le choix explicite puis les préférences du système',()=>{
 assert.equal(resolveTheme('light',true),'light');assert.equal(resolveTheme('dark',false),'dark');assert.equal(resolveTheme(null,true),'dark');assert.equal(resolveTheme('unknown',false),'light');
});
test('le thème est mémorisé pour ce site et réappliqué après remontage',async()=>{
 const dom=domSetup();const {createRoot}=await import('react-dom/client');const node=document.getElementById('root')!;let root=createRoot(node);
 try{await act(async()=>root.render(<ThemeToggle lang="fr"/>));assert.equal(document.documentElement.dataset.theme,'light');await act(async()=>node.querySelector('button')!.click());assert.equal(document.documentElement.dataset.theme,'dark');assert.equal(localStorage.getItem('ciel-theme:/cup'),'dark');assert.equal(document.querySelector('meta[name="theme-color"]')!.getAttribute('content'),'#101725');await act(async()=>root.unmount());root=createRoot(node);await act(async()=>root.render(<ThemeToggle lang="fr"/>));assert.equal(node.querySelector('button')!.getAttribute('aria-label'),'Mode clair');assert.equal(node.querySelector('button')!.getAttribute('aria-pressed'),'true');}finally{await act(async()=>root.unmount());dom.window.close();}
});
test('les onglets mobiles changent réellement les rencontres et fonctionnent au clavier',async()=>{
 const dom=domSetup();const {createRoot}=await import('react-dom/client');const node=document.getElementById('root')!;const root=createRoot(node);try{await act(async()=>root.render(<CupContext.Provider value={context()}><Bracket/></CupContext.Provider>));const mobile=node.querySelector('.mobile-bracket')!;const tabs=mobile.querySelectorAll<HTMLButtonElement>('[role="tab"]');assert.equal(mobile.querySelectorAll('.match-card').length,4);await act(async()=>tabs[1].click());assert.equal(tabs[1].getAttribute('aria-selected'),'true');assert.equal(mobile.querySelectorAll('.match-card').length,2);await act(async()=>tabs[1].dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));assert.equal(tabs[2].getAttribute('aria-selected'),'true');assert.equal(mobile.querySelectorAll('.match-card').length,1);await act(async()=>tabs[2].dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'End',bubbles:true})));assert.equal(tabs[3].getAttribute('aria-selected'),'true');assert.ok(mobile.querySelector('.mobile-champion'));}finally{await act(async()=>root.unmount());dom.window.close();}
});
test('les trois langues autorisent les homonymes et conservent des libellés lisibles',()=>{
 assert.match(text.fr.registrationRules,/homonymes sont autorisés/);assert.match(text.en.registrationRules,/may share a name/);assert.match(text.ar.registrationRules,/يمكن تكرار الأسماء/);assert.doesNotMatch(text.ar.registrationRules,/الأسماء والأرقام غير مكررة/);
});
