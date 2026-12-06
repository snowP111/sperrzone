# CLAUDE.md – Sperrzone

- Sprache: Code-Bezeichner, Kommentare, Texte und Commits auf **Deutsch**.
- Alle Spielwerte gehören nach `src/balance.ts` – keine Zahlen verstreut in der Logik.
- `src/sim/` hat **kein DOM**: es läuft im Worker und in Node-Tests. Oberfläche nur über Nachrichten (`src/protokoll.ts`).
- Vor jedem Commit: `npm run build` und `npm test` müssen durchlaufen; bei Balance-Änderungen `npm run bot -- 6` laufen lassen.
- GitHub aufgeräumt halten: kurze Arbeitszweige, nach dem Zusammenführen löschen; keine weiteren Repos.
- Design: Dark Swiss (Tiefschwarz, Warmweiß, Signalrot `#e8253b`), Schrift Inter; Zombies grün.
- Projektnotizen liegen in Lucas' Obsidian-Vault unter `20 Projekte/Sperrzone/` (Plan: `Notizen/2026-12-06 Plan v4 Umzug und Ausbau.md`).
