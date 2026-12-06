/* Wegfelder: Dijkstra über das Raster, über mehrere Schritte verteilt (kein Ruckeln).
   Danach steht in ri[i] die Richtung 0–7 zur besten Nachbarzelle (oder −1). */
import { CELL, GN, GW, R_MAX } from '../balance.js';
import { zelle } from '../geometrie.js';
import { Z, bauArt, begehbar, imKreis } from './zustand.js';

const NDX = [1, -1, 0, 0, 1, 1, -1, -1], NDY = [0, 0, 1, -1, 1, -1, 1, -1], NDW = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414];

export interface Feld {
  zombie: boolean; ff: Float32Array; ri: Int8Array; w: Float32Array; wr: Int8Array;
  hi: Int32Array; hd: Float32Array; hn: number; popD: number; phase: 0 | 1 | 2; zeile: number; bis: number; nochmal: boolean;
}
export function neuesFeld(zombie: boolean): Feld {
  return { zombie, ff: new Float32Array(GN).fill(Infinity), ri: new Int8Array(GN).fill(-1), w: new Float32Array(GN), wr: new Int8Array(GN).fill(-1),
    hi: new Int32Array(1 << 16), hd: new Float32Array(1 << 16), hn: 0, popD: 0, phase: 0, zeile: 0, bis: 0, nochmal: false };
}
export const felder = { schutz: null as Feld | null, beute: null as Feld | null };
export function neueFelder(): void { felder.schutz = neuesFeld(false); felder.beute = neuesFeld(true); }

function fPush(f: Feld, i: number, d: number): void {
  if (f.hn >= f.hi.length) {
    const a = new Int32Array(f.hi.length * 2); a.set(f.hi); f.hi = a;
    const b = new Float32Array(f.hd.length * 2); b.set(f.hd); f.hd = b;
  }
  const hi = f.hi, hd = f.hd; let k = f.hn++;
  while (k > 0) { const p = (k - 1) >> 1; if (hd[p] <= d) break; hi[k] = hi[p]; hd[k] = hd[p]; k = p; }
  hi[k] = i; hd[k] = d;
}
function fPop(f: Feld): number {
  const hi = f.hi, hd = f.hd, top = hi[0]; f.popD = hd[0];
  const li = hi[--f.hn], ld = hd[f.hn]; let k = 0; const n = f.hn;
  while (true) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && hd[c + 1] < hd[c]) c++; if (hd[c] >= ld) break; hi[k] = hi[c]; hd[k] = hd[c]; k = c; }
  if (n > 0) { hi[k] = li; hd[k] = ld; }
  return top;
}

export function zonenZellen(z: { x: number; y: number; r: number }): number[] {
  const out: number[] = [], n = Math.ceil(z.r / CELL), i0 = zelle(z.x, z.y), gx = i0 % GW, gy = (i0 / GW) | 0;
  for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) if ((dx * dx + dy * dy) * CELL * CELL <= (z.r - 3) ** 2) out.push((gy + dy) * GW + gx + dx);
  return out;
}
export function zoneOffen(z: { gebrochen: boolean; anzahl: number; kap: number }): boolean {
  return !z.gebrochen && z.anzahl * Z.stadt!.faktor < z.kap;
}
function quellen(zombie: boolean): number[] {
  const q: number[] = [];
  if (!zombie) { for (const z of Z.zonen) if (zoneOffen(z)) q.push(...zonenZellen(z)); return q; }
  for (const c of Z.buerger) q.push(zelle(c.x, c.y));
  for (const z of Z.zonen) if (z.anzahl > 0 && !z.gebrochen) q.push(zelle(z.x + z.r + 2, z.y), zelle(z.x - z.r - 2, z.y), zelle(z.x, z.y + z.r + 2), zelle(z.x, z.y - z.r - 2));
  return q;
}

/** Startet eine neue Berechnung; läuft schon eine, wird sie danach wiederholt (außer sofort = true). */
export function neuBerechnen(f: Feld, sofort = false): void {
  if (f.phase && !sofort) { f.nochmal = true; return; }
  f.w.fill(Infinity); f.hn = 0; f.phase = 1; f.nochmal = false;
  for (const q of quellen(f.zombie)) if (q >= 0 && imKreis[q] && begehbar[q] && f.w[q] !== 0) { f.w[q] = 0; fPush(f, q, 0); }
  const n = Math.ceil(Z.spiel!.radius / CELL) + 2;
  f.zeile = Math.max(0, GW / 2 - n); f.bis = Math.min(GW, GW / 2 + n);
}
export function neuBerechnenBeute(): void { if (felder.beute) neuBerechnen(felder.beute, true); }

/** Rechnet höchstens msBudget Millisekunden weiter. */
export function feldArbeit(f: Feld, msBudget: number): void {
  if (!f.phase) return;
  const ende = performance.now() + msBudget, w = f.w, zomb = f.zombie;
  while (f.phase === 1) {
    for (let s = 0; s < 3000 && f.hn > 0; s++) {
      const i = fPop(f), d = f.popD; if (d > w[i]) continue;
      const gx = i % GW, gy = (i - gx) / GW;
      for (let k = 0; k < 8; k++) {
        const X = gx + NDX[k], Y = gy + NDY[k]; if (X < 0 || Y < 0 || X >= GW || Y >= GW) continue;
        const j = Y * GW + X; if (!imKreis[j]) continue;
        const b = begehbar[j]; if (b === 0) continue;
        if (k > 3 && (begehbar[gy * GW + X] === 0 || begehbar[Y * GW + gx] === 0)) continue;
        let kost = NDW[k] * (b === 2 ? 5 : 1);
        if (zomb) { const ba = bauArt[j]; if (ba === 1) kost *= 12; else if (ba === 2) kost *= 3; else if (ba === 3) kost *= 1.6; }
        const nd = d + kost;
        if (nd < w[j]) { w[j] = nd; fPush(f, j, nd); }
      }
    }
    if (f.hn === 0) f.phase = 2;
    if (performance.now() > ende) return;
  }
  const wr = f.wr;
  while (f.phase === 2) {
    for (let s = 0; s < 40 && f.zeile < f.bis; s++, f.zeile++) {
      const gy = f.zeile;
      for (let gx = 0; gx < GW; gx++) {
        const i = gy * GW + gx; let bd = w[i], best = -1;
        for (let k = 0; k < 8; k++) {
          const X = gx + NDX[k], Y = gy + NDY[k]; if (X < 0 || Y < 0 || X >= GW || Y >= GW) continue;
          const v = w[Y * GW + X]; if (v < bd) { bd = v; best = k; }
        }
        wr[i] = best;
      }
    }
    if (f.zeile >= f.bis) {
      [f.ff, f.w] = [f.w, f.ff]; [f.ri, f.wr] = [f.wr, f.ri]; f.phase = 0;
      if (f.nochmal) neuBerechnen(f, true);
      return;
    }
    if (performance.now() > ende) return;
  }
}

/** Komplett durchrechnen (für Tests und den ersten Aufbau) */
export function feldFertig(f: Feld): void { while (f.phase) feldArbeit(f, 1e9); }

const _r: [number, number] = [0, 0];
export function ffRichtung(ri: Int8Array, x: number, y: number): [number, number] | null {
  const i = zelle(x, y); if (i < 0) return null;
  const k = ri[i]; if (k < 0) return null;
  const gx = i % GW, gy = (i - gx) / GW;
  const dx = (gx + NDX[k] + 0.5) * CELL - R_MAX - x, dy = (gy + NDY[k] + 0.5) * CELL - R_MAX - y, l = Math.hypot(dx, dy) || 1;
  _r[0] = dx / l; _r[1] = dy / l; return _r;
}
