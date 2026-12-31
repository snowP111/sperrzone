/* Test-Bot: spielt mit einfacher Strategie mehrere Runden und zeigt, wie schwer es ist.
   Aufruf: npm run bot -- 8 schwer   (Anzahl Runden, Schwierigkeit; ohne Angabe normal) */
import { EINHEIT, SCHWIERIGKEITEN, Schwierigkeit } from '../src/balance.js';
import { einwohner, fuehreAus } from '../src/sim/spiel.js';
import { ladeStandUndStarte } from '../src/sim/lauf.js';
import { erstelleStand, pruefeStand } from '../src/sim/spielstand.js';
import { Z } from '../src/sim/zustand.js';
import { isDeepStrictEqual } from 'node:util';
import { karteRuhig, spieleWelle, starteErsatzstadt, weiter } from '../tests/hilfen.js';
import { lage } from '../tests/lage.js';

const runden = Number(process.argv[2] || 6);
const stufe = (process.argv[3] || 'normal') as Schwierigkeit;
if (!SCHWIERIGKEITEN.includes(stufe)) throw new Error('Schwierigkeit: ' + SCHWIERIGKEITEN.join(', '));
await starteErsatzstadt(stufe);
console.log('Schwierigkeit:', stufe);
const zeilen: Record<string, string | number>[] = [];
for (let r = 1; r <= runden; r++) {
  // Jede Vorbereitung: speichern, neu laden, vergleichen und mit dem geladenen Spiel weitermachen
  await karteRuhig();
  Z.meldungen = [];
  const stand = erstelleStand(), vorher = lage();
  if (pruefeStand(stand) !== 'ok') throw new Error('Spielstand unlesbar in Runde ' + r);
  await ladeStandUndStarte(stand, () => {});
  Z.meldungen = [];
  if (!isDeepStrictEqual(lage(), vorher)) throw new Error('Lage nach dem Laden anders in Runde ' + r);
  const sp = Z.spiel!;
  // Strategie: jede Runde eine Safezone im Ring, dazu Geschütze und Granatwerfer daneben
  const a = r * 2.1, R = Math.min(sp.radius * 0.5, 120 + r * 40), x = Math.cos(a) * R, y = Math.sin(a) * R;
  fuehreAus({ a: 'platziere', art: 'safezone', x, y });
  for (const [art, dx, dy] of [['geschuetz', 45, 0], ['geschuetz', -45, 0], ['granatwerfer', 0, 45]] as const)
    if (sp.geld > EINHEIT[art].preis + 500) fuehreAus({ a: 'platziere', art, x: x + dx, y: y + dy });
  const t0 = performance.now(), vor = einwohner();
  const schritte = spieleWelle();
  zeilen.push({ Runde: r, Einwohner: einwohner(), Verlust: vor - einwohner(), Zombies: Z.zombies.length, Nester: Z.nester.length,
    Geld: Math.round(sp.geld), 'ms/Schritt': ((performance.now() - t0) / Math.max(1, schritte)).toFixed(2) });
  if (sp.phase === 'ende') { zeilen.push({ Runde: r, Einwohner: 'Atomschlag' }); break; }
  await weiter();
}
console.table(zeilen);
console.log('Spielstand: in jeder Runde gleiche Lage nach dem Laden.');
process.exit(0);
