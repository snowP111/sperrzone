/* Zeichnet die Szene aus dem letzten Schnappschuss (Hauptthread). */
import { EINHEIT, R_MAX, RK, SCHWACHSTELLEN_FELD, SPEZIAL, TIPP_RADIUS, ZONE_R, ZTYP } from '../balance.js';
import type { Linie } from '../geometrie.js';
import type { EinheitBild, Schnappschuss, Schwachstelle } from '../protokoll.js';
import { F, K, holeBild } from './karte.js';
import { maleSymbol } from '../oberflaeche/symbole.js';

export const cam = { x: 0, y: 0, z: 1 };
export const ansicht = { W: 0, H: 0 };
export const sx = (x: number) => (x - cam.x) * cam.z + ansicht.W / 2, sy = (y: number) => (y - cam.y) * cam.z + ansicht.H / 2;
export const wx = (X: number) => (X - ansicht.W / 2) / cam.z + cam.x, wy = (Y: number) => (Y - ansicht.H / 2) / cam.z + cam.y;

export interface Vorschau { art: string; x: number; y: number; X: number; Y: number; ok: boolean; start: [number, number] | null; haus: number; bruecke: number; reichweite: number; linie: number; feld: number; finger: boolean; }
export interface Auswahl { typ: 'zone' | 'einheit' | 'nest'; id: number }

const zufall = Math.random;
let ctx: CanvasRenderingContext2D;
export function setzeKontext(c: CanvasRenderingContext2D): void { ctx = c; }

function pfadS(pts: Linie): void { ctx.moveTo(sx(pts[0][0]), sy(pts[0][1])); for (let i = 1; i < pts.length; i++) ctx.lineTo(sx(pts[i][0]), sy(pts[i][1])); ctx.closePath(); }
function linieS(pts: Linie): void { ctx.moveTo(sx(pts[0][0]), sy(pts[0][1])); for (let i = 1; i < pts.length; i++) ctx.lineTo(sx(pts[i][0]), sy(pts[i][1])); }

/** Namen und Zahlen auf der Karte. Sie kommen zuletzt und weichen einander aus; wer keinen Platz findet, entfällt. */
interface Schild { x: number; y: number; r: number; text: string; rot?: boolean; rang: number; anteil?: number; }
let schilder: Schild[] = [];
let gesperrt: number[][] = [];       // Flächen (x, y, b, h), die kein Schild verdecken soll
function maleSchilder(): void {
  const belegt = [...gesperrt];
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  for (const s of schilder.sort((a, b) => b.rang - a.rang)) {
    ctx.font = '600 11px Inter, sans-serif';
    const b = ctx.measureText(s.text).width + 14, h = s.anteil == null ? 20 : 23;
    const orte = [[s.x - b / 2, s.y - s.r - h - 5], [s.x - b / 2, s.y + s.r + 6], [s.x + s.r + 7, s.y - h / 2], [s.x - s.r - b - 7, s.y - h / 2]];
    const o = orte.find(([x, y]) => x > 2 && x + b < ansicht.W - 2 && !belegt.some(q => x < q[0] + q[2] + 3 && x + b + 3 > q[0] && y < q[1] + q[3] + 3 && y + h + 3 > q[1]));
    if (!o) continue;
    const [x, y] = [Math.round(o[0]), Math.round(o[1])]; belegt.push([x, y, b, h]);
    ctx.fillStyle = s.rot ? F.akzent : 'rgba(11,11,13,.92)'; ctx.fillRect(x, y, b, h);
    ctx.fillStyle = s.rot ? '#fff' : '#ebe9e4'; ctx.fillText(s.text, x + 7, y + 10.5);
    if (s.anteil != null) { ctx.fillStyle = 'rgba(235,233,228,.25)'; ctx.fillRect(x, y + h - 3, b, 3); ctx.fillStyle = s.rot ? '#fff' : '#ebe9e4'; ctx.fillRect(x, y + h - 3, b * Math.max(0, Math.min(1, s.anteil)), 3); }
  }
}

/** Deckkraft des Signalrots je Stufe, von wenigen zu vielen Infektionen (auch für die Legende) */
export const STELLEN_DECKUNG = [0.3, 0.5, 0.72, 0.95];
const STELLEN_SCHWELLEN = [0.1, 0.3, 0.6];       // Anteil am schlimmsten Feld, ab dem die nächste Stufe gilt
const STELLEN_SCHILDER = 3;                      // so viele der schlimmsten Felder bekommen eine Zahl

/** Dunkelt die Karte ab und färbt die Felder mit Infektionen ein (Liste: schlimmstes zuerst). */
function maleSchwachstellen(stellen: Schwachstelle[]): void {
  const g = SCHWACHSTELLEN_FELD * cam.z, rand = g > 8 ? 1 : 0;
  ctx.fillStyle = 'rgba(7,7,9,.55)'; ctx.fillRect(0, 0, ansicht.W, ansicht.H);
  schilder = [];
  stellen.forEach((q, i) => {
    const X = sx(q.x), Y = sy(q.y), anteil = q.n / stellen[0].n;
    ctx.fillStyle = `rgba(232,37,59,${STELLEN_DECKUNG[STELLEN_SCHWELLEN.filter(a => anteil > a).length]})`;
    ctx.fillRect(X + rand, Y + rand, g - 2 * rand, g - 2 * rand);
    if (i >= STELLEN_SCHILDER) return;
    ctx.strokeStyle = F.text; ctx.lineWidth = 1.5; ctx.strokeRect(X + rand, Y + rand, g - 2 * rand, g - 2 * rand);     // Rahmen: zu diesem Feld gehört die Zahl
    gesperrt.push([X, Y, g, g]);
    schilder.push({ x: X + g / 2, y: Y + g / 2, r: g / 2, text: q.n.toLocaleString('de-DE') + ' infiziert', rang: STELLEN_SCHILDER - i });
  });
}

export function zeichne(s: Schnappschuss, auswahl: Auswahl | null, maus: { x: number; y: number; drin: boolean }, vorschau: Vorschau | null, stellen: Schwachstelle[] | null = null): void {
  const { W, H } = ansicht, z = cam.z, sp = s.spiel, hoch = z > 0.55; schilder = []; gesperrt = [];
  // Kartenkacheln
  const i0 = Math.floor(wx(0) / RK), i1 = Math.floor(wx(W) / RK), j0 = Math.floor(wy(0) / RK), j1 = Math.floor(wy(H) / RK);
  const budget = { n: hoch ? 3 : 8 }, rMax = sp.radius + RK;
  ctx.imageSmoothingEnabled = true;
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const x0 = i * RK, y0 = j * RK;
    const dx = x0 > 0 ? x0 : x0 + RK < 0 ? -(x0 + RK) : 0, dy = y0 > 0 ? y0 : y0 + RK < 0 ? -(y0 + RK) : 0;
    if (Math.hypot(dx, dy) > rMax || Math.abs(x0) > R_MAX + RK || Math.abs(y0) > R_MAX + RK) continue;
    let c = holeBild(hoch, i, j, budget);
    if (!c && hoch) c = K.cache.get('t' + i + ',' + j) || null;
    if (c) ctx.drawImage(c, Math.floor(sx(x0)), Math.floor(sy(y0)), Math.ceil(RK * z) + 1, Math.ceil(RK * z) + 1);
  }
  // fallende und brennende Häuser
  for (const f of s.faelle) {
    const h = K.haeuser[f.idx]; if (!h) continue;
    const e = f.p * f.p;
    ctx.beginPath(); pfadS(h.pts.map(q => [q[0] + f.fx * e, q[1] + f.fy * e] as [number, number]));
    ctx.fillStyle = `rgba(70,70,78,${1 - f.p * 0.6})`; ctx.fill();
  }
  for (const idx of s.brennend) { const h = K.haeuser[idx]; if (!h) continue; ctx.beginPath(); pfadS(h.pts); ctx.strokeStyle = zufall() < 0.5 ? '#e8913a' : '#e8253b'; ctx.lineWidth = 1.5; ctx.stroke(); }
  for (const f of s.feuer) {
    const a = Math.min(1, f.rest / 4);
    ctx.fillStyle = `rgba(232,80,30,${0.16 * a})`; ctx.beginPath(); ctx.arc(sx(f.x), sy(f.y), f.r * z, 0, 7); ctx.fill();
    for (let k = 0; k < 7; k++) {
      const ang = zufall() * 7, r = zufall() * f.r * 0.8;
      ctx.fillStyle = ['#ff6a2a', '#e8253b', '#ffc04a'][k % 3]; ctx.globalAlpha = a;
      const q = Math.max(2, 3 * z); ctx.fillRect(sx(f.x + Math.cos(ang) * r) - q / 2, sy(f.y + Math.sin(ang) * r) - q / 2, q, q);
    }
    ctx.globalAlpha = 1;
  }
  // besondere Gebäude
  ctx.font = `600 ${Math.max(9, Math.min(13, 7 * z))}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const h of K.haeuser) {
    if (!h || !h.typ || !h.steht || Math.hypot(h.cx, h.cy) > sp.radius) continue;
    const X = sx(h.cx), Y = sy(h.cy), q = Math.max(16, Math.min(28, 11 * z));
    if (X < -20 || Y < -20 || X > W + 20 || Y > H + 20) continue;
    ctx.fillStyle = 'rgba(9,9,10,.85)'; ctx.beginPath(); ctx.arc(X, Y, q * 0.72, 0, 7); ctx.fill();
    ctx.fillStyle = '#ebe9e4'; maleSymbol(ctx, h.typ, X, Y, q);
    if (z > 1.6) schilder.push({ x: X, y: Y, r: q * 0.72, text: SPEZIAL[h.typ].name, rang: 0 });
  }
  // Nester
  for (const n of s.nester) {
    const X = sx(n.x), Y = sy(n.y), R = Math.max(10, n.r * z), puls = 1 + 0.08 * Math.sin(sp.uhr * 4);
    ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6; if (k) ctx.lineTo(X + Math.cos(a) * R * puls, Y + Math.sin(a) * R * puls); else ctx.moveTo(X + Math.cos(a) * R * puls, Y + Math.sin(a) * R * puls); } ctx.closePath();
    ctx.fillStyle = '#0f2a12'; ctx.fill(); ctx.strokeStyle = '#3fdc4a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = auswahl && auswahl.typ === 'nest' && auswahl.id === n.id ? F.akzent : 'rgba(63,220,74,.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(X, Y, R * 1.9 * puls, 0, 7); ctx.stroke();
    schilder.push({ x: X, y: Y, r: R * 1.9, text: 'Nest', rang: 3, anteil: n.hp / n.max });
  }
  // Safezones
  for (const q of s.zonen) {
    const X = sx(q.x), Y = sy(q.y), R = q.r * z;
    ctx.fillStyle = q.gebrochen ? 'rgba(232,37,59,.12)' : 'rgba(235,233,228,.06)';
    ctx.beginPath(); ctx.arc(X, Y, R, 0, 7); ctx.fill();
    ctx.strokeStyle = q.gebrochen ? F.akzent : '#ebe9e4'; ctx.lineWidth = Math.max(1.5, 1.6 * z);
    ctx.beginPath(); ctx.arc(X, Y, R, 0, 7); ctx.stroke();
    ctx.fillStyle = F.akzent;
    const g = Math.max(4, 5 * z);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; ctx.fillRect(X + Math.cos(a) * R - g / 2, Y + Math.sin(a) * R - g / 2, g, g); }
    if (auswahl && auswahl.typ === 'zone' && auswahl.id === q.id) { ctx.strokeStyle = F.akzent; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(X, Y, R + 6, 0, 7); ctx.stroke(); }
    schilder.push({ x: X, y: Y, r: R + 4, text: q.gebrochen ? 'Durchbruch · ' + q.anzahl.toLocaleString('de-DE') : q.anzahl.toLocaleString('de-DE'), rot: q.gebrochen, rang: 4, anteil: q.hp / q.max });
  }
  // Einwohner und Zombies (in der Ansicht „Schwachstellen“ ausgeblendet, damit die Felder lesbar bleiben)
  const pb = z < 0.35 ? 1.2 : Math.max(1.6, 1.6 * z);
  const b = stellen ? new Float32Array(0) : s.buerger;
  ctx.fillStyle = F.buerger;
  for (let i = 0; i < b.length; i += 3) { if (b[i + 2]) continue; const X = sx(b[i]), Y = sy(b[i + 1]); if (X < -4 || Y < -4 || X > W + 4 || Y > H + 4) continue; ctx.fillRect(X - pb / 2, Y - pb / 2, pb, pb); }
  ctx.fillStyle = '#b9e6a8';
  for (let i = 0; i < b.length; i += 3) { if (!b[i + 2]) continue; ctx.fillRect(sx(b[i]) - pb / 2, sy(b[i + 1]) - pb / 2, pb, pb); }
  const zz = stellen ? new Float32Array(0) : s.zombies;
  for (let t = 0; t < ZTYP.length; t++) {
    ctx.fillStyle = ZTYP[t].farbe; const q = pb * ZTYP[t].gr * 1.15;
    for (let i = 0; i < zz.length; i += 3) { if (zz[i + 2] !== t) continue; const X = sx(zz[i]), Y = sy(zz[i + 1]); if (X < -6 || Y < -6 || X > W + 6 || Y > H + 6) continue; ctx.fillRect(X - q / 2, Y - q / 2, q, q); }
  }
  ctx.fillStyle = '#8f8d87';
  for (const w of s.wuerfe) ctx.fillRect(sx(w.x) - 2, sy(w.y) - 2, 4, 4);
  // Stützpunkte
  ctx.textAlign = 'left';
  for (const q of s.stuetzpunkte) {
    const X = sx(q.cx), Y = sy(q.cy), R = q.r * z;
    ctx.strokeStyle = 'rgba(235,233,228,.4)'; ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.arc(X, Y, R, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    schilder.push({ x: X, y: Y, r: R, text: q.name + ' +' + Math.round(q.schaden * 100) + ' %', rang: 2 });
  }
  ctx.textAlign = 'center';
  for (const u of s.einheiten) zeichneEinheit(u, z, sp.uhr, !!auswahl && auswahl.typ === 'einheit' && auswahl.id === u.id, maus);
  // Effekte
  for (const e of stellen ? [] : s.effekte) {          // eingefrorene Schüsse stören dort nur
    if (e.art === 'spur') { ctx.strokeStyle = 'rgba(255,236,200,.75)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(sx(e.x), sy(e.y)); ctx.lineTo(sx(e.x2!), sy(e.y2!)); ctx.stroke(); }
    else if (e.art === 'expl' || e.art === 'staub') {
      const p = e.t / e.dauer; ctx.fillStyle = e.art === 'staub' ? `rgba(143,141,135,${0.6 * (1 - p)})` : `rgba(255,${(160 - p * 120) | 0},40,${0.75 * (1 - p)})`;
      ctx.beginPath(); ctx.arc(sx(e.x), sy(e.y), Math.max(3, (e.r || 5) * z * (0.4 + p * 0.8)), 0, 7); ctx.fill();
    } else if (e.art === 'lunte' || e.art === 'luft') {
      const p = e.t / e.dauer, R = (e.art === 'luft' ? 36 : 10) * z;
      ctx.strokeStyle = F.akzent; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.arc(sx(e.x), sy(e.y), Math.max(8, R * (1.4 - p * 0.4)), 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(sx(e.x) - 6, sy(e.y)); ctx.lineTo(sx(e.x) + 6, sy(e.y)); ctx.moveTo(sx(e.x), sy(e.y) - 6); ctx.lineTo(sx(e.x), sy(e.y) + 6); ctx.stroke();
      if (e.art === 'luft') {
        const ax = e.x - 600 + p * 600, ay = e.y - 300 + p * 300;
        ctx.fillStyle = '#ebe9e4'; ctx.save(); ctx.translate(sx(ax), sy(ay)); ctx.rotate(Math.atan2(1, 2));
        ctx.fillRect(-9, -1.5, 18, 3); ctx.fillRect(-2, -8, 4, 16); ctx.restore();
      }
    }
  }
  // Nebel außerhalb des Spielgebiets
  ctx.fillStyle = 'rgba(7,7,9,.8)';
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(sx(0), sy(0), sp.radius * z, 0, Math.PI * 2, true); ctx.fill();
  // Rand der Sperrzone: dieselbe rote Linie wie im Titelbild
  for (const [b, a] of [[14, 0.06], [6, 0.12], [1.5, 0.9]]) { ctx.strokeStyle = `rgba(232,37,59,${a})`; ctx.lineWidth = b; ctx.beginPath(); ctx.arc(sx(0), sy(0), sp.radius * z, 0, 7); ctx.stroke(); }
  if (stellen) maleSchwachstellen(stellen);
  maleSchilder();
  // Vorschau beim Platzieren
  if (vorschau && maus.drin) {
    const v = vorschau;
    ctx.strokeStyle = v.ok ? 'rgba(235,233,228,.8)' : F.akzent; ctx.lineWidth = 1; ctx.setLineDash(v.ok ? [] : [4, 4]);
    if (v.linie && v.start) {
      const dx = v.x - v.start[0], dy = v.y - v.start[1], l = Math.hypot(dx, dy), k = l > v.linie ? v.linie / l : 1;
      ctx.lineWidth = v.art === 'patrouille' ? 1 : Math.max(3, 2.6 * z);
      ctx.beginPath(); ctx.moveTo(sx(v.start[0]), sy(v.start[1])); ctx.lineTo(sx(v.start[0] + dx * k), sy(v.start[1] + dy * k)); ctx.stroke();
    } else {
      const R = (v.art === 'safezone' ? ZONE_R : v.art === 'luftschlag' ? 36 : v.art === 'sprengung' ? 10 : v.art === 'minen' ? v.feld : v.linie ? 3 : v.reichweite) * z;
      ctx.beginPath(); ctx.arc(v.X, v.Y, R, 0, 7); ctx.stroke();
    }
    ctx.setLineDash([]);
    // Finger: Ring zum Bestätigen; bei Linien außerdem der gesetzte Anfang
    if (v.finger) { ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(v.X, v.Y, TIPP_RADIUS, 0, 7); ctx.stroke(); ctx.fillStyle = v.ok ? F.text : F.akzent; ctx.fillRect(v.X - 2, v.Y - 2, 4, 4); }
    if (v.start) { ctx.fillStyle = F.akzent; ctx.fillRect(sx(v.start[0]) - 3, sy(v.start[1]) - 3, 6, 6); }
    if (v.haus >= 0 && K.haeuser[v.haus]) { ctx.strokeStyle = F.akzent; ctx.lineWidth = 2; ctx.beginPath(); pfadS(K.haeuser[v.haus].pts); ctx.stroke(); }
    if (v.bruecke >= 0 && K.bruecken[v.bruecke]) { ctx.strokeStyle = F.akzent; ctx.lineWidth = 2; ctx.beginPath(); linieS(K.bruecken[v.bruecke].pts); ctx.stroke(); }
  }
  for (const e of s.effekte) if (e.art === 'atom') {
    const p = e.t / e.dauer;
    ctx.fillStyle = `rgba(232,37,59,${0.5 * p})`; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = `rgba(255,255,255,${1 - p})`; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(sx(0), sy(0), p * Math.max(W, H) * 1.2, 0, 7); ctx.stroke();
  }
}

function hpBalken(X: number, Y: number, u: EinheitBild): void {
  if (u.hp >= u.max) return;
  const bw = 18; ctx.fillStyle = '#222226'; ctx.fillRect(X - bw / 2, Y, bw, 2); ctx.fillStyle = F.akzent; ctx.fillRect(X - bw / 2, Y, bw * Math.max(0, u.hp) / u.max, 2);
}
function stufenMarke(X: number, Y: number, u: EinheitBild): void {
  if (u.stufe < 2) return; ctx.fillStyle = F.akzent; for (let k = 0; k < u.stufe - 1; k++) ctx.fillRect(X + 7 + k * 4, Y - 9, 3, 3);
}
function zeichneEinheit(u: EinheitBild, z: number, uhr: number, sel: boolean, maus: { x: number; y: number; drin: boolean }): void {
  const d = EINHEIT[u.art], X = sx(u.x), Y = sy(u.y);
  if (d.bau) {
    const A: [number, number] = [sx(u.x1!), sy(u.y1!)], Bp: [number, number] = [sx(u.x2!), sy(u.y2!)];
    ctx.lineCap = 'butt';
    if (u.art === 'barrikade') {
      ctx.strokeStyle = sel ? F.akzent : '#b9b5ad'; ctx.lineWidth = Math.max(3, 2.6 * z); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(Bp[0], Bp[1]); ctx.stroke();
      ctx.strokeStyle = '#09090a'; ctx.lineWidth = 1; ctx.setLineDash([2, Math.max(4, 4 * z)]); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(Bp[0], Bp[1]); ctx.stroke(); ctx.setLineDash([]);
    } else if (u.art === 'draht') {
      ctx.strokeStyle = sel ? F.akzent : '#8f8d87'; ctx.lineWidth = 1;
      const n = Math.max(4, Math.round(Math.hypot(Bp[0] - A[0], Bp[1] - A[1]) / 5)), nx = -(Bp[1] - A[1]), ny = Bp[0] - A[0], l = Math.hypot(nx, ny) || 1, amp = Math.max(1.5, 1.2 * z);
      ctx.beginPath();
      for (let k = 0; k <= n; k++) { const t = k / n, q = k % 2 ? amp : -amp; const px = A[0] + (Bp[0] - A[0]) * t + nx / l * q, py = A[1] + (Bp[1] - A[1]) * t + ny / l * q; if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#050506'; ctx.lineWidth = Math.max(4, 3.5 * z); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(Bp[0], Bp[1]); ctx.stroke();
      ctx.strokeStyle = sel ? F.akzent : '#5d5b57'; ctx.lineWidth = 1; ctx.stroke();
      const n = u.stufe === 3 ? 6 : 4; ctx.fillStyle = '#ebe9e4';
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; ctx.fillRect(A[0] + (Bp[0] - A[0]) * t - 1.5, A[1] + (Bp[1] - A[1]) * t - 1.5, 3, 3); }
    }
    stufenMarke(X, Y, u); hpBalken(X, Y + 6, u);
    return;
  }
  if (u.art === 'minen') {
    if (sel || (maus.drin && Math.hypot(maus.x - X, maus.y - Y) < 16)) { ctx.strokeStyle = sel ? F.akzent : 'rgba(235,233,228,.35)'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.arc(X, Y, (d.feld || 14) * z, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    ctx.fillStyle = '#8f8d87'; const q = Math.max(2, 1.2 * z);
    const m = u.minen || []; for (let i = 0; i < m.length; i += 2) ctx.fillRect(sx(m[i]) - q / 2, sy(m[i + 1]) - q / 2, q, q);
    ctx.fillStyle = F.akzent; ctx.fillRect(X - 1.5, Y - 1.5, 3, 3); stufenMarke(X, Y, u);
    return;
  }
  if (u.art === 'patrouille') {
    if (sel) { ctx.strokeStyle = F.akzent; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(sx(u.x1!), sy(u.y1!)); ctx.lineTo(sx(u.x2!), sy(u.y2!)); ctx.stroke(); ctx.setLineDash([]); }
    const q = Math.max(3, 2 * z), so = u.soldaten || [];
    ctx.fillStyle = '#ff4d5e'; for (let i = 0; i < so.length; i += 2) ctx.fillRect(sx(so[i]) - q / 2, sy(so[i + 1]) - q / 2, q, q);
    stufenMarke(X, Y, u);
    return;
  }
  if (d.reichweite && (sel || (maus.drin && Math.hypot(maus.x - X, maus.y - Y) < 14))) {
    ctx.strokeStyle = sel ? F.akzent : 'rgba(235,233,228,.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(X, Y, u.rw * z, 0, 7); ctx.stroke();
    if (d.minimal) { ctx.beginPath(); ctx.arc(X, Y, d.minimal * z, 0, 7); ctx.stroke(); }
    if (sel && u.tx != null && u.ty != null) { ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(sx(u.tx), sy(u.ty)); ctx.stroke(); ctx.setLineDash([]); }
  }
  if (u.art === 'flammenwerfer' && u.feuert) {
    ctx.fillStyle = `rgba(255,${(110 + zufall() * 60) | 0},40,.28)`;
    ctx.beginPath(); ctx.moveTo(X, Y); ctx.arc(X, Y, u.rw * z, u.zr - 0.45, u.zr + 0.45); ctx.closePath(); ctx.fill();
  }
  // Aus der Ferne: kleine, klar getrennte Marken statt übereinanderliegender Zeichnungen
  if (z < 0.85 && u.art !== 'schiff') {
    const q = sel ? 4.5 : 3.5; ctx.fillStyle = '#09090a'; ctx.fillRect(X - q - 1, Y - q - 1, 2 * q + 2, 2 * q + 2); ctx.fillStyle = sel ? F.akzent : d.tempo ? '#ffb3ba' : '#ebe9e4'; ctx.fillRect(X - q, Y - q, 2 * q, 2 * q);
    if (!sel) { ctx.fillStyle = F.akzent; ctx.fillRect(X - 1.2, Y - 1.2, 2.4, 2.4); }
    hpBalken(X, Y + 7, u); return;
  }
  ctx.save(); ctx.translate(X, Y);
  const m = (v: number) => Math.max(v * z, v * 0.9);
  ctx.fillStyle = '#ebe9e4'; ctx.strokeStyle = '#ebe9e4'; ctx.lineWidth = 1.5;
  if (u.art === 'posten') { const q = m(5); ctx.strokeRect(-q / 2, -q / 2, q, q); ctx.fillStyle = F.akzent; ctx.fillRect(-1.5, -1.5, 3, 3); }
  else if (u.art === 'geschuetz') { const q = m(6); ctx.fillRect(-q / 2, -q / 2, q, q); ctx.rotate(u.zr); ctx.fillRect(0, -1, q * 1.1, 2); ctx.fillStyle = F.akzent; ctx.fillRect(-1.5, -1.5, 3, 3); }
  else if (u.art === 'sniper') { const q = m(4.5); ctx.rotate(Math.PI / 4); ctx.strokeRect(-q / 2, -q / 2, q, q); ctx.rotate(u.zr - Math.PI / 4); ctx.fillRect(0, -0.5, q * 2.2, 1); ctx.fillStyle = F.akzent; ctx.fillRect(-1.5, -1.5, 3, 3); }
  else if (u.art === 'granatwerfer') { const q = m(6); ctx.strokeRect(-q / 2, -q / 2, q, q); ctx.rotate(u.zr); ctx.fillRect(0, -2, q * 0.9, 4); ctx.fillStyle = F.akzent; ctx.fillRect(-1.5, -1.5, 3, 3); }
  else if (u.art === 'flammenwerfer') { const q = m(6); ctx.rotate(u.zr); ctx.beginPath(); ctx.moveTo(q * 0.7, 0); ctx.lineTo(-q / 2, -q / 2); ctx.lineTo(-q / 2, q / 2); ctx.closePath(); ctx.fill(); ctx.fillStyle = F.akzent; ctx.fillRect(-2, -1.5, 3, 3); }
  else if (u.art === 'artillerie') { const q = m(8); ctx.fillStyle = '#16161a'; ctx.fillRect(-q / 2, -q / 2, q, q); ctx.strokeRect(-q / 2, -q / 2, q, q); ctx.rotate(u.zr); ctx.fillStyle = '#ebe9e4'; ctx.fillRect(0, -1.5, q * 1.3, 3); ctx.fillStyle = F.akzent; ctx.fillRect(-2, -2, 4, 4); }
  else if (u.art === 'panzer') { ctx.rotate(u.rot); const l = m(9), b = m(5.5); ctx.fillRect(-l / 2, -b / 2, l, b); ctx.rotate(u.zr - u.rot); ctx.fillStyle = '#09090a'; ctx.fillRect(-2, -2, 4, 4); ctx.fillStyle = '#ebe9e4'; ctx.fillRect(0, -1, l * 0.8, 2); }
  else if (u.art === 'heli') { const r = m(7); ctx.rotate(uhr * 18); ctx.fillRect(-r, -0.75, 2 * r, 1.5); ctx.fillRect(-0.75, -r, 1.5, 2 * r); ctx.rotate(-uhr * 18 + u.rot); ctx.fillRect(-3, -2.5, 6, 5); ctx.fillStyle = F.akzent; ctx.fillRect(-1.5, -1.5, 3, 3); }
  else if (u.art === 'schiff') { ctx.rotate(u.rot); const l = m(26), b = m(7); ctx.beginPath(); ctx.moveTo(l / 2, 0); ctx.lineTo(l / 4, -b / 2); ctx.lineTo(-l / 2, -b / 2); ctx.lineTo(-l / 2, b / 2); ctx.lineTo(l / 4, b / 2); ctx.closePath(); ctx.fillStyle = '#16161a'; ctx.fill(); ctx.stroke(); ctx.fillStyle = F.akzent; ctx.fillRect(-2, -2, 4, 4); }
  ctx.restore();
  stufenMarke(X, Y, u); hpBalken(X, Y + 10, u);
}
