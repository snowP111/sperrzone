/* Nachrichten zwischen Oberfläche (Hauptthread) und Simulation (Worker). */
import type { Art, Ort, Schwierigkeit, SpezialTyp } from './balance.js';
import type { Linie, Punkt } from './geometrie.js';
import type { Strasse } from './kartendaten.js';

export type Aktion =
  | { a: 'platziere'; art: Art; x: number; y: number }
  | { a: 'linie'; art: Art; x1: number; y1: number; x2: number; y2: number }
  | { a: 'verkaufe'; id: number }
  | { a: 'verbessere'; id: number }
  | { a: 'zone'; id: number; up: 'tore' | 'wachen' | 'platz' }
  | { a: 'aufloesen'; id: number }
  | { a: 'ziel'; id: number; x: number; y: number }
  | { a: 'welle' }
  | { a: 'weiter' };

export type AnWorker =
  | { t: 'lade'; text: string; ort: Ort | null; schwierigkeit: Schwierigkeit }
  | { t: 'fortsetzen'; schluessel: string }
  | { t: 'aktion'; aktion: Aktion }
  | { t: 'pruefe'; art: Art; x: number; y: number; start: Punkt | null }
  | { t: 'tempo'; tempo: number }
  | { t: 'pause'; pause: boolean }
  | { t: 'verdeckt' };          // App gewechselt oder Bildschirm gesperrt

/** Ein Stück Karte, wie die Oberfläche es zum Zeichnen braucht */
export interface HausBild { idx: number; pts: Linie; cx: number; cy: number; flaeche: number; typ: SpezialTyp | null; steht: boolean; fx?: number; fy?: number; }
export interface BrueckeBild { idx: number; pts: Linie; w: number; bahn?: boolean; ganz: boolean; ueberWasser?: boolean; }
export interface TeilBild { haeuser: HausBild[]; strassen: Strasse[]; bruecken: BrueckeBild[]; wasserFl: Linie[][]; wasserLin: Strasse[]; parks: Linie[]; }

export interface EinheitBild {
  id: number; art: Art; x: number; y: number; stufe: number; hp: number; max: number; zr: number; rot: number;
  rw: number; x1?: number; y1?: number; x2?: number; y2?: number; tx?: number | null; ty?: number | null;
  soldaten?: number[]; minen?: number[]; feuert?: boolean;
  wert: number; upPreis: number; unterhalt: number; sp: string | null; spExtras: string[];
}
export interface ZoneBild { id: number; nr: number; x: number; y: number; r: number; hp: number; max: number; anzahl: number; kap: number; wachen: number; gebrochen: boolean; }
export interface NestBild { id: number; x: number; y: number; r: number; hp: number; max: number; }
export interface SpBild { name: string; cx: number; cy: number; r: number; schaden: number; }
export interface Effekt { art: string; x: number; y: number; x2?: number; y2?: number; t: number; dauer: number; r?: number; }

export interface SpielBild {
  phase: 'planung' | 'welle' | 'rundeEnde' | 'ende'; runde: number; radius: number; geld: number; wellenZeit: number;
  tempo: number; pause: boolean; safezoneFrei: number; einwohner: number; zombies: number; faktor: number; uhr: number;
  hatWasser: boolean; weiterBereit: boolean; schwierigkeit: Schwierigkeit;
}
export interface Schnappschuss {
  spiel: SpielBild;
  buerger: Float32Array;       // x, y, infiziert (0/1)
  zombies: Float32Array;       // x, y, typ
  einheiten: EinheitBild[]; zonen: ZoneBild[]; nester: NestBild[]; stuetzpunkte: SpBild[];
  feuer: { x: number; y: number; r: number; rest: number }[];
  effekte: Effekt[];
  wuerfe: { x: number; y: number }[];
  faelle: { idx: number; fx: number; fy: number; p: number }[];
  brennend: number[];
  meldungen: string[];
}
/** Feld mit Infektionen der Runde: Ecke oben links (m) und Zahl der Menschen */
export interface Schwachstelle { x: number; y: number; n: number }
export interface Reihe { 0: string; 1: string | number }

export type VomWorker =
  | { t: 'laden'; text: string; anteil: number }
  | { t: 'ladefehler'; text: string; stand?: 'netz' | 'unlesbar' }
  /** Ergebnis des selbsttätigen Speicherns; fehler = null heißt gespeichert */
  | { t: 'gespeichert'; fehler: string | null }
  | { t: 'bereit'; name: string; einwohner: number }
  | { t: 'teil'; teil: TeilBild }
  | { t: 'haus'; idx: number; steht: boolean; fx?: number; fy?: number; typ: SpezialTyp | null }
  | { t: 'bruecke'; idx: number; ganz: boolean; ueberWasser: boolean }
  | ({ t: 'zustand' } & Schnappschuss)
  | { t: 'pruefung'; ok: boolean; haus: number; bruecke: number }
  | { t: 'auswahl'; typ: 'zone' | 'einheit'; id: number }
  | { t: 'rundeEnde'; titel: string; betrag: string; reihen: [string, string][]; runde: number; schwachstellen: Schwachstelle[] }
  | { t: 'ende'; reihen: [string, string][] };
