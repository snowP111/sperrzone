import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DT, SCHWACHSTELLEN_FELD as FELD } from '../src/balance.js';
import type { VomWorker } from '../src/protokoll.js';
import { leereSchwachstellen, schwachstellen, zaehleInfektion } from '../src/sim/schwachstellen.js';
import { fuehreAus, schritt } from '../src/sim/spiel.js';
import { Z } from '../src/sim/zustand.js';
import { spieleWelle, starteErsatzstadt, weiter } from './hilfen.js';

const summe = () => schwachstellen(1).reduce((s, q) => s + q.n, 0);
const imFeld = (x: number, y: number) => schwachstellen(1).find(q => x >= q.x && x < q.x + FELD && y >= q.y && y < q.y + FELD)?.n ?? 0;
type Bericht = Extract<VomWorker, { t: 'rundeEnde' }>;

test('zählt je Feld, rechnet in Menschen um und sortiert das schlimmste zuerst', () => {
  leereSchwachstellen();
  assert.deepEqual(schwachstellen(1), []);
  zaehleInfektion(1, 1); zaehleInfektion(-1, -1); zaehleInfektion(-2, -3);
  assert.deepEqual(schwachstellen(5), [{ x: -FELD, y: -FELD, n: 10 }, { x: 0, y: 0, n: 5 }]);
  leereSchwachstellen();
  assert.deepEqual(schwachstellen(5), []);
});

test('eine Verwandlung zählt dort, wo sie passiert', async () => {
  await starteErsatzstadt();
  assert.equal(summe(), 0);
  const c = Z.buerger[0], { x, y } = c;
  c.zust = 2; c.t = 0.001;
  schritt(DT);
  assert.equal(summe(), 1);
  assert.equal(imFeld(x, y), 1);
});

test('wer aus einer durchbrochenen Safezone verloren geht, zählt bei der Safezone', () => {
  leereSchwachstellen();
  fuehreAus({ a: 'platziere', art: 'safezone', x: 0, y: -60 });
  const zone = Z.zonen[0]; zone.anzahl = 3; zone.gebrochen = true; zone.leck = 0;
  schritt(DT);
  assert.equal(zone.anzahl, 2);
  assert.equal(imFeld(zone.x, zone.y), 1);
});

test('der Rundenbericht bringt die Felder mit, die neue Runde beginnt leer', async () => {
  await starteErsatzstadt();
  Z.ausgang = [];
  spieleWelle();
  const bericht = Z.ausgang.find((n): n is Bericht => n.t === 'rundeEnde')!;
  assert.equal(bericht.runde, 1);
  assert.ok(bericht.schwachstellen.length > 0, 'ohne Verteidigung wird jemand infiziert');
  assert.deepEqual(bericht.schwachstellen, schwachstellen(Z.stadt!.faktor));
  await weiter();
  assert.equal(Z.spiel!.phase, 'planung');
  assert.equal(summe(), 0);
});
