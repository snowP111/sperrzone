/* Spielstände im Browser (IndexedDB), je Stadt einer. Läuft in der Oberfläche und im Worker.
   Kein Aufruf wirft: Ohne Speicher (privates Fenster, voll) spielt es sich weiter, nur ohne Stand. */
import { Stand, pruefeStand, standSchluessel } from './sim/spielstand.js';

/** Unterbau; für Tests austauschbar */
export interface Ablage {
  lies(k: string): Promise<unknown>;
  alle(): Promise<[string, unknown][]>;
  schreibe(k: string, v: unknown): Promise<void>;
  loesche(k: string): Promise<void>;
}

/* Eigene Datenbank: die der Kartenkacheln bleibt unberührt */
function datenbank(): Promise<IDBDatabase> {
  return new Promise((ok, nein) => {
    const r = indexedDB.open('sperrzone-staende', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('staende');
    r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error);
  });
}
/** Ein Vorgang gilt erst, wenn die Transaktion abgeschlossen ist (ein voller Speicher meldet sich erst dann). */
async function vorgang<T>(art: IDBTransactionMode, tun: (s: IDBObjectStore) => () => T): Promise<T> {
  const db = await datenbank();
  try {
    return await new Promise<T>((ok, nein) => {
      const t = db.transaction('staende', art);
      const ergebnis = tun(t.objectStore('staende'));
      t.oncomplete = () => ok(ergebnis());
      t.onabort = t.onerror = () => nein(t.error ?? new Error('Speichern abgebrochen'));
    });
  } finally { db.close(); }
}
const browser: Ablage = {
  lies: k => vorgang('readonly', s => { const q = s.get(k); return () => q.result; }),
  alle: () => vorgang('readonly', s => { const k = s.getAllKeys(), v = s.getAll(); return () => k.result.map((key, i) => [String(key), v.result[i]]); }),
  schreibe: (k, v) => vorgang('readwrite', s => { s.put(v, k); return () => {}; }),
  loesche: k => vorgang('readwrite', s => { s.delete(k); return () => {}; }),
};
let ablage: Ablage = browser;
export function setzeAblage(a: Ablage | null): void { ablage = a ?? browser; }

/* Schreiben und Löschen nacheinander, damit ein spätes Speichern keinen gelöschten Stand zurückbringt */
let schlange: Promise<unknown> = Promise.resolve();
function nacheinander<T>(tun: () => Promise<T>): Promise<T> { const p = schlange.then(tun); schlange = p.catch(() => {}); return p; }

/** null = gespeichert, sonst der Grund in Worten. Scheitert es, bleibt der vorige Stand stehen. */
export function speichereStand(stand: Stand): Promise<string | null> {
  return nacheinander(async () => {
    try { await ablage.schreibe(standSchluessel(stand.name), stand); return null; }
    catch (e) {
      console.warn('Spielstand', e);
      return (e as Error)?.name === 'QuotaExceededError' ? 'Nicht gespeichert: Der Browser-Speicher ist voll.' : 'Nicht gespeichert: Dieser Browser lässt das Speichern nicht zu.';
    }
  });
}
export function loescheStand(name: string): Promise<void> {
  return nacheinander(async () => { try { await ablage.loesche(standSchluessel(name)); } catch (e) { console.warn('Spielstand', e); } });
}
/** Der Stand, so wie er abgelegt ist (ungeprüft); undefined = keiner da oder kein Speicher */
export async function liesStand(schluessel: string): Promise<unknown> {
  try { await schlange; return await ablage.lies(schluessel); } catch (e) { console.warn('Spielstand', e); return undefined; }
}

export interface Eintrag { schluessel: string; befund: ReturnType<typeof pruefeStand>; name: string; runde: number; schwierigkeit: string; zeit: number; }
/** Alle Stände: lesbare zuerst, darin der neueste vorn. */
export async function listeStaende(): Promise<Eintrag[]> {
  try {
    await schlange;
    return (await ablage.alle()).map(([schluessel, s]: [string, any]) => ({
      schluessel, befund: pruefeStand(s), name: typeof s?.name === 'string' && s.name ? s.name : schluessel,
      runde: Number(s?.runde) || 0, schwierigkeit: String(s?.schwierigkeit ?? ''), zeit: Number(s?.zeit) || 0,
    })).sort((a, b) => Number(b.befund === 'ok') - Number(a.befund === 'ok') || b.zeit - a.zeit);
  } catch (e) { console.warn('Spielstand', e); return []; }
}
