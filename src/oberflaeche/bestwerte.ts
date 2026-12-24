/* Im Browser gemerkt: Bestwert je Stadt und Schwierigkeit, dazu die zuletzt gewählte Schwierigkeit.
   Kein DOM, damit die Tests es prüfen können. */
import { SCHWIERIGKEITEN, Schwierigkeit } from '../balance.js';

type Bestwert = { runden: number };
function bestwerte(): Record<string, Bestwert> { try { const o = JSON.parse(localStorage.getItem('sperrzone-best') || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } }
/** Normal behält den Stadtnamen als Schlüssel – so zählen alte Bestwerte als Normal. */
const schluessel = (stadt: string, s: Schwierigkeit) => s === 'normal' ? stadt : stadt + '|' + s;
export const bestwert = (stadt: string, s: Schwierigkeit): number => { const r = bestwerte()[schluessel(stadt, s)]?.runden; return typeof r === 'number' ? r : 0; };
/** Merkt überstandene Runden; true = neuer Bestwert */
export function merkeBestwert(stadt: string, s: Schwierigkeit, runden: number): boolean {
  if (runden <= bestwert(stadt, s)) return false;
  try { localStorage.setItem('sperrzone-best', JSON.stringify({ ...bestwerte(), [schluessel(stadt, s)]: { runden } })); } catch { /* privates Fenster */ }
  return true;
}

export function gemerkteSchwierigkeit(): Schwierigkeit {
  try { const s = localStorage.getItem('sperrzone-schwierigkeit') as Schwierigkeit; return SCHWIERIGKEITEN.includes(s) ? s : 'normal'; } catch { return 'normal'; }
}
export function merkeSchwierigkeit(s: Schwierigkeit): void {
  try { localStorage.setItem('sperrzone-schwierigkeit', s); } catch { /* privates Fenster */ }
}
