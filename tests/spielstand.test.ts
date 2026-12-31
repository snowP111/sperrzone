import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, test } from 'node:test';
import { serialize } from 'node:v8';
import { DT, ORTE } from '../src/balance.js';
import { setzeLeser } from '../src/kartenpakete.js';
import { ladeStandUndStarte, ladeUndStarte, standAuftrag } from '../src/sim/lauf.js';
import { fuehreAus, schritt, stuerzeEin } from '../src/sim/spiel.js';
import { STAND_VERSION, Stand, erstelleStand, pruefeStand } from '../src/sim/spielstand.js';
import { neueFelder } from '../src/sim/wegfeld.js';
import { Z } from '../src/sim/zustand.js';
import { Ablage, listeStaende, liesStand, loescheStand, setzeAblage, speichereStand } from '../src/spielstaende.js';
import { karteRuhig, spieleWelle, starteErsatzstadt, weiter } from './hilfen.js';
import { gleicherZufall, lage } from './lage.js';

setzeLeser(async url => JSON.parse(await readFile(url, 'utf8')));
after(() => setzeAblage(null));

function speicher(): Ablage & { daten: Map<string, unknown>; voll: boolean } {
  const daten = new Map<string, unknown>();
  const a = {
    daten, voll: false,
    lies: async (k: string) => structuredClone(daten.get(k)),
    alle: async () => [...daten].map(([k, v]) => [k, structuredClone(v)] as [string, unknown]),
    schreibe: async (k: string, v: unknown) => { if (a.voll) throw Object.assign(new Error('voll'), { name: 'QuotaExceededError' }); daten.set(k, structuredClone(v)); },
    loesche: async (k: string) => { daten.delete(k); },
  };
  return a;
}
/** Spielt zwei Runden und richtet alles an, was ein Stand behalten muss. */
async function vorbereiteteStadt(): Promise<void> {
  const sp = Z.spiel!; sp.geld = 100000;
  fuehreAus({ a: 'platziere', art: 'safezone', x: 0, y: -60 });
  for (const [art, x, y] of [['geschuetz', 60, 40], ['sniper', 75, 55], ['granatwerfer', 50, 65], ['flammenwerfer', -60, 30], ['minen', -120, 0]] as const) fuehreAus({ a: 'platziere', art, x, y });
  fuehreAus({ a: 'linie', art: 'barrikade', x1: 130, y1: -300, x2: 130, y2: -265 });
  fuehreAus({ a: 'linie', art: 'patrouille', x1: -112, y1: 60, x2: -112, y2: 130 });
  fuehreAus({ a: 'verbessere', id: Z.einheiten[0].id });
  spieleWelle(); await weiter();
  Z.spiel!.runde = 5;                                   // Nester
  spieleWelle(); await weiter();
  for (const h of Z.stadt!.haeuser.filter(h => h.steht && !h.typ && Math.hypot(h.cx, h.cy) < 300).slice(0, 3)) stuerzeEin(h, 1);
  const brennt = Z.stadt!.haeuser.find(h => h.steht && !h.typ && Math.hypot(h.cx, h.cy) < 300)!;
  brennt.brennt = 6; Z.brennend.push(brennt);
  const bruecke = Z.stadt!.bruecken.find(b => Math.hypot(b.pts[0][0], b.pts[0][1]) < Z.spiel!.radius)!;
  Z.spiel!.geld = 100000;
  const m = [(bruecke.pts[0][0] + bruecke.pts[1][0]) / 2, (bruecke.pts[0][1] + bruecke.pts[1][1]) / 2];
  fuehreAus({ a: 'platziere', art: 'sprengung', x: m[0], y: m[1] });
  for (let i = 0; i < 80; i++) schritt(DT);
  fuehreAus({ a: 'platziere', art: 'luftschlag', x: 150, y: 150 });     // Zünder läuft noch
}
// Wegfelder sind abgeleitet und nicht Teil des Stands: beide Läufe rechnen sie neu
const welleSchritte = () => gleicherZufall(() => { neueFelder(); Z.ffSchutzAlt = true; fuehreAus({ a: 'welle' }); for (let i = 0; i < 600; i++) schritt(DT); return lage(); });

test('Speichern, laden und weiterspielen ergibt dieselbe Lage', async () => {
  await starteErsatzstadt('schwer');
  await vorbereiteteStadt();
  assert.ok(Z.zombies.length && Z.nester.length && Z.einheiten.length && Z.zonen.length, 'es gibt etwas zu vergleichen');
  assert.ok(Z.stadt!.bruecken.some(b => !b.ganz), 'eine Brücke ist gesprengt');
  const ablage = speicher(); setzeAblage(ablage);
  await karteRuhig();
  const stand = erstelleStand();
  assert.equal(await speichereStand(stand), null);
  const vorher = lage(), weitergespielt = welleSchritte();

  const geladen = await liesStand('ersatzstadt') as Stand;
  assert.equal(pruefeStand(geladen), 'ok');
  await ladeStandUndStarte(geladen, () => {});
  Z.meldungen = [];
  assert.deepEqual(lage(), vorher);
  assert.deepEqual(welleSchritte(), weitergespielt);
  console.log(`# Spielstand Ersatzstadt, Runde ${stand.runde}: ${(serialize(stand).byteLength / 1024).toFixed(0)} KB, ${Z.buerger.length} Einwohnerpunkte`);
});

test('Gespeichert wird zu Beginn jeder Vorbereitung, nicht in der Welle', async () => {
  await starteErsatzstadt();
  assert.ok('speichere' in standAuftrag()!);
  assert.equal(standAuftrag(), null);
  fuehreAus({ a: 'platziere', art: 'safezone', x: 0, y: -60 });
  assert.equal(standAuftrag(), null, 'Bauen allein speichert nicht');
  spieleWelle();
  assert.equal(standAuftrag(), null);
  await weiter();
  const a = standAuftrag()!;
  assert.ok('speichere' in a && a.speichere.runde === 2);
});

test('Nach dem Atomschlag verschwindet der Stand', async () => {
  await starteErsatzstadt(); standAuftrag();
  Z.buerger = []; schritt(DT);
  assert.equal(Z.spiel!.phase, 'ende');
  assert.deepEqual(standAuftrag(), { loesche: 'Ersatzstadt' });
  const ablage = speicher(); setzeAblage(ablage);
  ablage.daten.set('ersatzstadt', {});
  await loescheStand('Ersatzstadt');
  assert.equal(ablage.daten.size, 0);
});

test('Kaputter, zu alter und zu neuer Stand werden erkannt', async () => {
  await starteErsatzstadt();
  const gut = erstelleStand();
  assert.equal(pruefeStand(gut), 'ok');
  for (const kaputt of [undefined, null, 7, 'x', {}, { version: STAND_VERSION }, { ...gut, spiel: null }, { ...gut, buerger: [1, 2] },
    { ...gut, einheiten: [{ art: 'toString' }] }, { ...gut, kacheln: [] }, { ...gut, spiel: { ...gut.spiel, radius: NaN } }])
    assert.equal(pruefeStand(kaputt), 'kaputt');
  assert.equal(pruefeStand({ ...gut, version: STAND_VERSION - 1 }), 'alt');
  assert.equal(pruefeStand({ ...gut, version: STAND_VERSION + 1 }), 'neu');
  const ablage = speicher(); setzeAblage(ablage);
  ablage.daten.set('muell', 'Unsinn'); ablage.daten.set('ersatzstadt', gut);
  const liste = await listeStaende();
  assert.deepEqual(liste.map(e => [e.schluessel, e.befund]), [['ersatzstadt', 'ok'], ['muell', 'kaputt']]);
});

test('Voller Speicher: klare Meldung, der alte Stand bleibt', async () => {
  await starteErsatzstadt();
  const ablage = speicher(); setzeAblage(ablage);
  await speichereStand(erstelleStand(1));
  ablage.voll = true;
  assert.match((await speichereStand(erstelleStand(2)))!, /voll/);
  assert.equal((await liesStand('ersatzstadt') as Stand).zeit, 1);
});

test('Privates Fenster ohne Speicher: nichts wirft', async () => {
  setzeAblage(null);                                    // echter Unterbau, in Node ohne indexedDB
  await starteErsatzstadt();
  assert.match((await speichereStand(erstelleStand()))!, /nicht zu/);
  assert.deepEqual(await listeStaende(), []);
  assert.equal(await liesStand('ersatzstadt'), undefined);
  await loescheStand('Ersatzstadt');
});

test('Feste Stadt aus dem Kartenpaket; ohne Karte bleibt der Stand', async () => {
  const ort = ORTE.find(o => o.name.startsWith('New York'))!;
  await ladeUndStarte(ort.name, ort, () => {});
  await karteRuhig();
  const stand = erstelleStand(), vorher = (Z.meldungen = [], lage());
  console.log(`# Spielstand ${ort.name}, Runde 1: ${(serialize(stand).byteLength / 1024).toFixed(0)} KB, ${Z.buerger.length} Einwohnerpunkte`);
  await ladeStandUndStarte(stand, () => {});
  Z.meldungen = [];
  assert.deepEqual(lage(), vorher);
  const holen = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('kein Netz'); };
  try {
    const fern = { ...stand, lat0: 1, lon0: 1 };        // kein Paket, also Overpass
    await assert.rejects(ladeStandUndStarte(fern, () => {}), /nicht erreichbar/);
    assert.equal(Z.spiel, null);
  } finally { globalThis.fetch = holen; }
});
