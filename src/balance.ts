/* ================================================================
   Alle Spielwerte an einer Stelle. Wer die Schwierigkeit ändern will, ändert hier.
   ================================================================ */

/** Raster und Welt (Meter) */
export const CELL = 5;                 // Rasterzelle für Bewegung
export const R_START = 500;            // Start-Radius der Karte
export const R_STEP = 120;             // Wachstum pro Runde
export const R_MAX = 3200;             // halbe Weltbreite (Karte höchstens R_MAX − 60)
export const GW = Math.ceil(2 * R_MAX / CELL);
export const GN = GW * GW;
export const KACHEL = 1200;            // Datenkachel (m)
export const RK = 400;                 // Bildkachel (m)
export const S_HOCH = 1.25, S_TIEF = 0.3;   // Pixel pro Meter der Bildkacheln
export const HC = 10;                  // Zelle des räumlichen Gitters
export const BK = 50;                  // Eimer für Häuser

/** Bevölkerung */
export const MAX_PUNKTE = 50000;       // Zielgröße bei 2.600 m Radius
export const PUNKTE_DECKEL = 65000;    // harte Grenze für Punkte (Leistung)
export const WOHNFLAECHE_PRO_KOPF = 45;

/** Schwachstellen: Infektionen werden je Feld dieser Kantenlänge gezählt (m) */
export const SCHWACHSTELLEN_FELD = 80;

/** Takt und Runden */
export const DT = 1 / 30;
export const WELLEN_DAUER = 120;
export const WELLE_ERSCHEINT_BIS = 90;   // spätestens dann sind alle Zombies der Welle da (s)
export const START_GELD = 10000;
export const GELD_PRO_KOPF = 0.5;
export const ZONE_KAP = 3000;
export const ZONE_R = 34;
export const RATHAUS_BONUS = 0.25;
export const UEBERLEBENDE_ANTEIL = 0.03;

/** Tempo (m/s) */
export const TEMPO_BUERGER = 4.4;
export const TEMPO_ZOMBIE = 5.2;

/** Wellengröße je Runde n (vor Bevölkerungsfaktor) */
export function wellenGroesse(n: number): number {
  return 300 + 150 * (n - 1) + 25 * (n - 1) ** 2;
}
export function bevoelkerungsFaktor(einwohner: number): number {
  return Math.max(0.7, Math.min(3, Math.sqrt(einwohner / 15000)));
}
export const ZOMBIE_ZAEH_PRO_RUNDE = 0.06;

/** Schwierigkeit: Faktoren auf Wellengröße und Zombie-Leben, dazu das Startgeld */
export type Schwierigkeit = 'normal' | 'schwer' | 'albtraum';
export const SCHWIERIGKEIT: Record<Schwierigkeit, { name: string; menge: number; zaeh: number; startGeld: number }> = {
  normal:   { name: 'Normal',   menge: 1,    zaeh: 1,   startGeld: START_GELD },
  schwer:   { name: 'Schwer',   menge: 1.35, zaeh: 1.3, startGeld: 8000 },
  albtraum: { name: 'Albtraum', menge: 1.75, zaeh: 1.7, startGeld: 6000 },
};
export const SCHWIERIGKEITEN = Object.keys(SCHWIERIGKEIT) as Schwierigkeit[];

export interface ZombieTyp { name: string; farbe: string; hp: number; tempo: number; gr: number; }
export const ZTYP: ZombieTyp[] = [
  { name: 'Zombie',   farbe: '#3fdc4a', hp: 30,  tempo: 1,    gr: 1 },
  { name: 'Sprinter', farbe: '#c9ff3b', hp: 45,  tempo: 1.65, gr: 1 },
  { name: 'Werfer',   farbe: '#14b38a', hp: 60,  tempo: 0.9,  gr: 1.35 },
  { name: 'Koloss',   farbe: '#2a7f34', hp: 280, tempo: 0.75, gr: 2.3 },
  { name: 'Rufer',    farbe: '#a3ffcf', hp: 60,  tempo: 1,    gr: 1.35 },
];
export const MUT_GEWICHT = [0, 4, 3, 1.5, 2];

export type Art = 'safezone' | 'barrikade' | 'draht' | 'graben' | 'minen' | 'posten' | 'geschuetz' | 'sniper' | 'granatwerfer'
  | 'flammenwerfer' | 'artillerie' | 'patrouille' | 'panzer' | 'heli' | 'schiff' | 'sprengung' | 'luftschlag';

export interface EinheitDef {
  name: string; preis: number; gruppe?: string; hp?: number;
  linie?: number; bau?: 1 | 2 | 3;              // Linienbau: 1 Barrikade, 2 Draht, 3 Graben
  reichweite?: number; minimal?: number; schaden?: number; splash?: number; cd?: number;
  tempo?: number; fliegt?: boolean; wasser?: boolean; sniper?: boolean; artillerie?: boolean;
  freund?: boolean;                             // trifft auch Einwohner
  minen?: number; feld?: number; soldaten?: number;
  l3?: string;                                  // Fähigkeit auf Stufe 3
}
export const EINHEIT: Record<Art, EinheitDef> = {
  safezone:      { name: 'Safezone',       preis: 0,    gruppe: 'Schutz' },
  barrikade:     { name: 'Barrikade',      preis: 150,  hp: 600, linie: 40, bau: 1, l3: 'Beton: deutlich stabiler' },
  draht:         { name: 'Stacheldraht',   preis: 100,  hp: 300, linie: 40, bau: 2, schaden: 6, l3: 'NATO-Draht: bremst stärker, doppelter Schaden' },
  graben:        { name: 'Schützengraben', preis: 600,  hp: 800, linie: 30, bau: 3, reichweite: 60, schaden: 8, cd: 0.5, l3: 'MG-Nest: 6 statt 4 Schützen' },
  minen:         { name: 'Minenfeld',      preis: 400,  hp: 1, minen: 8, feld: 14, schaden: 150, splash: 7, freund: true, l3: 'Claymore: 14 Minen' },
  posten:        { name: 'Wachposten',     preis: 300,  gruppe: 'Stellungen', reichweite: 55, schaden: 10, cd: 0.6, hp: 150, l3: 'Suchscheinwerfer: +30 % Reichweite' },
  geschuetz:     { name: 'Geschütz',       preis: 800,  reichweite: 85,  schaden: 9,  cd: 0.15, hp: 320, l3: 'Zwillingslauf: +50 % Feuerrate' },
  sniper:        { name: 'Sniper',         preis: 1000, reichweite: 170, schaden: 80, cd: 1.6, hp: 100, sniper: true, l3: 'Durchschuss: trifft einen zweiten Zombie' },
  granatwerfer:  { name: 'Granatwerfer',   preis: 1200, reichweite: 110, minimal: 15, schaden: 35, splash: 7, cd: 1.8, hp: 250, freund: true, l3: 'Splitter: +50 % Wirkungsradius' },
  flammenwerfer: { name: 'Flammenwerfer',  preis: 900,  reichweite: 32,  schaden: 50, hp: 300, freund: true, l3: 'Napalm: +10 m und +40 % Hitze' },
  artillerie:    { name: 'Artillerie',     preis: 2500, reichweite: 320, minimal: 40, schaden: 70, splash: 16, cd: 3.2, hp: 400, artillerie: true, l3: 'Salve: drei Granaten pro Schuss' },
  patrouille:    { name: 'Patrouille',     preis: 1500, gruppe: 'Mobil', linie: 220, soldaten: 4, reichweite: 50, schaden: 9, cd: 0.7, hp: 60, tempo: 3.5, l3: 'Verstärkung: 6 Soldaten' },
  panzer:        { name: 'Panzer',         preis: 2000, reichweite: 95,  schaden: 60, splash: 8,  cd: 1.4, hp: 900, tempo: 9, l3: 'Reaktivpanzerung: halber Nahkampfschaden' },
  heli:          { name: 'Helikopter',     preis: 3000, reichweite: 70,  schaden: 11, cd: 0.12, hp: 400, tempo: 28, fliegt: true, l3: 'Raketen: Flächenschaden' },
  schiff:        { name: 'Kriegsschiff',   preis: 3500, reichweite: 260, schaden: 90, splash: 13, cd: 2.2, hp: 1500, tempo: 11, wasser: true, l3: 'Raketenwerfer: +40 % Feuerrate' },
  sprengung:     { name: 'Sprengung',      preis: 500,  gruppe: 'Einsatz' },
  luftschlag:    { name: 'Luftschlag',     preis: 1200 },
};
export const ARTEN = Object.keys(EINHEIT) as Art[];

/** Stufen 1–3 (Index = Stufe) */
export const STUFE_SCHADEN = [0, 1, 1.3, 1.6];
export const STUFE_RW = [0, 1, 1.15, 1.3];
export const STUFE_HP = [0, 1, 1.4, 1.8];
export const STUFE_PREIS = [0, 0, 0.6, 1];        // Anteil am Grundpreis
export const STUFE_UNTERHALT = [0, 1, 1.3, 1.6];
export const UNTERHALT_ANTEIL = 0.1;
export const VERKAUF_ANTEIL = 0.5;

/** Safezone-Ausbau */
export const ZONE_AUSBAU = { tore: 400, wachen: 500, platz: 600 } as const;

/** Stützpunkte */
export const SP_ABSTAND = 45;
export interface SpStufe { min: number; name: string; schaden: number; reichweite: number; reparatur: number; }
export const SP_STUFEN: SpStufe[] = [
  { min: 8, name: 'Festung',    schaden: 0.4,  reichweite: 0.2,  reparatur: 6 },
  { min: 5, name: 'Basis',      schaden: 0.25, reichweite: 0.15, reparatur: 3 },
  { min: 3, name: 'Stützpunkt', schaden: 0.15, reichweite: 0.1,  reparatur: 0 },
];

/** Zombie-Nester */
export const NEST_ALLE = 5;              // jede n-te Runde
export const NEST_HP = (runde: number) => 3000 + 400 * runde;
export const NEST_BELOHNUNG = 2000;

/** Besondere Gebäude: Dichte pro km² und Mindestabstand */
export type SpezialTyp = 'police' | 'townhall' | 'hospital' | 'fire_station' | 'fuel';
export const SPEZIAL: Record<SpezialTyp, { name: string; b: string; dichte: number; abst: number }> = {
  police:       { name: 'Polizei',     b: 'P', dichte: 0.8, abst: 300 },
  townhall:     { name: 'Rathaus',     b: 'R', dichte: 0,   abst: 0 },
  hospital:     { name: 'Krankenhaus', b: 'K', dichte: 0.3, abst: 600 },
  fire_station: { name: 'Feuerwehr',   b: 'F', dichte: 0.6, abst: 450 },
  fuel:         { name: 'Tankstelle',  b: 'T', dichte: 0.8, abst: 300 },
};

/** Bedienung: so groß ist jedes antippbare Ziel auf der Karte mindestens (Radius in Bildschirmpixeln) */
export const TIPP_RADIUS = 22;

/** Feste Orte */
export interface Ort { name: string; lat?: number; lon?: number; ersatz?: boolean; }
export const ORTE: Ort[] = [
  { name: 'München Pasing',         lat: 48.1497, lon: 11.4613 },
  { name: 'Oradea Piața Unirii',    lat: 47.0553, lon: 21.9289 },
  { name: 'New York Midtown',       lat: 40.7549, lon: -73.9840 },
  { name: 'Ersatzstadt',            ersatz: true },
];
