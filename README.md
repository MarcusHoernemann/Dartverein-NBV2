# Dartverein NBV2

Geplante installierbare Vereins-PWA für Strafkasse, Spielbericht und Einsatzstatistik.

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

Dieser Stand enthält den Projektumfang. Die Anwendung befindet sich in Vorbereitung.
