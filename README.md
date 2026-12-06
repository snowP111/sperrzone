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
| `src/darstellung/` | Kartenbild (Kacheln) und Szene |
| `src/main.ts` | Oberfläche, Eingabe, Laden |
| `src/kartendaten.ts` | OpenStreetMap (Overpass) und Ersatzstadt |
| `tests/`, `tools/testbot.ts` | Tests und Test-Bot |

Kartendaten © OpenStreetMap-Mitwirkende (ODbL).
