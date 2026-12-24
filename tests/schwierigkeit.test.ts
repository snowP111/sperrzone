import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCHWIERIGKEIT, SCHWIERIGKEITEN, START_GELD, ZTYP, bevoelkerungsFaktor, wellenGroesse } from '../src/balance.js';
import { bestwert, gemerkteSchwierigkeit, merkeBestwert, merkeSchwierigkeit } from '../src/oberflaeche/bestwerte.js';
import { schnappschuss } from '../src/sim/lauf.js';
import { einwohner, fuehreAus, schritt } from '../src/sim/spiel.js';
import { Z } from '../src/sim/zustand.js';
import { starteErsatzstadt } from './hilfen.js';

test('Normal spielt wie bisher', () => {
  assert.deepEqual(SCHWIERIGKEIT.normal, { name: 'Normal', menge: 1, zaeh: 1, startGeld: START_GELD });
});

test('Schwer und Albtraum: mehr und zähere Zombies, weniger Startgeld', async () => {
  for (const s of SCHWIERIGKEITEN) {
    await starteErsatzstadt(s);
    const w = SCHWIERIGKEIT[s], sp = Z.spiel!;
    assert.equal(sp.geld, w.startGeld);
    assert.equal(schnappschuss().spiel.schwierigkeit, s);
    const soll = Math.round(wellenGroesse(1) * bevoelkerungsFaktor(einwohner()) * w.menge);
    fuehreAus({ a: 'welle' });
    assert.equal(sp.warteschlange.length, soll, s + ': Wellengröße');
    while (!Z.zombies.length) schritt(1 / 30);
    assert.equal(Z.zombies[0].max, ZTYP[Z.zombies[0].typ].hp * w.zaeh, s + ': Zombie-Leben');
  }
  const [n, s, a] = SCHWIERIGKEITEN.map(k => SCHWIERIGKEIT[k]);
  assert.ok(n.menge < s.menge && s.menge < a.menge);
  assert.ok(n.zaeh < s.zaeh && s.zaeh < a.zaeh);
  assert.ok(n.startGeld > s.startGeld && s.startGeld > a.startGeld);
});

test('Bestwert je Stadt und Schwierigkeit, alte zählen als Normal; letzte Wahl bleibt gemerkt', () => {
  const speicher = new Map([['sperrzone-best', JSON.stringify({ Pasing: { runden: 7 } })]]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => speicher.get(k) ?? null, setItem: (k: string, v: string) => void speicher.set(k, v) } });
  assert.equal(bestwert('Pasing', 'normal'), 7);
  assert.equal(bestwert('Pasing', 'schwer'), 0);
  assert.ok(merkeBestwert('Pasing', 'schwer', 3));
  assert.ok(!merkeBestwert('Pasing', 'schwer', 3));
  assert.deepEqual([bestwert('Pasing', 'normal'), bestwert('Pasing', 'schwer'), bestwert('Pasing', 'albtraum'), bestwert('Oradea', 'schwer')], [7, 3, 0, 0]);
  assert.equal(gemerkteSchwierigkeit(), 'normal');
  merkeSchwierigkeit('albtraum');
  assert.equal(gemerkteSchwierigkeit(), 'albtraum');
});
