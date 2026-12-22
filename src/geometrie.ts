/* Reine Geometrie- und Rasterhilfen, ohne Spielzustand. */
import { CELL, GW, R_MAX } from './balance.js';

export type Punkt = [number, number];
export type Linie = Punkt[];

export function mulberry32(a: number): () => number {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** Index der Rasterzelle oder −1 außerhalb der Welt */
export function zelle(x: number, y: number): number {
  const gx = ((x + R_MAX) / CELL) | 0, gy = ((y + R_MAX) / CELL) | 0;
  if (x < -R_MAX || y < -R_MAX || gx >= GW || gy >= GW) return -1;
  return gy * GW + gx;
}
export function zellMitte(i: number): Punkt {
  return [(i % GW + 0.5) * CELL - R_MAX, (((i / GW) | 0) + 0.5) * CELL - R_MAX];
}

/** Füllt Ringe (Gerade-Ungerade-Regel) und ruft fn für jede Zelle auf, deren Mitte innen liegt. */
export function fuellePoly(ringe: Linie[], fn: (i: number) => void): void {
  let minY = Infinity, maxY = -Infinity;
  for (const r of ringe) for (const p of r) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
  const gy0 = Math.max(0, Math.floor((minY + R_MAX) / CELL)), gy1 = Math.min(GW - 1, Math.floor((maxY + R_MAX) / CELL));
  const xs: number[] = [];
  for (let gy = gy0; gy <= gy1; gy++) {
    const y = (gy + 0.5) * CELL - R_MAX; xs.length = 0;
    for (const pts of ringe) for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const yi = pts[i][1], yj = pts[j][1];
      if ((yi > y) !== (yj > y)) xs.push(pts[i][0] + (y - yi) / (yj - yi) * (pts[j][0] - pts[i][0]));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const gx0 = Math.max(0, Math.ceil((xs[k] + R_MAX) / CELL - 0.5)), gx1 = Math.min(GW - 1, Math.floor((xs[k + 1] + R_MAX) / CELL - 0.5));
      for (let gx = gx0; gx <= gx1; gx++) fn(gy * GW + gx);
    }
  }
}

/** Ruft fn für alle Zellen auf, deren Mitte höchstens w/2 von der Linie entfernt ist. */
export function fuelleLinie(pts: Linie, w: number, fn: (i: number) => void): void {
  const h = Math.max(w / 2, CELL * 0.6);
  for (let s = 0; s < pts.length - 1; s++) {
    const [ax, ay] = pts[s], [bx, by] = pts[s + 1];
    const gx0 = Math.max(0, Math.floor((Math.min(ax, bx) - h + R_MAX) / CELL)), gx1 = Math.min(GW - 1, Math.floor((Math.max(ax, bx) + h + R_MAX) / CELL));
    const gy0 = Math.max(0, Math.floor((Math.min(ay, by) - h + R_MAX) / CELL)), gy1 = Math.min(GW - 1, Math.floor((Math.max(ay, by) + h + R_MAX) / CELL));
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
      const cx = (gx + 0.5) * CELL - R_MAX, cy = (gy + 0.5) * CELL - R_MAX;
      let t = ((cx - ax) * dx + (cy - ay) * dy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = ax + t * dx - cx, ey = ay + t * dy - cy;
      if (ex * ex + ey * ey <= h * h) fn(gy * GW + gx);
    }
  }
}

export function flaecheZentrum(pts: Linie): { a: number; cx: number; cy: number } {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    a += f; cx += (pts[j][0] + pts[i][0]) * f; cy += (pts[j][1] + pts[i][1]) * f;
  }
  a *= 0.5;
  if (Math.abs(a) < 1e-6) { let mx = 0, my = 0; for (const p of pts) { mx += p[0]; my += p[1]; } return { a: 0, cx: mx / pts.length, cy: my / pts.length }; }
  return { a: Math.abs(a), cx: cx / (6 * a), cy: cy / (6 * a) };
}

export function bbox(pts: Linie): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of pts) { if (p[0] < a) a = p[0]; if (p[1] < b) b = p[1]; if (p[0] > c) c = p[0]; if (p[1] > d) d = p[1]; }
  return [a, b, c, d];
}

/** Teilstück einer Linie zwischen den Anteilen a und b (0–1) der Länge */
export function teilLinie(pts: Linie, a: number, b: number): Linie {
  let L = 0; const seg: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); seg.push(l); L += l; }
  const punkt = (s: number): Punkt => {
    let acc = 0;
    for (let i = 0; i < seg.length; i++) {
      if (acc + seg[i] >= s) { const t = (s - acc) / (seg[i] || 1); return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t]; }
      acc += seg[i];
    }
    return pts[pts.length - 1];
  };
  const out: Linie = [punkt(a * L)]; let acc = 0;
  for (let i = 0; i < seg.length; i++) { acc += seg[i]; if (acc > a * L && acc < b * L) out.push(pts[i + 1]); }
  out.push(punkt(b * L));
  return out;
}

export function abstandSegment(x: number, y: number, a: Punkt, b: Punkt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
  let t = ((x - a[0]) * dx + (y - a[1]) * dy) / l2; t = Math.max(0, Math.min(1, t));
  return Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y);
}

export const nah = (a: Punkt, b: Punkt) => Math.abs(a[0] - b[0]) < 0.5 && Math.abs(a[1] - b[1]) < 0.5;

/** Setzt Wegstücke eines Multipolygons zu Ringen zusammen. */
export function verbindeRinge(wege: Linie[]): Linie[] {
  const offen = wege.filter(w => w.length > 1).map(w => w.slice()), fertig: Linie[] = [];
  while (offen.length) {
    let r = offen.pop()!, weiter = true;
    while (!nah(r[0], r[r.length - 1]) && weiter) {
      weiter = false;
      for (let i = 0; i < offen.length; i++) {
        const w = offen[i], e = r[r.length - 1];
        if (nah(e, w[0])) r = r.concat(w.slice(1));
        else if (nah(e, w[w.length - 1])) r = r.concat(w.slice(0, -1).reverse());
        else if (nah(r[0], w[w.length - 1])) r = w.concat(r.slice(1));
        else if (nah(r[0], w[0])) r = w.slice().reverse().concat(r.slice(1));
        else continue;
        offen.splice(i, 1); weiter = true; break;
      }
    }
    if (r.length >= 3) fertig.push(r);
  }
  return fertig;
}

/** Dreiecke eines einfachen Vielecks (Ohren abschneiden); reicht für Hausumrisse. */
export function dreiecke(p: Linie): number[] {
  const n = p.length, idx = [...Array(n).keys()], out: number[] = [];
  let fl = 0; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; fl += a[0] * b[1] - b[0] * a[1]; }
  if (fl < 0) idx.reverse();
  const kreuz = (a: number, b: number, c: number) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
  let schutz = n * n;
  while (idx.length > 3 && schutz-- > 0) {
    let gefunden = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (kreuz(a, b, c) <= 0) continue;
      if (idx.some(q => q !== a && q !== b && q !== c && kreuz(a, b, q) >= 0 && kreuz(b, c, q) >= 0 && kreuz(c, a, q) >= 0)) continue;
      out.push(a, b, c); idx.splice(i, 1); gefunden = true; break;
    }
    if (!gefunden) break;
  }
  if (idx.length === 3) out.push(...idx);
  return out;
}
