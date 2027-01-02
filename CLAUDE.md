# Eisenbahnsimulator

2D-Eisenbahnsimulator in Seitenansicht (Pixel-Art) für den Browser.
Vision: `docs/PROJEKTBESCHREIBUNG.md`. Bei Widersprüchen gilt diese Datei
(z. B. Browserspiel statt Godot).

## Regeln
- Der Nutzer ist Programmieranfänger: auf Deutsch antworten, verständlich erklären.
- Kleine Schritte. Nach jedem Schritt `npm test` und `npm run build`, committen und
  sagen, was auf welchem Gerät zu prüfen ist.
- Keine Komplettneuschreibungen, keine neuen Abhängigkeiten ohne Rückfrage.
- Größere Änderungen erst besprechen.
- `src/sim` importiert weder PixiJS noch DOM; SI-Einheiten, Einheit im Namen (`speedMps`).
- Fahrzeuge, Wagen, Führerstände, Strecken und Netze sind Datendateien mit geprüftem Schema.
  Ein neues Fahrzeug braucht keine Änderung am Kerncode.
- Fahrzeugdaten recherchieren, Quelle in der Datendatei, Schätzungen markieren.
- Keine Logos oder fremden Grafiken ohne Nutzungsrecht (Repository ist öffentlich).

## Technik
TypeScript (strict), Vite, PixiJS v8, Vitest; Zod ist freigegeben (ab Meilenstein 2).
WebGPU bevorzugt, Rückfall auf WebGL. Physik mit festem Zeitschritt, Darstellung
interpoliert. Karte und Strecke nutzen dieselben Daten. Welt in Chunks.

## Befehle
- `npm run dev` Entwicklungsserver
- `npm test` Tests
- `npm run build` Typprüfung und Build nach `dist/`
- Push auf `main` veröffentlicht: https://phil-upgermany.github.io/eisenbahnsimulator/

## Ordner
`src/sim` Physik, `src/data` Schemas und Laden, `src/render` PixiJS (Platzhaltergrafik in
`pixelArt/`, Darstellung mit Tiefe in `depth/`), `src/ui` HTML-Bedienoberfläche, `src/input` Eingabegeräte, `src/audio` Geräusche und Radio, `src/app` Verbindung,
`src/storage` gespeicherte Einstellungen, `content/` Datendateien; später `assets/`.
`public/test.html` ist die Geräte-Testseite.

## Erste Version
- Talent 2 (BR 442) und Vectron (BR 193) mit leeren/beladenen Güterwagen.
- Strecke Geislingen (Steige) – Amstetten (Württ), Verlauf vereinfacht, rund 6 km,
  bis 22,5 ‰; zwei Bahnhöfe, Vor- und Hauptsignal. Warnung, wenn der Zug die
  Steigung nicht schafft.
- Realistisches Fahren, Zwangsbremsung bei Rot, noch keine PZB/LZB.
- Zwei Bremsarten, Tacho, Zugkraft- und Leistungsanzeige, Folgekamera mit Zoom.
- Tastatur, Touch, Gamepad. Nur Einstellungen speichern.
- Ziel: 60 FPS mit 40 Wagen. Testgeräte: PC und Android-16-Handy, jeweils Vivaldi.
  Steam Deck später, wenn überhaupt.
- Nicht enthalten: Arcade, Wirtschaft, Karte, Wetter, Fahrgäste.

Danach: zehn Speicherplätze mit Export/Import, einfachere Entspannt-Modi.

## Stand
- [x] 1 Grundgerüst (Renderer-Anzeige, Querformat-Hinweis, Vollbild)
- [x] 2 Physik mit Tests, Datenschema, Fahrzeugdaten
  - [x] 2a Schema (`src/data`), Fahrzeugdateien (`content/`): Werte mit `source` oder `estimate`
  - [x] 2b Fahrphysik (`src/sim`), Zugaufbau (`src/data/toTrain.ts`). Fahrwiderstände sind
        Schätzungen, die Haftwertformel (Curtius-Kniffler) ist noch nicht nachgeprüft
  - [x] 2c Elektrische Bremse und Druckluftbremse, Strom und Energie. Fast alle Bremswerte
        sind Schätzungen
- [x] 3 Strecke und Züge sichtbar, Folgekamera, Zoom. 40-Wagen-Test bestanden
      (gemeldet 2026-12-29): PC 165 FPS (langsamstes Bild 6–12 ms), Handy stabil 60 FPS
      (17 ms), obwohl das Display 120 Hz kann. Ursache ungeklärt, Ziel 60 FPS ist erfüllt.
      Welcher Renderer am Handy lief und ob WebGL dort gleich läuft, wurde nicht gemeldet.
- [x] 4 Führerstand und Eingabe. Nutzertest (2026-12-30): PC 165 FPS, Handy 60 FPS,
      Gamepad funktioniert. Danach nach Rückmeldung überarbeitet (flaches Pult am Handy,
      Tacho, Bremsuhr, Streckenleiste, Landschaftsebenen, Talent-2-Grafik, Gamepad im Menü);
      vom Nutzer für gut befunden. R/F funktionieren bei beiden Zügen. Handy: 60 FPS im
      normalen Modus, 120 FPS im Vollbild (darf so bleiben).
  - Menü übernimmt Änderungen erst bei „Übernehmen“; ein Zugwechsel lädt neu und beendet
    dabei das Vollbild. Die neue Gamepad-Menüsteuerung ist am Gerät noch nicht bestätigt
  - Mit 40 beladenen Wagen schafft der Vectron die Steigung nicht (rechnerisch richtig,
    höchstens rund 15); die Warnung dazu kommt in Meilenstein 5
  - `src/input` übersetzt Tastatur, Maus/Touch und Gamepad in gemeinsame Befehle
    (Gamepad nie mit echtem Gerät geprüft)
  - Führerstände in `content/cabs/`, Logik in `src/sim/cab.ts`, AFB in `src/sim/afb.ts`.
    Grundlage sind nur Simulator-Anleitungen; Stufen, Hebelrichtung und das Mitbremsen mit
    Druckluft beim Talent 2 sind Annahmen
  - Zusätzlich gewünscht: Streckenleiste (Haltepunkte, Tempolimits, Neigung, abschaltbar).
    70 km/h in der Steige laut Wikipedia (en), 100 km/h davor und danach angenommen.
    Tempolimits werden nur angezeigt, nicht erzwungen
- [x] 5 Bahnhöfe und Signale. Nutzertest (2026-12-30) bestanden; danach Perspektive beim
      Zoomen, Seeufer und Kameraschwenk bei Richtung „rückwärts“ nachgebessert
  - Signale in der Streckendatei (`signals`, mit `trackNo` für spätere Gleise), Logik in
    `src/sim/signals.ts`. H/V-System, Standorte und Verhalten sind Annahmen
  - Rot überfahren löst eine Zwangsbremsung aus; Halt am Bahnsteig wird gemeldet;
    Steigungswarnung im Menü und beim Start (`src/sim/climb.ts`)
  - Zeichnungen als SVG in `content/graphics/` (16 Bildpunkte je Meter). Neue Grafiken so
    anlegen; vorhandene Fahrzeuge (noch im Code) später umziehen
- [x] 6 Einstellungen, Renderer-Umschalter, 60-FPS-Messung (am Gerät noch nicht bestätigt)
  - Format mit Version in `src/storage/settings.ts`, IndexedDB in `src/storage/db.ts`.
    Gespeichert wird erst bei „Übernehmen“; Angaben in der Adresse gehen vor. Nur die Zug- und
    Streckenwahl merkt sich das Spiel beim Start eines neuen Spiels
  - Messung im Menü (20 s, `src/app/fpsTest.ts`). Die Schwellen (mindestens 58 FPS,
    höchstens 1 % der Bilder über 20 ms) sind selbst festgelegt
- [x] Erste Version vollständig und am PC und Handy getestet (2026-12-30: PC 165 FPS, Handy 121 FPS)
- [x] **Ausbau 1: Kurven und Vordergrund** (vom Nutzer angenommen)
  - `src/render/depth/` zeichnet alle Strecken (die alte flache Darstellung ist entfernt)
  - Kurven (Wunsch des Nutzers): Gleise bleiben waagerecht, zum Bildrand hin wird in
    Linkskurven alles kleiner, in Rechtskurven größer. Nur noch eine Stärke (früher
    „schwach“); unter 90 m Sicht wird die Biegung nicht stärker (2026-12-31)
  - Weitere Gleise (`sideTracks`) haben einen freien Verlauf (`path`: Stelle und Tiefe). Trifft
    er ein anderes Gleis, ist dort eine Weiche. Für den eigenen Zug sind sie nicht befahrbar;
    Darstellung vom Nutzer bestätigt (2026-12-31)
- [x] **Ausbau 2: Demo-Strecke** „Rheinfurt – Altenbrück“ (rund 8 km, erfunden). Nutzertest am PC
      (2026-12-31): 165 FPS auch mit 40 Wagen, WebGL ebenso (0,0 % über 20 ms, höchstens 6 ms).
      Die Strecke ist jetzt Teil des Netzes und nicht mehr einzeln wählbar
  - Wagen sind starr: gezeichnet wird gerade zwischen beiden Wagenenden, Knicke nur an Kupplungen
  - Kein offenes Gleisende im Bild (Test in `tests/depth.test.ts`): vorn bis Tiefe −135 führen,
    hinten stellt `coverScenery` selbst Hügel oder Häuser davor, sonst kommt ein Prellbock
  - Fremde Züge: `npcTrains` in der Streckendatei (Fahrweg über Gleiskennungen, Auslöser),
    Logik in `src/sim/npc.ts`, Zusammenstellungen in `content/consists/`. Sie werden nur
    gezeichnet und fahren nach festem Plan, ohne auf Signale oder andere Züge zu achten
  - Signal mit `behaviour` `train` sperrt, bis der fremde Zug `clearM` passiert hat; die
    Kamera schaut solange nach vorn. Überfährt man es trotzdem, fahren die Züge ineinander
  - Landschaft je Zone in `src/render/depth/landscape.ts`, Gebäude in `pixelArt/buildings.ts`
  - `tests/driver.ts` ist ein Testfahrer; `tests/network.test.ts` lässt ihn in beiden Richtungen
    fahren: kommt an, keine Züge auf demselben Fleck
  - Stilvorbild für Züge ist ein Bild des Nutzers (DB-Farben, viele Details): Vectron und
    Güterwagen danach neu gezeichnet (`pixelArt/freight.ts`), statt Logo steht „193“ an der Lok
  - Stärke der Kurven, Kameraabstand und Durchzoom-Schwellen sind frei gewählt
- [x] **Ausbau 3: Netz** „Ring mit fünf Städten“ (33,5 km Ring aus Demo-Strecke, Geislingen und
      Teststrecke, dazu die flache Talbahn als Abkürzung). Nutzertest an PC und Handy
      (2027-01-02) sehr gut, immer die maximalen FPS. Einzelstrecken sind aus dem Menü entfernt,
      ihre Dateien bleiben, weil das Netz daraus besteht
  - `content/networks/`: Abschnitte aus Streckendateien, Nachfolger, Kartenlinien, Ringzüge.
  - `src/data/route.ts` setzt Abschnitte zu einem durchgehenden Fahrweg zusammen (kürzester Weg),
    `src/app/journey.ts` legt ihn bei neuem Ziel neu und verlängert ihn unterwegs. Kennungen
    im Fahrweg heißen `id@n`. Unter 700 m vor einer Weiche liegt sie fest
    (im Stand 150 m)
  - An Abschnittsgrenzen müssen Höhe und Lage aller Gleise zusammenpassen (Test in
    `tests/network.test.ts`); Kreuzungen mit dem Gegengleis werden selbst gefunden und gesichert
  - Ringzüge (`src/sim/ring.ts`) fahren dauerhaft in Gegenrichtung, halten Abstand und warten vor
    belegten Kreuzungen. Sie beachten die gezeichneten Signale nicht. Ausgelöste Züge
    (`npcTrains`) gibt es weiterhin zusätzlich
  - Verbindungsstrecken, Talbahn und Ringzüge sind erfunden; Geislingen hat dafür angenommene
    Nebengleise, Kurven und Landschaft bekommen
  - Karte (`src/ui/mapView.ts`, Taste M, Gamepad X) und Wegweiser (`src/ui/guide.ts`). Auf der
    Karte zweigt nichts nach hinten ab (Test), sonst sieht es aus, als müsste man wenden
- [x] **Ausbau 4: Gegenrichtung und mehr Züge** (vom Nutzer am PC getestet, 165 FPS, 2027-01-02)
  - In der Gegenrichtung fährt der Zug im Bild nach links, auf dem hinteren Gleis, gesehen vom
    selben Standpunkt. `src/data/mirror.ts` spiegelt dafür die Strecke (Lage x → −x, Tiefe ab dem
    eigenen Gleis); Physik und Signale zählen weiter aufwärts, nur `flipped` dreht das Bild um
  - Was nur dort gilt, steht in der Streckendatei unter `back` (Fahrweg, Signale, kreuzende
    Züge), im Netz unter `back` je Abschnitt. Alle Lagen zählen wie im Rest der Datei
  - Wenden geht im Stand am Bahnsteig (Knopf in der Karte). Die Lok steht danach sofort am
    anderen Ende, und die Ringzüge fahren ebenfalls anders herum: vereinfacht
  - Bahnsteigdächer vor dem eigenen Zug werden nicht gezeichnet, sie würden ihn verdecken
  - Zugauswahl: jeder Triebzug und jede Lok mit jeder Wagenart (`src/app/choice.ts`). Eine neue
    Datei in `content/wagons/` ist also ein neuer Zug. ICE 3 nach Wikipedia; Doppelstockwagen
    und der ICE-Führerstand sind Schätzungen

## Weg zur 1.0 (mit dem Nutzer vereinbart, 2027-01-02)
Nach jeder Etappe testet der Nutzer. Was noch fehlt, steht im Menü als „kommt noch“. Danach
kommen nur noch Karten, Züge, Wagen und Missionen dazu.

- [ ] **Etappe 0: Controller, Bildrate, Stromabnehmer, Ton, Radio** (gebaut, noch nicht vom Nutzer bewertet)
  - Controller-Belegung vom Nutzer vorgegeben, angelehnt an TSW (`src/input/gamepad.ts`); im Menü
    gilt eine eigene. Direkte Bremse, Horn und Radio an/aus hat Claude ergänzt
  - Stromabnehmer (`src/sim/pantograph.ts`): ohne ihn kein Antrieb und keine elektrische Bremse.
    Senken im Stand stellt den Zug ab, während der Fahrt bleiben die Hebel stehen. Gedacht auch
    für spätere Wechsel des Stromsystems; Trennstellen gibt es noch nicht
  - Geräusche entstehen im Browser aus Rauschen und Tönen (`src/audio`), ohne Aufnahmen. Alle
    Werte nach Gefühl; Claude kann nicht hören, nur Pegel messen
  - Radio: keine Sender im Spiel hinterlegt. Der Nutzer sucht sie in radio-browser.info oder gibt
    eine https-Adresse ein. SomaFM ist gesperrt, weil es das Einbinden verbietet
  - Die Bildrate begrenzt `src/app/frameLimit.ts`, nicht PixiJS (dessen `maxFPS` rundet ab)
- [ ] **Etappe 1: Hauptmenü, zehn Spielstände, Auto-Speichern, Einstellungen** (gebaut, noch nicht vom
      Nutzer bewertet)
  - Eine Fahrt ist ein eigenes Modul (`src/app/ride.ts`) und wird ohne Neuladen der Seite ersetzt;
    Vollbild, Ton und Radio bleiben. Nur ein Wechsel zwischen WebGPU und WebGL lädt neu
  - Hinter dem Hauptmenü läuft eine stumme Fahrt als Hintergrund
  - Menüs sind ein Stapel von Bildschirmen (`src/ui/dialogs.ts`), dort sitzt auch die
    Gamepad-Bedienung. Neue Bildschirme nur dort öffnen
  - Spielstand-Format mit Version in `src/storage/saves.ts`: bei Änderungen Version erhöhen und alte
    Stände umwandeln. Gespeichert wird der Fahrweg als Liste der Abschnitte mit ihren Nummern; passt
    er nicht mehr zum Netz, geht es am letzten Bahnhof weiter
  - Ein leerer Platz hat keinen Eintrag. Weitergeben geht als Textcode (`EBS1:…`) oder Datei
  - `?sofort=1` in der Adresse startet ohne Hauptmenü und ohne einen Platz zu belegen
  - Masten der eigenen Signale liegen hinter dem eigenen Zug, nur die Lampen liegen über allem
  - Art der Züge (`kind` in `content/consists/`: fern, nah, gueter) bestimmt die Farbe auf der Karte
    und ist für den Vorrang in Etappe 3 gedacht
- [ ] **Etappe 2: Zugbaukasten, neue Wagenarten, Vorsignale** (gebaut, noch nicht vom Nutzer bewertet)
  - Ein Zug ist eine Liste von Teilen (`Part`), genau wie `vehicles` in `content/consists/`. Regeln,
    Kennzahlen und Umreihen beim Wenden in `src/data/formation.ts`, Entwurf beim Zusammenstellen in
    `src/data/trainDraft.ts`, Bedienung in `src/ui/trainBuilder.ts`
  - Jede Datei in `content/consists/` erscheint als fertiger Zug, jede in `content/wagons/` im Baukasten
  - Höchstens 740 m (Güterzug) und 400 m (Reisezug), zwei Loks vorn und zwei hinten (Zahl der Loks
    frei gewählt). Bahnsteig- und Steigungswarnung sperren nichts
  - Mehrere Loks werden addiert (`buildTrainFrom`); die Kraft an den Kupplungen wird nicht geprüft
  - Wenden: Steht hinten eine Lok, wird der Zug umgereiht; sonst springt die vordere Lok noch ans
    andere Ende (sichtbares Umsetzen kommt in Etappe 4)
  - Spielstände Version 2; Version 1 wird beim Lesen umgewandelt
  - Sitzplätze und Ladung sind nur Zahlen, Ein- und Ausladen kommt in Etappe 6
  - Vorsignale (Wunsch des Nutzers): jedes Hauptsignal hat eines, höchstens 1000 m davor und weit
    genug zum Anhalten (Test). Zwei können hintereinander vor dem ersten Hauptsignal stehen
- [ ] Etappe 3: Fahrdienstleiter, Überholgleise, Vorrang (ICE, dann Regional- und S-Bahn, dann
      Güterzüge, eilige Güterzüge vor), Arcade-Vorfahrt, ferne Züge als Punkte aus Fahrplan und Uhrzeit
- [ ] Etappe 4: Wenden mit Umsetzen der Lok und Wartezeit, gleiche Triebzüge kuppeln.
      Einzelne Wagen rangieren erst nach der 1.0
- [ ] Etappe 5: berechnete Übergänge zwischen Landschaften, Tunnel (aufgeschnitten), Viadukt, Wetter
      (Schnee ist Wetter, kein Gebiet), Nacht mit Licht
- [ ] Etappe 6: Routen mit Halten, Fahrgäste, Fracht, Linienbetrieb
- [ ] Etappe 7: Karriere mit Strafen für zu schnelles Fahren, Führerscheine je Baureihe und Strecke
- [ ] Etappe 8: Fahrschule

Festlegungen dazu:
- **Arcade** heißt jetzt der freie Modus, **Karriere** der wirtschaftliche (in
  `docs/PROJEKTBESCHREIBUNG.md` noch „Freie Fahrt“ und „Arcade“)
- Eurasien kommt nach der 1.0, vorher nur als Platzhalter. Wunsch des Nutzers: Maßstab 1:1.
  Nachgemessen: Die Lagen sind auch bei 13.000 km genau genug. Nötig ist, dass nur die Umgebung des
  Zuges aufgebaut wird (rund 200 Dinge je km), nicht wie jetzt der ganze Abschnitt

### Regeln für den Vordergrund (vom Nutzer, bei Richtung V die rechte Zugseite)
- Nichts dauerhaft halb durchsichtig. Ein Zug davor darf den eigenen kurz verdecken; den
  eigenen sieht man durch dessen Fenster
- Lärmschutzwände nie vorn
- Bäume und hohe Häuser vereinzelt auch vorn, nie vor einem Signal (Test in `tests/depth.test.ts`)
- Durch Heranzoomen kommt die Kamera an allem vorbei, was davor steht
- Nach der ersten Version besprechen: NPCs, Weichen, Kurven (als einfache Bögen), andere
  Züge mit Vorrang, abgestellte Wagen

## Arbeitsweise mit diesem Nutzer
- Vor jedem Commit auf Zugangsdaten und private Daten prüfen (Repository ist öffentlich).
  Git ist im Repository mit der GitHub-noreply-Adresse eingerichtet; so lassen.
- Vor Installationen fragen. Kein Force-Push, nichts löschen ohne Rückfrage.
- Nach einem Push den Workflow-Lauf prüfen (`gh run watch`).

## Hinweise zur Umgebung (Windows-PC)
- Findet die Shell `git`, `node` oder `gh` nicht, die Ordner unter `%ProgramFiles%`
  (`Git\cmd`, `nodejs`, `GitHub CLI`) vorn an `Path` setzen.
- Lokale Vorschau: `.claude/launch.json`, Eintrag `vorschau` (nach `npm run build`).
  Im eingebauten Browser im Hintergrund ist die Seite stark gedrosselt: FPS dort
  nicht bewerten.

## Offene Unsicherheiten
- Schätzungen in den Datendateien sind als `estimate` markiert (Fahrwiderstand, Bremsen).
- Haftwertformel in `src/sim/forces.ts` und Durchschlagsgeschwindigkeit 250 m/s sind
  nicht an einer Quelle geprüft.
