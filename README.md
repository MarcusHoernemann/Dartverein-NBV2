# Dartdesk

Installierbare Vereins-PWA für Strafkasse, Spielbericht und Einsatzstatistik.

## Umfang

- Strafkasse und Spielbericht einzeln oder gemeinsam öffnen. Eingaben bleiben beim Ansichtswechsel erhalten.
- Die bestehende Strafkassenlogik übernehmen: Centbeträge, Teilnahme, Durchschnittsbeitrag für Nichtspieler, Teilzahlungen, Gruppenstorno, Aufschlüsselung nach Strafart und Spieltagsarchiv.
- Den vollständigen Liga-Spielbericht aus der bestehenden App übernehmen. Spieltag und Spieler über stabile IDs verknüpfen.
- Ligaeinsätze nach Spieler und Zeitraum auswerten. Ligaspieltage, Aufstellungen, Reserven und tatsächlich gespielte Einzelpartien getrennt zählen. Eine eingesetzte Reserve bleibt in beiden zutreffenden Kategorien sichtbar.
- Strafkasse und Spielbericht einzeln oder gemeinsam als PDF exportieren. Die Einsatzstatistik erhält eine eigene Ansicht und einen eigenen PDF-Export.
- Die App offline installierbar machen. Manifest, App-Icons, Service Worker mit Update-Schaltfläche und geprüfte JSON-Sicherung für alle Module vorsehen.
- Persönliche Vereinsdaten bleiben im Browser. Der öffentliche App-Code enthält keine Spielerdaten.

## Referenzen

- [NBV2-Strafkasse](https://github.com/MarcusHoernemann/nbv2-strafgelder)
- [Spielberichtsbogen](https://github.com/MarcusHoernemann/spielberichtbogen)

## Verwendung

- **Spieltag** verbindet Strafkasse und Spielbericht. Über die Spieltagsauswahl lassen sich frühere Spieltage öffnen oder mit **+ Neuer Spieltag** neue anlegen. Das Stiftsymbol öffnet den ausgewählten Spieltag zur Bearbeitung. Im selben Dialog lassen sich Name und Datum mit **Als neuen Spieltag starten** für einen neuen Spieltag verwenden. Ein neuer Spieltag startet Strafkasse und Spielbericht ohne bisherige Buchungen oder Ergebnisse. Der gemeinsame Kader bleibt verfügbar. Frühere Spieltage bleiben auswählbar und können auch später als PDF exportiert werden. Der Kader wird lokal einmal angelegt. Heim und Gast haben je vier Start- und fünf Reserveplätze. Die Aufstellung der eigenen Mannschaft verwendet die Spieler aus diesem Kader. Nach jedem der ersten drei Blöcke können pro Mannschaft bis zu vier Spieler eingewechselt werden.
- **Konfig** verwaltet Liga-Gruppe und Disziplin. Der Spielbericht zeigt beide als Lesefelder. Änderungen gelten für den ausgewählten und neue Spieltage. Andere gespeicherte Spielberichte behalten ihre Angaben.
- Unter **Konfig** lassen sich bis zu zehn Strafen mit Namen und Eurobetrag hinterlegen. „Alle Mitspieler außer dem Werfer“ bucht je teilnehmendem Mitspieler. In der Strafkasse stehen die hinterlegten Strafen als Buchungsschaltflächen bereit. Der Werfer kann die Gruppenbuchung gemeinsam rückgängig machen.
- Unter **Konfig** können Vereinsname und Spielerkader gemeinsam erfasst und bearbeitet werden. Der Vereinsname erscheint in der App und wird bei neuen Spielberichten für die eigene Mannschaft vorgeschlagen. Namenskorrekturen im Kader erhalten die Zuordnung zu Berichten und Buchungen. Der Kader steht automatisch im Spielbericht und in der Strafkasse bereit. Die Teilnahme wird pro Spieltag in der Strafkasse eingestellt. Bestehende Berichte behalten ihre Mannschaftsnamen.
- In der **Einsatzstatistik** zählt ein Ligaspieltag pro Spieler, sobald die Person in einem EDLO-Spielbericht auf einem Start- oder Reserveplatz steht. Ein Einzel zählt, sobald ein Endstand von 2:0 oder 2:1 eingetragen ist. Die Wechsel gelten ab dem folgenden Block. Datumsgrenzen zählen einschließlich. **Komplette Einsatzstatistik löschen** setzt die Zählung für alle Spieler zurück. Die bisherigen Spielberichte bleiben gespeichert und sind von der neuen Zählung ausgeschlossen.
- Unter **Sicherung** lassen sich Vereinsname, Kader und alle Spieltage als geprüfte JSON-Datei exportieren und wiederherstellen. Eine Sicherung aus der bisherigen NBV2-Strafkasse kann zusätzlich importiert werden. Dafür die Sicherung in der bisherigen App exportieren.
- Über die Schaltflächen **Strafkasse als PDF**, **Spielbericht als PDF** und **Gemeinsames PDF** werden die Daten des ausgewählten Spieltags exportiert. Die Statistik exportiert die gefilterten Tabellenzeilen.

## Installation

Die App öffnen und in Chrome **App installieren** oder im Browsermenü **Zum Startbildschirm hinzufügen** wählen. Auf iPhone und iPad in Safari **Teilen → Zum Home-Bildschirm** verwenden. Nach dem ersten vollständigen Laden steht die App offline zur Verfügung. In der Fußzeile prüft **Nach Update suchen** neue Versionen, **Jetzt aktualisieren** aktiviert ein bereitstehendes Update.

## Entwicklung

Statische App ohne Build. Lokal mit `python3 -m http.server 8000` starten und `http://localhost:8000/` öffnen. Die Fachlogik mit `node --test` prüfen. Bei einem Release den Cache-Namen in `sw.js` anheben und neue Offline-Dateien in die Precache-Liste aufnehmen. GitHub Pages veröffentlicht aus `main` und `/(root)`.

## Urheber und Lizenz

Entwickelt von Marcus Hörnemann. Dartdesk steht unter **CC BY-NC-SA 4.0**.
Nicht kommerzielle Nutzung, Bearbeitung und Weitergabe sind mit Namensnennung,
Änderungsvermerk und Weitergabe unter gleichen Bedingungen erlaubt.
Siehe [Lizenz und Quellen](LICENSE.md).
