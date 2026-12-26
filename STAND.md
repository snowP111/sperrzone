# Stand Sperrzone

## Stand
- Browser-Spiel (TypeScript, Web Worker, Canvas 2D): echte Stadt gegen Zombies halten, mit Safezones, Militär und zerstörbarer Karte. Veröffentlichung über GitHub Pages bei Push auf `main`.
- Alle Spielwerte in `src/balance.ts`; Simulation in `src/sim/` ohne DOM, auch in Node-Tests.
- Feste Karten München Pasing, Oradea Piața Unirii und New York Midtown liegen als Kartenpakete in `karten/`: je 4 × 4 Kacheln à 1,2 km (−2…1), geladen wird nur, was gebraucht wird. Alles außerhalb und alle anderen Orte kommen über Overpass.
- Paket-Code: `src/kartenpakete.ts`; neu erzeugen mit `npm run karten` (dauert wegen Overpass lange, hinter einem Proxy `NODE_USE_ENV_PROXY=1`).
- Quellenangabe „© OpenStreetMap-Mitwirkende“ steht auf dem Titel und im Spiel am Rand der Karte.
- Vorspann wie bei einem Konsolenspiel (22.12.2026): Titel vor der gewählten Stadt in 3D bei Nacht (`src/darstellung/titelstadt.ts`, WebGL2 ohne Bibliothek, Daten aus den Kartenpaketen), Hauptmenü, Städtewahl, Handbuch, Ton. Bedienbar mit Pfeiltasten, Maus und Finger; ohne WebGL2 bleibt der Hintergrund dunkel.
- Im Spiel: Kopf mit Runde, Uhr und Werten; Bauleiste mit Reitern und Symbolen (Handy unten, Mac und quer rechts); Pause-Menü mit „Neu beginnen“ und „Zum Hauptmenü“; Rang S–D nach Anteil der Überlebenden (nur Anzeige); Bestwert je Stadt und Schwierigkeit im Browser.
- Schwierigkeit Normal, Schwer, Albtraum (`SCHWIERIGKEIT` in `src/balance.ts`): Faktor auf Wellengröße und Zombie-Leben, eigenes Startgeld; Wahl bei der Städtewahl, wird gemerkt; steht im Kopf und im Endbildschirm. Test-Bot: `npm run bot -- 6 schwer`.
- Schwachstellen (24.12.2026): `src/sim/schwachstellen.ts` zählt Infizierte je Feld (80 × 80 m, `SCHWACHSTELLEN_FELD`) und Runde; der Rundenbericht hat dafür einen Knopf, der die Karte einfärbt. „Ausblenden“ oder Esc führt zum Bericht zurück, „Weiter“ blendet die Ansicht aus. Bilder: `docs/bilder/schwachstellen/`.
- Bedienung am Finger (26.12.2026): Bauen, Linien, Sprengung und Luftschlag erst mit Vorschau, der zweite Tipp auf die Markierung bestätigt; Maus baut sofort. Antippbare Ziele haben mindestens 22 px Radius, das nächste gewinnt (`src/oberflaeche/treffer.ts`). Bei App-Wechsel oder Sperrbildschirm pausiert die Welle. „Neu beginnen“ und „Zum Hauptmenü“ fragen nach. Bilder: `docs/bilder/bedienung/`.
- Die ganze Welle erscheint innerhalb von 90 s (`WELLE_ERSCHEINT_BIS`); jede Wache einer Safezone hat ein eigenes Ziel; den vollen Verkaufspreis gibt es nur für beim laufenden Aufbau Gekauftes.
- Oberfläche liegt in `src/oberflaeche/` (Menü, Symbole, Ton) und `src/main.ts` (Spiel).

## Aufgaben
- [ ] Prototyp spielen und Rückmeldung sammeln (Schwierigkeit, Preise, Tempo, Bedienung am iPhone) ➕ 2026-12-06
- [ ] Schwierigkeit spielen (Werte von Schwer und Albtraum) und die neue Auswahl auf Mac und iPhone ansehen ➕ 2026-12-24
- [ ] Zwei-Tipp-Bauen und Antippen am echten iPhone probieren, auch Pause beim Sperren ➕ 2026-12-26
- [ ] Schwachstellen spielen: Ist die Ansicht nur nach der Runde genug, oder soll sie beim Aufbau stehen bleiben? ➕ 2026-12-24
- [ ] GitHub Pages einschalten: Settings → Pages → Source „GitHub Actions“ ➕ 2026-12-06
- [ ] Ladezeit und Quellenangabe am iPhone prüfen ➕ 2026-12-22
- [ ] Neue Oberfläche am iPhone prüfen: läuft der 3D-Titel flüssig, sind die Töne angenehm? ➕ 2026-12-22
- [ ] Phase 2, Rest: Vektorkacheln ➕ 2026-12-06

## Entscheidungen
- 2026-12-26: Große Wellen werden zeitlich zusammengeschoben statt gekürzt, damit die Zahl der Zombies gleich bleibt. Preise und Schadenswerte unverändert.
- 2026-12-26: Sind weniger Zombies in Reichweite als Wachen, schießen die übrigen mit auf sie; sonst wäre der Zukauf gegen einzelne Kolosse nutzlos.
- 2026-12-24: Als Infektion zählt, wer zum Zombie wird (auch beim Leck einer durchbrochenen Safezone); Tote, Geheilte und Soldaten zählen nicht. Die Zählung beginnt mit „Weiter“ neu.
- 2026-12-24: Schwierigkeit ändert nur Wellengröße, Zombie-Leben und Startgeld (Schwer 1,35 / 1,3 / 8.000 €, Albtraum 1,75 / 1,7 / 6.000 €); Normal bleibt unverändert. Normal-Bestwerte liegen unter dem Stadtnamen, so zählen alte mit.
- 2026-12-22: Startbildschirm und Menüs nach Vorbild alter PS3-Spiele, Farben und Schrift bleiben Dark Swiss. Spielwerte unverändert.
- 2026-12-22: Töne werden mit Web Audio erzeugt, keine Tondateien; Lautstärke für Effekte und Musik getrennt.
- 2026-12-06: OpenStreetMap statt Google Maps (Umrisse frei nutzbar, ODbL).
- 2026-12-06: Kein stiller Wechsel zur Ersatzstadt, wenn das Laden scheitert.
- 2026-12-06: Einwohner nach echter Bebauung; Karte höchstens 6,4 km Durchmesser.
- 2026-12-06: Häuser sind begehbar, aber langsam; Wasser nur über Brücken.
- 2026-12-22: Kartenpakete als JSON mit OSM-IDs und ganzzahligen Koordinaten (0,5 m). Grund: gleicher Ladeweg wie Overpass, keine doppelten Häuser an der Paketgrenze, GitHub Pages komprimiert selbst.
