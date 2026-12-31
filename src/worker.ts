/* Web Worker: führt die Simulation aus und schickt der Oberfläche regelmäßig einen Schnappschuss. */
import type { AnWorker, VomWorker } from './protokoll.js';
import { fuehreAus, pruefe } from './sim/spiel.js';
import { ladeStandUndStarte, ladeUndStarte, schnappschuss, standAuftrag, verdeckt, vorspulen } from './sim/lauf.js';
import { Stand, pruefeStand } from './sim/spielstand.js';
import { liesStand, loescheStand, speichereStand } from './spielstaende.js';
import { Z } from './sim/zustand.js';

const post = (n: VomWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(n, transfer);
let ladeNr = 0;

function ausgangSenden(): void {
  for (const n of Z.ausgang) post(n);
  Z.ausgang = [];
}

/** Speichert oder löscht, wenn die Simulation es verlangt. */
function standNachfuehren(): void {
  const a = standAuftrag(); if (!a) return;
  if ('loesche' in a) void loescheStand(a.loesche);
  else { const nr = ladeNr; void speichereStand(a.speichere).then(fehler => { if (nr === ladeNr) post({ t: 'gespeichert', fehler }); }); }
}
const bereit = () => post({ t: 'bereit', name: Z.stadt!.name, einwohner: Math.round(Z.buerger.length * Z.stadt!.faktor) });

async function fortsetzen(schluessel: string): Promise<void> {
  const nr = ++ladeNr;
  Z.spiel = null;
  const unlesbar = (text: string) => post({ t: 'ladefehler', text, stand: 'unlesbar' });
  const stand = await liesStand(schluessel);
  if (nr !== ladeNr) return;
  const befund = pruefeStand(stand);
  if (befund === 'alt') return unlesbar('Dieser Spielstand stammt von einer älteren Version und lässt sich nicht mehr laden.');
  if (befund === 'neu') return unlesbar('Dieser Spielstand stammt von einer neueren Version. Lade die Seite neu.');
  if (befund !== 'ok') return unlesbar('Dieser Spielstand ist beschädigt und lässt sich nicht laden.');
  try {
    await ladeStandUndStarte(stand as Stand, (text, anteil) => { ausgangSenden(); if (nr === ladeNr) post({ t: 'laden', text, anteil }); });
    if (nr !== ladeNr) return;
    ausgangSenden(); bereit();
  } catch (err) {
    console.warn(err);
    if (nr !== ladeNr) return;
    Z.spiel = null; ausgangSenden();
    if (/nicht erreichbar/.test(String(err))) post({ t: 'ladefehler', text: 'Karte nicht erreichbar. Dein Spielstand bleibt gespeichert.', stand: 'netz' });
    else unlesbar('Dieser Spielstand ist beschädigt und lässt sich nicht laden.');
  }
}

self.onmessage = async (e: MessageEvent<AnWorker>) => {
  const m = e.data;
  if (m.t === 'fortsetzen') return fortsetzen(m.schluessel);
  if (m.t === 'lade') {
    const nr = ++ladeNr;
    try {
      await ladeUndStarte(m.text, m.ort, (text, anteil) => { ausgangSenden(); if (nr === ladeNr) post({ t: 'laden', text, anteil }); }, m.schwierigkeit);
      if (nr !== ladeNr) return;
      ausgangSenden();
      bereit(); standNachfuehren();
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
  if (m.t === 'aktion') { fuehreAus(m.aktion); standNachfuehren(); }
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
  standNachfuehren();
  ausgangSenden();
  if (jetzt - letzterSchnapp >= 30) {
    letzterSchnapp = jetzt;
    const s = schnappschuss();
    post({ t: 'zustand', ...s }, [s.buerger.buffer, s.zombies.buffer]);
  }
}, 16);
