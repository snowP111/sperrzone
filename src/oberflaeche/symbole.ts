/* Symbole auf einem 24er-Raster, als Pfade – für Knöpfe (SVG) und für die Karte (Path2D) dieselben. */
import type { Art, SpezialTyp } from '../balance.js';

export type Zeichen = Art | SpezialTyp | 'menschen' | 'zombie' | 'geld' | 'menue' | 'pause' | 'weiter' | 'mitte' | 'zu' | 'nest';
export const PFAD: Record<Zeichen, string> = {
  safezone: 'M12 2 20.5 5.2V11c0 5.2-3.4 9-8.5 11-5.1-2-8.5-5.8-8.5-11V5.2ZM12 4.6 6 6.9V11c0 3.7 2.2 6.5 6 8.3 3.8-1.8 6-4.6 6-8.3V6.9ZM12 7.5l3.8 3.3h-1.2V15H9.4v-4.200H8.2Z',
  barrikade: 'M2 7h20v5H2ZM5.500 7 3 12h3.500L9 7Zm7 0L10 12h3.500L16 7Zm7 0L17 12h3.500L22 9V7ZM4.500 13.500h2.200V20H4.500Zm12.800 0h2.200V20h-2.200Z',
  draht: 'M1 11.200h22v1.600H1ZM5 7.200l1.200-1L12.500 17l-1.200 1Zm6.300-1 1.200 1L6.200 18 5 17Zm.7 0 1.200-1L19 17l-1.200 1Zm5.800-1L19 6.200 13.200 17 12 16Z',
  graben: 'M1.500 9H6l2 7h8l2-7h4.500v2.200h-2.900l-2 7H6.400l-2-7H1.500ZM12 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm-2.500 4.800h5V14h-5Z',
  minen: 'M12 7a5.500 5.500 0 1 1 0 11 5.500 5.500 0 0 1 0-11Zm0 3.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM11 3h2v3.200h-2Zm0 15.800h2V22h-2ZM2.500 11.500h3.200v2H2.500Zm15.800 0h3.200v2h-3.200ZM5 5.200 6.400 3.800l2.300 2.300-1.400 1.400ZM15.300 6.100l2.300-2.300L19 5.200l-2.300 2.300Z',
  posten: 'M4 3h16v2.200h-1.800V11H5.800V5.200H4ZM8 5.200v3.600h8V5.200ZM7.200 12h2l-1.400 9H5.600Zm7.600 0h2l1.600 9h-2.200ZM8.700 14.500h6.600v1.700H8.700Z',
  geschuetz: 'M4 15h12v2.500H4Zm2 3.500h8V21H6ZM6.500 9H14v5H6.500ZM14 9.500h8V11h-8Zm0 2.500h8v1.500h-8Z',
  sniper: 'M11 1h2v4.100a7 7 0 0 1 5.900 5.900H23v2h-4.100a7 7 0 0 1-5.900 5.900V23h-2v-4.100A7 7 0 0 1 5.100 13H1v-2h4.100A7 7 0 0 1 11 5.100ZM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 3.800a1.200 1.200 0 1 1 0 2.400 1.200 1.200 0 0 1 0-2.400Z',
  granatwerfer: 'M14.800 3.500 19 6.200 11.500 17.500 7.300 14.800ZM5 18h14v3H5ZM12.800 15.500l1.900-2.900 3.300 5h-3.400ZM5.500 4a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400Z',
  flammenwerfer: 'M12.500 1.500c.6 3.600 6 6 6 12.200A6.500 6.500 0 0 1 12 20.500a6.500 6.500 0 0 1-6.500-6.800c0-3 1.500-4.700 2.700-6.700.5 1.600 1.200 2.500 2.300 3 .3-3.200.6-5.700 2-8.500Zm-.3 9.500c-.6 2-2.600 2.700-2.600 4.900a2.500 2.500 0 0 0 5 0c0-1.900-1.600-2.700-2.400-4.900ZM5 21.500h14V23H5Z',
  artillerie: 'M20.500 3.200 22 5.300 12.300 12.600 10.700 10.400ZM7.500 11l3-1 2.300 3.200-1.600 2.300H7.500ZM8 14.500a3.800 3.800 0 1 1 0 7.600 3.800 3.800 0 0 1 0-7.600Zm0 2.300a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3ZM12.500 18.500h9v2h-9Z',
  patrouille: 'M7 4a2.100 2.100 0 1 1 0 4.200A2.100 2.100 0 0 1 7 4ZM4.200 9.200h5.600V15H8.700v5.500H5.300V15H4.200ZM17 4a2.100 2.100 0 1 1 0 4.200A2.100 2.100 0 0 1 17 4Zm-2.800 5.200h5.600V15h-1.100v5.500h-3.400V15h-1.100ZM11.200 10h1.600v1.600h-1.600Zm0 3.500h1.600v1.600h-1.600Z',
  panzer: 'M8 6h7l1.500 2H23v1.800h-6.500L16 11H7ZM3.500 12h16l2 2.500-2.700 4.500H5L2 14.500ZM6.500 14.300a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600Zm5 0a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600Zm5 0a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600Z',
  heli: 'M3 4h18v1.600h-8.200V7.500H15c3.300 0 5.500 2.500 5.500 5.500 0 1.700-1 2.700-2.700 2.700H11L8.500 11H4L2.500 8H4l1.500 1.300h5.700V5.600H3ZM15 9.500v3h3.400c-.2-1.800-1.500-3-3.400-3ZM10 18.500h11V20H10Zm2.200-2.800h1.600v3h-1.600Zm4.500 0h1.600v3h-1.600Z',
  schiff: 'M11 3h2v3h3v3.500h3.500V13H22l-3 6.500H5L2 13h3.500V9.500H9V6h2ZM8 11.300V13h2v-1.700Zm3.200 0V13h2v-1.700Zm3.200 0V13h2v-1.700ZM2 20.800h20v1.600H2Z',
  sprengung: 'M5 9h3v11H5Zm4 0h3v11H9Zm4 0h3v11h-3ZM4.500 12.500h12v3h-12ZM14.500 8c0-2.500 1-3.700 3.200-3.700V6c-1.200 0-1.600.6-1.600 2ZM19 1.500l.8 2.200 2.200.8-2.200.8L19 7.500l-.8-2.200-2.200-.8 2.200-.8Z',
  luftschlag: 'M11 1.500h2l.9 6.200L22 12.500v2l-8-2-.6 5.200 2.600 2v1.600L12 20.200l-4 1.100v-1.600l2.600-2L10 12.500l-8 2v-2l8.100-4.800Z',
  police: 'M12 2 14 4.500l3.200-.6L18 7l3 1.400-1.500 3 1.500 3L18 15.800l-.8 3.200-3.200-.6L12 21l-2-2.600-3.200.6L6 15.800 3 14.400l1.500-3L3 8.400 6 7l.8-3.100L10 4.500Zm0 5-1.300 2.900-3.100.3 2.300 2.100-.7 3.100 2.800-1.600 2.800 1.600-.7-3.100 2.300-2.100-3.100-.3Z',
  townhall: 'M12 2.500 21.500 7.500V9.500h-19V7.500ZM4.500 11H7v6.500H4.500Zm4.200 0h2.500v6.500H8.700Zm4.100 0h2.500v6.500h-2.500Zm4.200 0h2.500v6.500H17ZM2.500 19h19v2.500h-19Z',
  hospital: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',
  fire_station: 'M12.500 2c.6 3.600 6 6 6 12.200A6.500 6.500 0 0 1 12 21a6.500 6.500 0 0 1-6.500-6.800c0-3 1.500-4.700 2.700-6.700.5 1.600 1.200 2.500 2.300 3 .3-3.200.6-5.700 2-8.500Z',
  fuel: 'M4 3h9.500v8H15c1.100 0 2 .9 2 2v4.200c0 .7 1.500.7 1.500 0V10L16 7.500l1.300-1.300 3.200 3.200v7.800c0 3-5 3-5 0V13h-2v8H4Zm2 2v4.500h5.500V5Z',
  menschen: 'M8.500 4.500a3.200 3.200 0 1 1 0 6.400 3.200 3.200 0 0 1 0-6.400ZM2 19.500c0-4 2.500-6.800 6.500-6.800s6.500 2.800 6.500 6.800ZM16.500 6a2.600 2.600 0 1 1 0 5.200 2.600 2.600 0 0 1 0-5.200Zm.2 6.700c3.200.1 5.300 2.300 5.300 5.800h-5.200c-.2-2.200-1-4.100-2.300-5.300.6-.3 1.400-.5 2.200-.5Z',
  zombie: 'M12 2.500c5 0 8.500 3.300 8.500 8 0 2.900-1.200 4.900-3.200 6.200V21h-2.500v-2h-1.500v2h-2.600v-2H9.200v2H6.700v-4.300c-2-1.300-3.200-3.300-3.200-6.200 0-4.700 3.500-8 8.500-8ZM8.300 9a2.200 2.200 0 1 0 0 4.400A2.200 2.200 0 0 0 8.300 9Zm7.400 0a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400ZM12 13.500 10.800 16h2.400Z',
  geld: 'M2 5.500h20v13H2Zm10 3a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7ZM4.200 7.700v2.200a2.200 2.200 0 0 0 2.200-2.200Zm15.600 0h-2.200a2.200 2.200 0 0 0 2.200 2.200ZM4.200 16.300h2.200a2.200 2.200 0 0 0-2.200-2.200Zm15.600 0v-2.200a2.200 2.200 0 0 0-2.200 2.200Z',
  menue: 'M4 6h16v2H4Zm0 5h16v2H4Zm0 5h16v2H4Z',
  pause: 'M6.500 5h4v14h-4Zm7 0h4v14h-4Z',
  weiter: 'M7 4.500 19.500 12 7 19.500Z',
  mitte: 'M3 3h6v2H5v4H3Zm12 0h6v6h-2V5h-4ZM3 15h2v4h4v2H3Zm16 0h2v6h-6v-2h4ZM12 9.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5Z',
  zu: 'M5.700 4.300 12 10.600l6.300-6.300 1.400 1.400L13.400 12l6.300 6.300-1.400 1.400L12 13.400l-6.300 6.300-1.400-1.400L10.600 12 4.300 5.700Z',
  nest: 'M12 2l8.700 5v10L12 22l-8.700-5V7Zm0 5a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z',
};
export const symbol = (z: Zeichen): string => `<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${PFAD[z]}"/></svg>`;

const fertig = new Map<Zeichen, Path2D>();
/** Zeichnet ein Symbol mittig bei (x, y) in der aktuellen Füllfarbe. */
export function maleSymbol(c: CanvasRenderingContext2D, z: Zeichen, x: number, y: number, gr: number): void {
  let p = fertig.get(z); if (!p) { p = new Path2D(PFAD[z]); fertig.set(z, p); }
  c.save(); c.translate(x - gr / 2, y - gr / 2); c.scale(gr / 24, gr / 24); c.fill(p, 'evenodd'); c.restore();
}

/** Ein Satz je Einheit: was sie tut. Zahlen stehen in balance.ts. */
export const KURZ: Record<Art, string> = {
  safezone: 'Nimmt Menschen auf. Eine neue pro Runde',
  barrikade: 'Hält Zombies auf, Menschen kommen durch',
  draht: 'Bremst und verletzt Zombies, bremst auch Menschen',
  graben: 'Vier Schützen in Deckung',
  minen: 'Explodiert bei Kontakt, trifft auch Menschen',
  posten: 'Günstig, schützt die nähere Umgebung',
  geschuetz: 'Schnelles Feuer auf mittlere Entfernung',
  sniper: 'Sehr weit, ein Ziel nach dem anderen',
  granatwerfer: 'Trifft Gruppen, auch Menschen',
  flammenwerfer: 'Stark aus der Nähe, setzt Häuser in Brand',
  artillerie: 'Größte Reichweite, langsam',
  patrouille: 'Soldaten laufen eine Route ab',
  panzer: 'Fährt, wohin du tippst',
  heli: 'Fliegt über alles hinweg',
  schiff: 'Schwere Geschütze, nur auf Wasser',
  sprengung: 'Reißt ein Haus oder eine Brücke ein',
  luftschlag: 'Einmaliger Angriff auf eine Fläche',
};
