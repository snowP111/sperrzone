/* Gemeinsamer Zustand der Simulation (nur im Worker bzw. in Tests). */
import { Art, GN, HC, R_MAX, Schwierigkeit, SpezialTyp } from '../balance.js';
import type { Linie } from '../geometrie.js';
import type { Poi } from '../kartendaten.js';
import type { VomWorker } from '../protokoll.js';

export interface Haus {
  idx: number; pts: Linie; art?: string; etagen?: number; cx: number; cy: number; flaeche: number;
  typ: SpezialTyp | null; steht: boolean; brennt: number; zellen: number[]; bewohner: number; echt: number; besiedelt: boolean;
  fx?: number; fy?: number; cd?: number;
}
export interface Bruecke { idx: number; pts: Linie; w: number; bahn?: boolean; ganz: boolean; zellen: number[]; }
export interface Buerger { x: number; y: number; hx: number; hy: number; zust: 0 | 1 | 2; t: number; v: number; scan: number; gefahr: Zombie | null; wt: number; wx: number; wy: number; weg: boolean; }
export interface Zombie { x: number; y: number; typ: number; hp: number; max: number; cd: number; wcd: number; buff: number; scan: number; ziel: Buerger | null; wx: number; wy: number; wt: number; weg: boolean; }
export interface Soldat { t: number; r: number; hp: number; cd: number; x: number; y: number; tot: boolean; }
export interface Mine { x: number; y: number; scharf: boolean; }
export interface Stuetzpunkt { name: string; anzahl: number; schaden: number; reichweite: number; feuerrate: number; deckung: number; reparatur: number; extras: string[]; cx: number; cy: number; r: number; }
export interface Einheit {
  id: number; art: Art; x: number; y: number; stufe: number; hp: number; cd: number; tx: number | null; ty: number | null;
  ax: number; ay: number; winkel: number; rot: number; zr: number; investiert: number; neu: boolean;
  x1?: number; y1?: number; x2?: number; y2?: number; zellen?: number[]; soldaten?: Soldat[]; minen?: Mine[];
  sp?: Stuetzpunkt | null; leer?: boolean; steck?: number; scan?: number; ziel?: Zombie | null; feuert?: number;
}
export interface Zone { id: number; nr: number; x: number; y: number; r: number; hp: number; max: number; wachen: number; kap: number; anzahl: number; cd: number; leck: number; gebrochen: boolean; }
export interface Nest { id: number; x: number; y: number; r: number; hp: number; max: number; uhr: number; weg?: boolean; }
export interface Feuer { x: number; y: number; r: number; t: number; dauer: number; ausbreiten: boolean; }
export interface Effekt { art: string; x: number; y: number; x2?: number; y2?: number; t: number; dauer: number; r?: number; ziel?: any; gezuendet?: boolean; }
export interface Wurf { x0: number; y0: number; x1: number; y1: number; t: number; dauer: number; ziel: any; art: 'b' | 'u' | 'z'; fertig?: boolean; }
export interface Fall { h: Haus; fx: number; fy: number; t: number; dauer: number; fertig?: boolean; }

export interface Stadt {
  name: string; lat0: number; lon0: number; ersatz: boolean;
  haeuser: Haus[]; bruecken: Bruecke[]; spezial: Haus[]; pois: Poi[];
  kacheln: Map<string, 'wartet' | 'ok' | 'fehler'>; ids: Set<string>;
  faktor: number; rest: number; einwohnerEcht: number; fehlerGemeldet: boolean;
}
export interface Spiel {
  phase: 'planung' | 'welle' | 'rundeEnde' | 'ende'; runde: number; radius: number; geld: number; wellenZeit: number;
  tempo: number; pause: boolean; takt: number; safezoneFrei: number; tote: number; besiegt: number; maxEinw: number;
  rundeStartEinw: number; warteschlange: { t: number; x: number; y: number; mut: boolean }[]; gesehen: Record<number, number>;
  uhr: number; zonenNr: number; zaeh: number; naechsterRadius: number;
  schwierigkeit: Schwierigkeit;
}

/** Rasterdaten (Weltgröße fest) */
export const wasser = new Uint8Array(GN);
export const hausVon = new Int32Array(GN);
export const brueckeVon = new Int32Array(GN);
export const begehbar = new Uint8Array(GN);      // 0 gesperrt · 1 frei · 2 Haus (langsam)
export const imKreis = new Uint8Array(GN);
export const bauVon = new Int32Array(GN);
export const bauArt = new Uint8Array(GN);        // 1 Barrikade · 2 Draht · 3 Graben

/** Veränderlicher Zustand */
export const Z = {
  stadt: null as Stadt | null,
  spiel: null as Spiel | null,
  buerger: [] as Buerger[],
  zombies: [] as Zombie[],
  einheiten: [] as Einheit[],
  zonen: [] as Zone[],
  nester: [] as Nest[],
  feuer: [] as Feuer[],
  effekte: [] as Effekt[],
  wuerfe: [] as Wurf[],
  faelle: [] as Fall[],
  brennend: [] as Haus[],
  stuetzpunkte: [] as Stuetzpunkt[],
  bauNachId: new Map<number, Einheit>(),
  naechsteId: 0,
  ffSchutzAlt: true,
  ffBeuteUhr: 0,
  spUhr: 0,
  kreisR: 0,
  meldungen: [] as string[],
  /** Eine Vorbereitung hat begonnen bzw. die Stadt ist verloren: der Spielstand muss nachgeführt werden */
  standFaellig: false,
  standWeg: false,
  /** Nachrichten an die Oberfläche (Kartenteile, Änderungen) */
  ausgang: [] as VomWorker[],
};

export function melde(text: string): void { Z.meldungen.push(text); }
export function sende(n: VomWorker): void { Z.ausgang.push(n); }
export const S = () => Z.spiel!;
export const ST = () => Z.stadt!;

/* ---------- Räumliches Gitter für „wer ist in der Nähe?“ ---------- */
export const HW = Math.ceil(2 * R_MAX / HC), HN = HW * HW;
export const hbKopf = new Int32Array(HN).fill(-1), hzKopf = new Int32Array(HN).fill(-1);
export const H = { bNext: new Int32Array(60000), zNext: new Int32Array(60000), bBenutzt: [] as number[], zBenutzt: [] as number[] };
function hz(x: number, y: number): number {
  let gx = ((x + R_MAX) / HC) | 0, gy = ((y + R_MAX) / HC) | 0;
  gx = gx < 0 ? 0 : gx >= HW ? HW - 1 : gx; gy = gy < 0 ? 0 : gy >= HW ? HW - 1 : gy;
  return gy * HW + gx;
}
function hashBau(liste: { x: number; y: number }[], kopf: Int32Array, next: Int32Array, benutzt: number[]): void {
  for (const c of benutzt) kopf[c] = -1;
  benutzt.length = 0;
  for (let i = 0; i < liste.length; i++) { const c = hz(liste[i].x, liste[i].y); if (kopf[c] === -1) benutzt.push(c); next[i] = kopf[c]; kopf[c] = i; }
}
export function hashAlles(): void {
  if (H.bNext.length < Z.buerger.length + 10) H.bNext = new Int32Array(Z.buerger.length * 2);
  if (H.zNext.length < Z.zombies.length + 10) H.zNext = new Int32Array(Z.zombies.length * 2);
  hashBau(Z.buerger, hbKopf, H.bNext, H.bBenutzt);
  hashBau(Z.zombies, hzKopf, H.zNext, H.zBenutzt);
}
function imUmkreis<T extends { x: number; y: number }>(liste: T[], kopf: Int32Array, next: Int32Array, x: number, y: number, r: number, fn: (e: T, d2: number) => void): void {
  const a = Math.max(0, ((x - r + R_MAX) / HC) | 0), b = Math.min(HW - 1, ((x + r + R_MAX) / HC) | 0);
  const c = Math.max(0, ((y - r + R_MAX) / HC) | 0), d = Math.min(HW - 1, ((y + r + R_MAX) / HC) | 0);
  const r2 = r * r;
  for (let gy = c; gy <= d; gy++) for (let gx = a; gx <= b; gx++)
    for (let i = kopf[gy * HW + gx]; i !== -1; i = next[i]) {
      const e = liste[i]; if (!e) continue;
      const dx = e.x - x, dy = e.y - y, d2 = dx * dx + dy * dy;
      if (d2 <= r2) fn(e, d2);
    }
}
function naechster<T extends { x: number; y: number; weg: boolean }>(liste: T[], kopf: Int32Array, next: Int32Array, x: number, y: number, r: number, filter?: (e: T) => boolean): T | null {
  let best: T | null = null, bd = Infinity;
  imUmkreis(liste, kopf, next, x, y, r, (e, d2) => { if (d2 < bd && !e.weg && (!filter || filter(e))) { bd = d2; best = e; } });
  return best;
}
export const zN = (x: number, y: number, r: number, f?: (z: Zombie) => boolean) => naechster(Z.zombies, hzKopf, H.zNext, x, y, r, f);
export const bN = (x: number, y: number, r: number, f?: (c: Buerger) => boolean) => naechster(Z.buerger, hbKopf, H.bNext, x, y, r, f);
export const zUm = (x: number, y: number, r: number, fn: (z: Zombie, d2: number) => void) => imUmkreis(Z.zombies, hzKopf, H.zNext, x, y, r, fn);
export const bUm = (x: number, y: number, r: number, fn: (c: Buerger, d2: number) => void) => imUmkreis(Z.buerger, hbKopf, H.bNext, x, y, r, fn);
