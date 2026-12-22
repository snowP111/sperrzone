# Stand Sperrzone

## Stand
- Browser-Spiel (TypeScript, Web Worker, Canvas 2D): echte Stadt gegen Zombies halten, mit Safezones, Militär und zerstörbarer Karte. Veröffentlichung über GitHub Pages bei Push auf `main`.
- Alle Spielwerte in `src/balance.ts`; Simulation in `src/sim/` ohne DOM, auch in Node-Tests.
- Feste Karten München Pasing, Oradea Piața Unirii und New York Midtown liegen als Kartenpakete in `karten/`: je 4 × 4 Kacheln à 1,2 km (−2…1), geladen wird nur, was gebraucht wird. Alles außerhalb und alle anderen Orte kommen über Overpass.
- Paket-Code: `src/kartenpakete.ts`; neu erzeugen mit `npm run karten` (dauert wegen Overpass lange, hinter einem Proxy `NODE_USE_ENV_PROXY=1`).
- Quellenangabe „© OpenStreetMap-Mitwirkende“ steht im Spiel unten rechts.

## Aufgaben
- [ ] Prototyp spielen und Rückmeldung sammeln (Schwierigkeit, Preise, Tempo, Bedienung am iPhone) ➕ 2026-12-06
- [ ] GitHub Pages einschalten: Settings → Pages → Source „GitHub Actions“ ➕ 2026-12-06
- [ ] Ladezeit und Quellenangabe am iPhone prüfen ➕ 2026-12-22
- [ ] Phase 2, Rest: Vektorkacheln ➕ 2026-12-06

## Entscheidungen
- 2026-12-06: OpenStreetMap statt Google Maps (Umrisse frei nutzbar, ODbL).
- 2026-12-06: Kein stiller Wechsel zur Ersatzstadt, wenn das Laden scheitert.
- 2026-12-06: Einwohner nach echter Bebauung; Karte höchstens 6,4 km Durchmesser.
- 2026-12-06: Häuser sind begehbar, aber langsam; Wasser nur über Brücken.
- 2026-12-22: Kartenpakete als JSON mit OSM-IDs und ganzzahligen Koordinaten (0,5 m). Grund: gleicher Ladeweg wie Overpass, keine doppelten Häuser an der Paketgrenze, GitHub Pages komprimiert selbst.
