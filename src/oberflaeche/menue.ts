/* Bildschirme außerhalb des Spielfelds: Titel, Hauptmenü, Städtewahl, Optionen, Handbuch, Pause.
   Es gibt einen Stapel offener Bildschirme; Pfeiltasten/Enter/Esc und Antippen bedienen den obersten. */
import { ORTE, Ort, SCHWIERIGKEIT, SCHWIERIGKEITEN, Schwierigkeit } from '../balance.js';
import { titelstadt } from '../darstellung/titelstadt.js';
import { bestwert, gemerkteSchwierigkeit, merkeSchwierigkeit } from './bestwerte.js';
import { standSchluessel } from '../sim/spielstand.js';
import { Eintrag, listeStaende } from '../spielstaende.js';
import { symbol } from './symbole.js';
import { Klang, lautstaerke, setzeLautstaerke, setzeMusik, spiele } from './ton.js';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
type Bild = 'titel' | 'menue' | 'stadt' | 'optionen' | 'handbuch' | 'pause' | 'frage';
export interface Handler { starte(text: string, ort: Ort | null, schwierigkeit: Schwierigkeit): void; fortsetzen(stand: Eintrag): void; weiterspielen(): void; neustart(): void; beenden(): void; }
let tun: Handler;
const stapel: Bild[] = [];

/* ---------- Stapel ---------- */
const oben = () => stapel[stapel.length - 1];
function zeige(): void {
  for (const e of document.querySelectorAll<HTMLElement>('[data-bild]')) { const an = e.dataset.bild === oben(); e.classList.toggle('an', an); e.inert = !an; }
  const vorspann = stapel.includes('titel') || stapel.includes('menue');
  $('#vorspann').classList.toggle('an', vorspann); $('#vorspann').dataset.tiefe = oben() || '';
  document.body.classList.toggle('menue-offen', stapel.length > 0);
}
function fokus(): void { const m = zuletzt.get(oben()); if (m?.isConnected) { m.focus({ preventScroll: true }); return; } const e = $(`[data-bild="${oben()}"]`); (e?.querySelector<HTMLElement>('.gewaehlt') || eintraege()[0])?.focus({ preventScroll: true }); }
/** Zuletzt gewählter Eintrag je Bildschirm: „Zurück“ landet wieder genau dort. */
const zuletzt = new Map<Bild, HTMLElement>();
function oeffne(b: Bild, k: Klang = 'ok'): void {
  const a = document.activeElement as HTMLElement | null, von = oben(); if (von && a && a !== document.body) zuletzt.set(von, a);
  zuletzt.delete(b);
  stapel.push(b); zeige(); spiele(k);
  if (b === 'optionen') baueOptionen();
  if (b === 'stadt') { baueStaedte(); waehleStadt(gewaehlt, false); }
  fokus();
}
export function zurueck(): void {
  const b = oben(); if (!b || b === 'titel') return;
  if (b === 'pause') { stapel.pop(); zeige(); spiele('zurueck'); tun.weiterspielen(); return; }
  if (b === 'menue') { stapel.pop(); stapel.push('titel'); } else stapel.pop();
  zeige(); spiele('zurueck'); fokus();
}
export const menueOffen = () => stapel.length > 0;
export const imVorspann = () => stapel.includes('titel') || stapel.includes('menue');
export function zeigeTitel(b: 'titel' | 'menue' | 'stadt' = 'titel'): void {
  stapel.length = 0; if (b === 'titel') stapel.push('titel'); else stapel.push('menue'); if (b === 'stadt') stapel.push('stadt');
  titelstadt.stuerze(false); void titelstadt.zeige(ORTE[gewaehlt] ?? ORTE[0]); if (b !== 'titel') setzeMusik(true);
  baueStaedte(); zeige(); if (b === 'stadt') waehleStadt(gewaehlt, false); fokus();
  void ladeStaende();
}
export function zeigePause(): void { zuletzt.clear(); stapel.push('pause'); zeige(); spiele('ok'); fokus(); }
export function schliesseAlles(): void { zuletzt.clear(); stapel.length = 0; zeige(); }

/* ---------- Spielstände ---------- */
let staende: Eintrag[] = [];
const zeitText = (z: number) => new Date(z).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(', ', ',\u00a0');
function standText(s: Eintrag): string {
  if (s.befund !== 'ok') return s.befund === 'alt' ? 'Stand zu alt' : s.befund === 'neu' ? 'Stand aus neuerer Version' : 'Stand beschädigt';
  return `Runde ${s.runde} · ${SCHWIERIGKEIT[s.schwierigkeit as Schwierigkeit].name} · ${zeitText(s.zeit)}`;
}
/** Liest die Stände und zeigt den neuesten als ersten Menüpunkt. */
export async function ladeStaende(): Promise<void> {
  staende = await listeStaende();
  const s = staende[0], knopf = $('#fortsetzen'), neu = knopf.hidden && !!s;
  knopf.hidden = !s;
  if (s) $('#fortsetzenInfo').textContent = `${s.name} · ${standText(s)}`;
  if (neu && oben() === 'menue') { zuletzt.delete('menue'); fokus(); }
}

/* ---------- Rückfrage, bevor ein Einsatz verworfen wird ---------- */
type Frage = 'neustart' | 'beenden' | 'ersetzen';
const FRAGEN = { neustart: ['Neu beginnen?', 'Neu beginnen'], beenden: ['Zum Hauptmenü?', 'Zum Hauptmenü'], ersetzen: ['Stand ersetzen?', 'Neu beginnen'] } as const;
const VERLOREN = 'Der laufende Einsatz geht verloren.';
let gefragt: Frage = 'neustart', vorhanden: Eintrag | null = null, vorhaben: [string, Ort | null, Schwierigkeit] | null = null;
/** true = der laufende Einsatz hat einen Stand (setzt main.ts nach jedem Speichern) */
let gesichert = false;
export function setzeGesichert(ja: boolean): void { gesichert = ja; }
function frage(was: Frage): void {
  gefragt = was; [$('#frageTitel').textContent, $('#frageJa').textContent] = FRAGEN[was];
  $('#frageText').textContent = was === 'beenden' && gesichert ? 'Gespeichert ist der Beginn der letzten Vorbereitung. Alles danach geht verloren.'
    : was === 'neustart' && gesichert ? 'Der laufende Einsatz geht verloren, auch sein Spielstand.'
    : was === 'ersetzen' ? `${vorhanden!.name}: ${standText(vorhanden!)}. Ein neues Spiel ersetzt diesen Stand.` : VERLOREN;
  $('#frageFort').hidden = !(was === 'ersetzen' && vorhanden!.befund === 'ok');
  oeffne('frage');
}
/** Neues Spiel; liegt für die Stadt schon ein Stand da, wird erst gefragt. */
export async function starteNeu(text: string, ort: Ort | null, s: Schwierigkeit): Promise<void> {
  await ladeStaende();
  if (oben() === 'frage') return;
  vorhanden = staende.find(e => e.schluessel === standSchluessel(ort?.name || text)) || null;
  if (!vorhanden) { tun.starte(text, ort, s); return; }
  vorhaben = [text, ort, s]; frage('ersetzen');
}

/* ---------- Städtewahl ---------- */
const FEST = ORTE.filter(o => !o.ersatz), EIGEN = FEST.length;
let gewaehlt = 0, schwierigkeit = gemerkteSchwierigkeit();
const grad = (v: number, p: string, m: string) => Math.abs(v).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '° ' + (v >= 0 ? p : m);
function teile(name: string): [string, string] { const t = name.startsWith('New York') ? ['New York', name.slice(9)] : [name.split(' ')[0], name.split(' ').slice(1).join(' ')]; return t as [string, string]; }
function baueStaedte(): void {
  $('#staedte').innerHTML = FEST.map((o, i) => {
    const [a, b] = teile(o.name);
    return `<button class="stadt" data-stadt="${i}" role="radio"><span class="stadtname">${a}<small>${b}</small></span>
      <span class="stadtinfo"></span></button>`;
  }).join('') + `<div class="stadt eigen" data-stadt="${EIGEN}"><label class="stadtname" for="ortEingabe">Eigener Ort</label><input id="ortEingabe" placeholder="Stadt oder Stadtteil" autocomplete="off" spellcheck="false" enterkeyhint="go" maxlength="80"></div>`;
  for (const [i, e] of [...document.querySelectorAll<HTMLElement>('#staedte .stadt')].entries()) {
    e.addEventListener('click', () => { if (gewaehlt === i && i < EIGEN) return; waehleStadt(i); if (i === EIGEN) $('#ortEingabe').focus(); });
    e.addEventListener('focusin', () => { if (gewaehlt !== i) waehleStadt(i); });
  }
  $('#ortEingabe').addEventListener('input', knopfStand);
  $('#schwierigkeit').innerHTML = SCHWIERIGKEITEN.map(s => `<button data-schwierigkeit="${s}" role="radio">${SCHWIERIGKEIT[s].name}</button>`).join('');
  waehleSchwierigkeit(schwierigkeit);
}
/** Bestwert der gewählten Schwierigkeit je Stadt, ohne Bestwert die Koordinaten */
function zeigeBestwerte(): void {
  document.querySelectorAll('#staedte .stadtinfo').forEach((e, i) => {
    const o = FEST[i], r = bestwert(o.name, schwierigkeit);
    e.innerHTML = r ? `<b>Runde ${r}</b>Bestwert` : `<b>${grad(o.lat!, 'N', 'S')}</b>${grad(o.lon!, 'O', 'W')}`;
  });
}
function waehleSchwierigkeit(s: Schwierigkeit): void {
  schwierigkeit = s; merkeSchwierigkeit(s); zeigeBestwerte();
  for (const e of document.querySelectorAll<HTMLElement>('#schwierigkeit button')) { const an = e.dataset.schwierigkeit === s; e.setAttribute('aria-checked', String(an)); e.tabIndex = an ? 0 : -1; }
}
const eigenerText = () => ($<HTMLInputElement>('#ortEingabe')?.value || '').trim();
function knopfStand(): void { $<HTMLButtonElement>('#startKnopf').disabled = gewaehlt === EIGEN && !eigenerText(); }
function waehleStadt(i: number, laut = true): void {
  const neu = i !== gewaehlt; gewaehlt = i;
  document.querySelectorAll<HTMLElement>('#staedte .stadt').forEach((e, k) => { e.classList.toggle('gewaehlt', k === i); if (e.getAttribute('role')) e.setAttribute('aria-checked', String(k === i)); });
  knopfStand();
  if (neu && laut) spiele('wahl');
  if (neu && FEST[i]) void titelstadt.zeige(FEST[i]);
}
function starte(): void {
  const o = FEST[gewaehlt] ?? null, text = o ? o.name : eigenerText(); if (!text) return;
  spiele('ok'); void starteNeu(text, o, schwierigkeit);
}

/* ---------- Optionen ---------- */
function baueOptionen(): void {
  $('#regler').innerHTML = ([['effekte', 'Effekte'], ['musik', 'Musik']] as const).map(([k, n]) => {
    const v = lautstaerke(k);
    return `<div class="regler" tabindex="0" role="slider" aria-label="${n}" aria-valuemin="0" aria-valuemax="10" aria-valuenow="${v}" data-regler="${k}">
      <span>${n}</span><button tabindex="-1" data-um="-1" aria-label="${n} leiser">−</button><span class="stufen">${Array.from({ length: 10 }, (_, i) => `<i class="${i < v ? 'an' : ''}"></i>`).join('')}</span><button tabindex="-1" data-um="1" aria-label="${n} lauter">+</button></div>`;
  }).join('');
}
function regle(k: 'effekte' | 'musik', um: number): void { setzeLautstaerke(k, lautstaerke(k) + um); baueOptionen(); $(`[data-regler="${k}"]`).focus({ preventScroll: true }); }

/* ---------- Bedienung ---------- */
const eintraege = () => [...document.querySelectorAll<HTMLElement>(`[data-bild="${oben()}"] :is(.eintrag, .stadt:not(.eigen), .stadt.eigen input, [data-schwierigkeit][aria-checked="true"], .regler, .knopf, .zurueck)`)].filter(e => !(e as HTMLButtonElement).disabled && e.offsetParent !== null);
export function starteMenue(h: Handler): void {
  tun = h;
  $('#handbuchListe').innerHTML = ([['safezone', 'Safezone setzen', 'Menschen in der Nähe laufen hinein.'], ['geschuetz', 'Verteidigen', 'Stellungen schützen Tore und Straßen.'], ['sprengung', 'Karte nutzen', 'Brücken und Häuser lassen sich sprengen.'],
    ['geld', 'Wirtschaften', 'Lebende bringen Geld, Einheiten kosten Unterhalt.'], ['nest', 'Nester zerstören', 'Ab Runde 5. Nur Explosionen wirken.'], ['menschen', 'Über 100 bleiben', 'Darunter fällt die Bombe.']] as const)
    .map(([z, t, s]) => `<li>${symbol(z)}<div><b>${t}</b><span>${s}</span></div></li>`).join('');
  document.addEventListener('click', e => {
    const z = e.target as HTMLElement;
    if (oben() === 'titel') { if (z.closest('#vorspann')) { stapel.length = 0; setzeMusik(true); oeffne('menue'); } return; }
    const s = z.closest<HTMLElement>('[data-schwierigkeit]')?.dataset.schwierigkeit as Schwierigkeit | undefined;
    if (s) { if (s !== schwierigkeit) spiele('wahl'); waehleSchwierigkeit(s); return; }
    const a = z.closest<HTMLElement>('[data-tun]')?.dataset.tun; if (!a) { const r = z.closest<HTMLElement>('[data-um]'); if (r) regle(r.closest<HTMLElement>('[data-regler]')!.dataset.regler as 'effekte', +r.dataset.um!); return; }
    if (a === 'stadt' || a === 'optionen' || a === 'handbuch') oeffne(a);
    else if (a === 'zurueck' || a === 'weiterspielen') zurueck();
    else if (a === 'starten') starte();
    else if (a === 'neustart' || a === 'beenden') frage(a);
    else if (a === 'fortsetzen') { if (staende[0]) { spiele('ok'); tun.fortsetzen(staende[0]); } }
    else if (a === 'stand-weiter') { schliesseAlles(); spiele('ok'); tun.fortsetzen(vorhanden!); }
    else if (a === 'bestaetigen') {
      schliesseAlles(); spiele(gefragt === 'beenden' ? 'zurueck' : 'ok');
      if (gefragt === 'ersetzen') tun.starte(...vorhaben!); else tun[gefragt]();
    }
  });
  // Mit der Maus wandert die Auswahl mit, wie auf der Konsole
  document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const z = (e.target as HTMLElement).closest<HTMLElement>('.eintrag'); if (z && z !== document.activeElement) { z.focus({ preventScroll: true }); spiele('wahl'); } });
}
/** Tasten für das Menü; true = verbraucht */
export function menueTaste(e: KeyboardEvent): boolean {
  if (!stapel.length || e.metaKey || e.ctrlKey || e.altKey) return false;
  if (oben() === 'titel') { if (e.key === 'Tab' || e.key === 'Shift') return true; e.preventDefault(); stapel.length = 0; setzeMusik(true); oeffne('menue'); return true; }
  const a = document.activeElement as HTMLElement, tippt = a?.tagName === 'INPUT';
  if (e.key === 'Escape' || (e.key === 'Backspace' && !tippt)) { e.preventDefault(); zurueck(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); const l = eintraege(), i = l.indexOf(a), n = l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length] || l[0]; n?.focus(); spiele('wahl');
  } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && a?.dataset.regler) { e.preventDefault(); regle(a.dataset.regler as 'effekte', e.key === 'ArrowRight' ? 1 : -1); }
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && a?.dataset.schwierigkeit) {
    e.preventDefault(); const i = SCHWIERIGKEITEN.indexOf(schwierigkeit) + (e.key === 'ArrowRight' ? 1 : -1), s = SCHWIERIGKEITEN[i];
    if (s) { waehleSchwierigkeit(s); $(`[data-schwierigkeit="${s}"]`).focus(); spiele('wahl'); }
  }
  else if (e.key === 'Enter' && oben() === 'stadt' && a?.closest('.stadt')) { e.preventDefault(); starte(); }
  return true;
}
