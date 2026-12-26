import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DT, SCHWIERIGKEITEN, TIPP_RADIUS, VERKAUF_ANTEIL, WELLEN_DAUER, WELLE_ERSCHEINT_BIS, ZTYP, bevoelkerungsFaktor, wellenGroesse, SCHWIERIGKEIT } from '../src/balance.js';
import { trefferBei } from '../src/oberflaeche/treffer.js';
import { schnappschuss, verdeckt } from '../src/sim/lauf.js';
import { einwohner, fuehreAus, schritt, verkaufswert } from '../src/sim/spiel.js';
import { Z, Zombie } from '../src/sim/zustand.js';
import { starteErsatzstadt, weiter } from './hilfen.js';

test('Die ganze Welle erscheint rechtzeitig, in jeder Runde und Stufe', async () => {
  for (const s of SCHWIERIGKEITEN) {
    await starteErsatzstadt(s);
    const sp = Z.spiel!;
    for (let runde = 1; runde <= 30; runde++) {
      sp.runde = runde; sp.phase = 'planung'; Z.nester = []; Z.zombies = [];
      const soll = Math.round(wellenGroesse(runde) * bevoelkerungsFaktor(einwohner()) * SCHWIERIGKEIT[s].menge);
      fuehreAus({ a: 'welle' });
      assert.equal(sp.warteschlange.length, soll, `${s}, Runde ${runde}: kein Zombie fällt weg`);
      const letzter = sp.warteschlange[soll - 1].t;
      assert.ok(letzter <= WELLE_ERSCHEINT_BIS + 1e-9, `${s}, Runde ${runde}: letzter bei ${letzter.toFixed(1)} s`);
    }
  }
});

/** Safezone ohne Polizei daneben, dazu zähe Zombies in Reichweite ihrer Wachen */
async function wachenProbe(zombies: number, zukaeufe: number): Promise<{ schaden: number[]; wachen: number }> {
  await starteErsatzstadt();
  const sp = Z.spiel!; sp.geld = 100000;
  Z.stadt!.spezial = [];
  fuehreAus({ a: 'platziere', art: 'safezone', x: 0, y: -60 });
  const zone = Z.zonen[0];
  for (let k = 0; k < zukaeufe; k++) fuehreAus({ a: 'zone', id: zone.id, up: 'wachen' });
  sp.phase = 'welle'; sp.warteschlange = [{ t: 999, x: 0, y: 0, mut: false }];
  Z.zombies = Array.from({ length: zombies }, (_, i): Zombie => ({ x: zone.x + zone.r + 10 + i, y: zone.y, typ: 3, hp: ZTYP[3].hp, max: ZTYP[3].hp, cd: 9, wcd: 9, buff: 0, scan: 9, ziel: null, wx: 0, wy: 0, wt: 9, weg: false }));
  const alle = [...Z.zombies];
  schritt(DT);
  return { schaden: alle.map(z => z.max - z.hp), wachen: zone.wachen };
}

test('Jede Wache sucht sich ein eigenes Ziel, auch nach dem zweiten Kauf', async () => {
  for (const zukaeufe of [0, 1, 2]) {
    const { schaden, wachen } = await wachenProbe(10, zukaeufe);
    assert.equal(wachen, 2 + 2 * zukaeufe);
    assert.deepEqual(schaden, Array.from({ length: 10 }, (_, i) => i < wachen ? 10 : 0), 'die nächsten zuerst, jeder einmal');
  }
});

test('Gibt es weniger Zombies als Wachen, schießen trotzdem alle', async () => {
  const { schaden } = await wachenProbe(1, 1);
  assert.deepEqual(schaden, [40]);
});

test('Nach der Welle gibt es beim Verkauf nicht mehr den vollen Preis', async () => {
  await starteErsatzstadt();
  const sp = Z.spiel!; sp.geld = 100000;
  const kaufe = (x: number) => { fuehreAus({ a: 'platziere', art: 'geschuetz', x, y: 40 }); return Z.einheiten.at(-1)!; };
  const vorher = kaufe(60);
  assert.equal(verkaufswert(vorher), vorher.investiert, 'beim Aufbau gekauft: voller Preis');
  fuehreAus({ a: 'welle' });
  const waehrend = kaufe(-60);
  assert.equal(Z.einheiten.length, 2);
  sp.wellenZeit = WELLEN_DAUER; schritt(DT);
  assert.equal(sp.phase, 'rundeEnde');
  const halb = (u: typeof vorher) => Math.round(u.investiert * VERKAUF_ANTEIL);
  for (const u of [vorher, waehrend]) assert.equal(verkaufswert(u), halb(u), 'beim Rundenbericht');
  await weiter();
  assert.equal(sp.phase, 'planung');
  for (const u of [vorher, waehrend]) assert.equal(verkaufswert(u), halb(u), 'im nächsten Aufbau');
  const geld = sp.geld;
  fuehreAus({ a: 'verkaufe', id: waehrend.id });
  assert.equal(sp.geld - geld, halb(waehrend));
});

test('Verdeckte Seite hält nur eine laufende Welle an', async () => {
  await starteErsatzstadt();
  verdeckt();
  assert.equal(Z.spiel!.pause, false, 'beim Aufbau nicht');
  fuehreAus({ a: 'welle' });
  verdeckt();
  assert.equal(Z.spiel!.pause, true);
});

test('Antippen: mindestens 22 px, das nächste Ziel gewinnt', async () => {
  await starteErsatzstadt();
  Z.spiel!.geld = 100000;
  fuehreAus({ a: 'platziere', art: 'geschuetz', x: 0, y: 40 });
  fuehreAus({ a: 'platziere', art: 'geschuetz', x: 30, y: 40 });
  const s = schnappschuss(), [a, b] = s.einheiten, zoom = 0.5;       // 1 px = 2 m
  const bei = (dx: number) => trefferBei(s, a.x + dx / zoom, a.y, zoom)?.id;
  assert.equal(bei(-(TIPP_RADIUS - 0.5)), a.id);
  assert.equal(bei(-(TIPP_RADIUS + 0.5)), undefined);
  assert.equal(bei(6), a.id, 'näher an a');
  assert.equal(bei(9), b.id, 'näher an b, obwohl a zuerst in der Liste steht');
});
