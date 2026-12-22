/* Töne, vollständig mit Web Audio erzeugt (keine Dateien). Startet erst nach der ersten Eingabe – vorher
   erlauben Browser keinen Ton. Lautstärken 0–10, gemerkt im Browser. */
export type Klang = 'wahl' | 'ok' | 'zurueck' | 'bauen' | 'nein' | 'welle' | 'sieg' | 'ende';
const lies = (k: string, sonst: number) => { try { const v = localStorage.getItem(k); return v === null || !(+v >= 0 && +v <= 10) ? sonst : +v; } catch { return sonst; } };
const merke = (k: string, v: number) => { try { localStorage.setItem(k, String(v)); } catch { /* privates Fenster */ } };

let ac: AudioContext | null = null, effekte: GainNode, musik: GainNode, rauschen: AudioBuffer, musikAn = false;
const laut = { effekte: lies('sperrzone-effekte', 6), musik: lies('sperrzone-musik', 5) };
const pegel = (v: number) => (v / 10) ** 2;

function bereit(): AudioContext | null {
  if (ac) { if (ac.state === 'suspended') void ac.resume(); return ac; }
  try { ac = new AudioContext(); } catch { return null; }
  effekte = ac.createGain(); effekte.gain.value = pegel(laut.effekte) * 0.8; effekte.connect(ac.destination);
  musik = ac.createGain(); musik.gain.value = 0; musik.connect(ac.destination);
  rauschen = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = rauschen.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  flaeche(ac);
  return ac;
}
/** Dunkler Klangteppich für Titel und Menü: drei tiefe Schwingungen, Wind, weit entfernte Sirene */
function flaeche(a: AudioContext): void {
  const tief = a.createBiquadFilter(); tief.type = 'lowpass'; tief.frequency.value = 260; tief.connect(musik);
  const atem = a.createOscillator(), hub = a.createGain(); atem.frequency.value = 0.06; hub.gain.value = 110; atem.connect(hub).connect(tief.frequency); atem.start();
  for (const [f, v] of [[41.2, 0.5], [61.8, 0.28], [82.7, 0.16], [98.2, 0.09]]) {
    const o = a.createOscillator(), g = a.createGain(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 9; g.gain.value = v * 0.5; o.connect(g).connect(tief); o.start();
  }
  const w = a.createBufferSource(), wf = a.createBiquadFilter(), wg = a.createGain(); w.buffer = rauschen; w.loop = true; wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.7; wg.gain.value = 0.05; w.connect(wf).connect(wg).connect(musik); w.start();
  const s = a.createOscillator(), sg = a.createGain(), lfo = a.createOscillator(), lg = a.createGain(), an = a.createOscillator(), ag = a.createGain();
  s.type = 'triangle'; s.frequency.value = 520; lfo.frequency.value = 0.11; lg.gain.value = 130; lfo.connect(lg).connect(s.frequency);
  sg.gain.value = 0.006; an.frequency.value = 0.031; ag.gain.value = 0.006; an.connect(ag).connect(sg.gain); s.connect(sg).connect(musik); s.start(); lfo.start(); an.start();
}
function ton(f0: number, f1: number, dauer: number, v: number, art: OscillatorType = 'square', ab = 0): void {
  const a = ac!, t = a.currentTime + ab, o = a.createOscillator(), g = a.createGain(), f = a.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 2400; o.type = art; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dauer);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
  o.connect(f).connect(g).connect(effekte); o.start(t); o.stop(t + dauer + 0.02);
}
function schlag(f: number, dauer: number, v: number, ab = 0): void {
  const a = ac!, t = a.currentTime + ab, q = a.createBufferSource(), g = a.createGain(), l = a.createBiquadFilter();
  q.buffer = rauschen; l.type = 'lowpass'; l.frequency.setValueAtTime(f, t); l.frequency.exponentialRampToValueAtTime(60, t + dauer);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dauer); q.connect(l).connect(g).connect(effekte); q.start(t, Math.random()); q.stop(t + dauer);
}
export function spiele(k: Klang): void {
  if (!laut.effekte || !bereit()) return;
  if (k === 'wahl') ton(880, 760, 0.05, 0.08);
  else if (k === 'ok') { ton(420, 840, 0.09, 0.14); schlag(1800, 0.16, 0.12); }
  else if (k === 'zurueck') ton(520, 260, 0.1, 0.11);
  else if (k === 'bauen') { schlag(700, 0.18, 0.4); ton(150, 70, 0.14, 0.28, 'triangle'); }
  else if (k === 'nein') { ton(170, 150, 0.09, 0.14); ton(140, 120, 0.12, 0.14, 'square', 0.1); }
  else if (k === 'welle') for (let i = 0; i < 3; i++) { ton(330, 640, 0.6, 0.12, 'sawtooth', i * 1.1); ton(640, 330, 0.5, 0.12, 'sawtooth', 0.6 + i * 1.1); }
  else if (k === 'sieg') [262, 392, 523].forEach((f, i) => ton(f, f, 0.5, 0.12, 'triangle', i * 0.12));
  else { schlag(2400, 3, 0.9); ton(90, 28, 2.6, 0.6, 'triangle'); }
}
/** Klangteppich ein- oder ausblenden (Titel und Menü an, im Spiel aus) */
export function setzeMusik(an: boolean): void {
  musikAn = an; if (!ac) { if (!an || !laut.musik || !bereit()) return; }
  musik.gain.setTargetAtTime(an ? pegel(laut.musik) * 0.55 : 0, ac!.currentTime, an ? 1.2 : 0.5);
}
export const lautstaerke = (k: keyof typeof laut) => laut[k];
export function setzeLautstaerke(k: keyof typeof laut, v: number): void {
  laut[k] = Math.max(0, Math.min(10, v)); merke('sperrzone-' + k, laut[k]);
  if (!bereit()) return;
  if (k === 'effekte') { effekte.gain.value = pegel(laut.effekte) * 0.8; spiele('wahl'); } else setzeMusik(musikAn);
}
document.addEventListener('visibilitychange', () => { if (ac) void (document.hidden ? ac.suspend() : ac.resume()); });
