/* Erzeugt die Kartenpakete unter karten/ aus OpenStreetMap (Overpass).
   Aufruf: npm run karten   – hinter einem Proxy mit NODE_USE_ENV_PROXY=1.
   Rohantworten werden in ROHDATEN (Standard: Temp-Ordner) zwischengelegt, ein Abbruch kann weitermachen. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { KACHEL } from '../src/balance.js';
import { OVERPASS, overpassAnfrage } from '../src/kartendaten.js';
import { PAKETE, PAKET_BIS, PAKET_VON, packe } from '../src/kartenpakete.js';

const roh = process.env.ROHDATEN || tmpdir() + '/sperrzone-rohdaten';
const warte = (s: number) => new Promise(r => setTimeout(r, s * 1000));
await mkdir(roh, { recursive: true });

async function hole(q: string): Promise<any[]> {
  for (let versuch = 0; ; versuch++) {
    const url = OVERPASS[versuch % 2 ? 1 : 0];
    try {
      const r = await fetch(url + '?data=' + encodeURIComponent(q), { headers: { 'User-Agent': 'osm-client/1.0' }, signal: AbortSignal.timeout(120000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j: any = await r.json();
      if (!j.elements?.length || j.remark) throw new Error(j.remark || 'leere Antwort');
      return j.elements;
    } catch (e) {
      if (versuch >= 11) throw e;
      console.log('  neuer Versuch:', url, String(e));
      await warte(10 + versuch * 5);
    }
  }
}

for (const p of PAKETE) {
  await mkdir(`karten/${p.ordner}`, { recursive: true });
  const kx = 111320 * Math.cos(p.lat * Math.PI / 180), ky = 110540;
  let groesse = 0, gz = 0, startGz = 0;
  for (let i = PAKET_VON; i <= PAKET_BIS; i++) for (let j = PAKET_VON; j <= PAKET_BIS; j++) {
    const name = `${p.ordner}_${i}_${j}`, datei = `${roh}/${name}.json`;
    let elemente: any[];
    try { elemente = JSON.parse(await readFile(datei, 'utf8')); }
    catch {
      const x0 = i * KACHEL, y0 = j * KACHEL, t0 = Date.now();
      elemente = await hole(overpassAnfrage([p.lat - (y0 + KACHEL) / ky, p.lon + x0 / kx, p.lat - y0 / ky, p.lon + (x0 + KACHEL) / kx]));
      console.log(`${name}: ${elemente.length} Elemente in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      await writeFile(datei, JSON.stringify(elemente));
      await warte(3);
    }
    const text = JSON.stringify(packe(elemente, p.lat, p.lon));
    await writeFile(`karten/${p.ordner}/${i}_${j}.json`, text);
    const g = gzipSync(text).length;
    groesse += text.length; gz += g;
    if (i >= -1 && i <= 0 && j >= -1 && j <= 0) startGz += g;
  }
  const mb = (n: number) => (n / 1e6).toFixed(2) + ' MB';
  console.log(`== ${p.ordner}: gesamt ${mb(groesse)} (gzip ${mb(gz)}), Start-Kacheln gzip ${mb(startGz)}`);
}
