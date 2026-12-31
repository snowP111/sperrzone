/* Spielstand: hält fest, was vom frisch geladenen Kartenbild abweicht, und baut es wieder auf.
   Die Karte selbst kommt beim Laden neu aus dem Kartenpaket oder von Overpass. Kein DOM. */
import { EINHEIT, R_MAX, SCHWIERIGKEITEN, SPEZIAL, Schwierigkeit, SpezialTyp, ZTYP } from '../balance.js';
import { leereSchwachstellen } from './schwachstellen.js';
import { berechneStuetzpunkte, zielFuerSprengung } from './spiel.js';
import { neuBerechnen, neueFelder, felder } from './wegfeld.js';
import { berechneZelle, setzeKreis } from './welt.js';
import { Buerger, Einheit, Feuer, Haus, Nest, Spiel, Z, Zombie, Zone, bauArt, bauVon, sende, wasser } from './zustand.js';

/** Hochzählen, sobald sich der Aufbau ändert: ältere Stände meldet das Spiel dann als zu alt. */
export const STAND_VERSION = 1;

/** Was das Hauptmenü zeigt */
export interface StandKopf { version: number; name: string; runde: number; schwierigkeit: Schwierigkeit; zeit: number; }
export interface Stand extends StandKopf {
  lat0: number; lon0: number; ersatz: boolean;
  spiel: Spiel;
  stadt: { faktor: number; rest: number; einwohnerEcht: number };
  kacheln: string[];
  haeuser: Int32Array;                 // je Haus: x, y (cm), Bewohner, besiedelt
  schutt: [number, number, number, number][];          // x, y, Fallrichtung
  brennend: [number, number, number][];                // x, y, Restzeit
  spezial: [number, number, SpezialTyp, number][];     // x, y, Art, Abklingzeit
  bruecken: [number, number][];                        // gesprengt
  buerger: Float64Array; zombies: Float64Array;
  einheiten: (Einheit & { zielNr: number })[]; zonen: Zone[]; nester: Nest[]; feuer: Feuer[];
  zuender: { art: 'lunte' | 'luft'; x: number; y: number; t: number; dauer: number }[];
  wuerfe: { x0: number; y0: number; x1: number; y1: number; t: number; dauer: number; art: 'b' | 'u' | 'z'; ziel: number }[];
  naechsteId: number; spUhr: number; ffBeuteUhr: number;
}

export const standSchluessel = (name: string) => name.trim().toLowerCase();
const BFELDER = 12, ZFELDER = 13, HFELDER = 4;
/* Häuser und Brücken werden über ihre Lage wiedererkannt, nicht über die Reihenfolge des Ladens */
const cm = (v: number) => Math.round(v * 100);
const lage = (x: number, y: number) => cm(x) + ',' + cm(y);
const hausLage = (h: Haus): [number, number] => [cm(h.cx), cm(h.cy)];

/** Momentaufnahme des laufenden Spiels (nur eigene Kopien, nichts zeigt mehr in die Simulation). */
export function erstelleStand(zeit = Date.now()): Stand {
  const sp = Z.spiel!, st = Z.stadt!;
  const zombieNr = new Map(Z.zombies.map((z, i) => [z, i])), buergerNr = new Map(Z.buerger.map((c, i) => [c, i]));
  const buerger = new Float64Array(Z.buerger.length * BFELDER);
  Z.buerger.forEach((c, i) => buerger.set([c.x, c.y, c.hx, c.hy, c.zust, c.t, c.v, c.scan, c.wt, c.wx, c.wy, c.gefahr ? zombieNr.get(c.gefahr) ?? -1 : -1], i * BFELDER));
  const zombies = new Float64Array(Z.zombies.length * ZFELDER);
  Z.zombies.forEach((z, i) => zombies.set([z.x, z.y, z.typ, z.hp, z.max, z.cd, z.wcd, z.buff, z.scan, z.wx, z.wy, z.wt, z.ziel ? buergerNr.get(z.ziel) ?? -1 : -1], i * ZFELDER));
  const haeuser = new Int32Array(st.haeuser.length * HFELDER);
  st.haeuser.forEach((h, i) => haeuser.set([...hausLage(h), h.bewohner, h.besiedelt ? 1 : 0], i * HFELDER));
  const zielNr = (w: typeof Z.wuerfe[number]) => w.art === 'b' ? buergerNr.get(w.ziel) ?? -1 : (w.art === 'u' ? Z.einheiten : Z.zonen).indexOf(w.ziel);
  return {
    version: STAND_VERSION, name: st.name, runde: sp.runde, schwierigkeit: sp.schwierigkeit, zeit,
    lat0: st.lat0, lon0: st.lon0, ersatz: st.ersatz,
    spiel: structuredClone(sp),
    stadt: { faktor: st.faktor, rest: st.rest, einwohnerEcht: st.einwohnerEcht },
    kacheln: [...st.kacheln].filter(([, s]) => s === 'ok').map(([k]) => k),
    haeuser,
    schutt: st.haeuser.filter(h => !h.steht).map(h => [...hausLage(h), h.fx || 0, h.fy || 0]),
    brennend: Z.brennend.map(h => [...hausLage(h), h.brennt]),
    spezial: st.spezial.map(h => [...hausLage(h), h.typ!, h.cd || 0]),
    bruecken: st.bruecken.filter(b => !b.ganz).map(b => [cm(b.pts[0][0]), cm(b.pts[0][1])]),
    buerger, zombies,
    // Stützpunkt wird neu berechnet; das Ziel (Flammenwerfer) wird zur Nummer des Zombies
    einheiten: structuredClone(Z.einheiten.map(({ sp, ziel, ...u }) => ({ ...u, zielNr: ziel ? zombieNr.get(ziel) ?? -1 : -1 }))),
    zonen: structuredClone(Z.zonen), nester: structuredClone(Z.nester), feuer: structuredClone(Z.feuer),
    zuender: Z.effekte.filter(e => (e.art === 'lunte' || e.art === 'luft') && !e.gezuendet).map(e => ({ art: e.art as 'lunte' | 'luft', x: e.x, y: e.y, t: e.t, dauer: e.dauer })),
    wuerfe: Z.wuerfe.map(w => ({ x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1, t: w.t, dauer: w.dauer, art: w.art, ziel: zielNr(w) })),
    naechsteId: Z.naechsteId, spUhr: Z.spUhr, ffBeuteUhr: Z.ffBeuteUhr,
  };
}

/* ---------- Prüfen ---------- */
export type Befund = 'ok' | 'kaputt' | 'alt' | 'neu';
const zahl = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const zahlen = (o: any, ...felder: string[]) => !!o && felder.every(f => zahl(o[f]));
const liste = (v: unknown, gut: (e: any) => boolean) => Array.isArray(v) && v.every(gut);
const tupel = (n: number) => (e: unknown) => Array.isArray(e) && e.length === n;
const punkte = (v: unknown, felder: number) => v instanceof Float64Array && v.length % felder === 0 && v.every(Number.isFinite);

/** Ist der Stand lesbar? Alles, was beim Aufbauen oder Weiterspielen abstürzen könnte, zählt als kaputt. */
export function pruefeStand(o: any): Befund {
  if (!o || typeof o !== 'object' || !zahl(o.version)) return 'kaputt';
  if (o.version < STAND_VERSION) return 'alt';
  if (o.version > STAND_VERSION) return 'neu';
  try {
    const sp = o.spiel;
    const gut = typeof o.name === 'string' && o.name.length > 0 && zahlen(o, 'lat0', 'lon0', 'runde', 'zeit', 'naechsteId', 'spUhr', 'ffBeuteUhr')
      && typeof o.ersatz === 'boolean' && SCHWIERIGKEITEN.includes(o.schwierigkeit)
      && zahlen(sp, 'runde', 'radius', 'geld', 'wellenZeit', 'tempo', 'takt', 'safezoneFrei', 'tote', 'besiegt', 'maxEinw', 'rundeStartEinw', 'uhr', 'zonenNr', 'zaeh', 'naechsterRadius')
      && sp.phase === 'planung' && SCHWIERIGKEITEN.includes(sp.schwierigkeit) && sp.radius > 0 && sp.radius <= R_MAX
      && Array.isArray(sp.warteschlange) && typeof sp.gesehen === 'object' && sp.gesehen !== null
      && zahlen(o.stadt, 'faktor', 'rest', 'einwohnerEcht') && o.stadt.faktor >= 1
      && liste(o.kacheln, k => typeof k === 'string' && /^-?\d+,-?\d+$/.test(k)) && o.kacheln.length > 0
      && o.haeuser instanceof Int32Array && o.haeuser.length % HFELDER === 0
      && liste(o.schutt, tupel(4)) && liste(o.brennend, tupel(3)) && liste(o.spezial, e => tupel(4)(e) && Object.hasOwn(SPEZIAL, (e as unknown[])[2] as string)) && liste(o.bruecken, tupel(2))
      && punkte(o.buerger, BFELDER) && punkte(o.zombies, ZFELDER)
      && o.zombies.every((v: number, i: number) => i % ZFELDER !== 2 || !!ZTYP[v])
      && liste(o.einheiten, u => zahlen(u, 'id', 'x', 'y', 'stufe', 'hp', 'cd', 'ax', 'ay', 'winkel', 'rot', 'zr', 'investiert') && Object.hasOwn(EINHEIT, u.art)
        && u.stufe >= 1 && u.stufe <= 3
        && (u.art !== 'patrouille' || (zahlen(u, 'x1', 'y1', 'x2', 'y2') && liste(u.soldaten, s => zahlen(s, 't', 'r', 'hp', 'cd', 'x', 'y'))))
        && (u.art !== 'minen' || liste(u.minen, m => zahlen(m, 'x', 'y')))
        && (!EINHEIT[u.art as keyof typeof EINHEIT].bau || (zahlen(u, 'x1', 'y1', 'x2', 'y2') && liste(u.zellen, zahl))))
      && liste(o.zonen, z => zahlen(z, 'id', 'nr', 'x', 'y', 'r', 'hp', 'max', 'wachen', 'kap', 'anzahl', 'cd', 'leck'))
      && liste(o.nester, n => zahlen(n, 'id', 'x', 'y', 'r', 'hp', 'max', 'uhr'))
      && liste(o.feuer, f => zahlen(f, 'x', 'y', 'r', 't', 'dauer'))
      && liste(o.zuender, z => zahlen(z, 'x', 'y', 't', 'dauer') && (z.art === 'lunte' || z.art === 'luft'))
      && liste(o.wuerfe, w => zahlen(w, 'x0', 'y0', 'x1', 'y1', 't', 'dauer', 'ziel'));
    return gut ? 'ok' : 'kaputt';
  } catch { return 'kaputt'; }
}

/* ---------- Aufbauen ---------- */
/** Legt den Stand über die frisch geladene Karte. Voraussetzung: seine Kacheln sind geladen, Z.spiel ist leer. */
export function wendeStandAn(s: Stand): void {
  const st = Z.stadt!;
  Object.assign(st, s.stadt);

  const nachLage = new Map<string, Haus[]>();
  for (const h of st.haeuser) { const k = hausLage(h).join(); const l = nachLage.get(k); if (l) l.push(h); else nachLage.set(k, [h]); }
  const haus = (x: number, y: number) => nachLage.get(x + ',' + y)?.[0];
  const genommen = new Map<string, number>();         // zwei Häuser an derselben Stelle: der Reihe nach
  for (let i = 0; i < s.haeuser.length; i += HFELDER) {
    const k = s.haeuser[i] + ',' + s.haeuser[i + 1], n = genommen.get(k) || 0, h = nachLage.get(k)?.[n];
    genommen.set(k, n + 1);
    if (h) { h.bewohner = s.haeuser[i + 2]; h.besiedelt = s.haeuser[i + 3] === 1; }
  }

  const vorher = new Map(st.spezial.map(h => [h, h.typ]));
  for (const h of st.spezial) h.typ = null;
  st.spezial = [];
  for (const [x, y, typ, cd] of s.spezial) { const h = haus(x, y); if (h) { h.typ = typ; h.cd = cd; st.spezial.push(h); } }
  const geaendert = new Set<Haus>();
  for (const [h, typ] of vorher) if (h.typ !== typ) geaendert.add(h);
  for (const h of st.spezial) if (vorher.get(h) !== h.typ) geaendert.add(h);
  for (const [x, y, fx, fy] of s.schutt) {
    const h = haus(x, y); if (!h) continue;
    h.steht = false; h.fx = fx; h.fy = fy; geaendert.add(h);
    for (const i of h.zellen) berechneZelle(i);
  }
  Z.brennend = [];
  for (const [x, y, rest] of s.brennend) { const h = haus(x, y); if (h) { h.brennt = rest; Z.brennend.push(h); } }
  for (const h of geaendert) sende({ t: 'haus', idx: h.idx, steht: h.steht, fx: h.fx, fy: h.fy, typ: h.typ });

  const weg = new Set(s.bruecken.map(b => b.join()));
  for (const b of st.bruecken) {
    if (!weg.has(lage(b.pts[0][0], b.pts[0][1]))) continue;
    b.ganz = false;
    for (const i of b.zellen) berechneZelle(i);
    sende({ t: 'bruecke', idx: b.idx, ganz: false, ueberWasser: b.zellen.some(i => wasser[i] === 1) });
  }

  Z.spiel = { ...structuredClone(s.spiel), pause: false };
  const b = s.buerger, z = s.zombies;
  Z.buerger = Array.from({ length: b.length / BFELDER }, (_, i): Buerger => {
    const [x, y, hx, hy, zust, t, v, scan, wt, wx, wy] = b.subarray(i * BFELDER, (i + 1) * BFELDER);
    return { x, y, hx, hy, zust: zust as 0 | 1 | 2, t, v, scan, gefahr: null, wt, wx, wy, weg: false };
  });
  Z.zombies = Array.from({ length: z.length / ZFELDER }, (_, i): Zombie => {
    const [x, y, typ, hp, max, cd, wcd, buff, scan, wx, wy, wt, ziel] = z.subarray(i * ZFELDER, (i + 1) * ZFELDER);
    return { x, y, typ, hp, max, cd, wcd, buff, scan, ziel: Z.buerger[ziel] ?? null, wx, wy, wt, weg: false };
  });
  Z.buerger.forEach((c, i) => { c.gefahr = Z.zombies[b[i * BFELDER + 11]] ?? null; });

  Z.einheiten = structuredClone(s.einheiten).map(({ zielNr, ...u }) => ({ ...u, ziel: Z.zombies[zielNr] ?? null }));
  Z.zonen = structuredClone(s.zonen); Z.nester = structuredClone(s.nester); Z.feuer = structuredClone(s.feuer);
  bauVon.fill(0); bauArt.fill(0); Z.bauNachId.clear();
  for (const u of Z.einheiten) {
    const bau = EINHEIT[u.art].bau; if (!bau) continue;
    for (const i of u.zellen!) { bauVon[i] = u.id; bauArt[i] = bau; }
    Z.bauNachId.set(u.id, u);
  }
  berechneStuetzpunkte();
  setzeKreis(Z.spiel.radius);
  Z.effekte = s.zuender.map(e => ({ ...e, ziel: e.art === 'lunte' ? zielFuerSprengung(e.x, e.y) : undefined }));
  Z.wuerfe = s.wuerfe.flatMap(w => { const ziel = (w.art === 'b' ? Z.buerger : w.art === 'u' ? Z.einheiten : Z.zonen)[w.ziel]; return ziel ? [{ ...w, ziel }] : []; });
  Z.faelle = []; Z.meldungen = [];
  Z.naechsteId = s.naechsteId; Z.spUhr = s.spUhr; Z.ffBeuteUhr = s.ffBeuteUhr;
  leereSchwachstellen();
  neueFelder();
  Z.ffSchutzAlt = true;
  neuBerechnen(felder.beute!, true);
}
