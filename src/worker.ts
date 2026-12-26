/* Web Worker: führt die Simulation aus und schickt der Oberfläche regelmäßig einen Schnappschuss. */
import type { AnWorker, VomWorker } from './protokoll.js';
import { fuehreAus, pruefe } from './sim/spiel.js';
import { ladeUndStarte, schnappschuss, verdeckt, vorspulen } from './sim/lauf.js';
import { Z } from './sim/zustand.js';

const post = (n: VomWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(n, transfer);
let ladeNr = 0;

function ausgangSenden(): void {
  for (const n of Z.ausgang) post(n);
  Z.ausgang = [];
}

self.onmessage = async (e: MessageEvent<AnWorker>) => {
  const m = e.data;
  if (m.t === 'lade') {
    const nr = ++ladeNr;
    try {
      await ladeUndStarte(m.text, m.ort, (text, anteil) => { ausgangSenden(); if (nr === ladeNr) post({ t: 'laden', text, anteil }); }, m.schwierigkeit);
      if (nr !== ladeNr) return;
      ausgangSenden();
      post({ t: 'bereit', name: Z.stadt!.name, einwohner: Math.round(Z.buerger.length * Z.stadt!.faktor) });
    } catch (err) {
      console.warn(err);
      if (nr !== ladeNr) return;
      ausgangSenden();
      const text = String((err as Error).message || err);
      post({ t: 'ladefehler', text: /nicht gefunden|kaum Häuser/.test(text) ? text : 'Karte nicht erreichbar' });
    }
    return;
  }
  if (!Z.spiel) return;
  if (m.t === 'aktion') fuehreAus(m.aktion);
  else if (m.t === 'pruefe') { const r = pruefe(m.art, m.x, m.y, m.start); post({ t: 'pruefung', ...r }); }
  else if (m.t === 'tempo') Z.spiel.tempo = m.tempo;
  else if (m.t === 'pause') Z.spiel.pause = m.pause;
  else if (m.t === 'verdeckt') verdeckt();
};

/* Takt: alle ~16 ms rechnen; Schnappschuss mit höchstens ~30 Bildern pro Sekunde */
let letzte = performance.now(), letzterSchnapp = 0;
setInterval(() => {
  const jetzt = performance.now(), dt = Math.min(0.1, (jetzt - letzte) / 1000); letzte = jetzt;
  if (!Z.spiel || !Z.stadt) return;
  vorspulen(dt);
  ausgangSenden();
  if (jetzt - letzterSchnapp >= 30) {
    letzterSchnapp = jetzt;
    const s = schnappschuss();
    post({ t: 'zustand', ...s }, [s.buerger.buffer, s.zombies.buffer]);
  }
}, 16);
