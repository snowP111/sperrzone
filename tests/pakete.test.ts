import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { ORTE } from '../src/balance.js';
import { osmZuTeil } from '../src/kartendaten.js';
import { PAKETE, entpacke, packe, setzeLeser } from '../src/kartenpakete.js';
import { ladeUndStarte } from '../src/sim/lauf.js';
import { Z } from '../src/sim/zustand.js';

setzeLeser(async url => JSON.parse(await readFile(url, 'utf8')));

test('Jeder feste Ort außer der Ersatzstadt hat ein Paket', () => {
  for (const o of ORTE.filter(o => !o.ersatz)) assert.ok(PAKETE.some(p => p.lat === o.lat && p.lon === o.lon), o.name);
});

test('Packen und Entpacken erhält, was die Karte braucht', () => {
  const g = (lat: number, lon: number) => ({ lat, lon });
  const ecken = [g(48.15, 11.46), g(48.1502, 11.46), g(48.1502, 11.4603), g(48.15, 11.4603), g(48.15, 11.46)];
  const elemente = [
    { type: 'way', id: 1, nodes: [1, 2, 3, 4, 1], geometry: ecken, tags: { building: 'house', 'building:levels': '3', name: 'weg' } },
    { type: 'node', id: 2, lat: 48.151, lon: 11.461, tags: { amenity: 'fuel' } },
    { type: 'relation', id: 3, tags: { natural: 'water' }, members: [{ type: 'way', geometry: ecken }] },
  ];
  const vorher = osmZuTeil(elemente, 48.15, 11.46), nachher = osmZuTeil(entpacke(packe(elemente, 48.15, 11.46)), 48.15, 11.46);
  assert.equal(nachher.haeuser.length, 1);
  assert.equal(nachher.haeuser[0].etagen, 3);
  assert.equal(nachher.haeuser[0].pts.length, vorher.haeuser[0].pts.length);
  assert.equal(nachher.pois[0].typ, 'fuel');
  assert.equal(nachher.wasserFl.length, 1);
});

for (const ort of ORTE.filter(o => !o.ersatz)) {
  test(`${ort.name} lädt ohne Overpass`, async () => {
    const echt = globalThis.fetch;
    globalThis.fetch = async u => { throw new Error('Netzabfrage: ' + u); };
    try {
      await ladeUndStarte(ort.name, ort, () => {});
      const st = Z.stadt!;
      assert.equal([...st.kacheln.values()].filter(s => s === 'fehler').length, 0);
      assert.ok(st.haeuser.length > 500, 'Häuser: ' + st.haeuser.length);
      assert.ok(st.bruecken.length + st.pois.length > 0);
      assert.ok(Z.buerger.length > 300, 'Einwohner: ' + Z.buerger.length);
    } finally { globalThis.fetch = echt; }
  });
}

test('Stadtwechsel mitten im Laden: die neue Stadt lädt trotzdem fertig', async () => {
  const [a, b] = ORTE.filter(o => !o.ersatz), echt = globalThis.fetch;
  globalThis.fetch = async u => { throw new Error('Netzabfrage: ' + u); };
  try {
    void ladeUndStarte(a.name, a, () => {}).catch(() => {});
    await new Promise(r => setTimeout(r, 5));
    const zeit = new Promise<never>((_, nein) => setTimeout(() => nein(new Error('lädt endlos')), 15000).unref());
    await Promise.race([ladeUndStarte(b.name, b, () => {}), zeit]);
    assert.equal(Z.stadt!.name, b.name);
  } finally { globalThis.fetch = echt; }
});
