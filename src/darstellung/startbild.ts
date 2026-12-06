/* Leitmotiv auf dem Startbildschirm: ein Ausbruch breitet sich über ein Straßenraster aus. */
const zufall = Math.random;
interface P { aufX: boolean; x: number; y: number; v: number; z: boolean; }

export const startBild = (() => {
  const c = document.querySelector('#startBild') as HTMLCanvasElement, g = c.getContext('2d')!;
  let punkte: P[] = [], w = 0, h = 0, strassenX: number[] = [], strassenY: number[] = [];
  function neu(): void {
    const dpr = Math.min(2, devicePixelRatio || 1); w = innerWidth; h = innerHeight; c.width = w * dpr; c.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    strassenX = []; strassenY = [];
    for (let x = 30; x < w; x += 60 + zufall() * 60) strassenX.push(x);
    for (let y = 30; y < h; y += 60 + zufall() * 60) strassenY.push(y);
    punkte = []; const n = Math.min(900, (w * h) / 1400);
    for (let k = 0; k < n; k++) {
      const aufX = zufall() < 0.5;
      punkte.push({ aufX, x: aufX ? strassenX[(zufall() * strassenX.length) | 0] : zufall() * w, y: aufX ? zufall() * h : strassenY[(zufall() * strassenY.length) | 0], v: (zufall() < 0.5 ? -1 : 1) * (8 + zufall() * 14), z: false });
    }
    for (let k = 0; k < 3; k++) punkte[k].z = true;
  }
  addEventListener('resize', neu); neu();
  return {
    an: true,
    zeichne(dt: number): void {
      g.fillStyle = '#09090a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#18181b'; g.lineWidth = 1; g.beginPath();
      for (const x of strassenX) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); }
      for (const y of strassenY) { g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); }
      g.stroke();
      let gruen = 0;
      for (const p of punkte) {
        if (p.aufX) { p.y += p.v * dt; if (p.y < 0 || p.y > h) p.v *= -1; } else { p.x += p.v * dt; if (p.x < 0 || p.x > w) p.v *= -1; }
        if (zufall() < dt * 0.15) {
          if (p.aufX) { const y = strassenY.find(y => Math.abs(y - p.y) < 3); if (y) { p.aufX = false; p.y = y; } }
          else { const x = strassenX.find(x => Math.abs(x - p.x) < 3); if (x) { p.aufX = true; p.x = x; } }
        }
        if (p.z) gruen++;
      }
      for (const p of punkte) if (p.z) for (const q of punkte) if (!q.z && Math.abs(q.x - p.x) < 3 && Math.abs(q.y - p.y) < 3) q.z = true;
      for (const p of punkte) { g.fillStyle = p.z ? '#3fdc4a' : '#ebe9e4'; g.fillRect(p.x - 1.5, p.y - 1.5, 3, 3); }
      if (gruen > punkte.length * 0.97) neu();
    },
  };
})();
