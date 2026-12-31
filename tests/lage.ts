/* Die Lage eines Spiels als vergleichbarer Wert, und gleicher Zufall für zwei Läufe. Für Tests und Test-Bot. */
import { mulberry32 } from '../src/geometrie.js';
import { schnappschuss } from '../src/sim/lauf.js';
import { Z, bauArt, begehbar } from '../src/sim/zustand.js';

/** Alles, was man sieht oder was das Weiterspielen beeinflusst (Meldungen und reine Effekte nicht) */
export function lage() {
  const st = Z.stadt!, { meldungen, effekte, faelle, ...bild } = schnappschuss();
  Z.meldungen = meldungen;
  let raster = 0;
  for (let i = 0; i < begehbar.length; i++) if (begehbar[i] !== 1 || bauArt[i]) raster = (Math.imul(raster, 31) + i * 4 + begehbar[i] + bauArt[i] * 7) | 0;
  return structuredClone({
    ...bild, spiel: { ...bild.spiel, tempo: 0, weiterBereit: false }, raster,
    haeuser: st.haeuser.map(h => [h.cx, h.cy, h.steht, h.brennt, h.typ, h.bewohner, h.besiedelt]),
    bruecken: st.bruecken.map(b => b.ganz), faktor: st.faktor, rest: st.rest,
  });
}

/** Ersetzt Zufall und Uhr, damit zwei Läufe Schritt für Schritt gleich rechnen (Wegfelder in einem Zug). */
export function gleicherZufall<T>(tun: () => T, saat = 4711): T {
  const zufall = Math.random, uhr = performance.now;
  Math.random = mulberry32(saat); performance.now = () => 0;
  try { return tun(); } finally { Math.random = zufall; performance.now = uhr; }
}
