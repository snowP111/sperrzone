/* Gemeinsame Hilfen für Tests und Test-Bot: Ersatzstadt laden, Runden spielen. */
import { DT, ORTE, R_STEP, Schwierigkeit } from '../src/balance.js';
import { ladeUndStarte } from '../src/sim/lauf.js';
import { fuehreAus, schritt } from '../src/sim/spiel.js';
import { kachelnBereit } from '../src/sim/welt.js';
import { Z } from '../src/sim/zustand.js';

export async function starteErsatzstadt(schwierigkeit?: Schwierigkeit): Promise<void> {
  await ladeUndStarte('Ersatzstadt', ORTE.find(o => o.ersatz)!, () => {}, schwierigkeit);
}
/** Spielt eine Welle bis zum Rundenende (oder Spielende) durch. */
export function spieleWelle(maxSchritte = 6000): number {
  fuehreAus({ a: 'welle' });
  let n = 0;
  while (Z.spiel!.phase === 'welle' && n < maxSchritte) { schritt(DT); n++; }
  return n;
}
/** Wartet, bis die nächste Runde starten kann, und startet sie. */
export async function weiter(): Promise<void> {
  for (let k = 0; k < 200 && Z.spiel!.phase === 'rundeEnde'; k++) {
    fuehreAus({ a: 'weiter' });
    if (Z.spiel!.phase === 'rundeEnde') await new Promise(r => setTimeout(r, 20));
  }
}
/** Wartet auf die Kartenstücke, die im Hintergrund für die nächsten Runden nachladen. */
export async function karteRuhig(): Promise<void> {
  while (!kachelnBereit(Z.spiel!.radius + 2 * R_STEP + 300)) await new Promise(r => setTimeout(r, 10));
}
