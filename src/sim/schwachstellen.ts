/* Schwachstellen: zählt je Feld, wie viele Menschen in der laufenden Runde infiziert wurden.
   Feste Zahlenliste über die ganze Welt, damit eine Infektion nur eine Addition kostet. */
import { R_MAX, SCHWACHSTELLEN_FELD as FELD } from '../balance.js';
import type { Schwachstelle } from '../protokoll.js';

const BREITE = Math.ceil(2 * R_MAX / FELD);
const zaehler = new Uint32Array(BREITE * BREITE);
const spalte = (v: number) => Math.max(0, Math.min(BREITE - 1, Math.floor((v + R_MAX) / FELD)));

export function zaehleInfektion(x: number, y: number): void { zaehler[spalte(y) * BREITE + spalte(x)]++; }
export function leereSchwachstellen(): void { zaehler.fill(0); }

/** Alle Felder mit Infektionen, das schlimmste zuerst. x/y: Ecke oben links; n: Menschen (Punkte × faktor). */
export function schwachstellen(faktor: number): Schwachstelle[] {
  const liste: Schwachstelle[] = [];
  for (let i = 0; i < zaehler.length; i++)
    if (zaehler[i]) liste.push({ x: (i % BREITE) * FELD - R_MAX, y: Math.floor(i / BREITE) * FELD - R_MAX, n: zaehler[i] * faktor });
  return liste.sort((a, b) => b.n - a.n);
}
