/* Kartenbild auf der Oberfläche: Spiegel der Kartendaten + Bildkacheln (zwei Auflösungen). */
import { BK, R_MAX, RK, S_HOCH, S_TIEF } from '../balance.js';
import { Linie, bbox, mulberry32, teilLinie } from '../geometrie.js';
import type { Strasse } from '../kartendaten.js';
import type { BrueckeBild, HausBild, TeilBild } from '../protokoll.js';

export const F = { boden: '#0d0d0f', strasse: '#1d1d21', haus: '#25252a', hausKante: '#303036', wasser: '#0d171f',
  park: '#0f1310', bruecke: '#3b3b42', brueckeKante: '#4b4b53', schutt: '#1a1612', text: '#ebe9e4', akzent: '#e8253b', buerger: '#ebe9e4' };

interface IndexEintrag { strassen: Strasse[]; wasserFl: Linie[][]; wasserLin: Strasse[]; bruecken: BrueckeBild[]; parks: Linie[]; }
const BW = Math.ceil(2 * R_MAX / BK);
export const K = {
  haeuser: [] as HausBild[],
  bruecken: [] as BrueckeBild[],
  eimer: [] as HausBild[][],
  index: new Map<string, IndexEintrag>(),
  cache: new Map<string, HTMLCanvasElement>(),
};
export function karteLeeren(): void { K.haeuser = []; K.bruecken = []; K.eimer = new Array(BW * BW); K.index.clear(); K.cache.clear(); }

function indexiere<T extends keyof IndexEintrag>(art: T, obj: IndexEintrag[T][number], bb: number[]): void {
  const i0 = Math.floor(bb[0] / RK), i1 = Math.floor(bb[2] / RK), j0 = Math.floor(bb[1] / RK), j1 = Math.floor(bb[3] / RK);
  for (let i = Math.max(i0, -9); i <= Math.min(i1, 8); i++) for (let j = Math.max(j0, -9); j <= Math.min(j1, 8); j++) {
    const k = i + ',' + j; let e = K.index.get(k);
    if (!e) { e = { strassen: [], wasserFl: [], wasserLin: [], bruecken: [], parks: [] }; K.index.set(k, e); }
    (e[art] as unknown[]).push(obj);
  }
}
export function teilAufnehmen(t: TeilBild): void {
  for (const ringe of t.wasserFl) indexiere('wasserFl', ringe, bbox(ringe.flat()));
  for (const l of t.wasserLin) { const b = bbox(l.pts); indexiere('wasserLin', l, [b[0] - l.w, b[1] - l.w, b[2] + l.w, b[3] + l.w]); }
  for (const s of t.strassen) { const b = bbox(s.pts); indexiere('strassen', s, [b[0] - s.w, b[1] - s.w, b[2] + s.w, b[3] + s.w]); }
  for (const p of t.parks) indexiere('parks', p, bbox(p));
  for (const b of t.bruecken) { K.bruecken[b.idx] = b; const bb = bbox(b.pts); indexiere('bruecken', b, [bb[0] - b.w, bb[1] - b.w, bb[2] + b.w, bb[3] + b.w]); }
  for (const h of t.haeuser) {
    K.haeuser[h.idx] = h;
    const e = (((h.cy + R_MAX) / BK) | 0) * BW + (((h.cx + R_MAX) / BK) | 0);
    (K.eimer[e] || (K.eimer[e] = [])).push(h);
  }
  // betroffene Bildkacheln neu zeichnen
  const alle = [...t.haeuser.map(h => [h.cx, h.cy] as [number, number]), ...t.strassen.flatMap(s => s.pts), ...t.wasserLin.flatMap(s => s.pts)];
  if (alle.length) { const b = bbox(alle); ungueltig(b[0] - 60, b[1] - 60, b[2] + 60, b[3] + 60); }
}
export function hausAendern(idx: number, steht: boolean, fx: number | undefined, fy: number | undefined, typ: HausBild['typ']): void {
  const h = K.haeuser[idx]; if (!h) return;
  h.steht = steht; h.fx = fx; h.fy = fy; h.typ = typ;
  ungueltig(h.cx - 60, h.cy - 60, h.cx + 60, h.cy + 60);
}
export function brueckeAendern(idx: number, ganz: boolean, ueberWasser: boolean): void {
  const b = K.bruecken[idx]; if (!b) return;
  b.ganz = ganz; b.ueberWasser = ueberWasser;
  const bb = bbox(b.pts); ungueltig(bb[0] - 20, bb[1] - 20, bb[2] + 20, bb[3] + 20);
}
export function ungueltig(x0: number, y0: number, x1: number, y1: number): void {
  const i0 = Math.floor(x0 / RK), i1 = Math.floor(x1 / RK), j0 = Math.floor(y0 / RK), j1 = Math.floor(y1 / RK);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { K.cache.delete('h' + i + ',' + j); K.cache.delete('t' + i + ',' + j); }
}
export function haeuserImRechteck(x0: number, y0: number, x1: number, y1: number, fn: (h: HausBild) => void): void {
  const m = 40;
  const a = Math.max(0, ((x0 - m + R_MAX) / BK) | 0), b = Math.min(BW - 1, ((x1 + m + R_MAX) / BK) | 0);
  const c = Math.max(0, ((y0 - m + R_MAX) / BK) | 0), d = Math.min(BW - 1, ((y1 + m + R_MAX) / BK) | 0);
  for (let gy = c; gy <= d; gy++) for (let gx = a; gx <= b; gx++) { const l = K.eimer[gy * BW + gx]; if (l) for (const h of l) fn(h); }
}

function pfad(c: CanvasRenderingContext2D, pts: Linie): void { c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); }
function linie(c: CanvasRenderingContext2D, pts: Linie): void { c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); }

function renderBild(hoch: boolean, i: number, j: number): HTMLCanvasElement {
  const s = hoch ? S_HOCH : S_TIEF, px = Math.round(RK * s);
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d')!;
  const x0 = i * RK, y0 = j * RK;
  g.fillStyle = F.boden; g.fillRect(0, 0, px, px);
  g.setTransform(s, 0, 0, s, -x0 * s, -y0 * s);
  const e = K.index.get(i + ',' + j) || { strassen: [], wasserFl: [], wasserLin: [], bruecken: [], parks: [] };
  g.fillStyle = F.park; g.beginPath(); for (const p of e.parks) pfad(g, p); g.fill();
  g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = F.strasse;
  for (const st of e.strassen) { g.lineWidth = st.w; g.beginPath(); linie(g, st.pts); g.stroke(); }
  g.fillStyle = F.wasser; for (const ringe of e.wasserFl) { g.beginPath(); for (const r of ringe) pfad(g, r); g.fill('evenodd'); }
  g.strokeStyle = F.wasser; for (const l of e.wasserLin) { g.lineWidth = l.w; g.beginPath(); linie(g, l.pts); g.stroke(); }
  g.lineCap = 'butt';
  for (const b of e.bruecken) {
    g.beginPath(); linie(g, b.pts);
    g.strokeStyle = F.brueckeKante; g.lineWidth = b.w + 2.5; g.stroke();
    g.strokeStyle = b.bahn ? '#2e2e34' : F.bruecke; g.lineWidth = b.w; g.stroke();
    if (!b.ganz) {
      const teil = teilLinie(b.pts, 0.3, 0.7);
      g.beginPath(); linie(g, teil); g.strokeStyle = b.ueberWasser ? F.wasser : F.boden; g.lineWidth = b.w + 4; g.stroke();
      const rr = mulberry32(b.idx + 1); g.fillStyle = '#4b4b53';
      for (const p of [teil[0], teil[teil.length - 1]]) for (let k = 0; k < 8; k++) g.fillRect(p[0] + (rr() - 0.5) * b.w * 1.4, p[1] + (rr() - 0.5) * b.w * 1.4, 1.2 + rr() * 2, 1.2 + rr() * 2);
    }
  }
  const normal: HausBild[] = [], spezial: HausBild[] = [], schutt: HausBild[] = [];
  haeuserImRechteck(x0, y0, x0 + RK, y0 + RK, h => { (!h.steht ? schutt : h.typ ? spezial : normal).push(h); });
  g.beginPath(); for (const h of normal) pfad(g, h.pts);
  g.fillStyle = F.haus; g.fill(); g.lineWidth = 0.7; g.strokeStyle = F.hausKante; g.stroke();
  g.beginPath(); for (const h of spezial) pfad(g, h.pts);
  g.fillStyle = '#34343a'; g.fill(); g.lineWidth = 1.4; g.strokeStyle = '#8f8d87'; g.stroke();
  for (const h of schutt) {
    const fx = h.fx || 0, fy = h.fy || 0;
    g.fillStyle = F.schutt;
    for (let k = 0; k <= 4; k++) { const t = k / 4; g.beginPath(); pfad(g, h.pts.map(p => [p[0] + fx * t + (p[0] - h.cx) * -0.15 * t, p[1] + fy * t + (p[1] - h.cy) * -0.15 * t] as [number, number])); g.fill(); }
    const rr = mulberry32(h.idx + 1), r = Math.sqrt(h.flaeche) * 0.6; g.fillStyle = '#2a241d';
    for (let k = 0; k < 14; k++) g.fillRect(h.cx + fx * rr() + (rr() - 0.5) * r, h.cy + fy * rr() + (rr() - 0.5) * r, 1.5 + rr() * 2, 1.5 + rr() * 2);
  }
  return c;
}
/** Holt eine Bildkachel; zeichnet höchstens budget.n neue pro Bild. Älteste werden verworfen. */
export function holeBild(hoch: boolean, i: number, j: number, budget: { n: number }): HTMLCanvasElement | null {
  const k = (hoch ? 'h' : 't') + i + ',' + j;
  let c = K.cache.get(k);
  if (c) { K.cache.delete(k); K.cache.set(k, c); return c; }
  if (budget.n <= 0) return null;
  budget.n--;
  c = renderBild(hoch, i, j); K.cache.set(k, c);
  let hoeh = 0; for (const key of K.cache.keys()) if (key[0] === 'h') hoeh++;
  if (hoeh > 56) for (const key of K.cache.keys()) { if (key[0] === 'h') { K.cache.delete(key); if (--hoeh <= 56) break; } }
  if (K.cache.size > 520) for (const key of K.cache.keys()) { K.cache.delete(key); if (K.cache.size <= 480) break; }
  return c;
}
