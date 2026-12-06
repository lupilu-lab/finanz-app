# Finanzen

Eine kleine Web-App (PWA) zum Tracken der privaten Finanzen.
Alle Daten bleiben lokal auf dem Handy (im Browser-Speicher). Es gibt keinen Server und keine Cloud.

## Aufbau

| Datei | Wofür |
|---|---|
| `index.html` | Grundgerüst der Seite mit der unteren Navigation |
| `styles.css` | Aussehen (hell/dunkel passt sich dem Handy an) |
| `js/app.js` | Startet die App und wechselt zwischen den Ansichten |
| `js/store.js` | **Alle Daten**: Laden, Speichern, Export/Import |
| `js/format.js` | Beträge (€) und Datumsangaben formatieren |
| `js/ui.js` | Kurze Meldungen unten („Gespeichert · Rückgängig“) |
| `js/stats.js` | Berechnungen für Auswertung und Budgets |
| `js/importer.js` | CSV-Kontoauszug lesen und Kategorien zuordnen (eingebaute Stichwort-Regeln) |
| `js/views/*.js` | Die Ansichten: Auswertung (mit Verlauf), Prüfen, Liste (mit „Manuell hinzufügen“), Einstellungen |
| `manifest.json`, `icons/` | Name und Icon für den Home-Bildschirm |
| `sw.js` | Service Worker: macht die App offline-fähig |

Beträge werden intern in **Cent** gespeichert (12,50 € = 1250), damit es keine Rundungsfehler gibt.

## Lokal starten (am Computer)

```
npx serve
```

Dann im Browser http://localhost:3000 öffnen.

## ⚠️ Nach jeder Änderung

In `sw.js` die `VERSION` erhöhen (z. B. `v1` → `v2`). Sonst zeigt das Handy weiter die alte Version an.
Die neue Version ist ab dem **zweiten** Öffnen der App aktiv: Beim ersten Öffnen wird sie im Hintergrund geladen.

## Auf dem iPhone installieren

1. Die GitHub-Pages-Adresse in **Safari** öffnen.
2. Teilen-Knopf → **„Zum Home-Bildschirm“**.
3. Ab dann die App nur noch über das Icon öffnen.

Wichtig:
- Safari und die installierte App haben **getrennte Speicher**.
- Regelmäßig unter ⚙ Einstellungen → **Backup exportieren** → „In Dateien sichern“.

## Kontoauszug importieren

Unter ⚙ Einstellungen → „Kontoauszug importieren (CSV)“. Die Datei wird nur auf dem Gerät gelesen.
Eindeutige Umsätze werden automatisch gebucht, der Rest landet im Tab „Prüfen“.
Schon importierte Umsätze erkennt die App wieder und überspringt sie.
Die eingebauten Händler-Stichwörter stehen oben in `js/importer.js`.
