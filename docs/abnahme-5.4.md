# Studio-Abnahme: Kapitel 5.4 des SDK-PDF

Quelle: **GoldDOS - SDK.pdf**, Druckseiten 215–267. Engine-Vertrag: **ec55d6beb926d765c71ad9f975cef0e63afb3bfc**. Diese Matrix beschreibt die PHP-Fassung, nicht frühere Testergebnisse des entfernten Node-Dienstes. Eine Prüfung einer Referenzszene ist kein Beweis für alle Spiele, Geräte oder erzählerischen Entscheidungen.

**Status:** **G** = implementiert, benannter automatisierter Nachweis für den Kernfall; **I** = implementiert und am Code/Vertrag geprüft, nicht jede Bedienvariante separat getestet; **T** = teilweise erfüllt oder Abnahme eingeschränkt; **M** = verbleibende menschliche Abnahme. Mehrere Nummern in einer Zeile haben denselben Nachweis. Die „Design principle“-Unterabschnitte sind ausdrücklich eingeordnet.

**Wiederholbare Nachweise**

| Kürzel | Befehl / Inhalt |
|---|---|
| FS | `GOLDDOS_ENGINE=… php tests/storage.php`: Quelldaten, Konflikte, Berechtigung, fehlgeschlagene Mehrdateiänderung, Wiederherstellung, Paket und Ausgabepfad. |
| B | `python3 tests/browser.py`: echter Browser→PHP→Engine-Tab; falscher Verweis, Save, Attach, Refresh, Pixel, alle neun Schemaversionen, CSS/Notices, Export bei abgeschaltetem Studio. Gelieferte Referenzen: Conformance, Waystation, Workshop, Probeauftrag, Sternwarte. |
| W | `python3 tests/workflows.py`: sichtbare Formular-/Save-Schaltflächen, Konfliktvergleich, Vorschlag/Rücknahme, Freigabesperre, verpflichtender Durchlauf bis Kapitelabschluss, CI-Erfolg/Fehler. |
| A | `python3 tests/assets.py`: indirekte Frame-/Medienanforderungen, ungültiger Batch ohne Quelländerung, gemeinsame Datei mit unabhängigen IDs, Versionskonflikt, Platzhalter und Reparatur eines fehlenden Registry-Eintrags. |
| UI | `python3 tests/design.py`: über die sichtbare Oberfläche ein Szenenobjekt verschieben und zurücknehmen, ein Bild ersetzen, nur die gewählte Sprachfassung ändern und die exportierte Fassung öffnen. Die Gestaltung wurde zusätzlich mit einer Kopie des WL-Intros betrachtet. |
| Studio-Sprache | `php tests/locales.php` prüft DE/EN-Schlüssel und Platzhalter. `python3 tests/languages.py` wechselt die Oberflächensprache in einer temporären Arbeitskopie, prüft Dialoge und speichert einen offenen englischen Spieltext ohne Änderung der deutschen Fassung. |
| Story | `python3 tests/story.py` (Engine-Schema 1.9): Kapitel mit unabhängiger Szene am gemeinsamen Ort, Figurenvorlage aus einem bestehenden Auftritt, eigener Dialog, Startszene, geteilte Szene zuweisen/lösen, Konflikt und beide Begegnungen im Produktionsexport. Auch mit Kopie des WL-Intros geprüft. |
| CI | `tests/ci.py`: externe Automation in einem normalen Browserkontext, ohne Editoroberfläche; derselbe Validator, JSON-Bericht und Exitstatus. Nur die Tests brauchen einen nativen WebDriver. |

Die drei Browserskripte B/W/A wurden unter Linux mit **Firefox, Chromium und WebKitGTK MiniBrowser** ausgeführt. Zusätzlicher Starttest: `tests/startup.py` prüft `--create`, die HTTP-URL auf dem LAN-Interface ohne Zugangskey und einen gestreamten 35-MiB-Upload. Die **89 nummerierten Unterabschnitte** wurden mit dem Inhaltsverzeichnis des SDK-PDF abgeglichen; das ist eine Vollständigkeitsprüfung der Zuordnung, kein pauschales „89 bestanden“.

**Webserver-Installation:** Mit `STUDIO_TEST_HOST=apache` liefen B/W unter Firefox und A unter Chromium über **Apache 2.4 + mod_php 8.4**. Nur die in der README genannten Webdateien wurden nach `/studio/` kopiert. Geprüft: Einrichtungshinweis ohne Konfiguration, Einstieg per Verzeichnis-URL, Bearbeiten/Validieren, Konflikt, Asset-Zuordnung, separater Engine-Tab, Szenarien und Start des exportierten Spiels über den Produktionslink. Der Test verwendet weder Rewrite-Regeln noch den PHP-CLI-Starter. Kein separater Nachweis für Nginx/FPM oder einen TLS-Proxy.

## 5.4.1 – Trennung und Verträge

| Unterabschnitt | Status | Umsetzung und Grenze |
|---|---|---|
| .1 Systemaufgaben, .2 SDK-Aufgaben | G | PHP für Dateien, Browser für Bearbeitung, Engine für Regeln und Spiel. B/W/A durchlaufen diese Grenzen. |
| .3 Unabhängigkeit, .4 Organisation, .5 Content Project | G | Freier Projektordner ohne `.git`; separat ausgewählte Engine-Installation; statisches Contentpaket. FS/B. |
| .6 Dateizugriff | G | Ein ausdrücklich gewähltes Projekt je Dienst; separater Cache und Exportordner. FS. |
| .7 Gemeinsame Verträge | G | Installierte `loadContracts`, `validatePackage`, `openPackage`, `assetRequirements`. B prüft neun Schema-Sets. Kein PHP-Regelduplikat. |
| .8 Engine-Vorschau | G | Echte Instanz in zweitem Tab, protokollierte Revision und Inspektion. B. |
| .9 Mensch/KI | G | Providerunabhängiger, gezielter JSON-Vorschlag; menschliche Kontrolle vor Übernahme. W. Keine KI-Verbindung nötig. |
| .10 Entwicklung/Produktion, .11 Zuverlässigkeit, .12 Prinzip | G | Exportierter Referenzinhalt funktioniert nach Abschalten des Editors, keine Metadaten/SDK-Dateien erforderlich. FS/B. |

## 5.4.2 – Prototyping

| Unterabschnitt | Status | Umsetzung und Grenze |
|---|---|---|
| .1 AI-assisted development, .2 Schnittstellen | G | Schema-URL, vorhandene IDs, Fähigkeiten, Kontextdownload und importierbare Change-Liste. Derselbe Kandidatenpfad wie bei manuellen Änderungen; externe Generierung, kein fest verdrahtetes Modell. W. |
| .3 Kapitelerstellung | G | Kapitel, Startszene und Einstiegsprofil per Formular; vorhandene Szene zuweisen oder unabhängige Szene am gemeinsamen Schauplatz anlegen. Story prüft zwei spielbare Kapitel. |
| .4 Spielbarkeit, .5 Platzhalter | G | Initialisierungsprofile, Transition, Abschluss und Engine-eigene Platzhalter. W/A. |
| .6 Inkrementelle Änderung, .7 Review | G | Vorher/Nachher, editierbarer Vorschlag, explizite Annahme, atomare Einzeldateien, Journal, Umkehrvorschlag. FS/W. |
| .8 Evaluation und Feedback | M | Engine ausführen, Tests und menschliche Revisionsnotiz erfassen. Narrative Qualität, Hinweise, Verständlichkeit und Timing müssen Menschen beurteilen. |
| .9 Diagnose | G | `inspect` liefert echte Ereignisse, Zustände, Aktions-/Ladeinformationen; kein SDK-Simulator. B. |
| .10 Übergabe an Produktion | G | Engine-Anforderungsmanifest mit Rollen, Einsatzstellen und geteilten IDs; Text/JSON-Download des Filters. A; Download-Dialog nicht separat automatisiert. |
| .11 Prototypstatus | I | Technischer Bericht, spielbarer Prototyp, Funktions-/Redaktionsreview und Art-Status sind getrennt und revisionsgebunden. Ohne Beleg bleibt die Prüfung ausstehend. |
| .12 Automatisierung, .13 Prinzip | G | Deklarative reproduzierbare Browser-Szenarien mit Engine-Beobachtungen und isoliertem Kontext; getestetes Beispiel bis zum tatsächlichen Kapitelabschluss. W/CI. Spieleigene Pflichtfälle sind vom Content-Team zu liefern. |

## 5.4.3 – Assetverwaltung

| Unterabschnitt | Status | Umsetzung und Grenze |
|---|---|---|
| .1 Kontextnavigation | G | Standardmäßig geöffnete Szene; Projekt/Kapitel, Location, Instanz, Entität und weitere gemeldete Nutzungsquellen; unbenutzte Registrierungen bleiben sichtbar. W/A. |
| .2 Listen/Suche/Filter | I | Suche nach ID, Namen, Beschreibung, Notizen und Pfad; kombinierte Typ-, Pflicht-, Verfügbarkeits-, Review- und Shared-Filter; Sortierung und Seiten zu 50 IDs. Gruppierung durch Scope/Sortierung, kein separater Baum für jede Filterkombination. |
| .3 Statusübersicht | I | Eindeutige Einträge und getrennte Zähler für Verfügbarkeit, Review und ungültige Zuordnungen. Bei invalidem Projekt heißt die direkte Reparaturliste ausdrücklich „Partial inventory“. |
| .4 Automatisches Manifest, .5 Details | G | `assetRequirements()` aus der Engine liefert reale Kapitelabhängigkeiten, Frame-Dauern, Rollen, Nutzung, optionale Verbesserungen und Alternativen. Nur tatsächlich deklarierte Spezifikationen sind bekannt. A. |
| .6 Manuelle Zuweisung | G | Selektierte Datei, technische Prüfung, Inhalts-Hashpfad, stabile ID, Sprachvarianten; registrierte Datei kann auch über Rohdaten wiederverwendet werden. A/B. |
| .7 Medieninspektion | T | Bildmaße, Audio-Playback, Fontprobe, Engine-GLB-Vorschau mit Rotation/Zoom, Inspektion von Framezeiten/-bestandteilen. Zusammengesetzte Cutout-Animation und Platzhalter im endgültigen Szenenkontext im Engine-Tab prüfen. Nicht jede Codec-/GPU-/Fontkombination und kein künstlerischer Vergleich automatisch abgenommen. |
| .8 Technische Prüfung | T | Originaler `checkAsset`/`checkGlb`, Browser-Bilddecode, Engine-Budgets und Alternativen. A/B. Die gelieferten Contracts formulieren nicht für jede Produktionsnotiz eine maschinenprüfbare Abnahmebedingung. Audio-/Font-Headerprüfung ist kein vollständiger Wiedergabe-/Schriftqualitätstest. |
| .9 Geteilte Nutzung | G | Eine logische ID je Asset, Rückverweise und betroffene Kontexte; gleiche Bytes werden im Cache geteilt. A. |
| .10 Produktion/Review | I | Fehlend, Platzhalter, in Arbeit, Review, angenommen und technisch ungültig werden unabhängig vom Gameplay gezeigt. Ein Beleg für alte Varianten genehmigt keine neuen Bytes. |
| .11 Revision und Ersatz | G | Neues Medium und neue Registry zusammen; bestehende Quellressourcen bleiben erhalten. Konflikte brechen ab, Änderungen sind umkehrbar. FS/A. |
| .12 Batch | G | Gezielte Vorschlagsliste, gemeinsame Annahme, alles oder nichts, Bulk-Status und Manifestexport. A prüft Gesamtfehler und erfolgreichen Zweierbatch. |
| .13 Editor/Preview | G | Kontextauswahl, gespeicherte Revision, automatischer Refresh-Versuch, Engine entscheidet über Reset. B/W. |
| .14 Exportintegration, .15 Tests, .16 Prinzip | G | Fehlende Pflichtressource sperrt Produktion; optionale Varianten gemäß Engine. Revisionsgebundene optionale Freigabepolitik. Produktionspaket separat geladen. A/B/W. |

## 5.4.4 – Editor und Live-Vorschau

| Unterabschnitt | Status | Umsetzung und Grenze |
|---|---|---|
| .1 Editor | G | Schema-Felder, Referenzpicker, Instanzkoordinaten, unveränderte IDs, Rohdaten für komplexe Strukturen. W. |
| .2 Kontextnavigation | I | Kapitelbaum, Szenen, Locations und wiederverwendbare Entitäten; Quellen-/Assetkontext, Rücksprung und gezielte Diagnose-Navigation. |
| .3 Instanz, .4 Management, .5 Kommunikation | G | Standalone-Engine über eigene URL; Start bzw. Attach mit Session-ID und Originprüfung. `hello`, `status`, `inspect`, `selectContext`, `refresh`, `reset`. B prüft einen realen Start, zweiten Controller und Acknowledgements. |
| .6 Aktualisierungen | G | Stabile Read-only-Revisionen; nur eine Engine-Antwort aktualisiert den laufenden Stand. Ein abgelehnter Refresh ist kein fehlgeschlagener Save. B. |
| .7 Speichern | G | Separate Draft-/Save-/Validate-Aktionen; Original-Bytes für Export, Snapshot-ID für Preview, Konfliktauflösung und Rücknahme. FS/W. |
| .8 Räumlicher Editor | G | Statische Szenenfläche in Referenzkoordinaten, anklickbare Objekte, Verschieben per Ziehen oder Zahl und Rücknahme. W/UI prüfen Position und Speicherung. Regionen/Kamera und komplexe Eigenschaften bleiben über die Dateiwerkzeuge erreichbar; die bewegte Ansicht liefert die Engine. |
| .9 Testisolation, .10 Diagnostik | G | Entwicklermodus ohne Produktions-Slots, kontrollierter Profilstart; Zustand, aktive Szene, Metriken und Ereignisse aus der tatsächlichen Instanz. B/W. |
| .11 Geräte/Viewports | T | Normale LAN-URL, realer Browser-Viewport. Desktop-Linux ist getestet; kein Nachweis für physische Smartphones/Tablets, Gesten auf echter Hardware oder alle Betriebssysteme. |
| .12 Entwicklungszugriff | T | Separater Entwicklungsdienst, Projektgrenzen und Originprüfung der Preview. **Betreiberentscheidung:** Alle erreichbaren LAN-Clients sind Bearbeiter, keine individuelle Authentisierung. Der Server bestätigt nicht unabhängig vom Browser die Spielsemantik. |
| .13 Tests, .14 Prinzip | G | Getrennte Instanzen, Diagnose, Render-Pixel und Export ohne Editor in B. Kein Nachweis beliebiger Projekt-/Plattformkombinationen. |

## 5.4.5 – Validierung und Packaging

| Unterabschnitt | Status | Umsetzung und Grenze |
|---|---|---|
| .1 Workflow | G | Debounced Definitionsprüfung ohne Schreiben; manuelle Scope-/Paketprüfung; Save einzelner Szenen nutzt nachweisbare Kapitel-Leseabhängigkeiten. Bei unklarer Wirkung (z. B. Manifest-, Event- oder Registryänderung) vollständige Prüfung. B/W. |
| .2 Kontextdiagnosen | I | Projekt/Kapitel/Szene, Kategorie-/ID-/Sprachsuche, Schweregrad, Zahl, Datei und Pointer, Verweis zurück in den Editor. |
| .3 Schema, .4 Abhängigkeiten | G | Echte versionierte Schemas, Capability- und Engine-Semantik; weitgehend erster Blocker je Sprache. B/W. |
| .5 Funktion | G | Engine-Preflight plus isolierte tatsächliche Szenarien; keine allgemeine Lösbarkeitsbehauptung. W/CI prüft eine vollständige Pflichtprogression. |
| .6 Assets | G | Stabile Zuordnungen, Pflicht/optional, Engine-Fallbackregeln, Variantenprüfung und optionale menschliche Freigaben. A/B. |
| .7 Lokalisierung | I | Jede deklarierte Sprache mit Engine-Fallback, Plural-/Parametertests entsprechend Schemaversion. Keine maschinelle Behauptung über Übersetzungsqualität. |
| .8 Meldungen | G | Originalcode, Schwere, Kategorie, Sprache, Datei/Pointer; separate Datei-/Konfliktmeldungen, passed/pending/failed und JSON. B/W/CI. |
| .9 Bereitschaft | T | Revision, technische Berichte, Funktionsszenarien, Human-/Asset-Gates und offene Assets sichtbar. Vollständige künstlerische, sprachliche und spielerische Abnahme erfordert Projektregeln und Belege des Teams. |
| .10 Profile | G | Entwicklung, Prototyp und Produktion mit gemeinsamer Engine-Semantik; zusätzliche konfigurierte Pflichtbelege dürfen Fehler nicht herabstufen. A/W/CI. |
| .11 Exportworkflow, .12 Inhalt | G | Bewusste Zielwahl, allsprachige Produktionsprüfung, Closure aus Manifest, Registry, Varianten, Lizenzen und HUD-CSS; kein Dev-Ordner. B/FS. |
| .13 Integrität | G | Fester geprüfter Stand, Originalmanifest für persistente Spiel-Kompatibilität, Byte-Hashes, geschützte Ausgabe, keine absoluten Maschinenpfade im Laufzeitpaket. FS/B. |
| .14 Exportprüfung | G | Separater Produktionslink und Browser-Revalidierung der exportierten Dateien; B startet dieselben Dateien über einen unabhängigen statischen Server bei beendetem Studio. Repräsentativer Spielpfad separat in W. |
| .15 Deployment | G | Export erzeugt nur das neue lokale Paket; kein Push, Publish oder Deployment. FS/B. |
| .16 Automatisierung | G | `tests/ci.py` läuft ohne Editoroberfläche und ohne Node. JSON, Exitcodes, Scope, deterministischer Export und reale Tests; gültiger/invalidierter Fall in W. Kein im Repo eingerichteter kundenspezifischer Hosted-CI-Job. |
| .17 Fehlerfälle, .18 Prinzip | G | Abbruch bei Prüffehler, Konflikt, belegtem Ziel; keine Freigabe bei fehlendem Pflichtnachweis. FS/A/W. |

## 5.4.6 – Projekt und Entwicklungsablauf

| Unterabschnitt | Status | Umsetzung und Grenze |
|---|---|---|
| .1 Organisation, .2 Anlegen/Öffnen | I | Lokales Verzeichnis ohne Git, `--create` aus neutralem Startpaket oder vorhandenes Projekt per Pfad. Wechsel per Neustart/zweitem Port, kein Cloudkonto. |
| .3 Dateien | G | Lesen, Erstellen, Schreiben, Verschieben/Löschen via geprüften Vorschlag, Verzeichnisse für neue Ressourcen, Binärzuweisung, Projektgrenzen und sichtbare Fehler. FS/W/A. |
| .4 Sichere Speicherung, .5 Konkurrenz | G | Hash vor Annahme und vor Austausch, Studio-Lock, atomarer Rename/exklusive Neuanlage, externe Änderungen und sichtbarer Vergleich. FS/W. Optimistisches Modell gegenüber fremden Prozessen, siehe README. |
| .6 Revision/Recovery | G | Wiederherstellungsjournal mit externem Konfliktschutz, gespeicherte Umkehrvorschläge, Undo/Redo des Textfeldes. FS/W. Cache- oder Datenträgerverlust erfordert normales Backup. |
| .7 Fremdwerkzeuge | G | Dokumentierter JSON-Vorschlag und Editor-Kontext; gleiche Prüfung und kontrollierte Zielpfade. W. |
| .8 Workflow, .9 Preview | G | Wiederholbare Schleife bis zum geprüften Export, unabhängiger Testkontext. B/W/A. |
| .10 Optionale Versionsverwaltung | I | Rein lesender Git-Status, andere Operationen über übliche externe Werkzeuge. Keine verpflichtende Quelle oder Repositoryoperation. |
| .11 Versionen/Migration | T | Kompatibilitätsprüfung und kontrollierter, rücknehmbarer Manifest-Migrationsvorschlag. Keine automatische Transformation inkompatibler Gameplay-Definitionen oder Spielstände; projektbezogene Änderungen brauchen Review. |
| .12 Portabilität | T | Relative Ressourcen und Schema-Identität, keine privaten Release-Pfade, Übertragbarkeit der Fixtures und statischen Ausgabe nachgewiesen. PHP-Dateidienst und atomare Schreibweise auf Linux/POSIX geprüft; kein Portabilitätsversprechen für Windows-ACLs, NFS usw. |
| .13 Handover | G | Expliziter neuer Exportordner, überprüfte Hashes/Versionen, unabhängiger Browserstart. B/FS. |
| .14 Entwicklungszugriff | T | Festes Projekt, feste Engine-Lesequelle, keine Projektdateien als PHP/JavaScript ausgeführt. Bewusst offener Team-LAN-Betrieb; kein einzelner Benutzer-/Rechtenachweis. |
| .15 Tests, .16 Prinzip | G | FS/B/W/A gegen echte temporäre Verzeichnisse und separate Engine. Keine Änderung an Engine oder einer kommerziellen Content-Quelle. |

**Ausstehend für eine vollständige Teamabnahme:** reale Geräte und Betriebssystemmatrix; redaktioneller und sprachlicher Test des konkreten Spiels samt Pflichtszenarien; Medien-/GPU-Abnahme der tatsächlich verwendeten Dateien und Zielgeräte. Der lokale Nachweis umfasst keine künstlerische Freigabe, keine getestete 20-Minuten-Spielzeit und keine formale Vollabnahme aller Einzelbedingungen des PDF.
