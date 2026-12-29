# Projektbeschreibung: Entwicklung eines modularen 2D-Eisenbahnsimulators

## 1. Projektziel und Grundidee

Ich möchte gemeinsam mit einer KI einen umfangreichen, modular aufgebauten Eisenbahnsimulator entwickeln.

Das Spiel soll eine **2D-Seitenansicht** verwenden und optisch ansprechend sein, vorzugsweise in einem Pixel-Art-Stil, der an Spiele wie Stardew Valley oder Pokémon Schwarz/Weiß erinnert.

Eine Grafikqualität wie Train Sim World (TSW) ist ausdrücklich nicht erforderlich. Die Züge sollen allerdings klar als echte Lokomotiven, Triebwagen und Wagen erkennbar sein und nicht wie einfache Rechtecke aussehen.

Der Schwerpunkt liegt auf:
- Möglichst glaubwürdiger Zugphysik.
- Unterschiedlichen Zugtypen und deren individuellen Eigenschaften.
- Einem großen, zusammenhängenden Streckennetz.
- Einer modularen Erweiterbarkeit.
- Einem wirtschaftlichen Karrieremodus.
- Einer möglichst flüssigen Darstellung, auch bei langen Zügen mit vielen Wagen.

Als Entwicklungsumgebung ist **Godot** vorgesehen. Das Spiel soll zunächst für Smartphones und später möglichst auch für Windows-PCs funktionieren.

Es wird ausschließlich im Querformat gespielt. Eine Hochformatversion ist nicht mehr vorgesehen.

## 2. Technische Grundstruktur

Das Spiel soll von Anfang an modular aufgebaut werden.

Es darf kein riesiger, unübersichtlicher Programmblock entstehen, in dem sämtliche Funktionen miteinander verbunden sind.

Stattdessen sollen getrennte Systeme existieren, beispielsweise:
- Zugphysik
- Lokomotiven und Triebwagen
- Wagen und Zugverbände
- Führerstände und Steuerung
- Streckennetz und Weltkarte
- Bahnhöfe und Signale
- Landschaft und Umgebung
- Wetter und Tageszeiten
- Arcade-Modus und Wirtschaft
- Freie Fahrt
- Speicherstände
- Einstellungen und Benutzeroberfläche
- Audio und Soundeffekte

Neue Züge, Wagen, Länder, Strecken und Funktionen sollen später möglichst durch zusätzliche Datenpakete, Szenen und Skripte hinzugefügt werden können, ohne das Hauptspiel neu schreiben zu müssen.

Auch Fehlerkorrekturen sollen möglichst unabhängig von anderen Modulen erfolgen können.

Die KI soll den Entwicklungsprozess anfängerfreundlich erklären und bei der Einrichtung von Godot sowie beim Erstellen der Projektstruktur Schritt für Schritt helfen. Es soll nicht vorausgesetzt werden, dass ich bereits umfassende Programmierkenntnisse besitze.

## 3. Kamera und Zoom

Die Kamera zeigt den Zug von der Seite und folgt ihm während der Fahrt.

Es soll zwei Zoom-Modi geben:

**Dynamischer Zoom:**
- Der Zoom passt sich automatisch an die Geschwindigkeit an.
- Bei höheren Geschwindigkeiten wird weiter herausgezoomt.
- Der Zoom besitzt einen sinnvollen Maximal- und Minimalwert.
- Die Übergänge sollen weich erfolgen und nicht ruckartig sein.

**Manueller Zoom:**
- Über Plus- und Minustasten am Bildschirmrand kann der Spieler selbst zoomen.
- Auf dem PC soll zusätzlich das Mausrad verwendet werden können.

Der bisherige Gedanke, grundsätzlich nur die ersten zwei Wagen anzuzeigen, entfällt vollständig.

## 4. Steuerung und Führerstände

Das Spiel soll sowohl Touchsteuerung als auch Tastatur- und Maussteuerung unterstützen.

Im Einstellungsmenü soll zwischen Smartphone, PC und möglichst automatischer Erkennung gewählt werden können.

PC-Steuerung:
- WASD und Pfeiltasten für die Zugsteuerung.
- Maus für Menüs und Bedienelemente.
- Escape für das Menü.
- Individuell einstellbare Tastenbelegung wäre wünschenswert.

### Modulare Führerstände

Die einzelnen Zugmodelle sollen unterschiedliche Führerstände besitzen.

Ein Talent 2 hat beispielsweise eine andere Bedienlogik als ein ICE. Deshalb soll nicht ein universelles Steuerpult für alle Fahrzeuge verwendet werden.

Stattdessen wird ein Baukastensystem entwickelt, aus dem sich individuelle Steuerpulte zusammensetzen lassen.

Mögliche Elemente:
- Kombihebel
- Beschleunigungshebel
- Elektrische Bremse
- Pneumatische Bremse (Druckluftbremse)
- Dynamische Bremse (Bremswirkung durch den Antriebsmotor)
- Zusatzbremse
- Richtungswähler
- Geschwindigkeitsanzeige
- Strom- und Leistungsanzeige
- Zugkraftanzeige

Jeder Zug erhält eine Konfiguration, welche Bedienelemente vorhanden sind und wie sie funktionieren.

Die Steuerung muss sich an den realen Fahrzeugen orientieren. Mindestens zwei unterschiedliche Bremssysteme sollen berücksichtigt werden, soweit sie beim jeweiligen Originalfahrzeug vorhanden sind.

Die tatsächliche Bedienung soll sich also nicht nur optisch unterscheiden, sondern auch unterschiedliche Auswirkungen auf die Zugphysik haben.

## 5. Zugphysik und technische Eigenschaften

Die Zugphysik ist einer der wichtigsten Bestandteile des gesamten Projekts.

Jeder Zug und jeder Wagen soll individuelle Eigenschaften besitzen.

Zu berücksichtigen sind insbesondere:
- Fahrzeugmasse
- Länge
- Beladung
- Motorleistung
- Anfahrzugkraft
- Dauerzugkraft
- Höchstgeschwindigkeit
- Stromsystem
- Stromaufnahme
- Bremsleistung
- Rollwiderstand
- Steigungen und Gefälle

Für echte Zugmodelle sollen technische Daten möglichst im Internet recherchiert und nicht einfach frei erfunden werden.

Insbesondere die Stromaufnahme soll individuell betrachtet werden. Die frühere pauschale Annahme von maximal 1.000 A für alle Züge ist verworfen.

Wichtig ist die Unterscheidung zwischen Stromstärke (Ampere), elektrischer Leistung (Kilowatt) und Energieverbrauch (Kilowattstunden).

Die Simulation soll realistisch genug sein, um unterschiedliche Beschleunigung, Bremswege, Zugkräfte und Verbrauchswerte abzubilden. Eine aufwendige Simulation jedes einzelnen Rades oder Bauteils ist jedoch nicht notwendig.

### Wagenverbände

Es gibt keine feste Grenze von 50 Wagen.

Die Anzahl der Lokomotiven und Wagen soll sich an realistischen Zugbildungen orientieren.

Dabei muss berücksichtigt werden:
- Wie viele Wagen eine Lokomotive ziehen kann.
- Wie sich die Gesamtmasse auf die Beschleunigung auswirkt.
- Wie sich die Wagen auf Bremswege auswirken.
- Wie sich beladene und unbeladene Güterwagen unterscheiden.
- Wie lange ein Zug tatsächlich ist.

Die Darstellung und Physik müssen auch bei mehreren Dutzend oder mehr Wagen möglichst flüssig bleiben.

Dazu sollen die Wagen einzeln als Objekte verwaltet werden, während die Berechnung möglichst effizient erfolgt. Eine vollständige physikalische Simulation jedes einzelnen Bauteils ist nicht gewünscht.

## 6. Stromsysteme und unterschiedliche Antriebsarten

Das Streckennetz soll unterschiedliche Elektrifizierungssysteme besitzen.

Vorgesehen sind:
- Elektrifizierte Strecken mit Oberleitung.
- Nicht elektrifizierte Strecken für Diesellokomotiven.
- Strecken mit unterschiedlichen elektrischen Spannungen.
- Mehrsystemzüge, die mehrere Stromsysteme nutzen können.

An bestimmten Übergangsstellen muss ein geeigneter Zug während der Fahrt zwischen verschiedenen Stromsystemen wechseln können.

Solche Übergänge sollen eher selten sein und als besondere betriebliche Herausforderung dienen.

Dieselzüge dürfen grundsätzlich auch auf nicht elektrifizierten Strecken verkehren.

Die Stromsysteme sollen sowohl bei der Zugauswahl als auch bei der Streckenplanung eine Rolle spielen. Im Freie-Fahrt-Modus sollen diese Einschränkungen optional ignoriert werden können.

## 7. Weltkarte und Streckennetz

Das Spiel soll eine große Karte Eurasiens besitzen.

Auf ihr werden dargestellt:
- Ländergrenzen
- wichtige Bahnstrecken
- größere Bahnhöfe
- internationale Verbindungen
- später hinzugefügte Länder und Strecken

Die Karte muss vergrößerbar und verkleinerbar sein.

Neue Länder und Strecken sollen später modular ergänzt werden können, ohne die gesamte Karte neu zu erstellen.

Die frühere Umsetzung als große CSS-Grafik hat sich nicht bewährt. Deshalb soll eine Alternative innerhalb von Godot verwendet werden, beispielsweise auf Basis von Vektordaten und getrennten Streckendaten.

Wichtig: Die Karte und die tatsächlich befahrbare Spielwelt müssen dieselben Streckendaten verwenden.

### Erste Spielregion: Mitteleuropa

Zunächst soll Mitteleuropa relativ umfangreich umgesetzt werden.

Als erste Länder sind vorgesehen:
- Deutschland
- Österreich
- Schweiz
- Frankreich
- Belgien
- Niederlande
- Luxemburg
- Tschechien
- Polen

Es sollen vor allem die größten und wichtigsten Bahnstrecken umgesetzt werden. Das vollständige reale Streckennetz ist ausdrücklich nicht erforderlich.

Die Strecken sollen zusammenhängend sein und internationale Fahrten ermöglichen.

Die Karte soll später um weitere europäische und asiatische Länder erweitert werden können.

### Tatsächlich befahrbare Spielwelt

Die 2D-Seitenansicht soll eine erkennbare, abwechslungsreiche Umgebung bieten.

Vorgesehen sind:
- Kleine, mittlere und große Städte.
- Dörfer und ländliche Regionen.
- Unterschiedlich große Wohnhäuser.
- Industriegebäude.
- Wälder und einzelne Bäume.
- Felder und Wiesen.
- Flüsse und Seen.
- Berge und Täler.
- Brücken und Tunnel.
- Straßen mit Autos, Bussen und Lkw.
- Bahnhöfe und Bahnsteige.
- Güterbahnhöfe und Betriebsanlagen.

Die Landschaft muss nicht exakt maßstabsgetreu sein.

Die Bevölkerungsdichte soll sich grob an der Realität orientieren: In Großstädten stehen mehr und größere Gebäude als auf dem Land.

Die meisten Gebäude, Bäume und Landschaftselemente werden wiederverwendet und in zufälliger, sinnvoller Anordnung platziert.

Typische Wahrzeichen sollen einzelne Städte erkennbar machen, beispielsweise:
- Eiffelturm in Paris
- London Eye in London
- Kölner Dom in Köln
- Fernsehturm in Berlin

Es ist nicht notwendig, jede Stadt individuell nachzubauen.

## 8. Arcade-Modus

Der Arcade-Modus ist ein wirtschaftlicher Karrieremodus.

Der Spieler betreibt sein eigenes Eisenbahnunternehmen, beginnt mit einem Startzug und arbeitet sich wirtschaftlich nach oben.

### Start und Fuhrpark

Zu Beginn wählt der Spieler einen Startzug aus einer begrenzten Auswahl.

Dieser Zug steht anschließend im eigenen Fuhrpark.

Mit verdienten Einnahmen können weitere Fahrzeuge gekauft werden.

Jedes Fahrzeug besitzt eigene:
- Anschaffungskosten
- Betriebskosten
- Wartungskosten
- Verbrauchswerte
- Leistungsdaten
- Einsatzmöglichkeiten

Die Wirtschaft soll ausgewogen sein. Der Spieler soll langfristig wachsen können, aber nicht innerhalb kürzester Zeit zum Millionär werden.

Gleichzeitig dürfen laufende Kosten nicht so hoch sein, dass praktisch kein Fortschritt möglich ist.

### Eigener Bahnhof beziehungsweise Betriebshof

Der Spieler besitzt einen eigenen Betriebshof an einer frei wählbaren größeren Stadt.

Dieser dient als:
- Ausgangspunkt für Fahrten.
- Abstellanlage für den Fuhrpark.
- Wartungs- und Reparaturstandort.
- Erweiterbare Betriebsanlage.

Zu Beginn gibt es mindestens einen Stellplatz für den Startzug.

Der Betriebshof kann mit Geld erweitert werden, beispielsweise durch zusätzliche Abstellgleise und Werkstätten.

### Aufträge und Einnahmen

Der Arcade-Modus soll unterschiedliche Auftragsarten enthalten.

**Regional- und S-Bahn:**
- Fahrgäste zwischen Bahnhöfen transportieren.
- Einnahmen abhängig von Fahrgastzahl und zurückgelegter Strecke.
- Unterschiedliche Auslastung je nach Tageszeit.
- Hauptverkehrszeiten können mehr Fahrgäste bringen.

**Güterverkehr:**
- Güter an verschiedenen Terminals aufnehmen und abliefern.
- Einnahmen abhängig von Güterart, Strecke und gegebenenfalls Gefahrgut.
- Unterschiedliche Wagen und Zugbildungen.
- Beladene Wagen sind schwerer als leere Wagen.
- Gefahrguttransporte müssen bestimmte Sicherheitsanforderungen erfüllen.

**Reisezüge und Hochgeschwindigkeitszüge:**
- Fernverkehrs- und Hochgeschwindigkeitsaufträge.
- Längere Strecken und anspruchsvollere Fahrpläne.
- Höhere Anforderungen an Fahrzeuge und Strecken.

Die Schwierigkeit und der wirtschaftliche Ertrag sollen mit dem Spielfortschritt steigen.

### Verschleiß und Wartung

Fahrzeuge sollen im Arcade-Modus mit der Zeit verschleißen.

Mögliche Verschleißteile:
- Bremsen
- Räder und Achsen
- Antrieb
- Stromabnehmer
- Kupplungen

Der Verschleiß kann zu schlechterer Leistung, längeren Bremswegen oder höheren Kosten führen.

Nach bestimmten Betriebsleistungen muss der Zug zur Inspektion.

Wartungen und Reparaturen kosten Geld und finden vorzugsweise im eigenen Betriebshof statt.

Das System soll eine zusätzliche Managementebene bieten, aber nicht jede Fahrt durch unnötige Wartungsunterbrechungen erschweren.

### Streckensperrungen und Umleitungen

Im Arcade-Modus sollen gelegentlich betriebliche Ereignisse auftreten:
- Gesperrte Streckenabschnitte.
- Gesperrte Bahnhöfe.
- Baustellen.
- Langsamfahrstellen.
- Signalstörungen.
- Umleitungen.

Unterschiedliche Zugtypen können unterschiedliche Ausweichmöglichkeiten besitzen.

Beispielsweise kann eine Regionalbahn an einer gesperrten Strecke enden, während Fern- oder Güterzüge über andere Hauptstrecken umgeleitet werden.

## 9. Freie Fahrt

Im Freie-Fahrt-Modus kann der Spieler unabhängig von Geld, Aufträgen und Karrierefortschritt fahren.

Alle freigeschalteten Züge und Strecken stehen zur Verfügung.

Der Spieler kann mehrere Zwischenhalte auswählen und eine eigene Route zusammenstellen.

Zusätzlich soll es umfangreiche Einstellungen geben:

- Fahrgäste ein- oder ausschalten.
- Streckensperrungen ein- oder ausschalten.
- Geschwindigkeitsbegrenzungen ein- oder ausschalten.
- Stromsystembeschränkungen ignorieren.
- Zugtypbeschränkungen ignorieren.
- Wetter einstellen oder automatisch wechseln lassen.
- Tageszeit festlegen oder automatisch wechseln lassen.
- Verschleiß optional aktivieren oder deaktivieren.

Der Modus soll sowohl realistisches Fahren als auch uneingeschränktes Experimentieren ermöglichen.

## 10. Sonderbahnen und spätere Spielmodi

Das Spiel soll nicht ausschließlich auf klassische Eisenbahnen beschränkt sein.

Die technische Architektur soll spätere Sondermodi ermöglichen, beispielsweise:
- Stadtbahnen
- Kasbachtalbahn
- Molli
- Drachenfelsbahn
- Wuppertaler Schwebebahn

Diese Fahrzeuge und Strecken können sich erheblich von normalen Eisenbahnen unterscheiden.

Beispielsweise benötigt eine Zahnradbahn eine besondere Antriebs- und Steigungslogik. Eine Schwebebahn benötigt eine andere Streckenführung und Fahrzeugdarstellung.

Solche Systeme sollen später als eigenständige Erweiterungen eingebunden werden können.

Sie müssen nicht bereits in der ersten Version enthalten sein.

## 11. Wetter und Tageszeiten

Das Spiel soll einen dynamischen Tag-Nacht-Rhythmus besitzen.

Vorgesehen sind:
- Sonnenaufgang
- Tag
- Sonnenuntergang
- Nacht
- Sterne und Mond
- Beleuchtung an Zügen und Bahnhöfen

Außerdem soll es unterschiedliche Wetterbedingungen geben:
- Sonnenschein
- Bewölkung
- Regen
- Nebel
- Schnee

Wetter und Tageszeit sollen nicht nur optische Auswirkungen haben.

Sie sollen auch das Fahrverhalten beeinflussen können:
- Schlechtere Sicht bei Nebel.
- Verringerte Haftung bei Nässe oder Schnee.
- Veränderte Bremswege.
- Gegebenenfalls eingeschränkte Beschleunigung bei schwierigen Bedingungen.

Die Auswirkungen müssen sinnvoll und nachvollziehbar sein.

## 12. Signale und andere Züge

Das Streckennetz soll unterschiedliche Signale besitzen.

Vorgesehen sind:
- Grün: freie Fahrt.
- Gelb beziehungsweise Orange: Warnung vor einem folgenden Halt oder einer Einschränkung.
- Rot: Halt.

Nach dem Passieren eines Vorsignals soll die verbleibende Entfernung zum nächsten relevanten Signal angezeigt werden können.

Auf anderen Gleisen sollen weitere Züge verkehren:
- Güterzüge
- Regionalzüge
- Intercityzüge
- Hochgeschwindigkeitszüge

Diese sollen die Welt lebendiger machen.

Für leistungsschwächere Geräte soll es eine Einstellung geben, mit der zusätzliche Züge und aufwendige Animationen reduziert oder abgeschaltet werden können.

## 13. Bahnhöfe und Fahrgäste

Langfristig sollen Fahrgäste auf Bahnsteigen warten und ein- beziehungsweise aussteigen können.

Geplanter Ablauf:
1. Der Zug fährt ein.
2. Er hält am Bahnsteig.
3. Die Türen öffnen sich.
4. Fahrgäste laufen zu den Türen und steigen ein.
5. Die Türen schließen.
6. Der Zug fährt weiter.

Türen sollen separate, bewegliche Grafikelemente sein.

Die Fahrgäste können anschließend vereinfacht hinter den Fenstern dargestellt werden.

Eine vollständige Simulation des Innenraums ist nicht erforderlich.

## 14. Soundeffekte

Das Spiel soll passende Soundeffekte erhalten.

Dazu gehören beispielsweise:
- Motor- und Fahrgeräusche.
- Rollgeräusche.
- Bremsen.
- Türen.
- Signalhörner.
- Ansagen.
- Weichen und andere Bahnanlagen.

Die Sounds können aus eigenen Aufnahmen, geeigneten frei nutzbaren Audioquellen oder selbst erzeugten Klängen stammen.

Bei fremden Audiodateien muss auf die Nutzungsrechte geachtet werden.

## 15. Einstellungen und Grafik

Das Spiel soll verschiedene Leistungs- und Grafikeinstellungen besitzen.

Beispielsweise:
- Leistungsmodus
- Qualitätsmodus
- Sichtweite beziehungsweise geladene Weltabschnitte
- Anzahl zusätzlicher Züge
- Animationen
- Wettereffekte
- Minikarte
- Zoom
- Audioeinstellungen

Die Welt soll in Abschnitte unterteilt werden, sogenannte Chunks. Nur die Umgebung in der Nähe des Zuges wird detailliert geladen.

So soll auch eine große Spielwelt mit langen Strecken möglich sein.

## 16. Speicherstände

Es soll zehn Speicherplätze geben.

Jeder Speicherstand zeigt Informationen wie:
- Spielmodus
- Szenario beziehungsweise Strecke
- Spielzeit
- Spielinterne Uhrzeit
- Im Arcade-Modus zusätzlich Kontostand und Fuhrparkfortschritt

Leere Speicherplätze müssen dauerhaft als leer gespeichert werden. Frühere Prototypen hatten Probleme, bei denen gelöschte oder leere Speicherplätze nach einem Neustart wieder auftauchten.

### Export und Import

Ein Speicherstand soll exportiert werden können.

Möglichkeiten:
- Als kopierbarer Textcode in der Zwischenablage.
- Möglichst zusätzlich als Datei.

Der Code soll auf einem anderen Gerät oder in einem anderen Browser importiert werden können.

Jeder Speicherstand erhält eine Versionsnummer. Wenn möglich, sollen ältere Speicherstände bei späteren Spielversionen automatisch konvertiert werden.

## 17. Menüstruktur

Das Hauptmenü soll übersichtlich gestaltet sein.

Geplante Punkte:
1. Fortsetzen
2. Spiel laden
3. Arcade-Modus
4. Freie Fahrt
5. Spiel erweitern
6. Grafik und Einstellungen

Der Arcade-Modus besitzt verschiedene Zugkategorien:
- Regionalbahn und S-Bahn
- Güterzüge
- Reisezüge
- Hochgeschwindigkeitszüge

Die Erweiterungsfunktion soll später neue Länder, Züge, Wagen und Funktionen einbinden können.

Das bisherige Menüdesign aus dem HTML-Prototyp wurde bereits grundsätzlich positiv bewertet und soll als gestalterische Orientierung erhalten bleiben.

## 18. Geplante Entwicklungsreihenfolge

Das gesamte Projekt ist umfangreich. Deshalb soll nicht alles gleichzeitig umgesetzt werden.

Vorgeschlagene Entwicklungsphasen:

**Phase 1 – Technische Grundlage**
- Godot einrichten.
- Projektstruktur erstellen.
- Querformat und Benutzeroberfläche.
- Menüs und Speicherstände.
- Touch- und PC-Steuerung.

**Phase 2 – Zuggrundsystem**
- Zugphysik.
- Lokomotiven und Wagen.
- Wagenverbände.
- Bremsen und Stromaufnahme.
- Kamera und Zoom.

**Phase 3 – Führerstände**
- Modulares Steuerpult.
- Erste Fahrzeuge.
- Unterschiedliche Steuerungslogiken.

**Phase 4 – Strecken und Karte**
- Eurasien-Karte.
- Mitteleuropäische Länder.
- Hauptstrecken.
- Bahnhöfe, Signale und Stromsysteme.

**Phase 5 – Umgebung**
- Landschaft.
- Städte und Gebäude.
- Wälder, Flüsse, Berge.
- Brücken und Tunnel.
- Wetter und Tageszeiten.

**Phase 6 – Freie Fahrt**
- Zugauswahl.
- Streckenauswahl.
- Mehrere Zwischenhalte.
- Freie Einstellungen.

**Phase 7 – Arcade-Modus**
- Fuhrpark.
- Wirtschaft.
- Aufträge.
- Eigener Betriebshof.
- Wartung und Verschleiß.
- Streckensperrungen und Umleitungen.

**Phase 8 – Ausbau**
- Weitere Züge und Wagen.
- Größere Streckenauswahl.
- Mehr Länder.
- Zusätzliche Funktionen und Sonderbahnen.

## 19. Anforderungen an die Zusammenarbeit mit der KI

Die KI soll als technischer Entwicklungshelfer fungieren.

Wichtige Regeln:

1. Vor größeren Änderungen zunächst den bestehenden Projektaufbau berücksichtigen.
2. Möglichst modular arbeiten und keine unnötigen Komplettneuschreibungen vornehmen.
3. Code und technische Zusammenhänge anfängerfreundlich erklären.
4. Bei echten Zugmodellen technische Daten recherchieren und Quellen nennen.
5. Keine technischen Eigenschaften von realen Zügen erfinden.
6. Vor größeren Implementierungen zunächst die Architektur und die Auswirkungen besprechen.
7. Bei Grafiken auf einheitlichen Maßstab, Pixelstil und Perspektive achten.
8. Neue Funktionen so planen, dass spätere Erweiterungen möglich bleiben.
9. Die Performance auf Smartphones berücksichtigen.
10. Nicht versuchen, sämtliche langfristigen Funktionen sofort umzusetzen.

Für die Grafiken sollen unter anderem ChatGPT-Bildgenerierung und Microsoft Copilot verwendet werden. Die KI soll dafür konkrete, aufeinander abgestimmte Bildprompts erstellen.

Bei Fahrzeugen sollen einzelne Komponenten wie Türen, Wagen und andere bewegliche Teile möglichst getrennt vorliegen. Beschilderungen für Zugziele sollen zunächst leer bleiben und später im Spiel dynamisch beschriftet werden.

---

# 20. Aktueller Projektstand und nächste Aufgabe

Wir befinden uns noch in der Planungsphase.

Godot wurde bisher noch nicht gemeinsam eingerichtet und es existiert noch keine vollständige spielbare Godot-Version.

Die Anforderungen wurden zuletzt deutlich erweitert. Vor dem Beginn der eigentlichen Entwicklung sollen deshalb die technische Machbarkeit, die Architektur und der Umfang der ersten spielbaren Version besprochen werden.

**Die wichtigste Priorität ist eine solide Zugphysik mit modularen Fahrzeugen und Wagenverbänden.** Darauf sollen anschließend Streckennetz, Landschaft, Spielmodi und Wirtschaft aufbauen.

Die erste spielbare Version muss noch nicht ganz Mitteleuropa enthalten. Sie soll zunächst beweisen, dass das grundlegende System funktioniert.

Die KI soll zunächst das gesamte Vorhaben verstehen, mögliche technische Schwierigkeiten aufzeigen und mit mir einen realistischen Entwicklungsplan erarbeiten. Nicht sofort mit der Programmierung beginnen, sondern zunächst offene Fragen klären und die Architektur festlegen.
