/* Was liegt unter dem Finger? Jedes Ziel hat mindestens TIPP_RADIUS Pixel, bei mehreren gewinnt das nächste. */
import { EINHEIT, TIPP_RADIUS } from '../balance.js';
import { abstandSegment } from '../geometrie.js';
import type { Schnappschuss } from '../protokoll.js';

export interface Treffer { typ: 'zone' | 'einheit' | 'nest'; id: number }
type Karte = Pick<Schnappschuss, 'einheiten' | 'zonen' | 'nester'>;

/** x, y: Tipp in Weltmetern; zoom: Pixel je Meter */
export function trefferBei(s: Karte, x: number, y: number, zoom: number): Treffer | null {
  let best: Treffer | null = null, bd = Infinity;
  const abstand = (px: number, py: number) => Math.hypot(px - x, py - y) * zoom;
  const pruefe = (typ: Treffer['typ'], id: number, d: number, radius = 0) => {
    if (d <= Math.max(TIPP_RADIUS, radius * zoom) && d < bd) { bd = d; best = { typ, id }; }
  };
  for (const u of s.einheiten) {
    if (EINHEIT[u.art].bau) pruefe('einheit', u.id, abstandSegment(x, y, [u.x1!, u.y1!], [u.x2!, u.y2!]) * zoom, 2);
    else if (u.art === 'patrouille') { const p = u.soldaten || []; for (let i = 0; i < p.length; i += 2) pruefe('einheit', u.id, abstand(p[i], p[i + 1])); }
    else pruefe('einheit', u.id, abstand(u.x, u.y));
  }
  for (const z of s.zonen) pruefe('zone', z.id, abstand(z.x, z.y), z.r);
  for (const n of s.nester) pruefe('nest', n.id, abstand(n.x, n.y), n.r + 8);
  return best;
}
