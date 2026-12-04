# GoldDOS Studio

Ein PHP-Dateidienst und ein Browser-Editor für lokale GoldDOS Content Projects. **Kein Build, kein npm, kein Composer, kein Login.** Der Browser lädt die Originalschemas, den Validator und die Vorschau aus dem separat installierten Engine-Checkout. PHP benötigt keinen Browser im Hintergrund.

## Start im Teamnetz

PHP CLI 8.2+ mit `pcntl`, JSON und Hash auf Linux; getestet mit PHP 8.4.27. Moderne Desktop-Browser reichen für den Editor. In diesem Checkout:

```sh
export GOLDDOS_ENGINE="/home/noc/Dokumente/GoldDOS/Engine/golddos-engine"
export GOLDDOS_EXPORT_DIR="/pfad/zu/bestehendem/ausgabeordner"
php studio.php "/pfad/zum/Content Project"
```

Die normale URL `http://SERVER-IP:8000/` reicht für alle Teammitglieder. `GOLDDOS_HOST` (Standard `0.0.0.0`) und `GOLDDOS_PORT` (Standard `8000`, `0` = freier Port) lassen sich ändern. Nur lokal z. B. `GOLDDOS_HOST=127.0.0.1 GOLDDOS_PORT=3000 php studio.php …`. Für ein anderes Projekt den Pfad beim Start wechseln oder eine zweite Instanz auf einem anderen Port starten. **Die Engine-Installation bleibt Lesequelle.** Ein neues Projekt lässt sich aus den deklarierten Ressourcen der neutralen Engine-Fixture erzeugen:

```sh
php studio.php --create "/pfad/zu/neuem-projekt"
```

Studio arbeitet ohne Git oder Internet. Die LAN-Instanz vertraut ihren Nutzern und den API-Clients: Wer die Adresse erreicht, kann das ausgewählte Projekt bearbeiten. Der Browser prüft Spielinhalte; PHP prüft Pfade, Dateistände und Transaktionen. Es gibt keine zweite, serverseitige Gameplay-Prüfung. Das ist der vereinbarte Betriebsmodus für das interne Netz.

## Autorentour

1. **Definitions** zeigt die manifestierten Inhalte. Wähle eine Szene, bearbeite eine Instanz oder öffne die wiederverwendbare Definition. Formular und Rohtext bearbeiten denselben Entwurf. Neue Strukturen können direkt als JSON erstellt werden.
2. **Validate draft** ruft die unveränderten Engine-Module im aktuellen Tab auf. Auswahl: Entwicklung, Prototyp oder Produktion; Szene, Kapitel oder Paket. Such-/Schweregradfilter, Dateipfad, JSON Pointer und Download ermöglichen Diagnose und Übergabe. Die laufende Definitionsprüfung arbeitet mit einem Entwurfs-Overlay.
3. **Save** prüft den Kandidaten und schreibt erst danach. Konflikte zeigen Basis, Platte und Entwurf. „Use this disk version as base“ allein schreibt nichts. Änderungen außerhalb des Editors erkennt Studio bei Fokus, „Check disk“, Rescan und vor dem Speichern.
4. **Open Engine preview** öffnet die tatsächliche Engine im zweiten Tab. Kapitel, Szene, Profil, Quittung der laufenden Revision, Reset, Reconnect und Live-Inspektion verwenden Preview-Protokoll 1. Änderungen können einen expliziten Reset erfordern. Die eigenständige Vorschau ist auch per LAN-URL auf anderen Geräten erreichbar; Steuerung per BroadcastChannel funktioniert nur innerhalb desselben Browser-/Origin-Kontexts.
5. **Assets and production** verwendet `pkg.assetRequirements(chapter)`, einschließlich Animationen, Ebenen, interaktiver Ansichten und GUI-Ressourcen. Jeder ID-Eintrag hat alle Einsatzorte. Bei ungültigem Projekt ist eine als *teilweise* markierte Liste direkt erkennbarer Referenzen zur Reparatur verfügbar. Filter, Suche, Sortierung, Seiten zu 50 Einträgen, JSON- und Textübergabe sind verfügbar. Import und Batch-Zuordnungen benötigen eine konkrete Datei und eine Ziel-ID. Medien werden zuerst geprüft/gestaged; bestätigte Zuordnungen bilden eine Transaktion. Alte Dateien und logische IDs bleiben erhalten.
6. **Production readiness** trennt Struktur, technische Verfügbarkeit, funktionale Szenarien und menschliche Beurteilung. Notizen, Zustimmung, Prototypstatus und projektbezogene Release-Gates stehen in `.golddos-studio.json`, außerhalb des Laufzeitpakets. Bestehende `.golddos-asset-notes.json` wird beim ersten Öffnen gelesen. Nach Änderungen gelten alte Prüfbelege nicht als Freigabe der neuen Revision. Falls das gewählte Schema ein Registry-Feld `production.status` anbietet, wird dieses **separat und explizit** über „Save runtime status“ bearbeitet (z. B. `review` → `final`).
7. **Validate and export** prüft den festen gespeicherten Stand im Browser für alle deklarierten Sprachen und Varianten. Die PHP-Ausgabe enthält ausschließlich die registrierten Dateien einschließlich HUD-Stylesheet und Lizenzhinweisen. Vorschauen erhalten eine Inhalts-Hashrevision; der **Produktionsexport bewahrt die vom Projekt deklarierte Manifestrevision** für die Engine-Spielstandkompatibilität. Hashliste, Quellenrevision und Versionsdaten stehen im herunterladbaren Bericht. `<Ausgabe>/<neuer Name>/content/` neben die kompatible statische Engine legen. Der Link „Verify exported game“ öffnet den tatsächlichen Export im Produktionsmodus. Es wird nichts deployt.

## Vorschläge und Rücknahme

Manuelle und externe Autoren (einschließlich KI-Werkzeuge) können dasselbe Format verwenden. „Download authoring context“ liefert aktuelle IDs, Version, Fähigkeiten, Felder/Schema-URL und Asset-Anforderungen. `GET /api/document?path=…` liefert Text und dessen Basis-Hash. Beispiel für eine neue Definition; die zum selben Vorgang gehörende Manifeständerung muss ebenfalls im Vorschlag stehen:

```json
{"changes":[{"path":"speakers/new.json","base":null,"text":"{\"kind\":\"speaker\",\"id\":\"new\",\"name\":\"name.new\"}\n"}]}
```

`base:null` bedeutet *muss noch fehlen*. Für Änderungen/Löschungen ist der gelesene SHA-256 erforderlich, zum Löschen `delete:true`. JSON im Editor einfügen oder Datei laden → vergleichen → mit der Engine prüfen → ausdrücklich akzeptieren. Für die Textdateioperationen Erstellen/Verschieben/Löschen gibt es Vorschlags-Schaltflächen. Ein rückgängig zu machender gespeicherter Vorgang wird ebenfalls als neuer Kandidat gegen den aktuellen Stand geprüft. Git-Status ist eine optionale, rein lesende Ansicht; Commit, Push, Merge und Deployment erfolgen außerhalb des Editors.

## Speicher und Grenzen

Ein lokales Dateisystem mit atomarem `rename` und `flock` wird vorausgesetzt. Alle PHP-Clients desselben Projekts verwenden denselben Projektlock und Hash-Cache. Der Cache liegt außerhalb des Projekts unter `GOLDDOS_CACHE` (sonst im PHP-Temp-Verzeichnis); Blobs sind nach SHA-256 dedupliziert. 256 MiB pro Ressource, 1 GiB pro Paket, 8192 Paketpfade, 2 GiB eindeutige Cache-Bytes, maximal 512 aktuelle Entwurfstickets, 4 MiB pro Textdefinition. Gespeicherte Revisionen und Undo-Belege überleben Server-Neustarts. Cache nur bei gestopptem Dienst bereinigen; dadurch verfallen Verlauf und Vorschau-URLs, nicht die Quelldateien. Normale Backups bleiben sinnvoll.

Saves erhalten BOM, Zeilenenden, Besitzer/Gruppe und normale Modusbits. Eine Mehrdateiänderung wird protokolliert und bei Fehler oder unterbrochener Arbeit zurückgenommen. Hat ein externes Programm inzwischen weitergeschrieben, hält die Wiederherstellung an, statt dessen Arbeit zu ersetzen. Unabhängige Editoren nehmen nicht an `flock` teil: Die sehr kurze Lücke zwischen Vergleich und POSIX-Umbenennung bleibt. Keine Zusage für Netzlaufwerke, spezielle ACLs oder Stromausfallsicherheit des Datenträgers.

## Abnahme und CI

Vertragsbasis: `golddos-engine/main` bei `ec55d6beb926d765c71ad9f975cef0e63afb3bfc`, Schema-Sets `1.0.0`–`1.8.0`, Preview-Protokoll `1`. Siehe **[Abnahmestand je PDF-Abschnitt](docs/abnahme-5.4.md)** für getestete Fälle, Grenzen und ausstehende menschliche Abnahme.

```sh
export GOLDDOS_ENGINE="/pfad/zur/engine"
php tests/storage.php
python3 tests/startup.py
python3 tests/browser.py
python3 tests/workflows.py
python3 tests/assets.py
```

Nur die optionalen Browser-/CI-Tests benötigen Python 3 (Standardbibliothek) und einen nativen WebDriver. Standard: Firefox/`geckodriver` (`GECKODRIVER`). Alternativ `STUDIO_BROWSER=chromium` mit `CHROMEDRIVER`, optional `CHROME_BINARY`, oder `STUDIO_BROWSER=webkit` mit `WEBKITDRIVER`/WebKitGTK MiniBrowser. Die Tests arbeiten mit temporären Kopien; keine Schreibvorgänge am Engine-Checkout. Browser und Driver werden nicht mit Studio gestartet.

Für eine laufende Studio-Instanz, ohne Öffnen des Editors:

```sh
python3 tests/ci.py http://localhost:8000 --profile prototype --scope scene:a
python3 tests/ci.py http://localhost:8000 --profile production --scenarios --export rc-1
```

JSON auf stdout; Exit `0` bestanden, `1` fehlgeschlagen bzw. unbestätigt, `2` Bedien-/Infrastrukturfehler. Auch hier läuft der Validator **im Browser des CI-Clients**, nicht als Dienst auf dem PHP-Server. Eine Szenariodatei in „Prototype review“ ist eine Liste wie:

```json
[{"name":"Exit opens","chapter":"chapter:one","profile":"profile:fresh","scene":"scene:a","steps":[{"click":"Schalter betätigen"},{"click":"Nach Raum B"},{"pointer":"/context/scene","equals":"scene:b"}]}]
```

`click` betätigt eine beschriftete Schaltfläche in der tatsächlichen Engine. `visible` prüft angezeigten Text, `pointer` prüft `engine.inspect()`. Gespeicherte Fälle laufen getrennt vom Bearbeitungstab; bei geänderter Szenariodefinition verfällt der alte Beleg. Für andere Spiele/Sprachen sind eigene Fälle erforderlich.
