# Sperrzone

Halte eine echte Stadt gegen die Zombies, solange sie noch Menschen hat. Browser-Spiel auf Kartendaten von OpenStreetMap.

**Spielen:** https://snowp111.github.io/sperrzone/

## Entwickeln

```bash
npm install
npm run build      # TypeScript → dist/
npm test           # Tests der Spiellogik
npm run bot -- 8   # Test-Bot spielt 8 Runden und zeigt die Schwierigkeit
python3 -m http.server 8000   # dann http://localhost:8000
```

## Aufbau

| Ordner | Inhalt |
|---|---|
| `src/balance.ts` | alle Spielwerte (Preise, Schaden, Wellengröße, Stufen) |
| `src/sim/` | Spiellogik ohne Oberfläche – läuft im Web Worker und in den Tests |
| `src/worker.ts` | Takt der Simulation, Nachrichten an die Oberfläche |
| `src/darstellung/` | Kartenbild (Kacheln), Szene und die 3D-Stadt im Titel (`titelstadt.ts`, WebGL2) |
| `src/oberflaeche/` | Menüs, Symbole, erzeugte Töne |
| `src/main.ts` | Oberfläche im Spiel, Eingabe, Laden |
| `src/kartendaten.ts` | OpenStreetMap (Overpass) und Ersatzstadt |
| `karten/`, `src/kartenpakete.ts` | feste Karten (Pasing, Oradea, New York), erzeugt mit `npm run karten` |
| `tests/`, `tools/testbot.ts` | Tests und Test-Bot |

Kartendaten (auch in `karten/`) © OpenStreetMap-Mitwirkende, [ODbL](https://www.openstreetmap.org/copyright).
