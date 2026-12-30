# Eisenbahnsimulator

Ein 2D-Eisenbahnsimulator in Seitenansicht für den Browser. Das Projekt ist am
Anfang: Züge und eine erste Strecke sind befahrbar, mit Führerstand,
Streckenleiste, Signalen und zwei Bahnhöfen. Die Tastenbelegung steht im Menü (Esc).
Die Einstellungen aus dem Menü bleiben im Browser gespeichert (IndexedDB).

- Spiel: https://phil-upgermany.github.io/eisenbahnsimulator/
- Geräte-Testseite: https://phil-upgermany.github.io/eisenbahnsimulator/test.html

## Entwickeln

```powershell
npm install
npm run dev
npm test
npm run build
```

## Veröffentlichen

Jeder Push auf den Zweig `main` veröffentlicht die Seite automatisch über
GitHub Actions auf GitHub Pages:

```powershell
git add -A
git commit -m "Kurze Beschreibung der Änderung"
git push
```

Die Projektbeschreibung liegt in [docs/PROJEKTBESCHREIBUNG.md](docs/PROJEKTBESCHREIBUNG.md).
