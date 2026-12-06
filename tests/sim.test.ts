import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EINHEIT, R_START, R_STEP, wellenGroesse } from '../src/balance.js';
import { einwohner, fuehreAus, schritt } from '../src/sim/spiel.js';
import { Z } from '../src/sim/zustand.js';
import { schnappschuss } from '../src/sim/lauf.js';
import { spieleWelle, starteErsatzstadt, weiter } from './hilfen.js';

test('Ersatzstadt lädt und wird besiedelt', async () => {
  await starteErsatzstadt();
  const st = Z.stadt!;
  assert.ok(st.haeuser.length > 1000, 'genug Häuser');
  assert.ok(st.faktor >= 1);
  assert.ok(Z.buerger.length > 500, 'Einwohner im Startgebiet');
  assert.ok(st.spezial.some(h => h.typ === 'townhall'), 'ein Rathaus');
  assert.equal(Z.spiel!.phase, 'planung');
  assert.equal(Z.spiel!.radius, R_START);
});

test('Platzieren, Linie, Verbessern, Verkaufen, Stützpunkt', () => {
  const sp = Z.spiel!; sp.geld = 100000;
  fuehreAus({ a: 'platziere', art: 'safezone', x: 0, y: -60 });
  assert.equal(Z.zonen.length, 1);
  for (const [art, x, y] of [['geschuetz', 60, 40], ['sniper', 75, 55], ['granatwerfer', 50, 65]] as const) fuehreAus({ a: 'platziere', art, x, y });
  assert.equal(Z.einheiten.length, 3);
  assert.equal(Z.stuetzpunkte.length, 1, 'drei Einheiten nah beieinander bilden einen Stützpunkt');
  fuehreAus({ a: 'linie', art: 'barrikade', x1: 130, y1: -300, x2: 130, y2: -265 });
  assert.ok(Z.einheiten.some(u => u.art === 'barrikade'));
  const g = Z.einheiten.find(u => u.art === 'geschuetz')!;
  fuehreAus({ a: 'verbessere', id: g.id }); fuehreAus({ a: 'verbessere', id: g.id });
  assert.equal(g.stufe, 3);
  const vor = sp.geld, preisMitStufen = g.investiert;
  fuehreAus({ a: 'verkaufe', id: g.id });
  assert.equal(sp.geld - vor, preisMitStufen, 'in derselben Vorbereitung voller Preis zurück');
  assert.ok(!Z.einheiten.includes(g));
});

test('Eine Welle läuft durch und die Karte wächst', async () => {
  const vorher = Z.spiel!.radius;
  const schritte = spieleWelle();
  assert.ok(schritte > 10);
  assert.equal(Z.spiel!.phase, 'rundeEnde');
  await weiter();
  assert.equal(Z.spiel!.phase, 'planung');
  assert.equal(Z.spiel!.radius, vorher + R_STEP);
  assert.equal(Z.spiel!.runde, 2);
});

test('Nest entsteht in Runde 5 und nur Explosionen schaden ihm', () => {
  Z.spiel!.runde = 5;
  fuehreAus({ a: 'welle' });
  assert.equal(Z.nester.length, 1);
  const n = Z.nester[0], hp = n.hp;
  for (let i = 0; i < 30; i++) schritt(1 / 30);
  assert.ok(n.hp <= hp);
  Z.spiel!.geld = 10000;
  fuehreAus({ a: 'platziere', art: 'luftschlag', x: n.x, y: n.y });
  for (let i = 0; i < 90; i++) schritt(1 / 30);
  assert.ok(n.hp < hp - 2000 || !Z.nester.includes(n), 'Luftschlag trifft das Nest');
});

test('Schnappschuss ist vollständig', () => {
  const s = schnappschuss();
  assert.equal(s.buerger.length, Z.buerger.length * 3);
  assert.equal(s.zombies.length, Z.zombies.length * 3);
  assert.equal(s.einheiten.length, Z.einheiten.length);
  assert.ok(s.spiel.einwohner === einwohner());
});

test('Wellen werden größer', () => {
  for (let n = 1; n < 20; n++) assert.ok(wellenGroesse(n + 1) > wellenGroesse(n));
  assert.ok(Object.values(EINHEIT).every(d => d.preis >= 0));
});
