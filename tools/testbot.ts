/* Test-Bot: spielt mit einfacher Strategie mehrere Runden und zeigt, wie schwer es ist.
   Aufruf: npm run bot -- 8 schwer   (Anzahl Runden, Schwierigkeit; ohne Angabe normal) */
import { EINHEIT, SCHWIERIGKEITEN, Schwierigkeit } from '../src/balance.js';
import { einwohner, fuehreAus } from '../src/sim/spiel.js';
import { Z } from '../src/sim/zustand.js';
import { spieleWelle, starteErsatzstadt, weiter } from '../tests/hilfen.js';

const runden = Number(process.argv[2] || 6);
const stufe = (process.argv[3] || 'normal') as Schwierigkeit;
if (!SCHWIERIGKEITEN.includes(stufe)) throw new Error('Schwierigkeit: ' + SCHWIERIGKEITEN.join(', '));
await starteErsatzstadt(stufe);
console.log('Schwierigkeit:', stufe);
const zeilen: Record<string, string | number>[] = [];
for (let r = 1; r <= runden; r++) {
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
process.exit(0);
