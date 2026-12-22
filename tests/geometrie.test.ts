import test from 'node:test';
import assert from 'node:assert/strict';
import { Linie, dreiecke } from '../src/geometrie.js';

const flaeche = (p: Linie) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
const summe = (p: Linie) => { const d = dreiecke(p); let s = 0; for (let i = 0; i < d.length; i += 3) s += flaeche([p[d[i]], p[d[i + 1]], p[d[i + 2]]]); return s; };

test('Dächer im Titelbild: Dreiecke füllen den Umriss genau, in beiden Umlaufrichtungen', () => {
  const formen: Linie[] = [
    [[0, 0], [10, 0], [10, 6], [0, 6]],
    [[0, 0], [12, 0], [12, 4], [4, 4], [4, 10], [0, 10]],                                    // L
    [[0, 0], [12, 0], [12, 9], [8, 9], [8, 3], [4, 3], [4, 9], [0, 9]],                      // U
  ];
  for (const p of formen) for (const q of [p, [...p].reverse()]) {
    assert.equal(dreiecke(q).length, (q.length - 2) * 3);
    assert.ok(Math.abs(summe(q) - flaeche(q)) < 1e-9);
  }
});
