import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import CupApp from '../source/app/cup-app';
import { seedCup } from '../source/lib/seed';

(globalThis as any).window = { location: { origin: 'http://localhost', pathname: '/ramadan_cup/', search: '' } };
(globalThis as any).document = {
  querySelector: (s: string) => ({ content: s.includes('app-base') ? '/ramadan_cup' : '' }),
};

function sections() {
  const html = renderToStaticMarkup(<CupApp initialCup={seedCup} />);
  return {
    html,
    header: html.match(/<header\b[\s\S]*?<\/header>/)![0],
    footer: html.match(/<footer\b[\s\S]*?<\/footer>/)![0],
  };
}

test('v2.0.0: aucune barre secondaire, aucun lien Connexion / Inscription / Inscrire mon équipe, et aucun lien admin public', () => {
  const { html, header, footer } = sections();
  assert.doesNotMatch(header, /class="utility-bar"/);
  for (const part of [html, header, footer]) {
    assert.doesNotMatch(part, /href="[^"]*\/inscription"/);
    assert.doesNotMatch(part, /href="[^"]*\/connexion/);
    assert.doesNotMatch(part, /href="[^"]*\/creer-compte/);
    assert.doesNotMatch(part, /Inscrire mon équipe/);
    assert.doesNotMatch(part, /href="[^"]*\/(?:administration|admin)(?:[/?"])/);
  }
});

test('v2.0.0: les liens de navigation sont dans l’ordre exact avec Règlement immédiatement à côté de Matchs et le lien Live avec compteur', () => {
  const { header, html } = sections();
  const nav = header.match(/<nav\b[\s\S]*?<\/nav>/)![0];
  const expected = [
    '/ramadan_cup/',
    '/ramadan_cup/tournoi',
    '/ramadan_cup/equipes',
    '/ramadan_cup/matchs',
    '/ramadan_cup/reglement',
    '/ramadan_cup/live',
    '/ramadan_cup/goleador',
    '/ramadan_cup/recompenses',
    '/ramadan_cup/histoire',
    '/ramadan_cup/contact',
  ];
  let cursor = -1;
  for (const href of expected) {
    const idx = nav.indexOf(`href="${href}"`);
    assert.ok(idx > cursor, `Expected ${href} after index ${cursor}, got ${idx}`);
    cursor = idx;
  }
  // Live counter badge in main nav and mobile bottom nav
  assert.match(nav, /nav-live-badge/);
  assert.match(html, /mobile-live-tab/);
  // Globe language dropdown + single icon-only theme toggle
  assert.match(header, /class="lang-trigger"/);
  assert.match(header, /icon-only-theme/);
  assert.doesNotMatch(header, /Mode clair<\/span>/);
  assert.doesNotMatch(header, /Mode sombre<\/span>/);
});
