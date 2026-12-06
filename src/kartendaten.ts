/* Kartendaten holen und in Weltkoordinaten (Meter) umwandeln: OpenStreetMap oder Ersatzstadt. */
import { KACHEL, SPEZIAL, SpezialTyp, WOHNFLAECHE_PRO_KOPF } from './balance.js';
import { Linie, mulberry32, nah, verbindeRinge } from './geometrie.js';

export interface RohHaus { pts: Linie; art?: string; etagen?: number; }
export interface Strasse { pts: Linie; w: number; }
export interface RohBruecke { pts: Linie; w: number; bahn?: boolean; }
export interface Poi { typ: SpezialTyp; x: number; y: number; }
/** Ein Stück Karte in Weltkoordinaten */
export interface Teil {
  haeuser: RohHaus[]; strassen: Strasse[]; bruecken: RohBruecke[];
  wasserFl: Linie[][]; wasserLin: Strasse[]; parks: Linie[]; pois: Poi[];
}
const leererTeil = (): Teil => ({ haeuser: [], strassen: [], bruecken: [], wasserFl: [], wasserLin: [], parks: [], pois: [] });

/* ---------- Ersatzstadt (ohne Netz), kachelweise und reproduzierbar ---------- */
export const flussY = (x: number) => 190 * Math.sin(x / 390) + 130;
const ERS = 112;
const ersLinie = (k: number) => k * ERS + (mulberry32(k * 7919 + 13)() - 0.5) * 24;

export function ersatzKachel(i: number, j: number): Teil {
  const x0 = i * KACHEL, y0 = j * KACHEL, x1 = x0 + KACHEL, y1 = y0 + KACHEL;
  const t = leererTeil();
  const f: Linie = []; for (let x = x0 - 30; x <= x1 + 30; x += 30) f.push([x, flussY(x)]);
  if (f.some(p => p[1] > y0 - 40 && p[1] < y1 + 40)) t.wasserLin.push({ pts: f, w: 48 });
  const k0 = Math.floor(x0 / ERS) - 1, k1 = Math.ceil(x1 / ERS) + 1, l0 = Math.floor(y0 / ERS) - 1, l1 = Math.ceil(y1 / ERS) + 1;
  for (let k = k0; k <= k1; k++) {
    const x = ersLinie(k); if (x < x0 || x >= x1) continue;
    const w = k % 4 === 0 ? 13 : 8;
    t.strassen.push({ pts: [[x, y0], [x, y1]], w });
    const fy = flussY(x);
    if (k % 3 === 0 && fy > y0 && fy < y1) t.bruecken.push({ pts: [[x, fy - 42], [x, fy + 42]], w: w + 2 });
  }
  for (let l = l0; l <= l1; l++) {
    const y = ersLinie(l); if (y < y0 || y >= y1) continue;
    t.strassen.push({ pts: [[x0, y], [x1, y]], w: l % 4 === 0 ? 13 : 8 });
  }
  for (let k = k0; k < k1; k++) for (let l = l0; l < l1; l++) {
    const bx = ersLinie(k), by = ersLinie(l);
    if (bx < x0 || bx >= x1 || by < y0 || by >= y1) continue;
    const r = mulberry32(k * 92821 + l * 68917 + 7);
    const xa = bx + 8, xb = ersLinie(k + 1) - 8, ya = by + 8, yb = ersLinie(l + 1) - 8, z = r();
    const haus = (x: number, y: number, w: number, h: number) => {
      if (Math.abs(y + h / 2 - flussY(x + w / 2)) < 36) return;
      t.haeuser.push({ pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], art: 'residential', etagen: 2 + Math.floor(r() * 4) });
    };
    if (z < 0.07) { t.parks.push([[xa, ya], [xb, ya], [xb, yb], [xa, yb]]); continue; }
    if (z < 0.13) {
      const w = xb - xa - 12, h = yb - ya - 12;
      t.haeuser.push({ pts: [[xa + 6, ya + 6], [xa + 6 + w, ya + 6], [xa + 6 + w, ya + 6 + h], [xa + 6, ya + 6 + h]], art: z < 0.1 ? 'commercial' : 'apartments', etagen: 4 });
      continue;
    }
    for (let x = xa; x < xb - 10;) { const w = 13 + r() * 12, d = 12 + r() * 7; if (x + w > xb) break; haus(x, ya, w, d); x += w + 1 + r() * 3; }
    for (let x = xa; x < xb - 10;) { const w = 13 + r() * 12, d = 12 + r() * 7; if (x + w > xb) break; haus(x, yb - d, w, d); x += w + 1 + r() * 3; }
    for (let y = ya + 22; y < yb - 32;) { const h = 12 + r() * 10, d = 12 + r() * 6; haus(xa, y, d, h); haus(xb - d, y, d, h); y += h + 2 + r() * 3; }
  }
  return t;
}

/* ---------- OpenStreetMap über Overpass ---------- */
export const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

export function overpassAnfrage([su, we, no, os]: number[]): string {
  const bb = `${su.toFixed(5)},${we.toFixed(5)},${no.toFixed(5)},${os.toFixed(5)}`;
  return `[out:json][timeout:90][bbox:${bb}];
(
  way["building"];
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|service|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"];
  way["railway"~"^(rail|light_rail|subway|tram)$"]["bridge"];
  way["natural"="water"];
  way["waterway"~"^(river|canal|riverbank|dock)$"];
  relation["natural"="water"];
  relation["waterway"="riverbank"];
  way["leisure"~"^(park|garden)$"];
  way["landuse"~"^(grass|forest|meadow|recreation_ground|cemetery)$"];
  nwr["amenity"~"^(police|townhall|hospital|fire_station|fuel)$"];
);
out geom qt;`;
}

export async function holeMitTimeout(url: string, opt: RequestInit, ms: number): Promise<Response> {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { ...opt, signal: ac.signal }); } finally { clearTimeout(t); }
}
let guterServer: string | null = null;
/** Fragt der Reihe nach mehrere Server ab; wiederholt bei Zeitüberschreitung oder Überlast einmal. */
export async function overpassHolen(q: string): Promise<{ elements: any[] }> {
  let fehler: unknown;
  const reihe = guterServer ? [guterServer, ...OVERPASS.filter(u => u !== guterServer)] : OVERPASS;
  for (const url of reihe) {
    for (let versuch = 0; versuch < 2; versuch++) {
      try {
        const res = await holeMitTimeout(url + '?data=' + encodeURIComponent(q), {}, 60000);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const json = await res.json();
        if (!json.elements) throw new Error('leere Antwort');
        guterServer = url; return json;
      } catch (e) { fehler = e; if (!/HTTP (5|429)|abort|leere/i.test(String(e))) break; }
    }
  }
  throw fehler || new Error('Overpass nicht erreichbar');
}

export async function sucheOrt(text: string): Promise<{ name: string; lat: number; lon: number }> {
  try {
    const r = await holeMitTimeout('https://photon.komoot.io/api/?limit=1&q=' + encodeURIComponent(text), {}, 12000);
    const j = await r.json(); const f = j.features && j.features[0];
    if (f) return { name: text, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
  } catch (e) { /* weiter mit Nominatim */ }
  const r = await holeMitTimeout('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=' + encodeURIComponent(text), {}, 12000);
  const j = await r.json();
  if (!j.length) throw new Error('Ort nicht gefunden');
  return { name: text, lat: +j[0].lat, lon: +j[0].lon };
}

/** OSM-Elemente → Teil in Metern um (lat0, lon0) */
export function osmZuTeil(elemente: any[], lat0: number, lon0: number): Teil {
  const kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
  const P = (lat: number, lon: number): [number, number] => [(lon - lon0) * kx, -(lat - lat0) * ky];
  const geo = (g: any[] | undefined): Linie => (g || []).filter(p => p && p.lat != null).map(p => P(p.lat, p.lon));
  const breite: Record<string, number> = { motorway: 16, trunk: 14, primary: 13, secondary: 11, tertiary: 9, unclassified: 7, residential: 7, living_street: 6, pedestrian: 6, service: 4 };
  const t = leererTeil();
  const mitte = (pts: Linie): [number, number] => { let x = 0, y = 0; for (const p of pts) { x += p[0]; y += p[1]; } return [x / pts.length, y / pts.length]; };
  const istSpezial = (a: any): a is SpezialTyp => typeof a === 'string' && a in SPEZIAL;
  for (const el of elemente) {
    const tg = el.tags || {};
    if (el.type === 'node') { if (istSpezial(tg.amenity)) { const [x, y] = P(el.lat, el.lon); t.pois.push({ typ: tg.amenity, x, y }); } continue; }
    if (el.type === 'way') {
      const pts = geo(el.geometry); if (pts.length < 2) continue;
      const zu = el.nodes ? el.nodes[0] === el.nodes[el.nodes.length - 1] : nah(pts[0], pts[pts.length - 1]);
      if (istSpezial(tg.amenity)) { const [x, y] = mitte(pts); t.pois.push({ typ: tg.amenity, x, y }); }
      const br = tg.bridge && tg.bridge !== 'no';
      if (tg.building) { if (zu && pts.length >= 4) t.haeuser.push({ pts: pts.slice(0, -1), art: tg.building, etagen: parseFloat(tg['building:levels']) }); }
      else if (tg.highway) { const w = breite[String(tg.highway).replace('_link', '')] || 6; if (br) t.bruecken.push({ pts, w: w + 2 }); else t.strassen.push({ pts, w }); }
      else if (tg.railway) { if (br) t.bruecken.push({ pts, w: 7, bahn: true }); }
      else if ((tg.natural === 'water' || tg.waterway === 'riverbank' || tg.waterway === 'dock') && zu) t.wasserFl.push([pts]);
      else if (tg.waterway === 'river' || tg.waterway === 'canal') t.wasserLin.push({ pts, w: parseFloat(tg.width) || (tg.waterway === 'river' ? 16 : 12) });
      else if ((tg.leisure || tg.landuse) && zu) t.parks.push(pts);
      continue;
    }
    if (el.type === 'relation') {
      if (istSpezial(tg.amenity) && el.bounds) { const [x, y] = P((el.bounds.minlat + el.bounds.maxlat) / 2, (el.bounds.minlon + el.bounds.maxlon) / 2); t.pois.push({ typ: tg.amenity, x, y }); }
      if ((tg.natural === 'water' || tg.waterway === 'riverbank') && el.members) {
        const ringe = verbindeRinge(el.members.filter((m: any) => m.type === 'way' && m.geometry).map((m: any) => geo(m.geometry)));
        if (ringe.length) t.wasserFl.push(ringe);
      }
    }
  }
  return t;
}

/* ---------- Einwohner schätzen ---------- */
const OHNE_BEWOHNER = new Set(('garage garages shed carport roof hut industrial warehouse retail commercial office church chapel cathedral mosque temple synagogue ' +
  'school university college kindergarten hospital train_station transportation parking service construction greenhouse barn farm_auxiliary stable ' +
  'kiosk toilets public civic government sports_hall sports_centre stadium bunker power transformer_tower water_tower ruins bridge grandstand pavilion ' +
  'cabin hangar silo storage_tank supermarket fire_station hotel boathouse gatehouse tower').split(' '));
const ETAGEN: Record<string, number> = { house: 2, detached: 2, semidetached_house: 2, terrace: 3, bungalow: 1, farm: 2, residential: 4, apartments: 5, dormitory: 4 };
/** Grundfläche × Stockwerke × 0,8 ÷ Wohnfläche pro Kopf; Gewerbe usw. ohne Bewohner */
export function schaetzeBewohner(h: { typ: unknown; art?: string; etagen?: number; flaeche: number }): number {
  if (h.typ) return 0;
  const art = h.art || 'yes';
  if (OHNE_BEWOHNER.has(art)) return 0;
  const et = h.etagen && h.etagen > 0 ? Math.min(h.etagen, 80) : (ETAGEN[art] || (h.flaeche > 600 ? 4 : h.flaeche > 150 ? 3 : 2));
  const wohnen = art in ETAGEN ? 1 : art === 'yes' ? (h.flaeche < 40 ? 0 : 0.65) : 0.3;
  return h.flaeche * et * 0.8 * wohnen / WOHNFLAECHE_PRO_KOPF;
}

/* ---------- Zwischenspeicher (IndexedDB, im Browser und im Worker) ---------- */
function idb(): Promise<IDBDatabase> {
  return new Promise((ok, nein) => {
    try {
      const r = indexedDB.open('sperrzone', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('staedte');
      r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error);
    } catch (e) { nein(e); }
  });
}
export async function cacheLesen(k: string): Promise<any> {
  try { const db = await idb(); return await new Promise(ok => { const q = db.transaction('staedte').objectStore('staedte').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); }); }
  catch (e) { return null; }
}
export async function cacheSchreiben(k: string, v: unknown): Promise<void> {
  try { const db = await idb(); db.transaction('staedte', 'readwrite').objectStore('staedte').put(v, k); } catch (e) { /* ohne Speicher weiter */ }
}
