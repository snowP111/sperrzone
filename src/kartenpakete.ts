/* Feste Kartenpakete: vorab aus OpenStreetMap erzeugte Kacheln, die mit dem Spiel ausgeliefert werden.
   Erzeugen: npm run karten. Daten © OpenStreetMap-Mitwirkende (ODbL). Kein DOM. */
import { SPEZIAL } from './balance.js';
import { Punkt, abstandSegment } from './geometrie.js';

export interface Paket { ordner: string; lat: number; lon: number; }
export const PAKETE: Paket[] = [
  { ordner: 'muenchen-pasing', lat: 48.1497, lon: 11.4613 },
  { ordner: 'oradea-unirii',   lat: 47.0553, lon: 21.9289 },
  { ordner: 'new-york-midtown', lat: 40.7549, lon: -73.9840 },
];
/** Kacheln je Achse: PAKET_VON bis PAKET_BIS, also 4 × 4 Kacheln (4,8 km Kantenlänge) */
export const PAKET_VON = -2, PAKET_BIS = 1;

/* ---------- Packformat ---------- */
const GRAD = 2e5;          // Koordinatenraster ≈ 0,5 m
const GLAETTEN = 0.6;      // Stützpunkte, die weniger abweichen (m), entfallen
const TAGS = ['building', 'building:levels', 'highway', 'bridge', 'railway', 'natural', 'waterway', 'width', 'leisure', 'landuse', 'amenity'];
type Tags = Record<string, string>;
type Zahlen = number[];    // [Δlat, Δlon, …] gegenüber dem vorigen Punkt
type Eintrag = [0, number, Tags, Zahlen] | [1, number, Tags, Zahlen] | [2, number, Tags, Zahlen | 0, Zahlen[]];
export interface Packung { v: 1; o: [number, number]; e: Eintrag[]; }

function glaette(p: Punkt[]): Punkt[] {
  if (p.length < 3) return p;
  const bleibt = new Uint8Array(p.length); bleibt[0] = bleibt[p.length - 1] = 1;
  const offen: [number, number][] = [[0, p.length - 1]];
  while (offen.length) {
    const [a, b] = offen.pop()!;
    // Grad → Meter, grob (Länge mit 0,7 gestaucht): reicht für die Toleranz
    const m = (q: Punkt): Punkt => [q[1] * 111000 * 0.7 / GRAD, q[0] * 111000 / GRAD];
    let max = GLAETTEN, k = -1;
    for (let i = a + 1; i < b; i++) { const [x, y] = m(p[i]); const d = abstandSegment(x, y, m(p[a]), m(p[b])); if (d > max) { max = d; k = i; } }
    if (k >= 0) { bleibt[k] = 1; offen.push([a, k], [k, b]); }
  }
  return p.filter((_, i) => bleibt[i]);
}

/** OSM-Elemente → Packung; behält nur, was osmZuTeil auswertet. */
export function packe(elemente: any[], lat0: number, lon0: number): Packung {
  const o: [number, number] = [Math.round(lat0 * GRAD), Math.round(lon0 * GRAD)];
  let la = o[0], lo = o[1];
  const folge = (p: Punkt[]): Zahlen => p.flatMap(([a, b]) => { const d = [a - la, b - lo]; la = a; lo = b; return d; });
  const linie = (g: any[] | undefined): Zahlen => folge(glaette((g || []).filter(p => p && p.lat != null).map(p => [Math.round(p.lat * GRAD), Math.round(p.lon * GRAD)] as Punkt)));
  const e: Eintrag[] = [];
  for (const el of elemente) {
    const tags: Tags = {};
    for (const k of TAGS) if (el.tags?.[k] != null) tags[k] = el.tags[k];
    if (tags.amenity && !(tags.amenity in SPEZIAL)) delete tags.amenity;
    if (el.type === 'node') { if (tags.amenity) e.push([0, el.id, { amenity: tags.amenity }, linie([el])]); }
    else if (el.type === 'way') e.push([1, el.id, tags, linie(el.geometry)]);
    else if (el.type === 'relation') {
      const b = el.bounds;
      e.push([2, el.id, tags, b ? linie([{ lat: b.minlat, lon: b.minlon }, { lat: b.maxlat, lon: b.maxlon }]) : 0,
        (el.members || []).filter((m: any) => m.type === 'way' && m.geometry).map((m: any) => linie(m.geometry))]);
    }
  }
  return { v: 1, o, e };
}

/** Packung → Elemente in der Form der Overpass-Antwort (`out geom`) */
export function entpacke(p: Packung): any[] {
  let [la, lo] = p.o;
  const linie = (z: Zahlen) => {
    const out: { lat: number; lon: number }[] = [];
    for (let i = 0; i < z.length; i += 2) { la += z[i]; lo += z[i + 1]; out.push({ lat: la / GRAD, lon: lo / GRAD }); }
    return out;
  };
  return p.e.map(x => {
    const [art, id, tags] = x;
    if (art === 0) return { type: 'node', id, tags, ...linie(x[3])[0] };
    if (art === 1) return { type: 'way', id, tags, geometry: linie(x[3]) };
    const b = x[3] ? linie(x[3]) : null;
    return { type: 'relation', id, tags, bounds: b ? { minlat: b[0].lat, minlon: b[0].lon, maxlat: b[1].lat, maxlon: b[1].lon } : undefined,
      members: x[4].map(z => ({ type: 'way', geometry: linie(z) })) };
  });
}

/* ---------- Laden ---------- */
type Leser = (url: URL) => Promise<Packung>;
let lesen: Leser = async url => {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 30000);
  try { const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
};
/** Für Tests und Werkzeuge in Node, wo fetch keine Dateien liest */
export function setzeLeser(l: Leser): void { lesen = l; }

const unterwegs = new Map<string, Promise<any[] | null>>();
/** Elemente einer Kachel aus dem Paket, sonst null (dann lädt der Aufrufer über Overpass).
    Mehrfach aufrufbar: Der erste Aufruf startet den Abruf, der nächste mit `abholen` gibt den Speicher frei. */
export function paketKachel(lat0: number, lon0: number, i: number, j: number, abholen = false): Promise<any[] | null> {
  const p = PAKETE.find(p => Math.abs(p.lat - lat0) < 1e-6 && Math.abs(p.lon - lon0) < 1e-6);
  if (!p || i < PAKET_VON || i > PAKET_BIS || j < PAKET_VON || j > PAKET_BIS) return Promise.resolve(null);
  const pfad = `${p.ordner}/${i}_${j}.json`;
  let lauf = unterwegs.get(pfad);
  if (!lauf) {
    lauf = lesen(new URL('../karten/' + pfad, import.meta.url)).then(entpacke)
      .catch(e => { console.warn('Kartenpaket', pfad, e); return null; });
    unterwegs.set(pfad, lauf);
  }
  if (abholen) unterwegs.delete(pfad);
  return lauf;
}
