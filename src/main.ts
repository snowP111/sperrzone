/* Oberfläche im Spiel: Eingabe, Kopf, Bauleiste, Auswahl, Laden, Ergebnis. Menüs: oberflaeche/menue.ts.
   Die Simulation läuft im Worker. */
import { ARTEN, Art, EINHEIT, ORTE, Ort, SCHWACHSTELLEN_FELD, SCHWIERIGKEIT, Schwierigkeit, TIPP_RADIUS, WELLEN_DAUER, ZONE_AUSBAU } from './balance.js';
import { titelstadt } from './darstellung/titelstadt.js';
import { imVorspann, ladeStaende, menueOffen, menueTaste, schliesseAlles, setzeGesichert, starteMenue, starteNeu, zeigePause, zeigeTitel } from './oberflaeche/menue.js';
import type { Eintrag } from './spielstaende.js';
import { merkeBestwert } from './oberflaeche/bestwerte.js';
import { KURZ, symbol } from './oberflaeche/symbole.js';
import { setzeMusik, spiele } from './oberflaeche/ton.js';
import { trefferBei } from './oberflaeche/treffer.js';
import type { Aktion, AnWorker, EinheitBild, Schnappschuss, Schwachstelle, VomWorker } from './protokoll.js';
import { brueckeAendern, hausAendern, karteLeeren, teilAufnehmen } from './darstellung/karte.js';
import { Auswahl, STELLEN_DECKUNG, Vorschau, ansicht, cam, setzeKontext, sx, sy, wx, wy, zeichne } from './darstellung/szene.js';


const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const fmt = (n: number) => Math.round(n).toLocaleString('de-DE');

/* ---------- Worker ---------- */
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const an = (n: AnWorker) => worker.postMessage(n);
const aktion = (a: Aktion) => an({ t: 'aktion', aktion: a });

let snap: Schnappschuss | null = null;
let werkzeug: Art | null = null, auswahl: Auswahl | null = null, bauStart: [number, number] | null = null;
/* Mit dem Finger wird erst vorgemerkt (Vorschau), der zweite Tipp auf die Stelle baut. */
let vorgemerkt: [number, number] | null = null, finger = false;
let pruefung = { ok: false, haus: -1, bruecke: -1 }, laeuft = false, letzterVersuch: [string, Ort | null, Schwierigkeit] | null = null;
/* Gesetzt, solange ein Spielstand geladen wird; speicherFehler wartet, bis das Spielfeld zu sehen ist */
let fortsetzung: Eintrag | null = null, speicherFehler = '';

worker.onmessage = (e: MessageEvent<VomWorker>) => {
  const m = e.data;
  switch (m.t) {
    case 'laden': ladeStand(m.text, m.anteil); break;
    case 'ladefehler':
      clearInterval(tippUhr); $('#ladenText').textContent = m.text; $('#ladenTipp').textContent = ''; $('#ladenFehler').hidden = false; titelstadt.stuerze(false);
      // Beim Stand führt nur „Nochmal“ (ohne Netz) oder zurück zur Städtewahl weiter
      $('#nochmalLaden').hidden = m.stand === 'unlesbar'; $('#ersatzLaden').hidden = !!m.stand;
      break;
    case 'gespeichert':
      setzeGesichert(!m.fehler);
      if (m.fehler) { speicherFehler = m.fehler; if (laeuft) zeigeSpeicherFehler(); }
      void ladeStaende(); break;
    case 'bereit': bereit(m.einwohner); break;
    case 'teil': teilAufnehmen(m.teil); break;
    case 'haus': hausAendern(m.idx, m.steht, m.fx, m.fy, m.typ); break;
    case 'bruecke': brueckeAendern(m.idx, m.ganz, m.ueberWasser); break;
    case 'zustand': { const { t, ...s } = m; neuerZustand(s as Schnappschuss); break; }
    case 'pruefung': pruefung = m; break;
    case 'auswahl': auswahl = { typ: m.typ, id: m.id }; werkzeug = m.typ === 'zone' ? null : werkzeug; zeigeAuswahl(true); break;
    case 'rundeEnde': {
      $('#rundeTitel').textContent = m.titel; $('#rundeGeld').textContent = m.betrag;
      const anteil = vorWelle > 0 && snap ? snap.spiel.einwohner / vorWelle : 1;      // Rang nur für die Ehre: Anteil der Überlebenden
      $('#rundeRang').textContent = anteil >= 0.98 ? 'S' : anteil >= 0.92 ? 'A' : anteil >= 0.8 ? 'B' : anteil >= 0.6 ? 'C' : 'D';
      reihen('#rundeReihen', m.reihen); if (snap && merkeBestwert(stadtName(), snap.spiel.schwierigkeit, snap.spiel.runde)) besterNeu = true;
      merkeSchwachstellen(m.runde, m.schwachstellen);
      $('#runde').classList.remove('wieder'); $('#runde').classList.add('an'); spiele('sieg'); $('#weiterKnopf').focus({ preventScroll: true });
      break;
    }
    case 'ende':
      if (!laeuft) break;
      $('#blitz').animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 0 }], { duration: 2400, easing: 'ease-out' });
      reihen('#endeReihen', m.reihen); $('#endeBest').hidden = !besterNeu;
      $('#ende').classList.add('an'); spiele('ende'); $('#nochmalKnopf').focus({ preventScroll: true });
      break;
  }
};

/** Einwohner zu Beginn der Welle (für den Rang) und ob dieses Spiel einen neuen Bestwert gebracht hat */
let vorWelle = 0, besterNeu = false;
const stadtName = () => letzterVersuch?.[1]?.name || letzterVersuch?.[0] || '';
function reihen(ziel: string, l: [string, string][]): void {
  $(ziel).replaceChildren(...l.map(([a, b], i) => { const z = document.createElement('div'), x = document.createElement('span'), y = document.createElement('span'); z.className = 'reihe'; z.style.animationDelay = 0.15 + i * 0.07 + 's'; x.textContent = a; y.textContent = b; z.append(x, y); return z; }));
}
function neuerZustand(s: Schnappschuss): void {
  if (imVorspann()) return;                 // Nachzügler einer verlassenen Partie
  const altPhase = snap?.spiel.phase;
  snap = s;
  for (const t of s.meldungen) toast(t);
  if (altPhase !== s.spiel.phase) setzePhase(s.spiel.phase);
  if (auswahl && !findeAuswahl()) { auswahl = null; zeigeAuswahl(true); }
}

/* ---------- Schwachstellen: eingefärbte Karte nach der Runde ---------- */
let stellen: Schwachstelle[] = [];
const stellenOffen = () => document.body.classList.contains('schwach');
$('#schwachStufen').replaceChildren(...STELLEN_DECKUNG.map(d => Object.assign(document.createElement('i'), { style: `background:rgba(232,37,59,${d})` })));
function merkeSchwachstellen(runde: number, liste: Schwachstelle[]): void {
  stellen = liste;
  const summe = liste.reduce((s, q) => s + q.n, 0);
  $('#schwachInfo').textContent = `Runde ${runde}` + (summe ? ` · ${fmt(summe)} infiziert` : '');
  $('#schwachHinweis').textContent = summe ? `Je Feld ${SCHWACHSTELLEN_FELD} × ${SCHWACHSTELLEN_FELD} m. Schlimmstes Feld: ${fmt(liste[0].n)} infiziert.` : 'Niemand wurde infiziert. Auf der Karte ist nichts eingefärbt.';
  $('#schwachLegende').hidden = !summe;
}
function zeigeSchwachstellen(): void {
  $('#runde').classList.remove('an'); document.body.classList.add('schwach');
  passeKameraAn(); $('#schwachZu').focus({ preventScroll: true });
}
/** Zurück zum Rundenbericht (ohne die Auftritts-Bewegung noch einmal). */
function verbergeSchwachstellen(): void {
  document.body.classList.remove('schwach'); $('#runde').classList.add('wieder', 'an'); $('#schwachKnopf').focus({ preventScroll: true });
}
$('#schwachKnopf').addEventListener('click', () => { spiele('wahl'); zeigeSchwachstellen(); });
$('#schwachZu').addEventListener('click', () => { spiele('zurueck'); verbergeSchwachstellen(); });
$('#schwachWeiter').addEventListener('click', () => { spiele('ok'); aktion({ a: 'weiter' }); });

/* ---------- Kopf, Bauleiste, Auswahl ---------- */
$('#menueKnopf').innerHTML = symbol('menue'); $('#mitteKnopf').innerHTML = symbol('mitte'); $('#auswahlZu').innerHTML = symbol('zu');
const breit = matchMedia('(min-width: 900px), (min-width: 640px) and (max-height: 480px)')   // Tafel rechts; gleich wie in style.css;
const GRUPPEN: { name: string; arten: Art[] }[] = [];
for (const a of ARTEN) { if (EINHEIT[a].gruppe) GRUPPEN.push({ name: EINHEIT[a].gruppe!, arten: [] }); GRUPPEN[GRUPPEN.length - 1].arten.push(a); }
let gruppe = 0;

function setzePhase(p: string): void {
  document.body.dataset.phase = p;
  if (p !== 'rundeEnde') document.body.classList.remove('schwach');      // die nächste Runde blendet sie von selbst aus
  if (p === 'welle') { vorWelle = snap?.spiel.einwohner || 0; spiele('welle'); }
  if (p !== 'planung' && p !== 'welle') { werkzeug = null; bauStart = null; vorgemerkt = null; }
  hinweisStand(); aktualisiereHUD();
  if (p === 'planung' && laeuft) passeKameraAn();      // die Karte ist gewachsen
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
  $('#reiter').innerHTML = GRUPPEN.map((g, i) => `<button role="tab" aria-selected="${i === gruppe}" data-gruppe="${i}">${g.name}</button>`).join('');
  const karte = (a: Art) => {
    const d = EINHEIT[a], k = ARTEN.indexOf(a), frei = snap!.spiel.safezoneFrei, da = verfuegbar(a);
    const preis = a === 'safezone' ? (frei > 0 ? frei + ' frei' : 'gesetzt') : a === 'schiff' && !snap!.spiel.hatWasser ? 'kein Wasser' : fmt(d.preis) + ' €';
    return `<button class="bauteil${werkzeug === a ? ' aktiv' : ''}" data-art="${a}" aria-pressed="${werkzeug === a}" title="${KURZ[a]}" ${da ? '' : 'disabled'}>
      ${symbol(a)}<span class="name">${d.name}</span><span class="preis">${preis}</span>${k < 10 ? `<kbd>${(k + 1) % 10}</kbd>` : ''}</button>`;
  };
  const l = $('#liste'), stand = l.scrollLeft;
  l.innerHTML = breit.matches ? GRUPPEN.map(g => `<div class="label gruppe">${g.name}</div>` + g.arten.map(karte).join('')).join('') : GRUPPEN[gruppe].arten.map(karte).join('');
  l.scrollLeft = stand;
}
breit.addEventListener('change', () => { baueListe(); passeKameraAn(); });
$('#reiter').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; gruppe = +b.dataset.gruppe!; $('#liste').scrollLeft = 0; spiele('wahl'); baueListe(); $('#liste').scrollLeft = 0; });
$('#liste').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('.bauteil') as HTMLButtonElement | null; if (!b || b.disabled) return; waehleWerkzeug(b.dataset.art as Art); });
function waehleWerkzeug(a: Art): void {
  if (!verfuegbar(a)) { spiele('nein'); return; }
  werkzeug = werkzeug === a ? null : a; auswahl = null; bauStart = null; vorgemerkt = null; spiele(werkzeug ? 'ok' : 'zurueck');
  if (werkzeug) gruppe = GRUPPEN.findIndex(g => g.arten.includes(a));
  baueListe(); zeigeAuswahl(true); hinweisStand();
}
/** Solange etwas gebaut wird, steht unten, was – und wie man aufhört. */
function hinweisStand(): void {
  document.body.classList.toggle('baut', !!werkzeug); if (!werkzeug) return;
  const d = EINHEIT[werkzeug];
  $('#hinweisBild').innerHTML = symbol(werkzeug); $('#hinweisTitel').textContent = d.name;
  $('#hinweisText').textContent = vorgemerkt ? 'Markierung nochmal antippen' : d.linie ? (bauStart ? 'Ende antippen' : werkzeug === 'patrouille' ? 'Start der Route antippen' : 'Anfang antippen') : KURZ[werkzeug];
}
function werkzeugWeg(): void { werkzeug = null; bauStart = null; vorgemerkt = null; baueListe(); hinweisStand(); }
$('#abbrechen').addEventListener('click', () => { spiele('zurueck'); werkzeugWeg(); });
$('#auswahlZu').addEventListener('click', () => { spiele('zurueck'); auswahl = null; zeigeAuswahl(true); });
function findeAuswahl(): any {
  if (!snap || !auswahl) return null;
  if (auswahl.typ === 'zone') return snap.zonen.find(z => z.id === auswahl!.id) || null;
  if (auswahl.typ === 'nest') return snap.nester.find(n => n.id === auswahl!.id) || null;
  return snap.einheiten.find(u => u.id === auswahl!.id) || null;
}
const taste = (daten: string, name: string, preis: string, aus: boolean) => `<button class="tat" ${daten} ${aus ? 'disabled' : ''}><span>${name}</span><b>${preis}</b></button>`;
let auswahlSig = '';
function zeigeAuswahl(erzwingen = false): void {
  const o = findeAuswahl();
  document.body.classList.toggle('auswahl-an', !!o);
  if (!o || !snap) { auswahlSig = ''; return; }
  const sig = JSON.stringify([auswahl, Math.round(o.hp), o.stufe, Math.round(o.anzahl), o.wert, o.upPreis, o.sp, snap.spiel.geld >= 400, snap.spiel.geld >= (o.upPreis || 0), snap.spiel.geld >= 500, snap.spiel.geld >= 600, snap.spiel.phase]);
  if (!erzwingen && sig === auswahlSig) return;
  auswahlSig = sig;
  const setze = (bild: string, titel: string, stufe: string, infos: string[], tasten: string) => {
    $('#auswahlBild').innerHTML = bild; $('#auswahlTitel').textContent = titel; $('#auswahlStufe').textContent = stufe;
    $('#auswahlInfo').replaceChildren(...infos.map(t => Object.assign(document.createElement('span'), { textContent: t }))); $('#auswahlKnoepfe').innerHTML = tasten;
    $('#auswahlBalken').style.width = (100 * Math.max(0, o.hp) / o.max) + '%';
  };
  if (auswahl!.typ === 'zone') {
    setze(symbol('safezone'), 'Safezone ' + o.nr, o.gebrochen ? 'Durchbrochen' : `${fmt(o.anzahl)} / ${fmt(o.kap)} Menschen`, [o.wachen + ' Wachen', `Tore ${fmt(o.hp)} / ${fmt(o.max)}`],
      ([['tore', 'Tore verstärken'], ['wachen', 'Zwei Wachen'], ['platz', 'Erweitern']] as const).map(([id, n]) => taste(`data-up="${id}"`, n, fmt(ZONE_AUSBAU[id]) + ' €', snap!.spiel.geld < ZONE_AUSBAU[id])).join('') + taste('data-aufloesen="1"', 'Auflösen', '', false));
  } else if (auswahl!.typ === 'nest') {
    setze(symbol('nest'), 'Zombie-Nest', `${fmt(Math.max(0, o.hp))} / ${fmt(o.max)}`, ['Nur Explosionen wirken: Luftschlag, Sprengung, Artillerie, Panzer, Granaten'], '');
  } else {
    const u = o as EinheitBild, d = EINHEIT[u.art], infos: string[] = [];
    if (u.art === 'minen') infos.push((u.minen || []).length / 2 + ' Minen scharf');
    else if (u.art === 'patrouille') infos.push((u.soldaten || []).length / 2 + ' Soldaten');
    if (d.tempo) infos.push(u.art === 'patrouille' ? 'Karte antippen: neue Route' : 'Karte antippen: Ziel');
    if (d.reichweite && u.art !== 'patrouille') infos.push('Reichweite ' + Math.round(u.rw) + ' m');
    if (d.freund) infos.push('Trifft auch Menschen');
    if (u.unterhalt) infos.push('Unterhalt ' + fmt(u.unterhalt) + ' €');
    if (u.sp) infos.push(u.sp, ...u.spExtras);
    const up = u.stufe === 1 ? 'Verstärken' : u.stufe === 2 && d.l3 ? d.l3.split(':')[0] : '';
    setze(symbol(u.art), d.name, d.l3 ? 'Stufe ' + u.stufe : '', infos,
      (u.upPreis ? taste('data-verbessern="1"', up, fmt(u.upPreis) + ' €', snap.spiel.geld < u.upPreis) : '') + taste('data-verkaufen="1"', 'Verkaufen', '+' + fmt(u.wert) + ' €', false));
    if (u.stufe === 2 && d.l3) ($('#auswahlKnoepfe').firstElementChild as HTMLElement).title = d.l3;
  }
}
$('#auswahlKnoepfe').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || b.disabled || !auswahl) return;
  const id = auswahl.id; spiele(b.dataset.verkaufen || b.dataset.aufloesen ? 'zurueck' : 'bauen');
  if (b.dataset.verbessern) aktion({ a: 'verbessere', id });
  else if (b.dataset.verkaufen) { aktion({ a: 'verkaufe', id }); auswahl = null; }
  else if (b.dataset.aufloesen) { aktion({ a: 'aufloesen', id }); auswahl = null; }
  else if (b.dataset.up) aktion({ a: 'zone', id, up: b.dataset.up as 'tore' | 'wachen' | 'platz' });
  setTimeout(() => zeigeAuswahl(true), 80);
});
function zeigeSpeicherFehler(): void { if (speicherFehler) { toast(speicherFehler); speicherFehler = ''; } }
function setzeText(s: string, t: string): void { const e = $(s); if (e.textContent !== t) e.textContent = t; }
function aktualisiereHUD(): void {
  if (!snap) return;
  const sp = snap.spiel, welle = sp.phase === 'welle', rest = Math.max(0, WELLEN_DAUER - sp.wellenZeit);
  setzeText('#kopfPhase', welle ? 'Welle ' + sp.runde : 'Runde ' + sp.runde);
  setzeText('#kopfStufe', SCHWIERIGKEIT[sp.schwierigkeit].name);
  setzeText('#wellenZeit', welle ? `${(rest / 60) | 0}:${String((rest % 60) | 0).padStart(2, '0')}` : sp.phase === 'rundeEnde' ? 'Vorbei' : 'Aufbau');
  $('#wellenBalken').style.transform = `scaleX(${welle ? rest / WELLEN_DAUER : 0})`;
  setzeText('#kzEinw', fmt(sp.einwohner)); $('#kzEinw').classList.toggle('warn', sp.einwohner < 400);
  setzeText('#kzZomb', fmt(sp.zombies)); setzeText('#kzGeld', fmt(sp.geld) + ' €');
  for (const id of ['#weiterKnopf', '#schwachWeiter']) { $<HTMLButtonElement>(id).disabled = !sp.weiterBereit; setzeText(id, sp.weiterBereit ? 'Weiter' : 'Karte lädt'); }
  const p = $('#pauseKnopf'), soll = sp.pause ? 'weiter' : 'pause';
  if (p.dataset.bild !== soll) { p.dataset.bild = soll; p.innerHTML = symbol(soll); p.setAttribute('aria-label', sp.pause ? 'Weiter' : 'Pause'); }
  document.body.classList.toggle('pausiert', sp.pause && welle);
  for (const b of document.querySelectorAll<HTMLElement>('#tempo button')) b.setAttribute('aria-pressed', String(+b.dataset.tempo! === sp.tempo));
}
let toastUhr: number | undefined;
function toast(t: string): void { const e = $('#toast'); e.textContent = t; e.classList.add('an'); clearTimeout(toastUhr); toastUhr = window.setTimeout(() => e.classList.remove('an'), 3500); }

$('#hauptKnopf').addEventListener('click', () => { if (snap?.spiel.phase === 'planung') { werkzeugWeg(); aktion({ a: 'welle' }); } });
$('#tempo').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (b) { an({ t: 'tempo', tempo: +b.dataset.tempo! }); spiele('wahl'); } });
$('#pauseKnopf').addEventListener('click', () => { spiele('wahl'); an({ t: 'pause', pause: !snap?.spiel.pause }); });
$('#mitteKnopf').addEventListener('click', () => { spiele('wahl'); passeKameraAn(); });
$('#weiterKnopf').addEventListener('click', () => { if ($<HTMLButtonElement>('#weiterKnopf').disabled) return; spiele('ok'); $('#runde').classList.remove('an'); aktion({ a: 'weiter' }); });
$('#nochmalKnopf').addEventListener('click', () => { spiele('ok'); if (letzterVersuch) lade(...letzterVersuch); });
$('#neuKnopf').addEventListener('click', () => { spiele('ok'); verlasse('stadt'); });

/* ---------- Menü ---------- */
let pauseVorher = false;
function oeffnePause(): void {
  if (!snap || !laeuft || menueOffen() || snap.spiel.phase === 'rundeEnde' || snap.spiel.phase === 'ende') return;
  pauseVorher = snap.spiel.pause; an({ t: 'pause', pause: true }); zeigePause();
}
$('#menueKnopf').addEventListener('click', oeffnePause);
starteMenue({
  starte: lade, fortsetzen: setzeFort, weiterspielen: () => an({ t: 'pause', pause: pauseVorher }),
  neustart: () => { if (letzterVersuch) lade(...letzterVersuch); }, beenden: () => verlasse('menue'),
});
// App-Wechsel und Sperrbildschirm: die Welle hält an
document.addEventListener('visibilitychange', () => { if (document.hidden && laeuft) an({ t: 'verdeckt' }); });
/** Zurück in den Vorspann; die Simulation steht dabei still. */
function verlasse(ziel: 'menue' | 'stadt'): void {
  an({ t: 'pause', pause: true }); laeuft = false; snap = null; document.body.classList.remove('spielt', 'pausiert', 'baut', 'auswahl-an', 'schwach');
  for (const s of ['#ende', '#runde', '#laden']) $(s).classList.remove('an');
  zeigeTitel(ziel);
}

/* ---------- Eingabe ---------- */
const cv = $<HTMLCanvasElement>('#welt'), ctx = cv.getContext('2d')!;
setzeKontext(ctx);
let DPR = 1;
function groesse(): void { DPR = Math.min(2, devicePixelRatio || 1); ansicht.W = innerWidth; ansicht.H = innerHeight; cv.width = ansicht.W * DPR; cv.height = ansicht.H * DPR; }
addEventListener('resize', () => { const b = ansicht.W; groesse(); if (laeuft && b !== ansicht.W) passeKameraAn(); }); groesse();
/** Zeigt das ganze Spielgebiet in der freien Fläche zwischen Kopf und Bauleiste. */
function passeKameraAn(radius = snap?.spiel.radius || 500): void {
  const k = $('#kopf').getBoundingClientRect(), t = $('#tafel').getBoundingClientRect(), y0 = k.bottom;
  const x1 = breit.matches ? t.left : ansicht.W, y1 = breit.matches ? ansicht.H : t.top;
  cam.z = Math.min(x1, y1 - y0) / (2 * radius * 1.06);
  cam.x = (ansicht.W - x1) / 2 / cam.z; cam.y = (ansicht.H - y0 - y1) / 2 / cam.z;
}
const maus = { x: 0, y: 0, wx: 0, wy: 0, drin: false };
const zeiger = new Map<number, { x: number; y: number }>();
let zug: { x: number; y: number; cx: number; cy: number; bewegt: boolean } | null = null, pinch: { d: number; z: number } | null = null;
cv.addEventListener('pointerdown', e => {
  finger = e.pointerType !== 'mouse';
  cv.setPointerCapture(e.pointerId); zeiger.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (zeiger.size === 1) zug = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, bewegt: false };
  if (zeiger.size === 2) { const [a, b] = [...zeiger.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.z }; zug = null; }
});
cv.addEventListener('pointermove', e => {
  finger = e.pointerType !== 'mouse';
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
  if (zug && !zug.bewegt && zeiger.size === 0) klick(wx(e.clientX), wy(e.clientY));
  zug = null;
});
cv.addEventListener('pointercancel', e => { zeiger.delete(e.pointerId); zug = null; pinch = null; });
cv.addEventListener('pointerleave', () => { maus.drin = false; });
cv.addEventListener('wheel', e => { e.preventDefault(); zoomBei(e.clientX, e.clientY, cam.z * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
function zoomBei(X: number, Y: number, nz: number): void {
  nz = Math.max(0.08, Math.min(10, nz)); const ax = wx(X), ay = wy(Y);
  cam.z = nz; cam.x = ax - (X - ansicht.W / 2) / nz; cam.y = ay - (Y - ansicht.H / 2) / nz;
}
/** Bauen oder Einsatz an dieser Stelle auslösen; bei Linien merkt der erste Aufruf nur den Anfang. */
function baue(x: number, y: number): void {
  if (!werkzeug) return;
  if (EINHEIT[werkzeug].linie) {
    if (!bauStart) { bauStart = [x, y]; spiele('wahl'); hinweisStand(); return; }
    aktion({ a: 'linie', art: werkzeug, x1: bauStart[0], y1: bauStart[1], x2: x, y2: y });
    bauStart = null;
  } else aktion({ a: 'platziere', art: werkzeug, x, y });
  spiele('bauen'); if (werkzeug === 'safezone') werkzeugWeg(); hinweisStand();
}
/** Finger: der erste Tipp zeigt die Vorschau, der zweite auf dieselbe Stelle baut, woanders verschiebt. */
function tippe(x: number, y: number): void {
  if (!werkzeug) return;
  const d = EINHEIT[werkzeug];
  if (werkzeug === 'sprengung') { const n = snap!.nester.find(n => Math.hypot(n.x - x, n.y - y) * cam.z <= TIPP_RADIUS); if (n) { x = n.x; y = n.y; } }
  if (d.linie && !bauStart) { baue(x, y); return; }         // der Anfang baut noch nichts
  if (vorgemerkt) {
    const [vx, vy] = vorgemerkt, ende = bauStart ? linienSpitze(bauStart, vx, vy, d.linie!) : vorgemerkt;
    if ([vorgemerkt, ende].some(p => Math.hypot(p[0] - x, p[1] - y) * cam.z <= TIPP_RADIUS)) { vorgemerkt = null; baue(vx, vy); hinweisStand(); return; }
  }
  vorgemerkt = [x, y]; spiele('wahl'); hinweisStand();
}
/** Wo die Linie wirklich endet (sie ist höchstens so lang wie erlaubt) */
function linienSpitze([ax, ay]: [number, number], x: number, y: number, laenge: number): [number, number] {
  const k = Math.min(1, laenge / (Math.hypot(x - ax, y - ay) || 1));
  return [ax + (x - ax) * k, ay + (y - ay) * k];
}
function klick(x: number, y: number): void {
  if (!snap || (snap.spiel.phase !== 'planung' && snap.spiel.phase !== 'welle')) return;
  if (werkzeug) { if (finger) tippe(x, y); else { vorgemerkt = null; baue(x, y); } return; }
  const t = trefferBei(snap, x, y, cam.z);
  const aktuell = findeAuswahl() as EinheitBild | null;
  if (t?.typ === 'einheit') auswahl = auswahl && auswahl.typ === 'einheit' && auswahl.id === t.id ? null : t;
  else if (auswahl && auswahl.typ === 'einheit' && aktuell && EINHEIT[aktuell.art].tempo) aktion({ a: 'ziel', id: auswahl.id, x, y });
  else auswahl = t;
  if (auswahl) spiele('wahl');
  zeigeAuswahl(true);
}
addEventListener('keydown', e => {
  if (menueTaste(e) || !snap || !laeuft || (e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'Escape' && stellenOffen()) { verbergeSchwachstellen(); return; }
  if (e.key === 'Escape') { if (!werkzeug && !auswahl) { oeffnePause(); return; } auswahl = null; werkzeugWeg(); zeigeAuswahl(true); }
  const k = e.key === '0' ? 10 : parseInt(e.key, 10); if (k >= 1 && k <= 10) waehleWerkzeug(ARTEN[k - 1]);
  if ((e.key === 'Delete' || e.key === 'Backspace') && auswahl && auswahl.typ === 'einheit') { aktion({ a: 'verkaufe', id: auswahl.id }); auswahl = null; zeigeAuswahl(true); }
  if ((e.key === 'u' || e.key === 'U') && auswahl && auswahl.typ === 'einheit') aktion({ a: 'verbessere', id: auswahl.id });
  if (e.key === ' ' && (snap.spiel.phase === 'planung' || snap.spiel.phase === 'welle')) { e.preventDefault(); if (snap.spiel.phase === 'planung') $('#hauptKnopf').click(); else if (snap.spiel.phase === 'welle') $('#pauseKnopf').click(); }
  if (e.key === 'Enter' && $('#runde').classList.contains('an') && !(e.target instanceof HTMLButtonElement)) $('#weiterKnopf').click();
});

/* ---------- Hauptschleife ---------- */
let letzte = performance.now(), hudUhr = 0, listeSig = '', letztePruefung = '';
function schleife(t: number): void {
  const dt = Math.min(0.1, (t - letzte) / 1000); letzte = t;
  if (imVorspann() || $('#laden').classList.contains('an')) titelstadt.zeichne(dt);
  if (!imVorspann()) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#09090a'; ctx.fillRect(0, 0, ansicht.W, ansicht.H);
    if (snap && laeuft) {
      let vorschau: Vorschau | null = null, zeiger = maus;
      // Finger: Vorschau nur an der vorgemerkten Stelle (bei Linien vorher am Anfang), sie wandert mit der Karte
      const stelle: [number, number] | null = finger ? vorgemerkt || bauStart : [maus.wx, maus.wy];
      if (werkzeug && stelle) {
        const d = EINHEIT[werkzeug], [x, y] = stelle;
        if (finger) zeiger = { x: sx(x), y: sy(y), wx: x, wy: y, drin: true };
        const sig = [werkzeug, Math.round(x), Math.round(y), bauStart?.join(), snap.spiel.geld, snap.spiel.safezoneFrei].join();
        if (sig !== letztePruefung) { letztePruefung = sig; an({ t: 'pruefe', art: werkzeug, x, y, start: bauStart }); }
        vorschau = { art: werkzeug, x, y, X: zeiger.x, Y: zeiger.y, ok: pruefung.ok, start: bauStart, haus: pruefung.haus, bruecke: pruefung.bruecke,
          reichweite: d.reichweite || 0, linie: d.linie || 0, feld: d.feld || 0, finger };
      }
      zeichne(snap, auswahl, zeiger, vorschau, stellenOffen() ? stellen : null);
    }
  }
  hudUhr -= dt;
  if (hudUhr <= 0 && snap) {
    hudUhr = 0.25; aktualisiereHUD(); zeigeAuswahl();
    const sig = ARTEN.map(verfuegbar).join() + snap.spiel.safezoneFrei + werkzeug + gruppe;
    if (sig !== listeSig) { listeSig = sig; baueListe(); }
  }
  requestAnimationFrame(schleife);
}
requestAnimationFrame(schleife);

/* ---------- Laden ---------- */
const TIPPS = ['Zombies kommen nur über Brücken ans andere Ufer. Brücken lassen sich sprengen.', 'Drei Stellungen nah beieinander bilden einen Stützpunkt und werden stärker.', 'Tankstellen explodieren und reißen alles in der Nähe mit.',
  'Was du beim Aufbau kaufst, gibst du vor der Welle zum vollen Preis zurück.', 'Eine Feuerwehr in der Nähe hält Brände klein.', 'Steht das Rathaus noch, gibt es nach jeder Runde mehr Geld.', 'Auch in der Pause kannst du bauen.'];
let tipp = Math.floor(Math.random() * TIPPS.length), tippUhr = 0;
function naechsterTipp(): void { tipp = (tipp + 1) % TIPPS.length; $('#ladenTipp').textContent = TIPPS[tipp]; }
$('#nochmalLaden').addEventListener('click', () => { spiele('ok'); if (fortsetzung) setzeFort(fortsetzung); else if (letzterVersuch) lade(...letzterVersuch); });
$('#ersatzLaden').addEventListener('click', () => { spiele('ok'); void starteNeu('Ersatzstadt', ORTE[ORTE.length - 1], letzterVersuch?.[2] || 'normal'); });
$('#zurueckStart').addEventListener('click', () => { clearInterval(tippUhr); verlasse('stadt'); });

function ladeStand(text: string, anteil: number): void { $('#ladenText').textContent = text; $('#ladenBalken').style.transform = `scaleX(${anteil})`; }
let ladeStartZeit = 0;
function lade(text: string, ort: Ort | null, schwierigkeit: Schwierigkeit): void {
  if (!text && !ort) return;
  letzterVersuch = [text, ort, schwierigkeit]; fortsetzung = null;
  ladeBildschirm(text, ort);
  an({ t: 'lade', text, ort, schwierigkeit });
}
function setzeFort(stand: Eintrag): void {
  // „Neu beginnen“ und „Nochmal“ brauchen danach Ort und Schwierigkeit wie bei einem neuen Spiel
  const ort = ORTE.find(o => o.name === stand.name) || null;
  fortsetzung = stand;
  letzterVersuch = [stand.name, ort, SCHWIERIGKEIT[stand.schwierigkeit as Schwierigkeit] ? stand.schwierigkeit as Schwierigkeit : 'normal'];
  ladeBildschirm(stand.name, ort);
  an({ t: 'fortsetzen', schluessel: stand.schluessel });
}
function ladeBildschirm(text: string, ort: Ort | null): void {
  laeuft = false; snap = null; auswahl = null; werkzeug = null; bauStart = null; vorgemerkt = null; gruppe = 0; besterNeu = false; vorWelle = 0;
  speicherFehler = ''; setzeGesichert(false);
  karteLeeren(); document.body.classList.remove('spielt', 'pausiert', 'baut', 'auswahl-an', 'schwach');
  $('#ende').classList.remove('an'); $('#runde').classList.remove('an'); $('#ladenFehler').hidden = true;
  const fest = !!ort && ort.lat != null;                  // nur feste Städte gibt es in 3D
  $('#laden').classList.toggle('ohne-bild', !fest); $('#laden').classList.add('an');
  $('#ladenOrt').textContent = (ort && ort.name) || text;
  if (fest) { void titelstadt.zeige(ort!).then(() => titelstadt.stuerze(true)); $('#vorspann').classList.add('an'); }
  schliesseAlles(); if (fest) $('#vorspann').classList.add('an', 'laedt');
  setzeMusik(true); ladeStand('Suche Stadt', 0.03); naechsterTipp(); clearInterval(tippUhr); tippUhr = window.setInterval(naechsterTipp, 5000);
  ladeStartZeit = performance.now();
}
async function bereit(einwohner: number): Promise<void> {
  const versuch = letzterVersuch; an({ t: 'pause', pause: false });
  ladeStand(fmt(einwohner) + ' Einwohner', 1);
  await new Promise(r => setTimeout(r, Math.max(500, 2300 - (performance.now() - ladeStartZeit))));
  if (versuch !== letzterVersuch || !$('#laden').classList.contains('an')) return;      // inzwischen anders entschieden
  clearInterval(tippUhr); document.body.classList.add('spielt'); laeuft = true;
  if (fortsetzung) { setzeGesichert(true); fortsetzung = null; }
  baueListe(); aktualisiereHUD(); hinweisStand(); passeKameraAn(); setzeMusik(false); zeigeSpeicherFehler();
  const dauer = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 700;
  const weg = (e: HTMLElement) => { e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dauer, easing: 'ease-out' }).onfinish = () => { e.classList.remove('an', 'laedt'); titelstadt.stuerze(false); }; };
  weg($('#laden')); weg($('#vorspann'));
}
zeigeTitel();

/* Für Tests im Browser */
(window as any).SZ = { get snap() { return snap; }, an, aktion, cam, get auswahl() { return auswahl; } };
