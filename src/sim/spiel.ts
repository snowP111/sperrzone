/* Spiellogik: Einwohner, Zombies, Einheiten, Runden, Zerstörung, Nester. */
import * as B from '../balance.js';
import { Art, CELL, EINHEIT, GW, MUT_GEWICHT, R_MAX, R_STEP, Schwierigkeit, SPEZIAL, SP_STUFEN, ZTYP } from '../balance.js';
import { abstandSegment, bbox, fuelleLinie, teilLinie, zellMitte, zelle } from '../geometrie.js';
import type { Aktion } from '../protokoll.js';
import { leereSchwachstellen, schwachstellen, zaehleInfektion } from './schwachstellen.js';
import { feldArbeit, felder, ffRichtung, neuBerechnen, neueFelder, zoneOffen } from './wegfeld.js';
import { berechneZelle, fordereAn, haeuserNahe, kachelnBereit, setzeKreis } from './welt.js';
import {
  Buerger, Einheit, Haus, Mine, Nest, Stuetzpunkt, Z, Zombie, Zone, bN, bUm, bauArt, bauVon, begehbar, hashAlles, hausVon, imKreis,
  melde, sende, wasser, zN, zUm,
} from './zustand.js';

const zufall = () => Math.random();
const S = () => Z.spiel!;
const ST = () => Z.stadt!;

/* ---------------- Start ---------------- */
export function neuesSpiel(schwierigkeit: Schwierigkeit = 'normal'): void {
  const stufe = B.SCHWIERIGKEIT[schwierigkeit];
  Z.spiel = { phase: 'planung', runde: 1, radius: B.R_START, geld: stufe.startGeld, wellenZeit: 0, tempo: 1, pause: false, takt: 0,
    safezoneFrei: 1, tote: 0, besiegt: 0, maxEinw: 0, rundeStartEinw: 0, warteschlange: [], gesehen: {}, uhr: 0, zonenNr: 0, zaeh: stufe.zaeh,
    naechsterRadius: B.R_START, schwierigkeit };
  Z.buerger = []; Z.zombies = []; Z.einheiten = []; Z.zonen = []; Z.feuer = []; Z.effekte = []; Z.wuerfe = []; Z.faelle = [];
  Z.nester = []; Z.brennend = []; Z.stuetzpunkte = []; Z.meldungen = [];
  Z.standWeg = false; Z.standFaellig = true;
  bauVon.fill(0); bauArt.fill(0); Z.bauNachId.clear();
  leereSchwachstellen();
  for (const h of ST().haeuser) h.besiedelt = false;
  setzeKreis(S().radius);
  besiedle(-1, S().radius);
  S().maxEinw = einwohner();
  neueFelder();
  Z.ffSchutzAlt = true;
  fordereAn(S().radius + 2 * R_STEP + 300);
  melde('Setze deine erste Safezone. Dann: Welle starten.');
}
export function punkte(): number { let n = Z.buerger.length; for (const z of Z.zonen) n += z.anzahl; return n; }
export function einwohner(): number { return punkte() * ST().faktor; }

export function findeFrei(x: number, y: number, maxR: number, art = 0): [number, number] | null {
  const i0 = zelle(x, y); if (i0 < 0) return null;
  const ok = (i: number) => i >= 0 && imKreis[i] && (art === 2 ? wasser[i] : begehbar[i] > 0);
  if (ok(i0)) return [x, y];
  const gx = i0 % GW, gy = (i0 / GW) | 0, n = Math.ceil(maxR / CELL);
  for (let r = 1; r <= n; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
    const X = gx + dx, Y = gy + dy; if (X < 0 || Y < 0 || X >= GW || Y >= GW) continue;
    const i = Y * GW + X; if (ok(i)) return zellMitte(i);
  }
  return null;
}
function neuerBuerger(x: number, y: number): Buerger {
  return { x, y, hx: x, hy: y, zust: 0, t: 0, v: 0.85 + zufall() * 0.3, scan: zufall() * 0.3, gefahr: null, wt: 0, wx: 0, wy: 0, weg: false };
}
export function besiedle(rAlt: number, rNeu: number): void {
  const st = ST(); if (!st.faktor) return;
  for (const h of st.haeuser) {
    if (h.besiedelt || !h.steht) continue;
    const d = Math.hypot(h.cx, h.cy); if (d <= rAlt || d > rNeu - 4) continue;
    h.besiedelt = true;
    if (!h.bewohner || Z.buerger.length + Z.zombies.length > B.PUNKTE_DECKEL) continue;
    const p = findeFrei(h.cx, h.cy, 30); if (!p) continue;
    for (let k = 0; k < h.bewohner; k++) Z.buerger.push(neuerBuerger(p[0] + (zufall() - 0.5) * 4, p[1] + (zufall() - 0.5) * 4));
  }
}
/** Nach dem Nachladen eines Kartenstücks: Häuser im Spielgebiet besiedeln */
export function besiedleNeu(): void { besiedle(-1, S().radius); }

function neuerZombie(x: number, y: number, typ = 0): Zombie {
  const hp = ZTYP[typ].hp * S().zaeh;
  const z: Zombie = { x, y, typ, hp, max: hp, cd: 0, wcd: 2 + zufall() * 2, buff: 0, scan: zufall() * 0.4, ziel: null, wx: 0, wy: 0, wt: 0, weg: false };
  Z.zombies.push(z); return z;
}
function mutiere(z: Zombie): void {
  let s = 0; for (const g of MUT_GEWICHT) s += g;
  let r = zufall() * s, typ = 1;
  for (let k = 1; k < MUT_GEWICHT.length; k++) { r -= MUT_GEWICHT[k]; if (r <= 0) { typ = k; break; } }
  z.typ = typ; z.max = ZTYP[typ].hp * S().zaeh; z.hp = z.max;
  if (!S().gesehen[typ]) { S().gesehen[typ] = 1; melde('Mutation entdeckt: ' + ZTYP[typ].name); }
}
function randPunkt(): [number, number] | null {
  for (let k = 0; k < 30; k++) {
    const a = zufall() * Math.PI * 2, r = S().radius - 12;
    const p = findeFrei(Math.cos(a) * r, Math.sin(a) * r, 60);
    if (p) return p;
  }
  return null;
}

/* ---------------- Bewegung ---------------- */
/** art: 0 Boden · 1 Luft · 2 Wasser · 3 Zombie (Barrikaden sperren) */
export function frei(x: number, y: number, art: number): boolean {
  if (x * x + y * y > S().radius * S().radius) return false;
  if (art === 1) return true;
  const i = zelle(x, y); if (i < 0) return false;
  if (art === 2) return wasser[i] === 1;
  if (art === 3 && bauArt[i] === 1) return false;
  return begehbar[i] > 0;
}
function bewege(e: { x: number; y: number }, dx: number, dy: number, v: number, dt: number, art = 0): boolean {
  const l = Math.hypot(dx, dy); if (l < 1e-6) return false;
  let sx = dx / l * v * dt, sy = dy / l * v * dt;
  if (art === 0 || art === 3) { const i = zelle(e.x, e.y); if (i >= 0 && begehbar[i] === 2) { sx *= 0.4; sy *= 0.4; } }
  const nx = e.x + sx, ny = e.y + sy;
  if (frei(nx, ny, art)) { e.x = nx; e.y = ny; return true; }
  if (frei(nx, e.y, art)) { e.x = nx; return true; }
  if (frei(e.x, ny, art)) { e.y = ny; return true; }
  return false;
}
function schlendern(e: { x: number; y: number; wt: number; wx: number; wy: number }, dt: number, v: number, ankerX: number | null, ankerY: number | null, rad: number, art = 0): void {
  e.wt -= dt;
  if (e.wt <= 0) {
    e.wt = 1.5 + zufall() * 3; const a = zufall() * Math.PI * 2; e.wx = Math.cos(a); e.wy = Math.sin(a);
    if (ankerX != null && ankerY != null && Math.hypot(e.x - ankerX, e.y - ankerY) > rad) { e.wx = ankerX - e.x; e.wy = ankerY - e.y; }
  }
  if (!bewege(e, e.wx, e.wy, v, dt, art)) e.wt = 0;
}

/* ---------------- Werte einer Einheit ---------------- */
export function reichweite(u: Einheit): number {
  const d = EINHEIT[u.art]; let r = (d.reichweite || 0) * B.STUFE_RW[u.stufe] * (1 + (u.sp ? u.sp.reichweite : 0));
  if (u.stufe === 3 && u.art === 'posten') r *= 1.3;
  if (u.stufe === 3 && u.art === 'flammenwerfer') r += 10;
  return r;
}
function schadenVon(u: Einheit): number {
  const d = EINHEIT[u.art];
  return (d.schaden || 0) * B.STUFE_SCHADEN[u.stufe] * (1 + (u.sp ? u.sp.schaden : 0))
    * (u.stufe === 3 && u.art === 'flammenwerfer' ? 1.4 : 1) * (u.stufe === 3 && u.art === 'draht' ? 2 : 1);
}
function abklingzeit(u: Einheit): number {
  const d = EINHEIT[u.art]; let c = (d.cd || 1) * (1 - (u.sp ? u.sp.feuerrate : 0));
  if (u.stufe === 3 && u.art === 'geschuetz') c /= 1.5;
  if (u.stufe === 3 && u.art === 'schiff') c /= 1.4;
  return c;
}
function splashVon(u: Einheit): number {
  const d = EINHEIT[u.art]; let s = d.splash || 0;
  if (u.stufe === 3 && u.art === 'granatwerfer') s *= 1.5;
  if (u.stufe === 3 && u.art === 'heli') s = 5;
  return s;
}
export function maxHp(u: Einheit): number { return (EINHEIT[u.art].hp || 1) * B.STUFE_HP[u.stufe] * (u.stufe === 3 && u.art === 'barrikade' ? 1.5 : 1); }
export function unterhalt(u: Einheit): number { return u.art === 'minen' ? 0 : Math.round(EINHEIT[u.art].preis * B.UNTERHALT_ANTEIL * B.STUFE_UNTERHALT[u.stufe]); }
export function verkaufswert(u: Einheit): number { return Math.round(u.investiert * (u.neu && S().phase === 'planung' ? 1 : B.VERKAUF_ANTEIL)); }
export function upgradePreis(u: Einheit): number { return u.stufe >= 3 ? 0 : Math.round(EINHEIT[u.art].preis * B.STUFE_PREIS[u.stufe + 1]); }

function aktiv(h: Haus): boolean { return h.steht && Math.hypot(h.cx, h.cy) <= S().radius; }
function spezialNahe(typ: string, x: number, y: number, r: number): boolean { return ST().spezial.some(h => h.typ === typ && aktiv(h) && Math.hypot(h.cx - x, h.cy - y) <= r); }

/* ---------------- Ein Simulationsschritt ---------------- */
export function schritt(dtSchritt: number): void {
  const sp = S();
  sp.uhr += dtSchritt;
  const welle = sp.phase === 'welle';
  if (welle) {
    sp.wellenZeit += dtSchritt;
    while (sp.warteschlange.length && sp.warteschlange[0].t <= sp.wellenZeit) {
      const s = sp.warteschlange.shift()!; const z = neuerZombie(s.x, s.y); if (s.mut) mutiere(z);
    }
  }
  hashAlles();
  const fS = felder.schutz!, fB = felder.beute!;
  if (Z.ffSchutzAlt) { Z.ffSchutzAlt = false; neuBerechnen(fS); }
  if (welle) { Z.ffBeuteUhr -= dtSchritt; if (Z.ffBeuteUhr <= 0 && !fB.phase) { Z.ffBeuteUhr = 2; neuBerechnen(fB); } }
  feldArbeit(fS, 2); feldArbeit(fB, 2.5);
  const riS = fS.ri, riB = fB.ri, ffB = fB.ff;
  let dt = dtSchritt;

  // Einwohner
  for (const c of Z.buerger) {
    if (c.weg) continue;
    if (c.zust === 2) {
      c.t -= dt;
      if (c.t <= 0) {
        if (spezialNahe('hospital', c.x, c.y, 220) && zufall() < 0.4) { c.zust = 1; continue; }
        c.weg = true; zaehleInfektion(c.x, c.y); const z = neuerZombie(c.x, c.y); if (zufall() < 0.006) mutiere(z);
      }
      continue;
    }
    if (!welle) { schlendern(c, dt, 0.7, c.hx, c.hy, 14); continue; }
    c.scan -= dt;
    if (c.scan <= 0) { c.scan = 0.3 + zufall() * 0.1; c.gefahr = zN(c.x, c.y, 16); if (c.gefahr) c.zust = 1; }
    if (c.zust === 0) { c.t -= dt; if (c.t <= 0) c.zust = 1; else { schlendern(c, dt, 0.7, c.hx, c.hy, 14); continue; } }
    let dx = 0, dy = 0;
    if (c.gefahr && !c.gefahr.weg) { const ex = c.x - c.gefahr.x, ey = c.y - c.gefahr.y, l = Math.hypot(ex, ey) || 1; dx += ex / l * 1.3; dy += ey / l * 1.3; }
    const r = ffRichtung(riS, c.x, c.y);
    if (r) { dx += r[0]; dy += r[1]; }
    const ci = zelle(c.x, c.y), lang = ci >= 0 && bauArt[ci] === 2 ? 0.6 : 1;
    if (dx || dy) bewege(c, dx, dy, B.TEMPO_BUERGER * c.v * lang, dt); else schlendern(c, dt, 1.5, null, null, 0);
    for (const z of Z.zonen) {
      if (zoneOffen(z) && (c.x - z.x) ** 2 + (c.y - z.y) ** 2 < (z.r - 2) ** 2) { z.anzahl++; c.weg = true; if (!zoneOffen(z)) Z.ffSchutzAlt = true; break; }
    }
  }

  // Zombies
  const viele = Z.zombies.length > 4000; sp.takt = (sp.takt + 1) % 3;
  if (welle) for (let zi = 0; zi < Z.zombies.length; zi++) {
    const z = Z.zombies[zi];
    if (z.weg) continue;
    dt = dtSchritt;
    const zc = zelle(z.x, z.y);
    // weit weg von allen Menschen: nur jeden dritten Schritt rechnen (mit dreifacher Zeit)
    if (viele && zc >= 0 && ffB[zc] > 40 && !z.ziel) { if ((zi + sp.takt) % 3) continue; dt *= 3; }
    const T = ZTYP[z.typ];
    z.buff -= dt; z.cd -= dt;
    let v = B.TEMPO_ZOMBIE * T.tempo * (z.buff > 0 ? 1.35 : 1);
    if (zc >= 0 && bauArt[zc]) {
      const ba = bauArt[zc], u = Z.bauNachId.get(bauVon[zc]);
      if (ba === 2 && u) { v *= u.stufe === 3 ? 0.25 : 0.35; z.hp -= schadenVon(u) * dt; u.hp -= 1.5 * dt; }
      else if (ba === 3) v *= 0.5;
    }
    z.scan -= dt;
    if (z.scan <= 0) { z.scan = 0.45 + zufall() * 0.15; z.ziel = bN(z.x, z.y, 26, c => c.zust !== 2); }
    let angriff: Zone | null = null;
    for (const s of Z.zonen) if (!s.gebrochen && (z.x - s.x) ** 2 + (z.y - s.y) ** 2 < (s.r + 4) ** 2) { angriff = s; break; }
    if (angriff) {
      angriff.hp -= (z.typ === 3 ? 30 : 6) * dt;
      if (angriff.hp <= 0 && !angriff.gebrochen) { angriff.gebrochen = true; angriff.hp = 0; Z.ffSchutzAlt = true; melde(`Safezone ${angriff.nr} durchbrochen`); }
    } else if (z.ziel && !z.ziel.weg) {
      const c = z.ziel, dx = c.x - z.x, dy = c.y - z.y;
      if (!bewege(z, dx, dy, v, dt, 3)) rammeBarrikade(z, dt);
      if (dx * dx + dy * dy < 5 && z.cd <= 0 && c.zust !== 2) { c.zust = 2; c.t = 1.5; z.cd = 0.5; }
    } else {
      const r = ffRichtung(riB, z.x, z.y);
      if (r) { if (!bewege(z, r[0] + (zufall() - 0.5) * 0.4, r[1] + (zufall() - 0.5) * 0.4, v, dt, 3)) rammeBarrikade(z, dt); }
      else schlendern(z, dt, 1.5, null, null, 0, 3);
    }
    const pruefen = z.cd <= 0 && (zi + sp.takt) % 3 === 0;
    if (pruefen) {
      for (const u of Z.einheiten) {
        const d = EINHEIT[u.art];
        if (d.fliegt || d.bau === 1 || d.bau === 2 || u.art === 'minen') continue;
        if (u.art === 'patrouille') {
          for (const s of u.soldaten!) if (!s.tot && (s.x - z.x) ** 2 + (s.y - z.y) ** 2 < 6) {
            s.hp -= z.typ === 3 ? 40 : 15; z.cd = 0.5;
            if (s.hp <= 0) { s.tot = true; neuerZombie(s.x, s.y); melde('Ein Soldat wurde infiziert'); }
            break;
          }
          continue;
        }
        const nahe = d.bau === 3 ? abstandSegment(z.x, z.y, [u.x1!, u.y1!], [u.x2!, u.y2!]) < 4 : (u.x - z.x) ** 2 + (u.y - z.y) ** 2 < 25;
        if (nahe) {
          let schaden = (z.typ === 3 ? 45 : 6) * (1 - (u.sp ? u.sp.deckung : 0));
          if (u.art === 'panzer' && u.stufe === 3) schaden *= 0.5;
          if (u.art === 'graben') schaden *= 0.4;
          u.hp -= schaden; z.cd = 0.5; break;
        }
      }
      if (z.cd <= 0) { const c = bN(z.x, z.y, 2.2, c => c.zust !== 2); if (c) { c.zust = 2; c.t = 1.5; z.cd = 0.5; } }
    }
    if (z.typ === 2) {
      z.wcd -= dt;
      if (z.wcd <= 0) {
        let ziel: any = bN(z.x, z.y, 45), art: 'b' | 'u' | 'z' = 'b';
        if (!ziel) { for (const u of Z.einheiten) if (u.art !== 'minen' && Math.hypot(u.x - z.x, u.y - z.y) < 45) { ziel = u; art = 'u'; break; } }
        if (!ziel) { for (const s of Z.zonen) if (Math.hypot(s.x - z.x, s.y - z.y) < 45 + s.r) { ziel = s; art = 'z'; break; } }
        if (ziel) { Z.wuerfe.push({ x0: z.x, y0: z.y, x1: ziel.x, y1: ziel.y, t: 0, dauer: 0.7, ziel, art }); z.wcd = 3; }
        else z.wcd = 0.5;
      }
    }
    if (z.typ === 4 && ((sp.uhr * 2) | 0) !== (((sp.uhr - dt) * 2) | 0)) zUm(z.x, z.y, 30, o => { o.buff = 0.7; });
  }
  dt = dtSchritt;

  // Würfe
  for (const w of Z.wuerfe) {
    w.t += dt;
    if (w.t >= w.dauer) {
      w.fertig = true;
      if (w.art === 'b' && !w.ziel.weg && Math.hypot(w.ziel.x - w.x1, w.ziel.y - w.y1) < 4) { w.ziel.weg = true; sp.tote++; }
      else if (w.art === 'u') w.ziel.hp -= 30;
      else if (w.art === 'z' && !w.ziel.gebrochen) { w.ziel.hp -= 40; if (w.ziel.hp <= 0) { w.ziel.hp = 0; w.ziel.gebrochen = true; Z.ffSchutzAlt = true; melde(`Safezone ${w.ziel.nr} durchbrochen`); } }
      Z.effekte.push({ art: 'staub', x: w.x1, y: w.y1, t: 0, dauer: 0.4, r: 3 });
    }
  }
  Z.wuerfe = Z.wuerfe.filter(w => !w.fertig);

  // Einheiten
  for (const u of Z.einheiten) einheitSchritt(u, dt, welle);
  for (const u of Z.einheiten) if (u.hp <= 0 && !u.leer) { Z.effekte.push({ art: 'expl', x: u.x, y: u.y, t: 0, dauer: 0.8, r: 14 }); melde(EINHEIT[u.art].name + ' verloren'); }
  const vorher = Z.einheiten.length;
  for (const u of Z.einheiten) if (u.hp <= 0) entferneEinheit(u, true);
  Z.einheiten = Z.einheiten.filter(u => u.hp > 0);
  Z.spUhr -= dt; if (Z.spUhr <= 0 || Z.einheiten.length !== vorher) { Z.spUhr = 0.5; berechneStuetzpunkte(); }

  // Safezones
  for (const s of Z.zonen) {
    if (s.gebrochen) {
      s.leck -= dt;
      if (s.anzahl > 0 && s.leck <= 0) { s.leck = 0.12; s.anzahl--; zaehleInfektion(s.x, s.y); const a = zufall() * Math.PI * 2, r = zufall() * (s.r - 3); neuerZombie(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r); }
      continue;
    }
    if (!welle) continue;
    s.cd -= dt;
    if (s.cd <= 0) {
      const z = zN(s.x, s.y, s.r + 45);
      if (z) { wachenFeuern(s, z); s.cd = 0.5; }
      else s.cd = 0.25;
    }
  }
  if (welle) for (const h of ST().spezial) {
    if (h.typ !== 'police' || !aktiv(h)) continue;
    h.cd = (h.cd || 0) - dt;
    if (h.cd <= 0) { const z = zN(h.cx, h.cy, 70); if (z) { schiesse(h.cx, h.cy, z, 10, 0, 'polizei'); h.cd = 0.45; } else h.cd = 0.3; }
  }
  // Nester
  if (welle) for (const n of Z.nester) {
    n.uhr -= dt;
    if (n.uhr <= 0) {
      n.uhr = Math.max(0.2, 0.55 - sp.runde * 0.01);
      const a = zufall() * Math.PI * 2, p = findeFrei(n.x + Math.cos(a) * (n.r + 4), n.y + Math.sin(a) * (n.r + 4), 30);
      if (p) { const z = neuerZombie(p[0], p[1]); if (zufall() < 0.05) mutiere(z); }
    }
  }
  for (const n of Z.nester) if (n.hp <= 0 && !n.weg) {
    n.weg = true; Z.effekte.push({ art: 'expl', x: n.x, y: n.y, t: 0, dauer: 1.4, r: 40 });
    sp.geld += B.NEST_BELOHNUNG; melde('Nest zerstört · +2.000 €');
  }
  Z.nester = Z.nester.filter(n => !n.weg);

  // Brände
  for (const h of Z.brennend) { h.brennt -= dt; if (h.brennt <= 0 && h.steht) stuerzeEin(h, null); }
  Z.brennend = Z.brennend.filter(h => h.steht && h.brennt > 0);
  for (const f of Z.feuer) {
    f.t += dt;
    bUm(f.x, f.y, f.r * 0.8, c => { if (zufall() < dt * 0.8) { c.weg = true; sp.tote++; } });
    zUm(f.x, f.y, f.r * 0.8, z => { z.hp -= 15 * dt; });
    if (f.ausbreiten && ((f.t / 4) | 0) !== (((f.t - dt) / 4) | 0) && zufall() < 0.14) {
      const kand: Haus[] = []; haeuserNahe(f.x, f.y, f.r + 14, h => { if (h.steht && !h.brennt) kand.push(h); });
      if (kand.length) zuende(kand[(zufall() * kand.length) | 0]);
    }
  }
  Z.feuer = Z.feuer.filter(f => f.t < f.dauer);

  // Aufräumen
  for (const z of Z.zombies) if (z.hp <= 0 && !z.weg) { z.weg = true; sp.besiegt++; }
  Z.buerger = Z.buerger.filter(c => !c.weg);
  Z.zombies = Z.zombies.filter(z => !z.weg);
  for (const e of Z.effekte) e.t += dt;
  Z.effekte = Z.effekte.filter(e => e.t < e.dauer);
  for (const f of Z.faelle) { f.t += dt; if (f.t >= f.dauer) f.fertig = true; }
  Z.faelle = Z.faelle.filter(f => !f.fertig);
  zuendeEffekte();

  const n = einwohner();
  if (n < 100 && sp.phase !== 'ende') { atomschlag(); return; }
  if (welle && ((Z.zombies.length === 0 && !sp.warteschlange.length && sp.wellenZeit > 5 && !Z.nester.length) || sp.wellenZeit >= B.WELLEN_DAUER)) rundeEnde();
}
/** Jede Wache nimmt ein eigenes Ziel, das nächste zuerst. Gibt es weniger Zombies als Wachen, helfen die übrigen mit. */
function wachenFeuern(s: Zone, erstes: Zombie): void {
  const vergeben = new Set<Zombie>();
  let ziel: Zombie | null = erstes;
  for (let k = 0; k < s.wachen && ziel; k++) {
    vergeben.add(ziel);
    schiesse(s.x + (zufall() - 0.5) * s.r * 1.6, s.y + (zufall() - 0.5) * s.r * 1.6, ziel, 10, 0, 'wache');
    ziel = zN(s.x, s.y, s.r + 45, z => !vergeben.has(z)) || zN(s.x, s.y, s.r + 45);
  }
}
function zuende(h: Haus): void { if (!h.steht || h.brennt) return; h.brennt = 4 + zufall() * 5; Z.brennend.push(h); }

function einheitSchritt(u: Einheit, dt: number, welle: boolean): void {
  const d = EINHEIT[u.art];
  // Bewegung
  if (d.fliegt) {
    u.winkel += dt * 0.7;
    const zx = u.ax + Math.cos(u.winkel) * 36, zy = u.ay + Math.sin(u.winkel) * 36;
    const dx = zx - u.x, dy = zy - u.y, l = Math.hypot(dx, dy);
    if (l > 0.5) { u.x += dx / l * Math.min(l, d.tempo! * dt); u.y += dy / l * Math.min(l, d.tempo! * dt); u.rot = Math.atan2(dy, dx); }
  } else if (u.art === 'patrouille') {
    const L = Math.hypot(u.x2! - u.x1!, u.y2! - u.y1!) || 1, nx = -(u.y2! - u.y1!) / L, ny = (u.x2! - u.x1!) / L;
    let mx = 0, my = 0, n = 0;
    u.soldaten!.forEach((s, k) => {
      if (s.tot) return;
      s.t += s.r * d.tempo! * dt / L; if (s.t > 1) { s.t = 1; s.r = -1; } if (s.t < 0) { s.t = 0; s.r = 1; }
      const off = (k - (u.soldaten!.length - 1) / 2) * 2.5;
      s.x = u.x1! + (u.x2! - u.x1!) * s.t + nx * off; s.y = u.y1! + (u.y2! - u.y1!) * s.t + ny * off;
      mx += s.x; my += s.y; n++;
    });
    if (n) { u.x = mx / n; u.y = my / n; } else { u.hp = 0; return; }
  } else if (d.tempo && u.tx != null && u.ty != null) {
    const dx = u.tx - u.x, dy = u.ty - u.y;
    if (dx * dx + dy * dy < 4) u.tx = null;
    else {
      u.rot = Math.atan2(dy, dx);
      if (!bewege(u, dx, dy, d.tempo, dt, d.wasser ? 2 : 0)) u.steck = (u.steck || 0) + dt; else u.steck = 0;
      if ((u.steck || 0) > 1.5) { u.tx = null; u.steck = 0; }
    }
  }
  if (u.sp && u.sp.reparatur) { const m = maxHp(u); if (u.hp < m) u.hp = Math.min(m, u.hp + u.sp.reparatur * dt); }
  if (!welle) return;
  // Minen
  if (u.art === 'minen') {
    for (const m of u.minen!) {
      if (!m.scharf) continue;
      if (zN(m.x, m.y, 2.2) || bN(m.x, m.y, 1.2)) {
        m.scharf = false;
        const r = d.splash! * B.STUFE_RW[u.stufe];
        Z.effekte.push({ art: 'expl', x: m.x, y: m.y, t: 0, dauer: 0.6, r });
        zUm(m.x, m.y, r, z => { z.hp -= d.schaden! * B.STUFE_SCHADEN[u.stufe]; });
        bUm(m.x, m.y, r * 0.7, c => { c.weg = true; S().tote++; });
        nestTreffer(m.x, m.y, r, d.schaden!);
      }
    }
    if (u.minen!.every(m => !m.scharf)) { u.hp = 0; u.leer = true; melde('Minenfeld verbraucht'); }
    return;
  }
  // Flammenwerfer: Kegel
  if (u.art === 'flammenwerfer') {
    const rw = reichweite(u);
    u.scan = (u.scan || 0) - dt;
    if (u.scan <= 0) { u.scan = 0.3; u.ziel = zN(u.x, u.y, rw); }
    u.feuert = 0;
    if (u.ziel && !u.ziel.weg) {
      u.zr = Math.atan2(u.ziel.y - u.y, u.ziel.x - u.x); u.feuert = 1;
      const dps = schadenVon(u);
      const imKegel = (x: number, y: number) => { let a = Math.atan2(y - u.y, x - u.x) - u.zr; a = Math.atan2(Math.sin(a), Math.cos(a)); return Math.abs(a) < 0.45; };
      zUm(u.x, u.y, rw, z => { if (imKegel(z.x, z.y)) z.hp -= dps * dt; });
      bUm(u.x, u.y, rw, c => { if (imKegel(c.x, c.y) && zufall() < 0.8 * dt) { c.weg = true; S().tote++; } });
      if (zufall() < dt * 0.6) haeuserNahe(u.x, u.y, rw, h => { if (h.steht && imKegel(h.cx, h.cy) && zufall() < 0.05) zuende(h); });
      nestTreffer(u.ziel.x, u.ziel.y, 4, dps * dt * 0.5);
    }
    return;
  }
  if (!d.reichweite) return;
  // Patrouille: jeder Soldat schießt
  if (u.art === 'patrouille') {
    const rw = reichweite(u), sch = schadenVon(u);
    for (const s of u.soldaten!) {
      if (s.tot) continue;
      s.cd -= dt; if (s.cd > 0) continue;
      const z = zN(s.x, s.y, rw);
      if (z) { schiesse(s.x, s.y, z, sch, 0, 'patrouille'); s.cd = abklingzeit(u); } else s.cd = 0.3;
    }
    return;
  }
  u.cd -= dt; if (u.cd > 0) return;
  const rw = reichweite(u), spl = splashVon(u), sch = schadenVon(u);
  let ziel: any = spl ? nestImUmkreis(u.x, u.y, rw) : null;
  if (!ziel) {
    if (d.artillerie) ziel = artillerieZiel(u, rw);
    else if (d.sniper) ziel = zN(u.x, u.y, rw, z => z.typ > 0) || zN(u.x, u.y, rw);
    else if (d.minimal) ziel = zN(u.x, u.y, rw, z => (z.x - u.x) ** 2 + (z.y - u.y) ** 2 >= d.minimal! * d.minimal!);
    else ziel = zN(u.x, u.y, rw);
  }
  if (!ziel) { u.cd = 0.25; return; }
  const schuesse = u.art === 'graben' ? (u.stufe === 3 ? 6 : 4) : (u.art === 'artillerie' && u.stufe === 3) ? 3 : 1;
  for (let k = 0; k < schuesse; k++) {
    let z = ziel;
    if (k > 0 && u.art === 'graben') z = zN(ziel.x, ziel.y, 25) || ziel;
    const versatz = k > 0 && u.art === 'artillerie' ? 14 : 0;
    const ox = u.art === 'graben' ? u.x1! + (u.x2! - u.x1!) * zufall() : u.x, oy = u.art === 'graben' ? u.y1! + (u.y2! - u.y1!) * zufall() : u.y;
    schiesse(ox, oy, z, sch, spl, u.art, !!d.freund, versatz);
  }
  if (u.art === 'sniper' && u.stufe === 3) { const z2 = zN(ziel.x, ziel.y, 8, z => z !== ziel); if (z2) schiesse(u.x, u.y, z2, sch, 0, 'sniper'); }
  u.cd = abklingzeit(u); u.zr = Math.atan2(ziel.y - u.y, ziel.x - u.x);
}

function schiesse(x: number, y: number, ziel: any, schaden: number, splash: number, art: string, freund = false, versatz = 0): void {
  let tx = ziel.x, ty = ziel.y;
  if (versatz) { tx += (zufall() - 0.5) * versatz * 2; ty += (zufall() - 0.5) * versatz * 2; }
  Z.effekte.push({ art: 'spur', x, y, x2: tx, y2: ty, t: 0, dauer: art === 'schiff' || art === 'artillerie' || art === 'granatwerfer' ? 0.3 : art === 'sniper' ? 0.15 : 0.07 });
  if (ziel.nest) { ziel.nest.hp -= schaden * 2; Z.effekte.push({ art: 'expl', x: tx, y: ty, t: 0, dauer: 0.5, r: splash || 6 }); return; }
  if (splash) {
    Z.effekte.push({ art: 'expl', x: tx, y: ty, t: 0, dauer: 0.45, r: splash });
    zUm(tx, ty, splash, o => { o.hp -= schaden; });
    if (freund) bUm(tx, ty, splash * 0.8, c => { if (zufall() < 0.6) { c.weg = true; S().tote++; } });
    nestTreffer(tx, ty, splash, schaden);
  } else ziel.hp -= schaden;
  if (ziel.hp <= 0 && !ziel.weg) { ziel.weg = true; S().besiegt++; }
}
function nestImUmkreis(x: number, y: number, r: number) { for (const n of Z.nester) if (Math.hypot(n.x - x, n.y - y) <= r + n.r) return { x: n.x, y: n.y, nest: n }; return null; }
function nestTreffer(x: number, y: number, r: number, schaden: number): void { for (const n of Z.nester) if (Math.hypot(n.x - x, n.y - y) <= r + n.r) n.hp -= schaden * 2; }
function artillerieZiel(u: Einheit, rw: number): Zombie | null {
  const d = EINHEIT[u.art];
  let best: Zombie | null = null, bw = 0; const p = 60 / Math.max(60, Z.zombies.length);
  zUm(u.x, u.y, rw, (z, d2) => {
    if (z.weg || d2 < d.minimal! * d.minimal! || zufall() > p) return;
    let n = 0; zUm(z.x, z.y, d.splash!, () => n++);
    if (n > bw && !bN(z.x, z.y, d.splash! + 3)) { bw = n; best = z; }   // nie auf Einwohner
  });
  return best;
}
function bauBei(x: number, y: number): Einheit | null {
  const i = zelle(x, y); if (i < 0) return null; const gx = i % GW, gy = (i / GW) | 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const X = gx + dx, Y = gy + dy; if (X < 0 || Y < 0 || X >= GW || Y >= GW) continue;
    const j = Y * GW + X; if (bauArt[j] === 1) return Z.bauNachId.get(bauVon[j]) || null;
  }
  return null;
}
function rammeBarrikade(z: Zombie, dt: number): void { const b = bauBei(z.x, z.y); if (b) b.hp -= (z.typ === 3 ? 40 : 6) * dt * (1 - (b.sp ? b.sp.deckung * 0.5 : 0)); }
function linienZellen(x1: number, y1: number, x2: number, y2: number): number[] { const z: number[] = []; fuelleLinie([[x1, y1], [x2, y2]], 3, i => z.push(i)); return z; }
export function linienEnde(ax: number, ay: number, x: number, y: number, L: number): [number, number] {
  const dx = x - ax, dy = y - ay, l = Math.hypot(dx, dy); return l > L ? [ax + dx / l * L, ay + dy / l * L] : [x, y];
}
function linieGueltig(art: Art, x1: number, y1: number, x2: number, y2: number): boolean {
  if (Math.hypot(x2 - x1, y2 - y1) < 4) return false;
  if (art === 'patrouille') return frei(x1, y1, 0) && frei(x2, y2, 0);
  const z = linienZellen(x1, y1, x2, y2); return z.length > 0 && z.every(i => imKreis[i] && begehbar[i] > 0 && !bauArt[i]);
}

/* ---------------- Stützpunkte ---------------- */
export function berechneStuetzpunkte(): void {
  const m = Z.einheiten.filter(u => !EINHEIT[u.art].fliegt && u.art !== 'patrouille' && u.art !== 'minen'), n = m.length, eltern = m.map((_, i) => i);
  const wurzel = (i: number) => { while (eltern[i] !== i) { eltern[i] = eltern[eltern[i]]; i = eltern[i]; } return i; };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++)
    if ((m[i].x - m[j].x) ** 2 + (m[i].y - m[j].y) ** 2 <= B.SP_ABSTAND * B.SP_ABSTAND) eltern[wurzel(i)] = wurzel(j);
  const gruppen = new Map<number, Einheit[]>();
  m.forEach((u, i) => { const w = wurzel(i); if (!gruppen.has(w)) gruppen.set(w, []); gruppen.get(w)!.push(u); });
  for (const u of Z.einheiten) u.sp = null;
  Z.stuetzpunkte = [];
  for (const g of gruppen.values()) {
    if (g.length < 3) continue;
    const st = SP_STUFEN.find(s => g.length >= s.min)!, arten = new Set(g.map(u => u.art));
    const sp: Stuetzpunkt = { name: st.name, anzahl: g.length, schaden: st.schaden, reichweite: st.reichweite + (arten.has('sniper') ? 0.1 : 0),
      feuerrate: arten.has('artillerie') ? 0.1 : 0, deckung: arten.has('barrikade') || arten.has('graben') ? 0.4 : 0,
      reparatur: st.reparatur + (arten.has('panzer') ? 3 : 0), extras: [], cx: 0, cy: 0, r: 0 };
    if (arten.has('sniper')) sp.extras.push('Aufklärung +10 % Reichweite');
    if (arten.has('artillerie')) sp.extras.push('Feuerleitung +10 % Feuerrate');
    if (sp.deckung) sp.extras.push('Deckung −40 % Schaden');
    if (arten.has('panzer')) sp.extras.push('Werkstatt +3 Reparatur/s');
    for (const u of g) { sp.cx += u.x / g.length; sp.cy += u.y / g.length; }
    for (const u of g) { sp.r = Math.max(sp.r, Math.hypot(u.x - sp.cx, u.y - sp.cy)); u.sp = sp; }
    sp.r += 16; Z.stuetzpunkte.push(sp);
  }
}
export function spText(sp: Stuetzpunkt): string {
  return `${sp.name}: +${Math.round(sp.schaden * 100)} % Schaden, +${Math.round(sp.reichweite * 100)} % Reichweite` + (sp.reparatur ? `, Reparatur ${sp.reparatur}/s` : '');
}

/* ---------------- Zerstörung ---------------- */
export function stuerzeEin(h: Haus, richtung: number | null): void {
  if (!h.steht) return;
  h.steht = false; h.brennt = 0;
  for (const i of h.zellen) berechneZelle(i);
  Z.ffSchutzAlt = true; Z.ffBeuteUhr = 0;
  const a = richtung != null ? richtung : zufall() * Math.PI * 2;
  const L = Math.max(4, Math.min(22, Math.sqrt(h.flaeche) * 0.55));
  h.fx = Math.cos(a) * L; h.fy = Math.sin(a) * L;
  Z.faelle.push({ h, fx: h.fx, fy: h.fy, t: 0, dauer: 0.9 });
  sende({ t: 'haus', idx: h.idx, steht: false, fx: h.fx, fy: h.fy, typ: h.typ });
  const r = Math.max(9, Math.min(32, Math.sqrt(h.flaeche) * 0.75));
  const f = { x: h.cx + h.fx * 0.5, y: h.cy + h.fy * 0.5, r, t: 0, dauer: 22, ausbreiten: true };
  if (spezialNahe('fire_station', h.cx, h.cy, 320)) { f.dauer = 8; f.ausbreiten = false; }
  Z.feuer.push(f);
  bUm(f.x, f.y, r, c => { if (zufall() < 0.7) { c.weg = true; S().tote++; } });
  zUm(f.x, f.y, r, z => { z.hp -= 60; });
  if (h.typ) { melde(SPEZIAL[h.typ].name + ' zerstört'); if (h.typ === 'fuel') explosion(h.cx, h.cy, 42, true); }
}
function explosion(x: number, y: number, r: number, gebaeude: boolean): void {
  Z.effekte.push({ art: 'expl', x, y, t: 0, dauer: 1.1, r });
  bUm(x, y, r, c => { c.weg = true; S().tote++; });
  zUm(x, y, r, z => { z.hp -= 400; });
  for (const u of Z.einheiten) if (!EINHEIT[u.art].fliegt && Math.hypot(u.x - x, u.y - y) < r) u.hp -= 400;
  for (const s of Z.zonen) if (Math.hypot(s.x - x, s.y - y) < r + s.r) { s.hp -= 300; if (s.hp <= 0 && !s.gebrochen) { s.hp = 0; s.gebrochen = true; Z.ffSchutzAlt = true; } }
  nestTreffer(x, y, r, 1500);
  if (gebaeude) haeuserNahe(x, y, r * 0.75, h => { if (h.steht) stuerzeEin(h, Math.atan2(h.cy - y, h.cx - x)); });
}
function sprengeBruecke(idx: number): void {
  const b = ST().bruecken[idx];
  if (!b.ganz) return;
  b.ganz = false;
  for (const i of b.zellen) berechneZelle(i);
  sende({ t: 'bruecke', idx, ganz: false, ueberWasser: b.zellen.some(i => wasser[i] === 1) });
  const m = teilLinie(b.pts, 0.5, 0.5)[0];
  Z.effekte.push({ art: 'expl', x: m[0], y: m[1], t: 0, dauer: 1, r: b.w * 1.6 });
  const tot = (e: { x: number; y: number }) => { const i = zelle(e.x, e.y); return i >= 0 && begehbar[i] === 0; };
  for (const c of Z.buerger) if (tot(c)) { c.weg = true; S().tote++; }
  for (const z of Z.zombies) if (tot(z)) { z.weg = true; S().besiegt++; }
  Z.ffSchutzAlt = true; Z.ffBeuteUhr = 0;
  melde('Brücke gesprengt');
}

/* ---------------- Zombie-Nester ---------------- */
function erzeugeNester(): void {
  const sp = S(), anzahl = Math.floor(sp.runde / B.NEST_ALLE);
  const zaehl = new Map<string, number>();
  for (const z of Z.zombies) { const k = Math.floor(z.x / 50) + ',' + Math.floor(z.y / 50); zaehl.set(k, (zaehl.get(k) || 0) + 1); }
  const kand = [...zaehl.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => { const [i, j] = k.split(',').map(Number); return [i * 50 + 25, j * 50 + 25]; });
  for (let n = 0; n < anzahl; n++) {
    let p: [number, number] | null = null;
    for (const c of kand) {
      if (Z.nester.some(o => Math.hypot(o.x - c[0], o.y - c[1]) < 250) || Z.zonen.some(s => Math.hypot(s.x - c[0], s.y - c[1]) < 120)) continue;
      p = findeFrei(c[0], c[1], 40); if (p) break;
    }
    for (let k = 0; k < 20 && !p; k++) {
      const a = zufall() * Math.PI * 2, r = sp.radius * (0.55 + zufall() * 0.35);
      const q = findeFrei(Math.cos(a) * r, Math.sin(a) * r, 40);
      if (q && !Z.nester.some(o => Math.hypot(o.x - q[0], o.y - q[1]) < 250)) p = q;
    }
    if (!p) continue;
    const hp = B.NEST_HP(sp.runde);
    Z.nester.push({ id: ++Z.naechsteId, x: p[0], y: p[1], r: 14, hp, max: hp, uhr: 0 });
    for (let k = 0; k < 30; k++) { const a = zufall() * Math.PI * 2, q = findeFrei(p[0] + Math.cos(a) * 20, p[1] + Math.sin(a) * 20, 20); if (q) neuerZombie(q[0], q[1]); }
  }
  melde(anzahl === 1 ? 'Die Zombies haben ein Nest gebaut. Zerstöre es.' : `Die Zombies haben ${anzahl} Nester gebaut. Zerstöre sie.`);
}

/* ---------------- Platzieren, Verkaufen, Verbessern ---------------- */
export function gueltig(art: Art, x: number, y: number, start: [number, number] | null): boolean {
  const sp = S();
  if (x * x + y * y > sp.radius * sp.radius) return false;
  const i = zelle(x, y); if (i < 0) return false;
  const d = EINHEIT[art];
  if (art === 'safezone') {
    if (sp.safezoneFrei <= 0 || wasser[i]) return false;
    return !Z.zonen.some(z => Math.hypot(z.x - x, z.y - y) < z.r + B.ZONE_R + 6);
  }
  if (art === 'sprengung') return !!zielFuerSprengung(x, y);
  if (art === 'luftschlag') return true;
  if (d.linie) {
    if (!start) return begehbar[i] > 0 && !bauArt[i];
    const e = linienEnde(start[0], start[1], x, y, d.linie);
    return linieGueltig(art, start[0], start[1], e[0], e[1]);
  }
  if (d.fliegt) return true;
  if (d.wasser) return wasser[i] === 1;
  return begehbar[i] > 0;
}
type SprengZiel = { nest: Nest } | { bruecke: number } | { haus: Haus };
export function zielFuerSprengung(x: number, y: number): SprengZiel | null {
  for (const n of Z.nester) if (Math.hypot(n.x - x, n.y - y) < n.r + 6) return { nest: n };
  let best: SprengZiel | null = null, bd = 12;
  for (const b of ST().bruecken) {
    if (!b.ganz) continue;
    for (let k = 0; k < b.pts.length - 1; k++) { const d = abstandSegment(x, y, b.pts[k], b.pts[k + 1]); if (d < bd) { bd = d; best = { bruecke: b.idx }; } }
  }
  if (best) return best;
  const i = zelle(x, y);
  if (i >= 0 && hausVon[i]) { const h = ST().haeuser[hausVon[i] - 1]; if (h.steht) return { haus: h }; }
  return null;
}
function neueEinheit(art: Art, x: number, y: number, extra?: Partial<Einheit>): Einheit {
  const d = EINHEIT[art];
  const u: Einheit = Object.assign({ id: ++Z.naechsteId, art, x, y, stufe: 1, hp: d.hp || 1, cd: 0, tx: null, ty: null, ax: x, ay: y, winkel: 0,
    rot: -Math.PI / 2, zr: -Math.PI / 2, investiert: d.preis, neu: true }, extra || {});
  Z.einheiten.push(u); return u;
}
/** Gibt die id der neuen Einheit/Zone zurück (oder 0) */
function platziere(art: Art, x: number, y: number): number {
  const sp = S(), d = EINHEIT[art];
  if (sp.geld < d.preis) { melde('Nicht genug Geld'); return 0; }
  if (!gueltig(art, x, y, null)) {
    melde(art === 'safezone' && sp.safezoneFrei <= 0 ? 'Nächste Safezone in der nächsten Runde'
      : art === 'schiff' ? 'Schiffe nur auf dem Wasser' : art === 'sprengung' ? 'Gebäude, Brücke oder Nest antippen' : 'Hier nicht möglich');
    return 0;
  }
  sp.geld -= d.preis;
  if (art === 'safezone') {
    const z: Zone = { id: ++Z.naechsteId, x, y, r: B.ZONE_R, hp: 1000, max: 1000, wachen: 2, kap: B.ZONE_KAP, anzahl: 0, cd: 0, leck: 0, gebrochen: false, nr: ++sp.zonenNr };
    Z.zonen.push(z); sp.safezoneFrei--; Z.ffSchutzAlt = true;
    sende({ t: 'auswahl', typ: 'zone', id: z.id });
    return z.id;
  }
  if (art === 'sprengung') { Z.effekte.push({ art: 'lunte', x, y, t: 0, dauer: 1.2, ziel: zielFuerSprengung(x, y) }); return 0; }
  if (art === 'luftschlag') { Z.effekte.push({ art: 'luft', x, y, t: 0, dauer: 2 }); return 0; }
  let extra: Partial<Einheit> | undefined;
  if (art === 'minen') {
    const minen: Mine[] = [];
    for (let k = 0; k < d.minen!; k++) { const a = zufall() * Math.PI * 2, r = Math.sqrt(zufall()) * d.feld!; const p = findeFrei(x + Math.cos(a) * r, y + Math.sin(a) * r, 8); if (p) minen.push({ x: p[0], y: p[1], scharf: true }); }
    extra = { minen };
  }
  const u = neueEinheit(art, x, y, extra);
  nachPlatzieren(u);
  if (d.tempo) sende({ t: 'auswahl', typ: 'einheit', id: u.id });
  return u.id;
}
function platziereLinie(art: Art, x1: number, y1: number, x2: number, y2: number): void {
  const sp = S(), d = EINHEIT[art];
  if (!d.linie) return;
  if (sp.geld < d.preis) { melde('Nicht genug Geld'); return; }
  const [ex, ey] = linienEnde(x1, y1, x2, y2, d.linie);
  if (!linieGueltig(art, x1, y1, ex, ey)) { melde('Hier nicht möglich'); return; }
  sp.geld -= d.preis;
  let u: Einheit;
  if (art === 'patrouille') {
    const n = d.soldaten!;
    u = neueEinheit(art, (x1 + ex) / 2, (y1 + ey) / 2, { x1, y1, x2: ex, y2: ey,
      soldaten: Array.from({ length: n }, (_, k) => ({ t: k / n * 0.3, r: 1, hp: d.hp!, cd: zufall(), x: x1, y: y1, tot: false })) });
  } else {
    const zellen = linienZellen(x1, y1, ex, ey);
    u = neueEinheit(art, (x1 + ex) / 2, (y1 + ey) / 2, { x1, y1, x2: ex, y2: ey, zellen });
    for (const i of zellen) { bauVon[i] = u.id; bauArt[i] = d.bau!; }
    Z.bauNachId.set(u.id, u); Z.ffBeuteUhr = 0;
  }
  nachPlatzieren(u);
}
function nachPlatzieren(u: Einheit): void {
  berechneStuetzpunkte();
  if (u.sp && SP_STUFEN.some(s => s.min === u.sp!.anzahl)) melde(spText(u.sp));
}
function entferneEinheit(u: Einheit, zerstoert: boolean): void {
  if (EINHEIT[u.art].bau) { for (const i of u.zellen!) if (bauVon[i] === u.id) { bauVon[i] = 0; bauArt[i] = 0; } Z.bauNachId.delete(u.id); Z.ffBeuteUhr = 0; }
  if (!zerstoert) { u.hp = 0; Z.einheiten = Z.einheiten.filter(e => e !== u); berechneStuetzpunkte(); }
}
function verkaufe(u: Einheit): void {
  const w = verkaufswert(u); S().geld += w;
  entferneEinheit(u, false);
  melde(EINHEIT[u.art].name + ' verkauft · +' + w.toLocaleString('de-DE') + ' €');
}
function verbessere(u: Einheit): void {
  const p = upgradePreis(u); if (!p || S().geld < p) return;
  S().geld -= p; u.investiert += p;
  const altMax = maxHp(u); u.stufe++; u.hp += maxHp(u) - altMax;
  if (u.stufe === 3 && u.art === 'minen') {
    const d = EINHEIT.minen;
    for (let k = 0; k < 6; k++) { const a = zufall() * Math.PI * 2, r = Math.sqrt(zufall()) * d.feld!; const p2 = findeFrei(u.x + Math.cos(a) * r, u.y + Math.sin(a) * r, 8); if (p2) u.minen!.push({ x: p2[0], y: p2[1], scharf: true }); }
  }
  if (u.stufe === 3 && u.art === 'patrouille') for (let k = 0; k < 2; k++) u.soldaten!.push({ t: zufall(), r: 1, hp: EINHEIT.patrouille.hp!, cd: 0, x: u.x, y: u.y, tot: false });
  if (u.art === 'patrouille') for (const s of u.soldaten!) if (!s.tot) s.hp = EINHEIT.patrouille.hp! * B.STUFE_HP[u.stufe];
  melde(EINHEIT[u.art].name + ' · Stufe ' + u.stufe + (u.stufe === 3 ? ' · ' + EINHEIT[u.art].l3!.split(':')[0] : ''));
}
function loeseZoneAuf(z: Zone): void {
  for (let k = 0; k < z.anzahl; k++) { const a = zufall() * Math.PI * 2, r = zufall() * (z.r - 2); Z.buerger.push(neuerBuerger(z.x + Math.cos(a) * r, z.y + Math.sin(a) * r)); }
  Z.zonen = Z.zonen.filter(s => s !== z); Z.ffSchutzAlt = true;
  melde('Safezone ' + z.nr + ' aufgelöst');
}
function zuendeEffekte(): void {
  for (const e of Z.effekte) {
    if (e.art === 'lunte' && !e.gezuendet && e.t >= e.dauer - B.DT) {
      e.gezuendet = true;
      const ziel = e.ziel as SprengZiel | null;
      if (!ziel) continue;
      if ('nest' in ziel) { ziel.nest.hp -= 2500; Z.effekte.push({ art: 'expl', x: ziel.nest.x, y: ziel.nest.y, t: 0, dauer: 1, r: 24 }); }
      else if ('bruecke' in ziel) sprengeBruecke(ziel.bruecke);
      else { const h = ziel.haus; Z.effekte.push({ art: 'expl', x: h.cx, y: h.cy, t: 0, dauer: 0.8, r: 12 }); stuerzeEin(h, null); }
    }
    if (e.art === 'luft' && !e.gezuendet && e.t >= e.dauer - B.DT) { e.gezuendet = true; explosion(e.x, e.y, 36, true); nestTreffer(e.x, e.y, 36, 750); }
  }
}

/* ---------------- Runden ---------------- */
function starteWelle(): void {
  const sp = S();
  if (sp.phase !== 'planung') return;
  const n = sp.runde;
  const stufe = B.SCHWIERIGKEIT[sp.schwierigkeit];
  sp.zaeh = stufe.zaeh * (1 + B.ZOMBIE_ZAEH_PRO_RUNDE * (n - 1));
  const anzahl = Math.round(B.wellenGroesse(n) * B.bevoelkerungsFaktor(einwohner()) * stufe.menge);
  const q: typeof sp.warteschlange = []; let t = 0;
  while (q.length < anzahl) {
    const p = randPunkt(); if (!p) break;
    const gruppe = 8 + ((zufall() * 12) | 0);
    for (let k = 0; k < gruppe && q.length < anzahl; k++) q.push({ t: t + zufall() * 3, x: p[0] + (zufall() - 0.5) * 6, y: p[1] + (zufall() - 0.5) * 6, mut: zufall() < Math.min(0.15, 0.01 * (n - 1)) });
    t += 50 / Math.max(1, anzahl / 14) + zufall();
  }
  // Große Wellen rücken zusammen, damit auch die letzte Gruppe rechtzeitig da ist (+3 s Streuung je Gruppe)
  const spaetester = q.reduce((m, z) => Math.max(m, z.t), 0);
  if (spaetester > B.WELLE_ERSCHEINT_BIS) for (const z of q) z.t *= B.WELLE_ERSCHEINT_BIS / spaetester;
  q.sort((a, b) => a.t - b.t);
  sp.warteschlange = q; sp.wellenZeit = 0;
  for (const z of Z.zombies) if (z.typ === 0 && zufall() < 0.03) mutiere(z);
  for (const c of Z.buerger) { c.zust = 0; c.t = zufall() * 9; }
  for (const u of Z.einheiten) u.neu = false;
  sp.rundeStartEinw = einwohner();
  if (n % B.NEST_ALLE === 0) erzeugeNester();
  neuBerechnen(felder.beute!, true); Z.ffBeuteUhr = 2;
  fordereAn(sp.radius + 2 * R_STEP + 300);
  sp.phase = 'welle';
}
function rundeEnde(): void {
  const sp = S(), st = ST();
  sp.phase = 'rundeEnde';
  for (const u of Z.einheiten) u.neu = false;      // auch während der Welle Gekauftes ist jetzt gebraucht
  const n = einwohner();
  const rathaus = st.spezial.filter(h => h.typ === 'townhall' && aktiv(h)).length;
  const einkommen = Math.round(n * B.GELD_PRO_KOPF * (1 + B.RATHAUS_BONUS * rathaus));
  let kosten = 0; for (const u of Z.einheiten) kosten += unterhalt(u);
  sp.geld += einkommen - kosten;
  let sicher = 0; for (const z of Z.zonen) sicher += z.anzahl; sicher *= st.faktor;
  const neuerRadius = Math.min(R_MAX - 60, sp.radius + R_STEP);
  const fmt = (v: number) => Math.round(v).toLocaleString('de-DE');
  const reihen: [string, string][] = [
    ['Einkommen', '+' + fmt(einkommen) + ' €'], ['Unterhalt', '−' + fmt(kosten) + ' €'],
    ['Einwohner', fmt(n)], ['Verloren diese Runde', fmt(Math.max(0, sp.rundeStartEinw - n))], ['In Safezones', fmt(sicher)],
    ['Zombies übrig', fmt(Z.zombies.length)],
  ];
  if (Z.nester.length) reihen.push(['Nester aktiv', String(Z.nester.length)]);
  reihen.push([neuerRadius > sp.radius ? 'Karte wächst auf' : 'Karte', (2 * neuerRadius / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' km']);
  if (rathaus) reihen.splice(1, 0, ['Rathaus-Bonus', '+' + 25 * rathaus + ' %']);
  if (st.faktor > 1) reihen.push(['Ein Punkt steht für', st.faktor + ' Menschen']);
  sp.naechsterRadius = neuerRadius;
  fordereAn(neuerRadius + R_STEP + 300);
  const netto = einkommen - kosten;
  sende({ t: 'rundeEnde', titel: `Runde ${sp.runde} überstanden`, betrag: (netto >= 0 ? '+' : '−') + fmt(Math.abs(netto)) + ' €', reihen, runde: sp.runde, schwachstellen: schwachstellen(st.faktor) });
}
export function weiterBereit(): boolean { return Z.spiel?.phase === 'rundeEnde' && kachelnBereit(S().naechsterRadius + 60); }
function naechsteRunde(): void {
  const sp = S(), st = ST();
  if (!weiterBereit()) return;
  sp.runde++;
  leereSchwachstellen();             // ab hier zählt die neue Runde (auch Lecks schon beim Aufbau)
  const alt = sp.radius;
  if (sp.radius < R_MAX - 60) {
    sp.radius = sp.naechsterRadius;
    setzeKreis(sp.radius);
    besiedle(alt, sp.radius);
    const n = 3 + sp.runde;
    for (let k = 0; k < n; k++) {
      const a = zufall() * Math.PI * 2, r = alt + zufall() * (sp.radius - alt);
      const p = findeFrei(Math.cos(a) * r, Math.sin(a) * r, 40); if (p) neuerZombie(p[0], p[1]);
    }
  }
  let besiedelt = 0; for (const h of st.haeuser) if (h.besiedelt) besiedelt += h.bewohner;
  const fl = Math.round(besiedelt * B.UEBERLEBENDE_ANTEIL); let neu = 0;
  for (let g = 0; g < 3 && fl > 0 && Z.buerger.length + Z.zombies.length < B.PUNKTE_DECKEL; g++) {
    const p = randPunkt(); if (!p) continue;
    for (let k = 0; k < fl / 3; k++) { const q = findeFrei(p[0] + (zufall() - 0.5) * 30, p[1] + (zufall() - 0.5) * 30, 25); if (q) { Z.buerger.push(neuerBuerger(q[0], q[1])); neu++; } }
  }
  melde((sp.radius > alt ? 'Die Karte wächst. ' : '') + (neu * st.faktor).toLocaleString('de-DE') + ' Überlebende erreichen die Stadt.');
  for (const c of Z.buerger) { c.hx = c.x; c.hy = c.y; c.zust = 0; }
  for (const z of Z.zonen) if (!z.gebrochen) z.hp = Math.min(z.max, z.hp + z.max * 0.5);
  sp.safezoneFrei++;
  sp.maxEinw = Math.max(sp.maxEinw, einwohner());
  Z.ffSchutzAlt = true;
  neuBerechnen(felder.schutz!, true); neuBerechnen(felder.beute!, true);
  sp.phase = 'planung';
  fordereAn(sp.radius + 2 * R_STEP + 300);
  Z.standFaellig = true;
}
function atomschlag(): void {
  const sp = S();
  sp.phase = 'ende';
  Z.standWeg = true; Z.standFaellig = false;
  Z.effekte.push({ art: 'atom', x: 0, y: 0, t: 0, dauer: 3.2 });
  const fmt = (v: number) => Math.round(v).toLocaleString('de-DE');
  const reihen: [string, string][] = [['Stadt', ST().name], ['Schwierigkeit', B.SCHWIERIGKEIT[sp.schwierigkeit].name], ['Runden überstanden', String(sp.runde - 1)], ['Höchste Einwohnerzahl', fmt(sp.maxEinw)], ['Zombies besiegt', fmt(sp.besiegt)]];
  setTimeout(() => { Z.buerger = []; for (const z of Z.zonen) z.anzahl = 0; sende({ t: 'ende', reihen }); }, 3000);
}

/** Wasser im Spielgebiet? (für die Liste: Kriegsschiff möglich) */
export function hatWasser(): boolean {
  const n = Math.ceil(S().radius / CELL);
  for (let gy = GW / 2 - n; gy < GW / 2 + n; gy += 3) for (let gx = GW / 2 - n; gx < GW / 2 + n; gx += 3) { const i = gy * GW + gx; if (wasser[i] && imKreis[i]) return true; }
  return false;
}

/* ---------------- Aktionen von der Oberfläche ---------------- */
export function fuehreAus(a: Aktion): void {
  const sp = S();
  if (sp.phase === 'ende') return;
  const einheit = (id: number) => Z.einheiten.find(u => u.id === id);
  switch (a.a) {
    case 'platziere': if (sp.phase === 'planung' || sp.phase === 'welle') platziere(a.art, a.x, a.y); break;
    case 'linie': if (sp.phase === 'planung' || sp.phase === 'welle') platziereLinie(a.art, a.x1, a.y1, a.x2, a.y2); break;
    case 'verkaufe': { const u = einheit(a.id); if (u) verkaufe(u); break; }
    case 'verbessere': { const u = einheit(a.id); if (u) verbessere(u); break; }
    case 'zone': {
      const z = Z.zonen.find(s => s.id === a.id); const preis = B.ZONE_AUSBAU[a.up];
      if (!z || sp.geld < preis) break;
      sp.geld -= preis;
      if (a.up === 'tore') { z.max += 600; z.hp = z.max; if (z.gebrochen) { z.gebrochen = false; Z.ffSchutzAlt = true; } }
      if (a.up === 'wachen') z.wachen += 2;
      if (a.up === 'platz') { z.kap += 1500; z.r += 8; Z.ffSchutzAlt = true; }
      break;
    }
    case 'aufloesen': { const z = Z.zonen.find(s => s.id === a.id); if (z) loeseZoneAuf(z); break; }
    case 'ziel': {
      const u = einheit(a.id); if (!u) break; const d = EINHEIT[u.art];
      if (d.fliegt) { u.ax = a.x; u.ay = a.y; }
      else if (u.art === 'patrouille') {
        if (frei(a.x, a.y, 0)) { u.x1 = u.x; u.y1 = u.y; const e = linienEnde(u.x, u.y, a.x, a.y, d.linie!); u.x2 = e[0]; u.y2 = e[1]; for (const s of u.soldaten!) { s.t = 0; s.r = 1; } }
      } else if (gueltig(u.art, a.x, a.y, null)) { u.tx = a.x; u.ty = a.y; }
      else melde(d.wasser ? 'Schiffe nur auf dem Wasser' : 'Hier nicht möglich');
      break;
    }
    case 'welle': starteWelle(); break;
    case 'weiter': naechsteRunde(); break;
  }
}
/** Vorschau: gültig? und was würde gesprengt? */
export function pruefe(art: Art, x: number, y: number, start: [number, number] | null): { ok: boolean; haus: number; bruecke: number } {
  if (!Z.spiel) return { ok: false, haus: -1, bruecke: -1 };
  const ok = gueltig(art, x, y, start) && S().geld >= EINHEIT[art].preis;
  let haus = -1, bruecke = -1;
  if (art === 'sprengung') { const z = zielFuerSprengung(x, y); if (z && 'haus' in z) haus = z.haus.idx; if (z && 'bruecke' in z) bruecke = z.bruecke; }
  return { ok, haus, bruecke };
}
export { bbox };
