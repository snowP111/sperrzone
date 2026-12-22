/* Titelbild: die gewählte Stadt bei Nacht in 3D, gebaut aus den Kartenpaketen (echte Häuser, Straßen, Flüsse).
   Reines WebGL2 ohne Bibliothek. In der roten Sperrzone breitet sich der Ausbruch aus (Weiß → Grün),
   Suchscheinwerfer streifen darüber. Beim Laden kippt die Kamera in die Draufsicht – dort beginnt das Spiel.
   Ohne WebGL2 bleibt der dunkle Hintergrund aus style.css stehen. */
import { KACHEL, Ort } from '../balance.js';
import { Linie, dreiecke, mulberry32 } from '../geometrie.js';
import { Teil, osmZuTeil } from '../kartendaten.js';
import { paketKachel } from '../kartenpakete.js';

const RING = 430;                 // Radius der Sperrzone im Titelbild (m)
const SICHT = 1250;               // so weit reicht die Stadt
const PUNKTE = 4200;

/* ---------- Formen ---------- */
interface Netz { ecken: Float32Array; punkte: Float32Array; feuer: number[]; }
/** Boden-Arten (Kennzahl statt Zufallswert): −1 Straße, −2 Wasser, −3 Boden, −4 Park */
function baueNetz(teile: Teil[], hochhaus: boolean): Netz {
  const v: number[] = [], r = mulberry32(77), nah = (x: number, y: number) => x * x + y * y < SICHT * SICHT;
  const e = (x: number, h: number, y: number, nx: number, nh: number, ny: number, u: number, w: number, s: number) => v.push(x, h, y, nx, nh, ny, u, w, s);
  const flach = (pts: Linie, h: number, s: number) => { for (const i of dreiecke(pts)) e(pts[i][0], h, pts[i][1], 0, 1, 0, 0, 0, s); };
  const band = (pts: Linie, b: number, h: number, s: number) => {
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; if (!nah(x0, y0) && !nah(x1, y1)) continue;
      const l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l * b / 2, ny = (x1 - x0) / l * b / 2;
      const q = [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]];
      for (const k of [0, 1, 2, 0, 2, 3]) e(q[k][0], h, q[k][1], 0, 1, 0, 0, 0, s);
    }
  };
  const S = 4000; for (const [x, y] of [[-S, -S], [S, -S], [S, S], [-S, -S], [S, S], [-S, S]]) e(x, 0, y, 0, 1, 0, 0, 0, -3);
  for (let i = 0; i < 24; i++) { const [a, b] = [i, i + 1].map(k => k / 24 * Math.PI * 2), q = [[a, -200], [b, -200], [b, 3000], [a, -200], [b, 3000], [a, 3000]]; for (const [w, h] of q) e(Math.cos(w) * 3900, h, Math.sin(w) * 3900, 0, 1, 0, 0, 0, -5); }
  const wege: { a: [number, number]; b: [number, number]; l: number }[] = [], feuer: number[] = [];
  let summe = 0;
  for (const t of teile) {
    for (const p of t.parks) if (nah(p[0][0], p[0][1])) flach(p.slice(0, -1), 0.3, -4);
    for (const ringe of t.wasserFl) for (const p of ringe.slice(0, 1)) flach(p.slice(0, -1), 0.6, -2);
    for (const w of t.wasserLin) band(w.pts, w.w, 0.6, -2);
    for (const s of [...t.strassen, ...t.bruecken]) {
      band(s.pts, s.w, 'bahn' in s ? 1.5 : 1, -1);
      for (let i = 1; i < s.pts.length; i++) {
        const a = s.pts[i - 1], b = s.pts[i], l = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (l > 6 && a[0] * a[0] + a[1] * a[1] < 800 * 800) { wege.push({ a, b, l }); summe += l; }
      }
    }
    for (const h of t.haeuser) {
      const p = h.pts; if (p.length < 3 || !nah(p[0][0], p[0][1])) continue;
      let fl = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; fl += a[0] * b[1] - b[0] * a[1]; }
      const flaeche = Math.abs(fl) / 2, z = r(); if (flaeche < 20) continue;
      const etagen = h.etagen && h.etagen > 0 ? Math.min(h.etagen, 80) : hochhaus ? (flaeche > 900 ? 8 + z * z * 34 : 4 + z * 7) : flaeche > 600 ? 3 + z * 2 : 2 + z;
      const H = 1.5 + etagen * 3.2, s = 1 + z * 90;
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = fl > 0 ? 1 : -1;
        const nx = (b[1] - a[1]) / l * d, ny = -(b[0] - a[0]) / l * d;
        e(a[0], 0, a[1], nx, 0, ny, 0, 0, s); e(b[0], 0, b[1], nx, 0, ny, l, 0, s); e(b[0], H, b[1], nx, 0, ny, l, H, s);
        e(a[0], 0, a[1], nx, 0, ny, 0, 0, s); e(b[0], H, b[1], nx, 0, ny, l, H, s); e(a[0], H, a[1], nx, 0, ny, 0, H, s);
      }
      for (const i of dreiecke(p)) e(p[i][0], H, p[i][1], 0, 1, 0, 0, 0, s);
      const m = Math.hypot(p[0][0], p[0][1]);
      if (feuer.length < 12 && m < RING * 0.95 && m > 60 && flaeche > 120 && r() < 0.02) feuer.push(p[0][0], H, p[0][1]);
    }
  }
  while (feuer.length < 12) feuer.push(0, -999, 0);
  // Menschen laufen auf den Straßen hin und her (Bewegung rechnet der Vertex-Shader)
  const pu: number[] = [];
  for (const w of wege) {
    const n = PUNKTE * w.l / summe; let k = Math.floor(n) + (r() < n % 1 ? 1 : 0);
    while (k-- > 0) pu.push(w.a[0], w.a[1], w.b[0], w.b[1], r(), (2 + r() * 3) / w.l);
  }
  return { ecken: new Float32Array(v), punkte: new Float32Array(pu), feuer };
}

/* ---------- Shader ---------- */
const KOPF = `#version 300 es
precision highp float;
uniform mat4 bild; uniform vec3 auge; uniform float zeit, seuche, senkrecht;
uniform vec3 lampe[2], ziel[2]; uniform vec3 feuer[4];
const float RING = ${RING}.;
float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 dunst(vec3 c, vec3 p){
  vec3 v = p - auge; float d = length(v), n = (1. - exp(-pow(d / 1250., 2.))) * (1. - senkrecht * .92);
  vec3 rot = vec3(.036, .0042, .0075) * exp(-max(v.y / d, 0.) * 7.);
  return mix(c, vec3(.0022, .0025, .0042) + rot, n);
}
vec3 film(vec3 c, vec2 k){ c = pow(c, vec3(.4545)); c = mix(c, c * c * (3. - 2. * c), .55); return c + (h1(k + fract(zeit)) - .5) / 70.; }`;
const STADT_V = KOPF + `
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 w; out vec3 P; out vec3 N; out vec3 W;
void main(){ P = p; N = n; W = w; gl_Position = bild * vec4(p, 1.); }`;
const STADT_F = KOPF + `
in vec3 P; in vec3 N; in vec3 W; out vec4 aus;
void main(){
  float mond = max(dot(N, normalize(vec3(-.45, .75, -.35))), 0.), r = length(P.xz);
  vec3 c;
  if (W.z < -4.5) { aus = vec4(film(dunst(vec3(0.), P), gl_FragCoord.xy), 1.); return; }   // Himmel
  if (W.z < 0.) {
    c = W.z > -1.5 ? vec3(.0135, .014, .018) : W.z > -2.5 ? vec3(.003, .010, .019) : W.z > -3.5 ? vec3(.0035, .0037, .005) : vec3(.003, .006, .0045);
  } else {
    c = vec3(.012, .0135, .020) * (.35 + 1.7 * mond) + vec3(.0035, .0038, .0055);
    if (N.y < .5) {                                            // Fenster: wenige brennen noch, in der Zone kaum eines
      vec2 q = vec2(W.x / 2.9, W.y / 3.2), z = floor(q), f = fract(q), b = fwidth(q);
      float an = step(r < seuche ? .955 : .84, h1(z + floor(W.z * 7.)));
      float form = smoothstep(.24 - b.x, .24 + b.x, f.x) * smoothstep(.76 + b.x, .76 - b.x, f.x) * smoothstep(.28 - b.y, .28 + b.y, f.y) * smoothstep(.8 + b.y, .8 - b.y, f.y);
      float fern = clamp(1. - max(b.x, b.y) * .9, 0., 1.);
      an *= .75 + .25 * sin(zeit * (1. + h1(z) * 2.) + W.z);
      c += vec3(1., .66, .30) * an * mix(.10, form, fern) * .85 * step(1.2, W.y);
      c += vec3(.006, .007, .010) * form * fern * .5;
    } else c *= .8;
  }
  for (int i = 0; i < 2; i++) {                                // Suchscheinwerfer
    vec3 L = lampe[i] - P, A = normalize(ziel[i] - lampe[i]); float d = length(L); L /= d;
    float k = smoothstep(.9925, .9975, dot(-L, A));
    c += vec3(.50, .58, .72) * k * (.03 + .42 * max(dot(N, L), 0.)) * (W.z < 0. ? .55 : 1.);
  }
  float a = r - RING;                                          // rotes Licht der Absperrung
  c += vec3(.95, .10, .16) * (exp(-abs(a) / 14.) * .38 + exp(-abs(a) / 75.) * .055) * (.6 + .4 * max(dot(N, vec3(P.x, 0., P.z) / max(r, 1.) * -sign(a)), N.y));
  c += vec3(.004, .030, .008) * smoothstep(seuche + 30., seuche - 60., r) * (.5 + .5 * exp(-abs(seuche - r) / 45.));
  for (int i = 0; i < 4; i++) { float d = distance(P, feuer[i]); c += vec3(1., .42, .12) * exp(-d / 22.) * .8 * (.75 + .25 * sin(zeit * 9. + float(i) * 5.) * sin(zeit * 5.3)); }
  c = dunst(c, P);
  c = c / (1. + c * .55);
  aus = vec4(film(c, gl_FragCoord.xy), 1.);
}`;
const PUNKT_V = KOPF + `
layout(location=0) in vec4 w; layout(location=1) in vec2 t; uniform float gr; out vec3 F; out float A;
void main(){
  float k = abs(fract(zeit * t.y * .5 + t.x) * 2. - 1.); vec2 q = mix(w.xy, w.zw, k); vec3 p = vec3(q.x, 2.2, q.y);
  gl_Position = bild * vec4(p, 1.); float d = distance(p, auge) * mix(1., .55, senkrecht), r = length(q);
  gl_PointSize = clamp(gr * 2600. / d / 1.6, 1.3 * gr, 7. * gr);
  bool krank = r + (t.x - .5) * 90. < seuche;
  F = krank ? vec3(.25, .92, .32) : vec3(.95, .92, .86);
  A = (r < RING ? 1. : .32) * exp(-pow(d / 1300., 2.)) * (krank ? 1. : .8);
}`;
const PUNKT_F = `#version 300 es
precision mediump float; in vec3 F; in float A; out vec4 aus;
void main(){ aus = vec4(F * A, A); }`;
const LICHT_V = KOPF + `
layout(location=0) in vec3 p; layout(location=1) in vec2 q; out vec3 P; out vec2 Q;
void main(){ P = p; Q = q; gl_Position = bild * vec4(p, 1.); }`;
const LICHT_F = KOPF + `
uniform float art; in vec3 P; in vec2 Q; out vec4 aus;
void main(){
  if (art < .5) {                                              // Wand der Sperrzone
    float h = Q.y, l = .5 + .5 * sin(P.y * 1.3 - zeit * 2.), d = exp(-pow(distance(P, auge) / 1500., 2.));
    float a = pow(1. - h, 2.6) * (.34 + .10 * l) + smoothstep(.03, 0., h) * .7;
    a *= .8 * (.85 + .15 * sin(zeit * .9 + Q.x * 6.)) * mix(d, 1., senkrecht);
    aus = vec4(vec3(1., .12, .19) * a, a * .4);
  } else {                                                     // Lichtkegel
    float a = (1. - Q.y) * .075 * (1. - senkrecht); aus = vec4(vec3(.7, .8, 1.) * a, 0.);
  }
}`;
const FUNKE_V = KOPF + `
layout(location=0) in vec4 s; uniform float gr; out vec3 F; out float A;
void main(){
  vec3 b = vec3(420., 190., 420.), p = s.xyz * b + vec3(sin(zeit * .4 + s.w * 40.) * 6. + zeit * 5., zeit * (4. + s.w * 7.), cos(zeit * .3 + s.w * 70.) * 6.);
  p = mod(p - auge + b * .5, b) - b * .5 + auge; gl_Position = bild * vec4(p, 1.);
  float d = distance(p, auge); gl_PointSize = clamp(gr * 240. / d, 1., 3.5 * gr);
  F = vec3(1., .38, .16); A = .75 * smoothstep(210., 60., d) * smoothstep(8., 30., d) * (.5 + .5 * sin(zeit * 6. * s.w + s.x * 50.)) * (1. - senkrecht);
}`;

/* ---------- Bild ---------- */
type V3 = [number, number, number];
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const kreuz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const eins = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mische = (a: number, b: number, t: number) => a + (b - a) * t;
const weich = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

export const titelstadt = (() => {
  const c = document.querySelector('#titelBild') as HTMLCanvasElement;
  const g = c.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let zeit = 12, sturz = 0, turm = false, stuerzt = false, nr = 0, B = 0, H = 0, dichte = 1, bereit = false, feuer: number[] = new Array(12).fill(-999), nEcken = 0, nPunkte = 0, gemalt = false;
  const fertig = new Map<string, Promise<Netz | null>>();
  if (!g) return { zeichne(_: number): void {}, zeige(_: Ort): Promise<void> { return Promise.resolve(); }, stuerze(_: boolean): void {} };

  const prog = (v: string, f: string) => {
    const p = g.createProgram()!;
    for (const [art, q] of [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]] as const) {
      const s = g.createShader(art)!; g.shaderSource(s, q); g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) console.error(g.getShaderInfoLog(s));
      g.attachShader(p, s);
    }
    g.linkProgram(p); const orte = new Map<string, WebGLUniformLocation | null>();
    return { p, u: (n: string) => { if (!orte.has(n)) orte.set(n, g.getUniformLocation(p, n)); return orte.get(n)!; } };
  };
  const stadt = prog(STADT_V, STADT_F), punkte = prog(PUNKT_V, PUNKT_F), licht = prog(LICHT_V, LICHT_F), funken = prog(FUNKE_V, PUNKT_F);
  const feld = (teile: number[]) => {      // Puffer mit verschränkten Eigenschaften
    const vao = g.createVertexArray()!, buf = g.createBuffer()!, weite = teile.reduce((a, b) => a + b, 0) * 4;
    g.bindVertexArray(vao); g.bindBuffer(g.ARRAY_BUFFER, buf);
    let ab = 0; teile.forEach((n, i) => { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, n, g.FLOAT, false, weite, ab); ab += n * 4; });
    return { vao, setze: (d: Float32Array, art: number = g.STATIC_DRAW) => { g.bindBuffer(g.ARRAY_BUFFER, buf); g.bufferData(g.ARRAY_BUFFER, d, art); } };
  };
  const fStadt = feld([3, 3, 3]), fPunkte = feld([4, 2]), fWand = feld([3, 2]), fKegel = feld([3, 2]), fFunken = feld([4]);
  const wand: number[] = []; const NW = 96;
  for (let i = 0; i < NW; i++) {
    const [a, b] = [i, i + 1].map(k => k / NW * Math.PI * 2), q = [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]];
    for (const [w, h] of q) wand.push(Math.cos(w) * RING, h * 90, Math.sin(w) * RING, w, h);
  }
  fWand.setze(new Float32Array(wand));
  { const r = mulberry32(5); fFunken.setze(new Float32Array(Array.from({ length: 260 * 4 }, () => r()))); }

  function groesse(): void {
    dichte = Math.min(1.5, devicePixelRatio || 1); B = c.clientWidth; H = c.clientHeight;
    c.width = Math.round(B * dichte); c.height = Math.round(H * dichte); gemalt = false;
  }
  addEventListener('resize', groesse);

  /** Blickmatrix; (mx, my) = wo die Stadtmitte im Bild sitzt (−1 … 1) */
  function kamera(): { m: Float32Array; auge: V3 } {
    const hoch = H > B, w = 0.9 + zeit * 0.012, s = weich(sturz), fern = (hoch ? 1420 : 980) * (turm ? 1.12 : 1);
    const auge: V3 = [Math.sin(w) * fern * (1 - s), mische((hoch ? 520 : 300) * (turm ? 1.9 : 1), hoch ? 2300 : 1750, s), mische(Math.cos(w) * fern, 1, s)];
    const vor = eins(minus([0, mische(30, 0, s), 0], auge)), dreh = w * (1 - s);
    const obenRoh: V3 = [-Math.sin(dreh) * s, 1 - s, -Math.cos(dreh) * s], re = eins(kreuz(vor, obenRoh)), ob = kreuz(re, vor);
    const f = 1 / Math.tan((hoch ? 25 : 19) * Math.PI / 180), n = 8, w2 = 6000, a = B / H, mx = mische(hoch ? 0 : 0.34, 0, s), my = mische(hoch ? 0.36 : 0.08, 0, s);
    const t = (v: V3) => -(v[0] * auge[0] + v[1] * auge[1] + v[2] * auge[2]), A = (w2 + n) / (n - w2), D = 2 * w2 * n / (n - w2);
    // Projektion × Blick, spaltenweise; mx/my verschieben die Bildmitte
    const z: V3 = [-vor[0], -vor[1], -vor[2]], out = new Float32Array(16);
    for (let k = 0; k < 4; k++) {
      const R = k < 3 ? re[k] : t(re), O = k < 3 ? ob[k] : t(ob), Z = k < 3 ? z[k] : t(z);
      out[k * 4] = f / a * R - mx * Z; out[k * 4 + 1] = f * O - my * Z; out[k * 4 + 2] = A * Z + (k === 3 ? D : 0); out[k * 4 + 3] = -Z;
    }
    return { m: out, auge };
  }

  function zeichne(dt: number): void {
    if (!B || c.clientWidth !== B || c.clientHeight !== H) groesse();
    if (!B || !H || !bereit) return;
    if (ruhig) { if (gemalt && !stuerzt) return; gemalt = true; } else zeit += dt;
    sturz = Math.max(0, Math.min(1, sturz + (stuerzt ? dt / 1.7 : -dt * 4)));
    const { m, auge } = kamera(), seuche = 40 + 330 * weich((zeit % 95) / 80);
    const lampe: number[] = [], ziel: number[] = [], kegel: number[] = [];
    for (let i = 0; i < 2; i++) {
      const t = zeit * (0.16 + i * 0.05) + i * 2.6, l: V3 = [Math.cos(t * 0.6 + i * 2) * 330, 330, Math.sin(t * 0.5 + i) * 330];
      const q: V3 = [Math.sin(t * 1.3) * 260, 0, Math.cos(t * 0.9 + i) * 260]; lampe.push(...l); ziel.push(...q);
      const a = eins(minus(q, l)), s = eins(kreuz(a, [0, 1, 0.01])), o = kreuz(s, a), lang = Math.hypot(...minus(q, l));
      const rand = (w: number): V3 => { const r = lang * 0.085; return [q[0] + (s[0] * Math.cos(w) + o[0] * Math.sin(w)) * r, q[1] + (s[1] * Math.cos(w) + o[1] * Math.sin(w)) * r, q[2] + (s[2] * Math.cos(w) + o[2] * Math.sin(w)) * r]; };
      for (let k = 0; k < 20; k++) kegel.push(...l, 0, 0, ...rand(k / 20 * 6.2832), 0, 1, ...rand((k + 1) / 20 * 6.2832), 0, 1);
    }
    fKegel.setze(new Float32Array(kegel), g!.DYNAMIC_DRAW);
    const G = g!; G.viewport(0, 0, c.width, c.height); G.clearColor(0.035, 0.03, 0.042, 1); G.clear(G.COLOR_BUFFER_BIT | G.DEPTH_BUFFER_BIT);
    const nutze = (p: ReturnType<typeof prog>) => {
      G.useProgram(p.p); G.uniformMatrix4fv(p.u('bild'), false, m); G.uniform3fv(p.u('auge'), auge); G.uniform1f(p.u('zeit'), zeit); G.uniform1f(p.u('seuche'), seuche);
      G.uniform1f(p.u('senkrecht'), weich(sturz)); G.uniform1f(p.u('gr'), dichte); G.uniform3fv(p.u('lampe'), lampe); G.uniform3fv(p.u('ziel'), ziel); G.uniform3fv(p.u('feuer'), feuer);
    };
    G.enable(G.DEPTH_TEST); G.disable(G.BLEND); G.depthMask(true);
    nutze(stadt); G.bindVertexArray(fStadt.vao); G.drawArrays(G.TRIANGLES, 0, nEcken);
    G.enable(G.BLEND); G.blendFunc(G.ONE, G.ONE_MINUS_SRC_ALPHA); G.depthMask(false);
    nutze(punkte); G.bindVertexArray(fPunkte.vao); G.drawArrays(G.POINTS, 0, nPunkte);
    nutze(licht); G.uniform1f(licht.u('art'), 0); G.bindVertexArray(fWand.vao); G.drawArrays(G.TRIANGLES, 0, NW * 6);
    G.uniform1f(licht.u('art'), 1); G.bindVertexArray(fKegel.vao); G.drawArrays(G.TRIANGLES, 0, kegel.length / 5);
    if (!ruhig) { nutze(funken); G.bindVertexArray(fFunken.vao); G.drawArrays(G.POINTS, 0, 260); }
    G.depthMask(true);
  }

  const hochhaeuser = (o: Ort) => o.name.startsWith('New York');   // OSM nennt dort selten Stockwerke
  /** Netz einer festen Stadt: die vier Kacheln um die Mitte */
  function hole(o: Ort): Promise<Netz | null> {
    let p = fertig.get(o.name);
    if (!p) {
      p = (async () => {
        const la = o.lat!, lo = o.lon!, stuecke = await Promise.all([[-1, -1], [0, -1], [-1, 0], [0, 0]].map(([i, j]) => paketKachel(la, lo, i, j, true)));
        if (stuecke.some(s => !s)) return null;
        const teile = stuecke.map((s, k) => {      // jedes Haus nur aus der Kachel, in der es beginnt
          const t = osmZuTeil(s!, la, lo), i = k % 2 - 1, j = (k >> 1) - 1;
          t.haeuser = t.haeuser.filter(h => Math.floor(h.pts[0][0] / KACHEL) === i && Math.floor(h.pts[0][1] / KACHEL) === j); return t;
        });
        return baueNetz(teile, hochhaeuser(o));
      })().catch(() => null);
      fertig.set(o.name, p);
    }
    return p;
  }
  async function zeige(o: Ort): Promise<void> {
    if (o.lat == null) return;
    const n = ++nr; c.classList.remove('da');
    const [netz] = await Promise.all([hole(o), new Promise(r => setTimeout(r, bereit ? 260 : 0))]);
    if (n !== nr || !netz) return;
    fStadt.setze(netz.ecken); nEcken = netz.ecken.length / 9; fPunkte.setze(netz.punkte); nPunkte = netz.punkte.length / 6; feuer = netz.feuer; turm = hochhaeuser(o);
    bereit = true; gemalt = false; zeichne(0); c.classList.add('da');
  }
  return { zeichne, zeige, stuerze(an: boolean): void { stuerzt = an; gemalt = false; if (!an) sturz = 0; } };
})();
