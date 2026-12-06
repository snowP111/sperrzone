/* Oberfläche: Eingabe, Seitenleiste, Kopf, Laden. Die Simulation läuft im Worker. */
import { ARTEN, Art, EINHEIT, ORTE, Ort, WELLEN_DAUER, ZONE_AUSBAU } from './balance.js';
import { abstandSegment } from './geometrie.js';
import type { Aktion, AnWorker, EinheitBild, Schnappschuss, VomWorker } from './protokoll.js';
import { brueckeAendern, hausAendern, karteLeeren, teilAufnehmen } from './darstellung/karte.js';
import { Auswahl, Vorschau, ansicht, cam, setzeKontext, sx, sy, wx, wy, zeichne } from './darstellung/szene.js';
import { startBild } from './darstellung/startbild.js';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const fmt = (n: number) => Math.round(n).toLocaleString('de-DE');

/* ---------- Worker ---------- */
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const an = (n: AnWorker) => worker.postMessage(n);
const aktion = (a: Aktion) => an({ t: 'aktion', aktion: a });

let snap: Schnappschuss | null = null;
let werkzeug: Art | null = null, auswahl: Auswahl | null = null, bauStart: [number, number] | null = null;
let pruefung = { ok: false, haus: -1, bruecke: -1 }, laeuft = false, letzterVersuch: [string, Ort | null] | null = null;

worker.onmessage = (e: MessageEvent<VomWorker>) => {
  const m = e.data;
  switch (m.t) {
    case 'laden': ladeStand(m.text, m.anteil); break;
    case 'ladefehler': $('#ladenText').textContent = m.text; $('#ladenFehler').hidden = false; break;
    case 'bereit': bereit(m.einwohner); break;
    case 'teil': teilAufnehmen(m.teil); break;
    case 'haus': hausAendern(m.idx, m.steht, m.fx, m.fy, m.typ); break;
    case 'bruecke': brueckeAendern(m.idx, m.ganz, m.ueberWasser); break;
    case 'zustand': { const { t, ...s } = m; neuerZustand(s as Schnappschuss); break; }
    case 'pruefung': pruefung = m; break;
    case 'auswahl': auswahl = { typ: m.typ, id: m.id }; werkzeug = m.typ === 'zone' ? null : werkzeug; zeigeAuswahl(true); break;
    case 'rundeEnde':
      $('#rundeTitel').textContent = m.titel; $('#rundeGeld').textContent = m.betrag;
      $('#rundeReihen').innerHTML = m.reihen.map(r => `<div class="reihe"><span>${r[0]}</span><span>${r[1]}</span></div>`).join('');
      $('#runde').classList.add('an');
      break;
    case 'ende':
      $('#blitz').animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 0 }], { duration: 2400, easing: 'ease-out' });
      $('#endeReihen').innerHTML = m.reihen.map(r => `<div class="reihe"><span>${r[0]}</span><span>${r[1]}</span></div>`).join('');
      $('#ende').classList.add('an');
      break;
  }
};

function neuerZustand(s: Schnappschuss): void {
  const altPhase = snap?.spiel.phase;
  snap = s;
  for (const t of s.meldungen) toast(t);
  if (altPhase !== s.spiel.phase) setzePhase(s.spiel.phase);
  if (auswahl && !findeAuswahl()) { auswahl = null; zeigeAuswahl(true); }
}

/* ---------- Kopf, Leiste, Auswahl ---------- */
function setzePhase(p: string): void {
  $('#kopfPhase').textContent = p === 'welle' ? 'Welle läuft' : p === 'planung' ? 'Vorbereitung' : p === 'rundeEnde' ? 'Runde vorbei' : 'Ende';
  $('#hauptKnopf').style.display = p === 'planung' ? '' : 'none';
  $('#wellenInfo').style.display = p === 'welle' ? 'flex' : 'none';
  $('#tempoKnopf').style.display = p === 'welle' ? '' : 'none';
  $('#pauseKnopf').style.display = p === 'welle' ? '' : 'none';
  if (p !== 'planung' && p !== 'welle') { werkzeug = null; bauStart = null; }
}
function verfuegbar(art: Art): boolean {
  if (!snap) return false;
  const sp = snap.spiel;
  if (sp.phase === 'ende' || sp.phase === 'rundeEnde') return false;
  if (art === 'safezone') return sp.safezoneFrei > 0;
  if (art === 'schiff' && !sp.hatWasser) return false;
  return sp.geld >= EINHEIT[art].preis;
}
function baueListe(): void {
  if (!snap) return;
  $('#liste').innerHTML = ARTEN.map((a, k) => {
    const d = EINHEIT[a];
    const preis = a === 'safezone' ? (snap!.spiel.safezoneFrei > 0 ? snap!.spiel.safezoneFrei + ' frei' : 'nächste Runde') : fmt(d.preis) + ' €';
    return (d.gruppe ? `<div class="label gruppe">${d.gruppe}</div>` : '') +
      `<button class="zeile${werkzeug === a ? ' aktiv' : ''}" data-art="${a}" ${verfuegbar(a) ? '' : 'disabled'}>
        <span class="taste">${k < 9 ? k + 1 : k === 9 ? 0 : ''}</span><span class="name">${d.name}</span><span class="preis">${preis}</span></button>`;
  }).join('');
}
$('#liste').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('.zeile') as HTMLButtonElement | null; if (!b || b.disabled) return; waehleWerkzeug(b.dataset.art as Art); });
function waehleWerkzeug(a: Art): void {
  if (!verfuegbar(a)) return;
  werkzeug = werkzeug === a ? null : a; auswahl = null; bauStart = null;
  if (werkzeug && EINHEIT[werkzeug].linie) toast(werkzeug === 'patrouille' ? 'Start und Ende der Route antippen' : 'Anfang und Ende antippen');
  baueListe(); zeigeAuswahl(true);
}
function findeAuswahl(): any {
  if (!snap || !auswahl) return null;
  if (auswahl.typ === 'zone') return snap.zonen.find(z => z.id === auswahl!.id) || null;
  if (auswahl.typ === 'nest') return snap.nester.find(n => n.id === auswahl!.id) || null;
  return snap.einheiten.find(u => u.id === auswahl!.id) || null;
}
const zeile = (daten: string, name: string, preis: string, aus: boolean) => `<button class="zeile" ${daten} ${aus ? 'disabled' : ''}><span class="name">${name}</span><span class="preis">${preis}</span></button>`;
let auswahlSig = '';
function zeigeAuswahl(erzwingen = false): void {
  const box = $('#auswahl'), o = findeAuswahl();
  document.body.classList.toggle('auswahl-an', !!o);
  if (!o || !snap) { box.classList.remove('an'); auswahlSig = ''; return; }
  const sig = JSON.stringify([auswahl, Math.round(o.hp), o.stufe, o.anzahl, o.wert, o.upPreis, o.sp, snap.spiel.geld >= 400, snap.spiel.geld >= (o.upPreis || 0), snap.spiel.phase]);
  if (!erzwingen && sig === auswahlSig) return;
  auswahlSig = sig;
  box.classList.add('an');
  if (auswahl!.typ === 'zone') {
    $('#auswahlTitel').textContent = 'Safezone ' + o.nr;
    $('#auswahlInfo').textContent = `${fmt(o.anzahl)} / ${fmt(o.kap)} Menschen · ${o.wachen} Wachen · Tore ${fmt(o.hp)} / ${fmt(o.max)}` + (o.gebrochen ? ' · durchbrochen' : '');
    $('#auswahlBalken').style.width = (100 * o.hp / o.max) + '%';
    $('#auswahlKnoepfe').innerHTML = ([['tore', 'Tore verstärken'], ['wachen', 'Wachen +2'], ['platz', 'Erweitern']] as const)
      .map(([id, n]) => zeile(`data-up="${id}"`, n, fmt(ZONE_AUSBAU[id]) + ' €', snap!.spiel.geld < ZONE_AUSBAU[id])).join('') + zeile('data-aufloesen="1"', 'Auflösen', '', false);
  } else if (auswahl!.typ === 'nest') {
    $('#auswahlTitel').textContent = 'Zombie-Nest';
    $('#auswahlInfo').textContent = `Leben ${fmt(Math.max(0, o.hp))} / ${fmt(o.max)} · erzeugt Zombies. Wirkt: Luftschlag, Sprengung, Artillerie, Panzer, Granaten.`;
    $('#auswahlBalken').style.width = (100 * Math.max(0, o.hp) / o.max) + '%';
    $('#auswahlKnoepfe').innerHTML = '';
  } else {
    const u = o as EinheitBild, d = EINHEIT[u.art];
    $('#auswahlTitel').textContent = d.name + (u.stufe > 1 ? ' · Stufe ' + u.stufe : '');
    const teile: string[] = [];
    if (u.art === 'barrikade') teile.push('Hält Zombies auf, Einwohner kommen durch');
    else if (u.art === 'draht') teile.push('Bremst und verletzt Zombies, bremst auch Einwohner');
    else if (u.art === 'minen') teile.push((u.minen || []).length / 2 + ' Minen scharf · treffen auch Einwohner');
    else if (u.art === 'patrouille') teile.push((u.soldaten || []).length / 2 + ' Soldaten · Route antippen zum Ändern');
    else if (d.tempo) teile.push(d.fliegt ? 'Einsatzort antippen' : 'Ziel antippen');
    if (d.reichweite && u.art !== 'patrouille') teile.push('Reichweite ' + Math.round(u.rw) + ' m');
    if (d.freund && u.art !== 'minen') teile.push('trifft auch Einwohner');
    if (u.unterhalt) teile.push('Unterhalt ' + fmt(u.unterhalt) + ' €/Runde');
    if (u.sp) teile.push(u.sp + (u.spExtras.length ? ' · ' + u.spExtras.join(' · ') : ''));
    $('#auswahlInfo').textContent = teile.join(' · ');
    $('#auswahlBalken').style.width = (100 * Math.max(0, u.hp) / u.max) + '%';
    const upName = u.stufe === 1 ? 'Stufe 2: stärker' : u.stufe === 2 ? 'Stufe 3: ' + d.l3!.split(':')[0] : '';
    $('#auswahlKnoepfe').innerHTML = (u.upPreis ? zeile('data-verbessern="1"', upName, fmt(u.upPreis) + ' €', snap.spiel.geld < u.upPreis) : '') +
      zeile('data-verkaufen="1"', 'Verkaufen', '+' + fmt(u.wert) + ' €', false);
    if (u.stufe === 2 && d.l3) ($('#auswahlKnoepfe').firstElementChild as HTMLElement).title = d.l3;
  }
}
$('#auswahlKnoepfe').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || b.disabled || !auswahl) return;
  const id = auswahl.id;
  if (b.dataset.verbessern) aktion({ a: 'verbessere', id });
  else if (b.dataset.verkaufen) { aktion({ a: 'verkaufe', id }); auswahl = null; }
  else if (b.dataset.aufloesen) { aktion({ a: 'aufloesen', id }); auswahl = null; }
  else if (b.dataset.up) aktion({ a: 'zone', id, up: b.dataset.up as 'tore' | 'wachen' | 'platz' });
  setTimeout(() => zeigeAuswahl(true), 80);
});
function aktualisiereHUD(): void {
  if (!snap) return;
  const sp = snap.spiel;
  $('#kzRunde').textContent = String(sp.runde);
  $('#kzEinw').textContent = fmt(sp.einwohner); $('#kzEinw').classList.toggle('warn', sp.einwohner < 400);
  $('#kzZomb').textContent = fmt(sp.zombies);
  $('#kzGeld').textContent = fmt(sp.geld) + ' €';
  const rest = Math.max(0, WELLEN_DAUER - sp.wellenZeit);
  $('#wellenZeit').textContent = `${(rest / 60) | 0}:${String((rest % 60) | 0).padStart(2, '0')}`;
  const k = $<HTMLButtonElement>('#weiterKnopf'); k.disabled = !sp.weiterBereit; k.textContent = sp.weiterBereit ? 'Weiter →' : 'Karte lädt …';
}
let toastUhr: number | undefined;
function toast(t: string): void { const e = $('#toast'); e.textContent = t; e.classList.add('an'); clearTimeout(toastUhr); toastUhr = window.setTimeout(() => e.classList.remove('an'), 4000); }

$('#hauptKnopf').addEventListener('click', () => aktion({ a: 'welle' }));
$('#tempoKnopf').addEventListener('click', () => { const t = (snap?.spiel.tempo || 1) >= 3 ? 1 : (snap?.spiel.tempo || 1) + 1; an({ t: 'tempo', tempo: t }); $('#tempoKnopf').textContent = t + '×'; });
$('#pauseKnopf').addEventListener('click', () => { const p = !snap?.spiel.pause; an({ t: 'pause', pause: p }); $('#pauseKnopf').textContent = p ? 'Weiter' : 'Pause'; });
$('#weiterKnopf').addEventListener('click', () => { if ($<HTMLButtonElement>('#weiterKnopf').disabled) return; $('#runde').classList.remove('an'); aktion({ a: 'weiter' }); });
$('#nochmalKnopf').addEventListener('click', () => { $('#ende').classList.remove('an'); if (letzterVersuch) lade(...letzterVersuch); });
$('#neuKnopf').addEventListener('click', () => { $('#ende').classList.remove('an'); zeigeStart(); });

/* ---------- Eingabe ---------- */
const cv = $<HTMLCanvasElement>('#welt'), ctx = cv.getContext('2d')!;
setzeKontext(ctx);
let DPR = 1;
function groesse(): void { DPR = Math.min(2, devicePixelRatio || 1); ansicht.W = innerWidth; ansicht.H = innerHeight; cv.width = ansicht.W * DPR; cv.height = ansicht.H * DPR; }
addEventListener('resize', groesse); groesse();
function passeKameraAn(radius: number): void {
  const lb = innerWidth > 760 ? 248 : 0, unten = innerWidth > 760 ? 0 : 140;
  const w = ansicht.W - lb, h = ansicht.H - 72 - unten;
  cam.z = Math.min(w, h) / (2 * radius * 1.04);
  cam.x = (lb / 2) / cam.z; cam.y = -((72 - unten) / 2) / cam.z;
}
const maus = { x: 0, y: 0, wx: 0, wy: 0, drin: false };
const zeiger = new Map<number, { x: number; y: number }>();
let zug: { x: number; y: number; cx: number; cy: number; bewegt: boolean } | null = null, pinch: { d: number; z: number } | null = null;
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId); zeiger.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (zeiger.size === 1) zug = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, bewegt: false };
  if (zeiger.size === 2) { const [a, b] = [...zeiger.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.z }; zug = null; }
});
cv.addEventListener('pointermove', e => {
  maus.x = e.clientX; maus.y = e.clientY; maus.wx = wx(e.clientX); maus.wy = wy(e.clientY); maus.drin = true;
  if (!zeiger.has(e.pointerId)) return;
  zeiger.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && zeiger.size === 2) { const [a, b] = [...zeiger.values()]; zoomBei((a.x + b.x) / 2, (a.y + b.y) / 2, pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d); return; }
  if (zug) {
    const dx = e.clientX - zug.x, dy = e.clientY - zug.y;
    if (!zug.bewegt && dx * dx + dy * dy > 36) { zug.bewegt = true; cv.classList.add('ziehen'); }
    if (zug.bewegt) { cam.x = zug.cx - dx / cam.z; cam.y = zug.cy - dy / cam.z; }
  }
});
cv.addEventListener('pointerup', e => {
  zeiger.delete(e.pointerId); cv.classList.remove('ziehen');
  if (zeiger.size < 2) pinch = null;
  if (zug && !zug.bewegt && zeiger.size === 0) klick(wx(e.clientX), wy(e.clientY), e.clientX, e.clientY);
  zug = null;
});
cv.addEventListener('pointercancel', e => { zeiger.delete(e.pointerId); zug = null; pinch = null; });
cv.addEventListener('pointerleave', () => { maus.drin = false; });
cv.addEventListener('wheel', e => { e.preventDefault(); zoomBei(e.clientX, e.clientY, cam.z * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
function zoomBei(X: number, Y: number, nz: number): void {
  nz = Math.max(0.08, Math.min(10, nz)); const ax = wx(X), ay = wy(Y);
  cam.z = nz; cam.x = ax - (X - ansicht.W / 2) / nz; cam.y = ay - (Y - ansicht.H / 2) / nz;
}
function einheitBei(X: number, Y: number): EinheitBild | null {
  if (!snap) return null;
  for (const u of snap.einheiten) {
    const d = EINHEIT[u.art];
    if (d.bau) { if (abstandSegment(wx(X), wy(Y), [u.x1!, u.y1!], [u.x2!, u.y2!]) < 10 / cam.z + 2) return u; continue; }
    if (u.art === 'patrouille') { const s = u.soldaten || []; for (let i = 0; i < s.length; i += 2) if (Math.hypot(sx(s[i]) - X, sy(s[i + 1]) - Y) < 12) return u; continue; }
    if (Math.hypot(sx(u.x) - X, sy(u.y) - Y) < 14) return u;
  }
  return null;
}
function klick(x: number, y: number, X: number, Y: number): void {
  if (!snap || (snap.spiel.phase !== 'planung' && snap.spiel.phase !== 'welle')) return;
  if (werkzeug) {
    const d = EINHEIT[werkzeug];
    if (d.linie) {
      if (!bauStart) { bauStart = [x, y]; return; }
      aktion({ a: 'linie', art: werkzeug, x1: bauStart[0], y1: bauStart[1], x2: x, y2: y });
      bauStart = null;
    } else aktion({ a: 'platziere', art: werkzeug, x, y });
    if (werkzeug === 'safezone') werkzeug = null;
    return;
  }
  const u = einheitBei(X, Y);
  const zn = snap.zonen.find(s => Math.hypot(s.x - x, s.y - y) < s.r);
  const ne = snap.nester.find(n => Math.hypot(n.x - x, n.y - y) < n.r + 8);
  const aktuell = findeAuswahl() as EinheitBild | null;
  if (u) auswahl = auswahl && auswahl.typ === 'einheit' && auswahl.id === u.id ? null : { typ: 'einheit', id: u.id };
  else if (auswahl && auswahl.typ === 'einheit' && aktuell && EINHEIT[aktuell.art].tempo) aktion({ a: 'ziel', id: auswahl.id, x, y });
  else if (zn) auswahl = { typ: 'zone', id: zn.id };
  else if (ne) auswahl = { typ: 'nest', id: ne.id };
  else auswahl = null;
  zeigeAuswahl(true);
}
addEventListener('keydown', e => {
  if (!snap || $('#start').classList.contains('an') || (e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'Escape') { werkzeug = null; auswahl = null; bauStart = null; baueListe(); zeigeAuswahl(true); }
  const k = e.key === '0' ? 10 : parseInt(e.key, 10); if (k >= 1 && k <= 10) waehleWerkzeug(ARTEN[k - 1]);
  if ((e.key === 'Delete' || e.key === 'Backspace') && auswahl && auswahl.typ === 'einheit') { aktion({ a: 'verkaufe', id: auswahl.id }); auswahl = null; zeigeAuswahl(true); }
  if ((e.key === 'u' || e.key === 'U') && auswahl && auswahl.typ === 'einheit') aktion({ a: 'verbessere', id: auswahl.id });
  if (e.key === ' ') { e.preventDefault(); if (snap.spiel.phase === 'planung') aktion({ a: 'welle' }); else if (snap.spiel.phase === 'welle') $('#pauseKnopf').click(); }
  if (e.key === 'Enter' && $('#runde').classList.contains('an')) $('#weiterKnopf').click();
});

/* ---------- Hauptschleife ---------- */
let letzte = performance.now(), hudUhr = 0, listeSig = '', letztePruefung = '';
function schleife(t: number): void {
  const dt = Math.min(0.1, (t - letzte) / 1000); letzte = t;
  if ($('#start').classList.contains('an')) startBild.zeichne(dt);
  else {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#09090a'; ctx.fillRect(0, 0, ansicht.W, ansicht.H);
    if (snap && laeuft) {
      let vorschau: Vorschau | null = null;
      if (werkzeug) {
        const d = EINHEIT[werkzeug];
        const sig = [werkzeug, Math.round(maus.wx), Math.round(maus.wy), bauStart?.join()].join();
        if (sig !== letztePruefung) { letztePruefung = sig; an({ t: 'pruefe', art: werkzeug, x: maus.wx, y: maus.wy, start: bauStart }); }
        vorschau = { art: werkzeug, x: maus.wx, y: maus.wy, X: maus.x, Y: maus.y, ok: pruefung.ok, start: bauStart, haus: pruefung.haus, bruecke: pruefung.bruecke,
          reichweite: d.reichweite || 0, linie: d.linie || 0, feld: d.feld || 0 };
      }
      zeichne(snap, auswahl, maus, vorschau);
    }
  }
  hudUhr -= dt;
  if (hudUhr <= 0 && snap) {
    hudUhr = 0.25; aktualisiereHUD(); zeigeAuswahl();
    const sig = ARTEN.map(verfuegbar).join() + snap.spiel.safezoneFrei + werkzeug;
    if (sig !== listeSig) { listeSig = sig; baueListe(); }
  }
  requestAnimationFrame(schleife);
}
requestAnimationFrame(schleife);

/* ---------- Start und Laden ---------- */
let gewaehlt: Ort | null = ORTE[0];
$('#vorschlaege').innerHTML = ORTE.map((o, k) => `<button data-k="${k}" class="${k === 0 ? 'aktiv' : ''}">${o.name}</button>`).join('');
$<HTMLInputElement>('#ortEingabe').value = ORTE[0].name;
$('#vorschlaege').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b) return;
  gewaehlt = ORTE[+b.dataset.k!]; $<HTMLInputElement>('#ortEingabe').value = gewaehlt.name;
  document.querySelectorAll('#vorschlaege button').forEach(x => x.classList.toggle('aktiv', x === b));
});
$('#ortEingabe').addEventListener('input', () => { gewaehlt = null; document.querySelectorAll('#vorschlaege button').forEach(x => x.classList.remove('aktiv')); });
$('#ortEingabe').addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter') $('#startKnopf').click(); });
$('#startKnopf').addEventListener('click', () => lade($<HTMLInputElement>('#ortEingabe').value.trim(), gewaehlt));
$('#nochmalLaden').addEventListener('click', () => { if (letzterVersuch) lade(...letzterVersuch); });
$('#ersatzLaden').addEventListener('click', () => lade('Ersatzstadt', ORTE[ORTE.length - 1]));
$('#zurueckStart').addEventListener('click', () => { $('#laden').classList.remove('an'); zeigeStart(); });

function zeigeStart(): void { $('#start').classList.add('an'); startBild.an = true; laeuft = false; }
function ladeStand(text: string, anteil: number): void { $('#ladenText').textContent = text; $('#ladenBalken').style.width = (anteil * 100) + '%'; }
let ladeStartZeit = 0;
function lade(text: string, ort: Ort | null): void {
  if (!text && !ort) return;
  letzterVersuch = [text, ort];
  laeuft = false; snap = null; auswahl = null; werkzeug = null; bauStart = null;
  karteLeeren();
  $('#start').classList.remove('an'); startBild.an = false; $('#ladenFehler').hidden = true;
  $('#laden').classList.add('an'); $('#ladenOrt').textContent = (ort && ort.name) || text;
  ladeStand('Suche Stadt', 0.03);
  ladeStartZeit = performance.now();
  an({ t: 'lade', text, ort });
}
async function bereit(einwohner: number): Promise<void> {
  ladeStand('Bereit · ' + fmt(einwohner) + ' Einwohner im ersten Gebiet', 1);
  passeKameraAn(500);
  laeuft = true;
  await new Promise(r => setTimeout(r, Math.max(500, 1100 - (performance.now() - ladeStartZeit))));
  const l = $('#laden');
  const anim = l.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500, easing: 'cubic-bezier(.7,0,.3,1)' });
  anim.onfinish = () => l.classList.remove('an');
  $('#kopfOrt').textContent = letzterVersuch?.[1]?.name || letzterVersuch?.[0] || '';
}

/* Für Tests im Browser */
(window as any).SZ = { get snap() { return snap; }, an, aktion, cam, get auswahl() { return auswahl; } };
