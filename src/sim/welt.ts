/* Welt: Stadt laden (in Kacheln), Raster füllen, besondere Gebäude verteilen. */
import { BK, CELL, GW, KACHEL, MAX_PUNKTE, R_MAX, SPEZIAL, SpezialTyp } from '../balance.js';
import { bbox, flaecheZentrum, fuelleLinie, fuellePoly, mulberry32, zelle } from '../geometrie.js';
import { Teil, cacheLesen, cacheSchreiben, ersatzKachel, osmZuTeil, overpassAnfrage, overpassHolen, schaetzeBewohner } from '../kartendaten.js';
import { paketKachel } from '../kartenpakete.js';
import type { BrueckeBild, HausBild } from '../protokoll.js';
import { Haus, Stadt, Z, bauArt, bauVon, begehbar, brueckeVon, hausVon, imKreis, melde, sende, wasser } from './zustand.js';
import { besiedleNeu } from './spiel.js';
import { neuBerechnenBeute } from './wegfeld.js';

export const BW = Math.ceil(2 * R_MAX / BK);
let eimer: Haus[][] = [];

export function berechneZelle(i: number): void {
  const st = Z.stadt!, br = brueckeVon[i], b = hausVon[i];
  if (wasser[i] && !(br && st.bruecken[br - 1].ganz)) begehbar[i] = 0;
  else if (b && st.haeuser[b - 1].steht) begehbar[i] = 2;
  else begehbar[i] = 1;
}

/** Trägt nur den neuen Ring in imKreis ein (der Radius wächst nur). */
export function setzeKreis(R: number): void {
  const R2 = R * R, alt2 = Z.kreisR * Z.kreisR, n = Math.ceil(R / CELL) + 1, c = GW / 2;
  for (let gy = Math.max(0, c - n); gy < Math.min(GW, c + n); gy++) {
    const y = (gy + 0.5) * CELL - R_MAX;
    for (let gx = Math.max(0, c - n); gx < Math.min(GW, c + n); gx++) {
      const x = (gx + 0.5) * CELL - R_MAX, d2 = x * x + y * y;
      if (d2 <= R2 && d2 > alt2 - 1) imKreis[gy * GW + gx] = 1;
    }
  }
  Z.kreisR = R;
}

export function haeuserNahe(x: number, y: number, r: number, fn: (h: Haus) => void): void {
  const a = Math.max(0, ((x - r + R_MAX) / BK) | 0), b = Math.min(BW - 1, ((x + r + R_MAX) / BK) | 0);
  const c = Math.max(0, ((y - r + R_MAX) / BK) | 0), d = Math.min(BW - 1, ((y + r + R_MAX) / BK) | 0);
  for (let gy = c; gy <= d; gy++) for (let gx = a; gx <= b; gx++) {
    const l = eimer[gy * BW + gx]; if (!l) continue;
    for (const h of l) { const dx = h.cx - x, dy = h.cy - y; if (dx * dx + dy * dy <= r * r) fn(h); }
  }
}

export function neueStadt(name: string, lat0: number, lon0: number, ersatz: boolean): void {
  wasser.fill(0); hausVon.fill(0); brueckeVon.fill(0); begehbar.fill(1); imKreis.fill(0); Z.kreisR = 0;
  bauVon.fill(0); bauArt.fill(0); Z.bauNachId.clear();
  eimer = new Array(BW * BW);
  lader.schlange = [];
  Z.stadt = { name, lat0, lon0, ersatz, haeuser: [], bruecken: [], spezial: [], pois: [], kacheln: new Map(), ids: new Set(),
    faktor: 0, rest: 0, einwohnerEcht: 0, fehlerGemeldet: false };
}

/* ---------- Kacheln ---------- */
export const kachelSchluessel = (i: number, j: number) => i + ',' + j;
export function kachelnFuer(r: number): [number, number, number][] {
  const n = Math.ceil(R_MAX / KACHEL), out: [number, number, number][] = [];
  for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
    const x0 = i * KACHEL, x1 = x0 + KACHEL, y0 = j * KACHEL, y1 = y0 + KACHEL;
    const dx = x0 > 0 ? x0 : x1 < 0 ? -x1 : 0, dy = y0 > 0 ? y0 : y1 < 0 ? -y1 : 0;
    const d = Math.hypot(dx, dy); if (d <= r && d < R_MAX) out.push([i, j, d]);
  }
  return out.sort((a, b) => a[2] - b[2]);
}
const lader = { schlange: [] as [number, number][], laeuft: false };
export function fordereAn(r: number): void { fordereKacheln(kachelnFuer(Math.min(r, R_MAX))); }
export function fordereKacheln(liste: [number, number, number][]): void {
  const st = Z.stadt!;
  for (const [i, j] of liste) {
    const k = kachelSchluessel(i, j);
    if (st.kacheln.has(k)) continue;
    st.kacheln.set(k, 'wartet'); lader.schlange.push([i, j]);
    if (!st.ersatz) void paketKachel(st.lat0, st.lon0, i, j);   // Paketdateien gleichzeitig holen
  }
  void starteLader();
}
export function kachelnBereit(r: number): boolean {
  const st = Z.stadt!;
  return kachelnFuer(Math.min(r, R_MAX)).every(([i, j]) => { const s = st.kacheln.get(kachelSchluessel(i, j)); return s === 'ok' || s === 'fehler'; });
}
export function kachelnOk(r: number): number {
  const st = Z.stadt!;
  return kachelnFuer(Math.min(r, R_MAX)).filter(([i, j]) => st.kacheln.get(kachelSchluessel(i, j)) === 'ok').length;
}
async function starteLader(): Promise<void> {
  if (lader.laeuft) return; lader.laeuft = true;
  const meine = Z.stadt;
  while (lader.schlange.length && Z.stadt === meine) {
    const [i, j] = lader.schlange.shift()!, k = kachelSchluessel(i, j);
    try {
      const teil = await ladeKachel(i, j);
      if (Z.stadt !== meine) break;
      fuegeTeilHinzu(teil, i, j);
      meine!.kacheln.set(k, 'ok');
    } catch (e) {
      console.warn('Kachel', k, e);
      if (Z.stadt !== meine) break;
      meine!.kacheln.set(k, 'fehler');
      if (Z.spiel && !meine!.fehlerGemeldet) { meine!.fehlerGemeldet = true; melde('Ein Stück Karte ließ sich nicht laden.'); }
    }
    await new Promise(r => setTimeout(r, 0));
  }
  lader.laeuft = false;
  // Während des Ladens wurde die Stadt gewechselt: deren Kacheln warten noch in der Schlange
  if (Z.stadt !== meine && lader.schlange.length) void starteLader();
}
async function ladeKachel(i: number, j: number): Promise<Teil> {
  const st = Z.stadt!;
  if (st.ersatz) return ersatzKachel(i, j);
  const kx = 111320 * Math.cos(st.lat0 * Math.PI / 180), ky = 110540;
  const x0 = i * KACHEL, x1 = x0 + KACHEL, y0 = j * KACHEL, y1 = y0 + KACHEL;
  const bb = [st.lat0 - y1 / ky, st.lon0 + x0 / kx, st.lat0 - y0 / ky, st.lon0 + x1 / kx];
  const schluessel = `v3,${st.lat0.toFixed(4)},${st.lon0.toFixed(4)},${i},${j}`;
  let elemente: any[] | null = await paketKachel(st.lat0, st.lon0, i, j, true);
  if (!elemente) elemente = await cacheLesen(schluessel);
  if (!elemente) { elemente = (await overpassHolen(overpassAnfrage(bb))).elements; void cacheSchreiben(schluessel, elemente); }
  const neu = elemente!.filter(e => { const k = e.type + e.id; if (st.ids.has(k)) return false; st.ids.add(k); return true; });
  return osmZuTeil(neu, st.lat0, st.lon0);
}

export function setzeBewohner(h: Haus): void {
  const st = Z.stadt!; const v = h.echt / st.faktor + st.rest;
  h.bewohner = Math.floor(v); st.rest = v - h.bewohner;
}

/** Baut ein geladenes Stück in Raster und Listen ein und schickt es zum Zeichnen an die Oberfläche. */
export function fuegeTeilHinzu(t: Teil, ki: number, kj: number): void {
  const st = Z.stadt!, beruehrt: number[] = [];
  const markWasser = (i: number) => { if (!wasser[i]) { wasser[i] = 1; beruehrt.push(i); } };
  for (const ringe of t.wasserFl) fuellePoly(ringe, markWasser);
  for (const l of t.wasserLin) fuelleLinie(l.pts, l.w, markWasser);
  const neueBr: BrueckeBild[] = [];
  for (const rb of t.bruecken) {
    const b = { idx: st.bruecken.length, pts: rb.pts, w: rb.w, bahn: rb.bahn, ganz: true, zellen: [] as number[] };
    st.bruecken.push(b);
    fuelleLinie(b.pts, b.w, i => { brueckeVon[i] = b.idx + 1; b.zellen.push(i); beruehrt.push(i); });
    neueBr.push({ idx: b.idx, pts: b.pts, w: b.w, bahn: b.bahn, ganz: true });
  }
  const neue: Haus[] = [];
  for (const roh of t.haeuser) {
    if (roh.pts.length < 3) continue;
    const z = flaecheZentrum(roh.pts);
    if (z.a <= 8 || Math.abs(z.cx) >= R_MAX || Math.abs(z.cy) >= R_MAX) continue;
    const h: Haus = { idx: st.haeuser.length, pts: roh.pts, art: roh.art, etagen: roh.etagen, cx: z.cx, cy: z.cy, flaeche: z.a,
      typ: null, steht: true, brennt: 0, zellen: [], bewohner: 0, echt: 0, besiedelt: false };
    st.haeuser.push(h); neue.push(h);
    fuellePoly([h.pts], i => { if (!wasser[i]) { hausVon[i] = h.idx + 1; h.zellen.push(i); beruehrt.push(i); } });
    if (!h.zellen.length) { const i = zelle(h.cx, h.cy); if (i >= 0 && !wasser[i] && !hausVon[i]) { hausVon[i] = h.idx + 1; h.zellen.push(i); beruehrt.push(i); } }
    const e = (((h.cy + R_MAX) / BK) | 0) * BW + (((h.cx + R_MAX) / BK) | 0);
    (eimer[e] || (eimer[e] = [])).push(h);
  }
  for (const i of beruehrt) berechneZelle(i);
  for (const p of t.pois) st.pois.push(p);
  verteileSpezial(neue, t.pois, ki, kj);
  for (const h of neue) { h.echt = schaetzeBewohner(h); if (st.faktor) setzeBewohner(h); }
  const hb: HausBild[] = neue.map(h => ({ idx: h.idx, pts: h.pts, cx: h.cx, cy: h.cy, flaeche: h.flaeche, typ: h.typ, steht: true }));
  sende({ t: 'teil', teil: { haeuser: hb, strassen: t.strassen, bruecken: neueBr, wasserFl: t.wasserFl, wasserLin: t.wasserLin, parks: t.parks } });
  Z.ffSchutzAlt = true;
  if (Z.spiel && Z.spiel.phase !== 'ende') { besiedleNeu(); neuBerechnenBeute(); }
}

function hausBei(x: number, y: number): Haus | null {
  const st = Z.stadt!;
  const i = zelle(x, y); if (i >= 0 && hausVon[i]) { const h = st.haeuser[hausVon[i] - 1]; if (!h.typ) return h; }
  let best: Haus | null = null, bd = 45 * 45;
  haeuserNahe(x, y, 45, h => { const d = (h.cx - x) ** 2 + (h.cy - y) ** 2; if (d < bd && !h.typ) { bd = d; best = h; } });
  return best;
}
function verteileSpezial(neue: Haus[], pois: { typ: SpezialTyp; x: number; y: number }[], ki: number, kj: number): void {
  const gewaehlt = Z.stadt!.spezial;
  const frei = (h: Haus) => !h.typ && h.steht;
  const flaecheKm2 = KACHEL * KACHEL / 1e6;
  const r = mulberry32((ki + 50) * 1000 + kj + 50);
  for (const typ of Object.keys(SPEZIAL) as SpezialTyp[]) {
    if (typ === 'townhall') continue;        // genau eins, siehe waehleRathaus
    const def = SPEZIAL[typ];
    let n = 0;
    const ziel = Math.floor(flaecheKm2 * def.dichte + r());
    for (const p of pois.filter(p => p.typ === typ)) {
      if (n >= ziel + 1) break;
      const h = hausBei(p.x, p.y); if (!h || !frei(h)) continue;
      if (gewaehlt.some(g => g.typ === typ && Math.hypot(g.cx - h.cx, g.cy - h.cy) < def.abst)) continue;
      h.typ = typ; gewaehlt.push(h); n++;
    }
    const pool = neue.filter(h => frei(h) && h.flaeche > 180 && h.flaeche < 6000);
    for (let versuch = 0; n < ziel && pool.length && versuch < 6; versuch++) {
      let best: Haus | null = null, bw = -1;
      for (let k = 0; k < 60; k++) {
        const h = pool[(r() * pool.length) | 0]; if (!frei(h)) continue;
        let m = 1e9; for (const g of gewaehlt) if (g.typ === typ) m = Math.min(m, Math.hypot(g.cx - h.cx, g.cy - h.cy));
        if (m < def.abst) continue;
        let m2 = 1e9; for (const g of gewaehlt) m2 = Math.min(m2, Math.hypot(g.cx - h.cx, g.cy - h.cy));
        if (Math.min(m2, 500) > bw) { bw = Math.min(m2, 500); best = h; }
      }
      if (best) { (best as Haus).typ = typ; gewaehlt.push(best); n++; }
    }
  }
}
export function waehleRathaus(): void {
  const st = Z.stadt!;
  if (st.spezial.some(g => g.typ === 'townhall')) return;
  const p = st.pois.filter(p => p.typ === 'townhall').sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
  let h = p ? hausBei(p.x, p.y) : null;
  if (!h || h.typ) { let bw = Infinity; for (const k of st.haeuser) { if (k.typ || k.flaeche < 250) continue; const d = Math.hypot(k.cx, k.cy); if (d < bw) { bw = d; h = k; } } }
  if (h && !h.typ) { h.typ = 'townhall'; st.spezial.push(h); sende({ t: 'haus', idx: h.idx, steht: true, typ: 'townhall' }); }
}

/** Nach dem ersten Laden: wie viele Menschen steht ein Punkt? (für eine Karte bis ca. 5,2 km Durchmesser) */
export function bestimmeFaktor(): void {
  const st = Z.stadt!;
  let echt = 0;
  for (const h of st.haeuser) if (Math.hypot(h.cx, h.cy) <= 1200) echt += h.echt;
  const dichte = echt / (Math.PI * 1200 * 1200);
  st.faktor = Math.max(1, Math.ceil(dichte * Math.PI * 2600 * 2600 / MAX_PUNKTE));
  st.einwohnerEcht = Math.round(echt);
  st.rest = 0;
  for (const h of st.haeuser) setzeBewohner(h);
}

export function brueckeBbox(idx: number) { return bbox(Z.stadt!.bruecken[idx].pts); }
