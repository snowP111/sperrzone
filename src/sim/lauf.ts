/* Steuerung der Simulation: Stadt laden, Takt, Schnappschuss für die Oberfläche.
   Wird vom Worker und von den Tests benutzt (kein DOM). */
import * as B from '../balance.js';
import { EINHEIT, Ort, R_START, R_STEP, Schwierigkeit } from '../balance.js';
import { sucheOrt } from '../kartendaten.js';
import type { EinheitBild, Schnappschuss } from '../protokoll.js';
import { einwohner, hatWasser, maxHp, neuesSpiel, reichweite, schritt, spText, unterhalt, upgradePreis, verkaufswert, weiterBereit } from './spiel.js';
import { Stand, erstelleStand, wendeStandAn } from './spielstand.js';
import { bestimmeFaktor, fordereAn, fordereKacheln, kachelSchluessel, kachelnBereit, kachelnFuer, kachelnOk, neueStadt, waehleRathaus } from './welt.js';
import { Z } from './zustand.js';

const warte = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Lädt eine Stadt bis zum ersten Spielgebiet und startet das Spiel. Wirft bei Fehlern. */
export async function ladeUndStarte(text: string, ort: Ort | null, fortschritt: (text: string, anteil: number) => void, schwierigkeit: Schwierigkeit = 'normal'): Promise<void> {
  Z.spiel = null;
  if (ort && ort.ersatz) neueStadt('Ersatzstadt', 0, 0, true);
  else {
    fortschritt('Suche Stadt', 0.06);
    const ziel = ort && ort.lat != null && ort.lon != null ? { name: ort.name, lat: ort.lat, lon: ort.lon } : await sucheOrt(text);
    neueStadt(ziel.name, ziel.lat, ziel.lon, false);
  }
  const r0 = R_START + 2 * R_STEP + 300, noetig = kachelnFuer(r0).length;
  fordereAn(r0);
  while (!kachelnBereit(r0)) {
    fortschritt(Z.stadt!.ersatz ? 'Baue Ersatzstadt' : 'Lade Häuser, Straßen und Brücken', 0.1 + 0.7 * kachelnOk(r0) / noetig);
    await warte(100);
  }
  if (!kachelnOk(r0)) throw new Error('Karte nicht erreichbar');
  if (Z.stadt!.haeuser.length < 50) throw new Error('Hier gibt es kaum Häuser');
  bestimmeFaktor();
  waehleRathaus();
  neuesSpiel(schwierigkeit);
}

/** Lädt die Karte eines Spielstands und setzt das Spiel darauf fort. Wirft, wenn die Karte fehlt. */
export async function ladeStandUndStarte(stand: Stand, fortschritt: (text: string, anteil: number) => void): Promise<void> {
  Z.spiel = null; Z.standFaellig = false; Z.standWeg = false;
  neueStadt(stand.name, stand.lat0, stand.lon0, stand.ersatz);
  const meine = Z.stadt!, noetig = new Set(stand.kacheln);
  const liste = kachelnFuer(B.R_MAX).filter(([i, j]) => noetig.has(kachelSchluessel(i, j)));
  const da = (s: 'ok' | 'fehler') => stand.kacheln.filter(k => meine.kacheln.get(k) === s).length;
  fordereKacheln(liste);
  while (da('ok') < stand.kacheln.length) {
    if (Z.stadt !== meine) throw new Error('abgebrochen');
    if (da('fehler') || liste.length < stand.kacheln.length) throw new Error('Karte nicht erreichbar');
    fortschritt('Lade deinen Einsatz', 0.1 + 0.8 * da('ok') / stand.kacheln.length);
    await warte(50);
  }
  wendeStandAn(stand);
  fordereAn(Z.spiel!.radius + 2 * R_STEP + 300);
  Z.meldungen.push('Spielstand geladen.');
}

/** Was mit dem gespeicherten Stand zu tun ist, seit zuletzt gefragt wurde */
export function standAuftrag(): { speichere: Stand } | { loesche: string } | null {
  if (!Z.spiel || !Z.stadt) return null;
  if (Z.standWeg) { Z.standWeg = false; return { loesche: Z.stadt.name }; }
  if (!Z.standFaellig || Z.spiel.phase !== 'planung') return null;
  Z.standFaellig = false;
  return { speichere: erstelleStand() };
}

/** Schnappschuss für die Oberfläche; Zahlenlisten als Float32Array (übertragbar). */
export function schnappschuss(): Schnappschuss {
  const sp = Z.spiel!, st = Z.stadt!;
  const b = new Float32Array(Z.buerger.length * 3);
  Z.buerger.forEach((c, i) => { b[i * 3] = c.x; b[i * 3 + 1] = c.y; b[i * 3 + 2] = c.zust === 2 ? 1 : 0; });
  const z = new Float32Array(Z.zombies.length * 3);
  Z.zombies.forEach((o, i) => { z[i * 3] = o.x; z[i * 3 + 1] = o.y; z[i * 3 + 2] = o.typ; });
  const einheiten: EinheitBild[] = Z.einheiten.map(u => ({
    id: u.id, art: u.art, x: u.x, y: u.y, stufe: u.stufe, hp: u.hp, max: maxHp(u), zr: u.zr, rot: u.rot, rw: reichweite(u),
    x1: u.x1, y1: u.y1, x2: u.x2, y2: u.y2, tx: u.tx, ty: u.ty,
    soldaten: u.soldaten ? u.soldaten.filter(s => !s.tot).flatMap(s => [s.x, s.y]) : undefined,
    minen: u.minen ? u.minen.filter(m => m.scharf).flatMap(m => [m.x, m.y]) : undefined,
    feuert: !!u.feuert, wert: verkaufswert(u), upPreis: upgradePreis(u), unterhalt: unterhalt(u),
    sp: u.sp ? spText(u.sp) : null, spExtras: u.sp ? u.sp.extras : [],
  }));
  const meldungen = Z.meldungen; Z.meldungen = [];
  return {
    spiel: { phase: sp.phase, runde: sp.runde, radius: sp.radius, geld: sp.geld, wellenZeit: sp.wellenZeit, tempo: sp.tempo, pause: sp.pause,
      safezoneFrei: sp.safezoneFrei, einwohner: einwohner(), zombies: Z.zombies.length + (sp.phase === 'welle' ? sp.warteschlange.length : 0),
      faktor: st.faktor, uhr: sp.uhr, hatWasser: hatWasser(), weiterBereit: weiterBereit(), schwierigkeit: sp.schwierigkeit },
    buerger: b, zombies: z, einheiten,
    zonen: Z.zonen.map(s => ({ id: s.id, nr: s.nr, x: s.x, y: s.y, r: s.r, hp: s.hp, max: s.max, anzahl: s.anzahl * st.faktor, kap: s.kap, wachen: s.wachen, gebrochen: s.gebrochen })),
    nester: Z.nester.map(n => ({ id: n.id, x: n.x, y: n.y, r: n.r, hp: n.hp, max: n.max })),
    stuetzpunkte: Z.stuetzpunkte.map(s => ({ name: s.name, cx: s.cx, cy: s.cy, r: s.r, schaden: s.schaden })),
    feuer: Z.feuer.map(f => ({ x: f.x, y: f.y, r: f.r, rest: f.dauer - f.t })),
    effekte: Z.effekte.map(e => ({ art: e.art, x: e.x, y: e.y, x2: e.x2, y2: e.y2, t: e.t, dauer: e.dauer, r: e.r })),
    wuerfe: Z.wuerfe.map(w => { const p = w.t / w.dauer; return { x: w.x0 + (w.x1 - w.x0) * p, y: w.y0 + (w.y1 - w.y0) * p - Math.sin(p * Math.PI) * 8 }; }),
    faelle: Z.faelle.map(f => ({ idx: f.h.idx, fx: f.fx, fy: f.fy, p: Math.min(1, f.t / f.dauer) })),
    brennend: Z.brennend.map(h => h.idx),
    meldungen,
  };
}

/** Die Seite ist nicht mehr zu sehen: eine laufende Welle anhalten. Weiter geht es erst per Knopf. */
export function verdeckt(): void { if (Z.spiel?.phase === 'welle') Z.spiel.pause = true; }

/** Schritte für eine verstrichene Echtzeit (mit Tempo), höchstens 6 auf einmal */
let sammler = 0;
export function vorspulen(sekunden: number): number {
  const sp = Z.spiel; if (!sp || sp.pause || sp.phase === 'rundeEnde') return 0;
  sammler += sekunden * (sp.phase === 'welle' ? sp.tempo : 1);
  let n = 0;
  while (sammler >= B.DT && n < 6) { schritt(B.DT); sammler -= B.DT; n++; if (Z.spiel!.phase === 'rundeEnde') break; }
  if (n === 6) sammler = 0;
  return n;
}
export { EINHEIT };
