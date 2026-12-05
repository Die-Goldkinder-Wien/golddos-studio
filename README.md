# GoldDOS Studio

Ein PHP-Dateidienst und ein Browser-Editor für lokale GoldDOS Content Projects. **Kein Build, kein npm, kein Composer, kein Login.** Der Browser lädt die Originalschemas, den Validator und die Vorschau aus dem separat installierten Engine-Checkout. PHP benötigt keinen Browser im Hintergrund.

## Auf einem vorhandenen PHP-Webserver installieren

1. **Studio hochladen.** Aus dem [Studio-ZIP von `main`](https://github.com/philippklinz/golddos-studio/archive/refs/heads/main.zip) nur `index.php`, `studio.config.example.php` und die beiden Ordner `app/` und `php/` nach z. B. `/var/www/html/studio/` kopieren.
2. **Pfade einmal eintragen.** Neben `index.php` die Vorlage als `studio.config.php` speichern. Beispiel mit aktiviertem Export:
   ```php
   <?php
   return [
       'project' => '/srv/golddos/mein-spiel',     // bearbeitbare Kopie mit manifest.json
       'engine'  => '/srv/golddos/golddos-engine', // enthält web/ und dev/
       'export'  => '/srv/golddos/exports',        // optional; vorher anlegen
   ];
   ```
   Das sind **lokale Verzeichnisse auf dem Webserver**. Projekt, Cache und Export außerhalb des DocumentRoot ablegen. Der PHP-Benutzer (z. B. der Benutzer des FPM-Pools) braucht Leserechte für Studio und Engine. Im Projekt muss er Dateien lesen, schreiben und im jeweiligen Verzeichnis ersetzen können. Am einfachsten gehört ihm die Arbeitskopie: Beim Ersetzen erhält Studio Eigentümer, Gruppe und Modus der bestehenden Datei. Cache und Export müssen für ihn schreibbar sein. Ohne `cache` nutzt Studio das PHP-Temp-Verzeichnis; für dauerhaften Verlauf kannst du z. B. `'cache' => '/var/cache/golddos-studio'` setzen.
3. **`http://DEIN-SERVER/studio/` öffnen.** Es gibt keinen Startbefehl und keinen zusätzlichen Port. Der bestehende Webserver führt PHP aus; Editor, Validator und Engine-Vorschau laufen im Browser. Die Adresse leitet nach `/studio/index.php/` weiter. Bei Updates die lokale `studio.config.php` behalten.

**Webserver-Voraussetzung:** PHP 8.2+ auf Linux mit `index.php` als Verzeichnisindex und Unterstützung für Pfade **hinter** dem Skriptnamen (`PATH_INFO`). Mit Apache 2.4 + mod_php 8.4 ohne `.htaccess` oder `mod_rewrite` getestet. Für diese Betriebsart wird `pcntl` nicht benötigt.

- Funktionstest: `/studio/index.php/api/project` liefert JSON mit dem Projektnamen. Gibt der **Webserver** hier 404 aus, muss er `/studio/index.php/...` an dieselbe `index.php` weitergeben (Apache: `AcceptPathInfo`; bei Nginx/PHP-FPM den Skriptpfad vom `PATH_INFO` trennen). Erscheint „GoldDOS Studio einrichten“, funktioniert das Routing bereits; die Meldung nennt das Konfigurationsproblem.
- Falls `open_basedir` aktiv ist, müssen die konfigurierten Daten- und Temp-Pfade erlaubt sein. Für große Assets die Request-Body-Grenze im Webserver/Proxy und `post_max_size` in der **Web-PHP**-Konfiguration passend setzen (z. B. `258M` für das Studio-Limit von 256 MiB). Bei HTTPS hinter einem Reverse Proxy muss PHP den öffentlichen Host und das HTTPS-Schema kennen, damit Studio und Vorschau dieselbe Origin verwenden.

Der Editor ist für das interne Teamnetz gedacht: Wer die URL erreicht, kann das Projekt bearbeiten. Das fertige Spiel wird separat als statischer Export bereitgestellt.

## Alternativ: CLI-Start im Teamnetz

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

Studio arbeitet ohne Git oder Internet. Der Browser prüft Spielinhalte; PHP prüft Pfade, Dateistände und Transaktionen.

## Studio-Sprache / Studio language

Oben in der Kopfzeile öffnest du das Dropdown mit der aktuellen Sprache, z. B. **Deutsch**, und wählst die gewünschte Studio-Sprache. Studio merkt sich die Auswahl in einem Cookie dieses Browsers. Unter **Texte** wählst du unabhängig davon die **Spielsprache**. So kannst du mit deutschen Menüs einen englischen Dialog bearbeiten – auch ein ungespeicherter Entwurf bleibt beim Umschalten geöffnet.

**English:** Open the language dropdown in the header and choose **English**. Under **Texts**, select the game language you want to edit. **Help → How to use Studio** is the quick guide to the editor. **Help → Game elements** opens the handbook in its own tab. Start with chapter 1 or look up a term such as *hotspot* in the A–Z index. No configured game is needed.

Die Übersetzungen liegen in [`app/locales/de/`](app/locales/de/) und [`app/locales/en/`](app/locales/en/), jeweils nach Arbeitsbereich sortiert. **JSON ändern und die Seite neu laden genügt.** Ein Beispiel und die Dateiübersicht stehen [direkt bei den Sprachdateien](app/locales/README.md).

## Hilfe → Spielbausteine

Das Handbuch erklärt die Bausteine eines GoldDOS-Spiels, auch bevor das erste Projekt eingerichtet ist:

- **Zum Einstieg:** Mit Kapitel 1 beginnen. Am Beispiel eines Raums mit zwei Türen lernst du, was ein Schauplatz ist, was zur Szene gehört und warum eine gemalte Tür noch kein Ausgang ist. Sieben weitere Kapitel führen von den Figuren und ihren Handlungen bis zum Spielmenü.
- **Für eine konkrete Frage:** Suche nach einem Stichwort oder öffne **Begriffe A–Z**. „Charakter“ führt zu **Figur**, „Hotspot“ zu **Anklickbare Fläche**. Verweise im Text springen zur jeweiligen Erklärung; über die Zurück-Taste des Browsers kommst du zur vorherigen Lesestelle.
- **Im Team teilen:** Die Adresse einer Erklärung lässt sich weitergeben, z. B. `/studio/index.php/handbook?chapter=world#scene`. Sie öffnet das Thema in der persönlichen Studio-Sprache. Das Handbuch selbst erreichst du unter `/studio/index.php/handbook`, beim CLI-Start unter `/handbook`.

Die Hilfe öffnet in einem eigenen Tab; der Entwurf bleibt im Bearbeitungstab liegen. Bei einem eingerichteten Spiel führen Links aus dem Handbuch direkt in die passenden Studio-Arbeitsbereiche. Das Handbuch beschreibt die Möglichkeiten von GoldDOS 1.9, auch dort, wo es noch kein eigenes Formular gibt.

## Darstellung

Das zweite Dropdown zeigt das aktuelle Farbschema. Hier wählst du **Dunkel**, **Hell** oder **System**. Studio startet im dunklen GoldDOS-Design. **System** folgt dem Farbschema des Geräts; die Auswahl wird je Browser und Studio-Pfad gespeichert. Das Umschalten funktioniert auch bei offenem Entwurf. Die Spielvorschau und der Export verwenden weiterhin das Design des Spiels.

Die Farb- und Schriftregeln stehen in [`app/styles/brand.css`](app/styles/brand.css), die freigegebenen SVGs in [`app/brand/`](app/brand/). Liberation Sans Web, Mono Web und Serif Web werden lokal mitgeliefert. Weitere Details: [Studio-Design pflegen](docs/appearance.md).

## Die ersten fünf Minuten

Studio öffnet auf der **Startseite**. Unter **Spielinformationen** siehst du Titel, Version, Spielsprachen und Schema des geöffneten Spiels. Links unter **Arbeitsbereiche** oder oben unter **Editor** wählst du deinen Editor. Mit **Zurück** und **Vorwärts** im Browser gehst du durch die besuchten Ansichten, auch zwischen Kapitelübersicht, Kapiteldetails und globalen Einstellungen. Die Adresse einer Ansicht lässt sich neu laden oder im Team teilen. Über das Studio-Logo kommst du zurück zur Startseite. Ein Verweis wie **Dialog öffnen** springt direkt zum Gespräch; mit **← Zurück zu …** kommst du zum ausgewählten Auftritt zurück.

| Editor | Was du hier gestaltest |
|---|---|
| Kapitel | Reihenfolge, Startkapitel und – nach Klick auf einen Kapiteltitel – Szenen, Startsituationen, Aufgaben und Abschluss |
| Szenen | Die Auftritte bei diesem Besuch: Platzierung, Klickflächen, Erreichbarkeit, Aktionen und Eingänge |
| Schauplätze | Gemeinsame Kulissen, Abmessungen, Bilder und Ebenen |
| Figuren | Steckbrief fürs Team, Aussehen und Bewegungsprobe, Sprechrolle, Auftritte und Dialogzeilen |
| Gegenstände | Szenenvorlagen wie Lampe oder Fundstück und die Gegenstände im Inventar, jeweils mit eigenem Verhalten |
| Dialoge | Sprecher, Zeilen, Antworten und Verzweigungen; auch Stimmen ohne sichtbare Figur |
| Abläufe & Rätsel | Ereignisse mit geordneten Schritten, Bedingungen, Hinweise, Detailseiten und Eingaben |
| Medien & Animationen | Medienzuordnungen und Einsatzorte; unter **Animationen** auch Bildfolgen und deren Dauer |
| Texte & Übersetzungen | Wortlaut je Spielsprache; von einer Zeile oder Antwort direkt zum passenden Dialog |
| Spieleinstellungen | Titel im Hauptmenü, Anordnung der Bedienelemente, Speicherplätze und Web-Metadaten |
| Projektwerkzeuge | Projektdateien, Prüfung, Vorschau und gespeicherte Änderungen |

**Editor → Kapitel** öffnet die **Kapitelübersicht**, auch bei einem einzelnen Kapitel. Die Pfeile verschieben ein Kapitel um einen Platz. Unter **Globale Einstellungen → Startkapitel** wählst du, wo ein neues Spiel beginnt. Reihenfolge und Startkapitel lassen sich unabhängig ändern und mit **Speichern** in der Kopfzeile sichern.

Ein Klick auf einen Kapiteltitel öffnet seine **Einstellungen**. Hier bearbeitest du den Titel in der Standardsprache des Spiels, bei Bedarf seine **Übersetzungen** und die direkte Anwählbarkeit. Oben speicherst du alle Änderungen gemeinsam. Die linke Navigation gilt jetzt für dieses Kapitel: **Kapitel testen** startet seinen regulären Einstieg, **Medienliste** zeigt seine Medien. **← Zur Kapitelübersicht** führt von jedem Bereich zurück zur Liste.

Unter **Kapitel → Szenen** öffnet der Titel die Szene in diesem Kapitel. **Startszene** kennzeichnet die Szene der regulären Startsituation; **Auch in: …** nennt weitere Kapitel, die dieselbe Szene verwenden. Der Pfeil zeigt ihre ausgehenden Übergänge. **Zum Auslöser** öffnet den konkreten Übergang im zuständigen Editor. Über **← Zurück zu …** kommst du zur aufgeklappten Zeile zurück.

Unter **Kapitel → Startsituationen** wählst du den **regulären Kapitelstart** und speicherst oben. Ein Klick auf einen Profilnamen oder **Startsituation anlegen** öffnet den **Einstieg**. Je nach Projektschema kannst du auch **Startinventar**, **Schalterwerte** und **Mitgegebene Ziele** bearbeiten. Die Bereiche teilen sich einen Entwurf: Einmal **Speichern** sichert alle Änderungen. Mitgegebene Ziele sind Voraussetzungen für den Testlauf; als erspielt zählen sie erst durch eine Handlung im Spiel.

Mit **Ab hier testen** startest du genau die gespeicherte Startsituation – aus ihrer Tabellenzeile oder der Einzelansicht. So kannst du dieselbe Szene einmal mit und einmal ohne Schlüssel spielen. **← Zu den Startsituationen** führt aus jedem Bereich zur Profilliste dieses Kapitels zurück.

**Kapitel → Inventar** öffnet den Reiter **Gegenstände**. **Gegenstand zuordnen** stellt einen vorhandenen Gegenstand für dieses Kapitel bereit. Über seinen Namen öffnest du die Definition; **← Zurück zu …** führt zur Tabelle zurück. Bei mehreren Exemplaren desselben Typs zeigt die Tabelle die Inventarkennungen. Kapitelübergreifende Einträge sind gekennzeichnet.

Unter **Besitzer** legst du fest, wessen Inventar im Spiel angezeigt wird und wie viele Gegenstände ein Besitzer aufnehmen kann. Eine leere Kapazität bedeutet unbegrenzt. Unter **Kombinationen** verbindest du zwei lokale Inventareinträge mit einer Bezeichnung, bei Bedarf einer Bedingung und einer Aktion. Eine Regel gilt für beide Reihenfolgen. Soll sich ein Gegenstandszustand ändern, definiere den Zustand im Gegenstandseditor und lass die Kombination das passende Ereignis auslösen.

Unter **Kapitel → Rätsel** kannst du ein vorhandenes Rätsel zuordnen, auch wenn seine Spielhandlung noch fehlt. **Wird ausgelöst durch** zeigt für dieses Kapitel jeden Weg zum Lösungsversuch, etwa einen Klick oder eine Dialogantwort, die ein Ereignis auslöst. Über den Rätseltitel gelangst du zu Bedingung, Hinweisen, Rückmeldung und Erfolgsschritten in **Abläufe & Rätsel**. **← Zurück zu …** führt zur aktualisierten Liste desselben Kapitels.

**Kapitel → Ziele & Abschluss** öffnet die Zielliste. Über den Zielnamen bearbeitest du die Übersetzungen und die Art des Ziels. Unter **Wird erreicht durch** öffnet ein Link genau die Handlung, die dieses Ziel vergibt. **← Zurück zu …** führt zur Liste zurück.

Im Reiter **Kapitelabschluss** stellst du den Abschlussmodus und das Folgekapitel ein. In beiden Modi müssen die Pflichtziele erspielt und die zusätzliche Bedingung erfüllt sein. Beim handlungsgesteuerten Abschluss wird dann noch eine Abschlusshandlung benötigt. Unter **Belohnungen** bearbeitest du die Namen der Belohnungen für den ersten Abschluss. Beide Reiter behalten deine Änderungen bis zum gemeinsamen **Speichern** in der Kopfzeile.

Unter **Kapitel → Schalter & Variablen** siehst du die Anfangswerte für einen neuen Durchlauf. Über die Kennung bearbeitest du einen Wert. Ab Schema 1.6 stehen neben Schaltern auch Ganzzahlen, Texte und Ja/Nein-Variablen zur Verfügung. Für eine Ganzzahl kannst du Grenzen festlegen, für Text eine Liste erlaubter Werte.

Der Pfeil unter **Verwendung** zeigt, welche Handlungen den Wert ändern und welche Bedingungen oder Meldungen ihn lesen. Eine Fundstelle öffnet den konkreten Schritt; **← Zurück zu …** führt zur aufgeklappten Zeile. Gibt eine Startsituation einen eigenen Schalterwert vor, führt der Link unter **Startwert überschrieben in:** zu ihren **Schalterwerten**.

**Editor → Spieleinstellungen** öffnet **Allgemein**. Hier bearbeitest du den Titel im Hauptmenü; weitere Projektsprachen findest du unter **Übersetzungen**. Unter **Spielanzeige** wählst du, ob die Bedienelemente eigenen Platz bekommen oder über der Szene liegen. Unter **Speicherplätze** benennst du die Plätze, erlaubst manuelles Speichern und wählst bei Bedarf einen Platz für automatisches Speichern. Einmal **Speichern** in der Kopfzeile sichert die Änderungen aus allen Bereichen.

Mit Projektschema **1.10.0** kommt **Browser & Teilen** hinzu. Tab-Titel und Vorschautitel verwenden jeweils den Spieltitel, bis du einen eigenen Text einträgst. Entfernst du die eigene Angabe, greift wieder der aktuelle Spieltitel. Die Vorschau-Beschreibung übernimmt bei Bedarf die Kurzbeschreibung. Favicon, Apple-Touch-Icon und Vorschaubild wählst du aus den Projektbildern. Zum Vorschaubild gehört ein übersetzbarer Alternativtext.

1. **Szenen:** Unter **Editor → Szenen** findest du alle Szenen des Projekts. Suche nach einem Titel, filtere nach Kapitel oder **Ohne Kapitel** und sortiere über die Spaltenüberschriften. Ein Klick auf den Titel öffnet die Szene. **Szene anlegen** braucht nur einen Titel und einen vorhandenen Schauplatz; die Zuordnung erfolgt später unter **Kapitel → Szenen**. Wähle in der Szene eine Figur im Bild oder links in der Liste, um Position und Medien zu bearbeiten. **← Zur Szenenübersicht** bringt dich zur gefilterten Liste zurück.
2. **Ein Bild austauschen:** Klicke bei der Figur auf das gewünschte Bild. Studio wechselt direkt zu diesem Medium. Wähle die neue Datei, vergleiche die Vorschauen und klicke **Zuordnung speichern**. Bei gemeinsam genutzten Medien gilt die Zuordnung für alle Einsatzorte. Die Mediensammlung bietet außerdem Suche, Filter, Varianten, Freigaben und Sammelbearbeitung.
3. **Texte:** Wähle links eine Sprache. Suche den Wortlaut oder grenze die Liste auf eine Szene ein. Bearbeite die Zeile und klicke oben **Speichern** (⌘S / Strg+S). Die anderen Sprachdateien bleiben erhalten.
4. **Spielen:** Wähle die Szene und klicke **Szene spielen**. Die echte Engine öffnet den gespeicherten Stand in einem zweiten Tab, sofern im Projekt ein passendes Einstiegsprofil existiert. Die Verbindung findest du unter **Projektwerkzeuge → Vorschau**.
5. **Export:** **Projekt → Spiel exportieren** prüft den gespeicherten Stand und schreibt in einen neuen Ordner. **Exportiertes Spiel öffnen** startet dieses Paket im Produktionsmodus. Hashliste und Versionsdaten sind separat als Bericht abrufbar.

Der Status neben **Speichern** zeigt Änderungen am offenen Entwurf an. **Bearbeiten → Rückgängig** nimmt eine Entwurfsänderung zurück. Für bereits gespeicherte Änderungen gibt es den geprüften Umkehrvorschlag im Verlauf. Wenn jemand dieselbe Datei geändert hat, bleibt der Entwurf erhalten; **Versionen vergleichen** öffnet beide Fassungen. Die Eigenschaften lassen sich über das Symbol neben dem Arbeitsbereichstitel ein- und ausblenden.

**Editor → Projektwerkzeuge:** Unter **Dateien** findest du Rohtext und Schemafelder. **Prüfung** zeigt Diagnosen, Produktionsfreigaben und Szenarioprüfungen; die Belege stehen in `.golddos-studio.json`. Unter **Änderungen** findest du Verlauf, Dateiaktionen und den Vergleich externer Vorschläge. Ordner ohne Manifest und fehlerhafte Projekte öffnen in den Werkzeugen.

## Ein zweiter Besuch am selben Ort

1. **Schauplätze:** Hier stehen die gemeinsamen Kulissen. Ändere bei Bedarf den Anzeigenamen, wähle das Hintergrundbild und bearbeite Abmessungen oder Bildebenen. „Verwendet in“ zeigt die Szene und das Kapitel jedes Einsatzortes.
2. **Figuren:** Neue Vorlagen gibt es unter **Figuren → Figur anlegen** (ab Engine-Schema 1.5). Steht die Figur bereits in einer Szene, klicke dort auf sie → **Als Figur übernehmen**. Grundbild, Maße und Animationen werden zur wiederverwendbaren Vorlage. Die bisherige Aktion, Position und die Kennung für laufende Ereignisse bleiben beim ursprünglichen Auftritt.
3. **Kapitel → Kapitel anlegen:** Gib Kapitel- und Szenennamen an und wähle denselben Schauplatz. Studio legt den Spieleinstieg mit an. Weitere Szenen erstellst du unter **Editor → Szenen → Szene anlegen**. Unter **Kapitel → Szenen → Szene zuordnen** wählst du eine vorhandene Projektszene. Änderungen an einer gemeinsam verwendeten Szene wirken in beiden Kapiteln. **Zuordnung lösen** entfernt nur die Zuordnung und die zugehörigen Einstiege aus diesem Kapitel. Die Engine prüft verbliebene Ausgänge.
4. In der neuen Szene **Figur platzieren** → die Figur aus Schritt 2 wählen. **Beim Anklicken … → Eigenen Dialog schreiben** erzeugt ein eigenes Gespräch für diesen Auftritt; jede Zeile ist ein Gesprächsschritt. Stattdessen kannst du einen bestehenden, auch verzweigten Dialog, ein Ereignis, einen Szenenwechsel oder die Vorlagenaktion wählen. **Szene bearbeiten** ordnet Ereignisse z. B. für Erstbesuch und Wiedersehen zu.
5. Unter **Startsituationen** wählst du den regulären Kapiteleinstieg. Seine Szene ist vor dem Lösen der Zuordnung geschützt. Das Folgekapitel wählst du unter **Ziele & Abschluss**, die Startwerte der Schalter unter **Schalter & Variablen**. Fehlende Pflichtübersetzungen verhindern den Produktionsexport nach den Regeln des Projektschemas.

Neue Laufzeitdefinitionen landen unter `story/<Art>/` im Content Project. `_studio/story-names.json` enthält die Anzeigenamen fürs Team, Sprechrollen-Zuordnungen und die redaktionellen Figurensteckbriefe. Diese Datei wird nicht ins Spiel exportiert. Jede Formularaktion wird als zusammengehörige Änderung geprüft und im Verlauf gespeichert. Wie die Module aufgebaut sind, beschreibt [Story-Autorenwerkzeuge](docs/story-authoring.md).

## Vorschläge und Rücknahme

Manuelle und externe Autoren (einschließlich KI-Werkzeuge) können dasselbe Format verwenden. „Projektkontext herunterladen“ liefert aktuelle IDs, Version, Fähigkeiten, Schema-URL und Asset-Anforderungen. `GET ./api/document?path=…` (relativ zur Editor-URL, z. B. `/studio/index.php/api/document?path=…`) liefert Text und dessen Basis-Hash. Beispiel für eine neue Definition; die zum selben Vorgang gehörende Manifeständerung muss ebenfalls im Vorschlag stehen:

```json
{"changes":[{"path":"speakers/new.json","base":null,"text":"{\"kind\":\"speaker\",\"id\":\"new\",\"name\":\"name.new\"}\n"}]}
```

`base:null` bedeutet *muss noch fehlen*. Für Änderungen/Löschungen ist der gelesene SHA-256 erforderlich, zum Löschen `delete:true`. JSON im Editor einfügen oder Datei laden → vergleichen → mit der Engine prüfen → ausdrücklich akzeptieren. Für die Textdateioperationen Erstellen/Verschieben/Löschen gibt es Vorschlags-Schaltflächen. Ein rückgängig zu machender gespeicherter Vorgang wird ebenfalls als neuer Kandidat gegen den aktuellen Stand geprüft. Git-Status ist eine optionale, rein lesende Ansicht; Commit, Push, Merge und Deployment erfolgen außerhalb des Editors.

## Speicher und Grenzen

Ein lokales Dateisystem mit atomarem `rename` und `flock` wird vorausgesetzt. Alle Instanzen, die dasselbe Projekt bearbeiten, müssen denselben Engine-Pfad und Cache verwenden (gemeinsamer Projektlock). Der Cache liegt außerhalb des Projekts unter `cache` in der Webkonfiguration bzw. `GOLDDOS_CACHE` beim CLI-Start (sonst im PHP-Temp-Verzeichnis); Blobs sind nach SHA-256 dedupliziert. 256 MiB pro Ressource, 1 GiB pro Paket, 8192 Paketpfade, 2 GiB eindeutige Cache-Bytes, maximal 512 aktuelle Entwurfstickets, 4 MiB pro Textdefinition. Gespeicherte Revisionen und Undo-Belege bleiben erhalten, solange der Cache besteht. Cache nur bei gestopptem Dienst bereinigen; dadurch verfallen Verlauf und Vorschau-URLs, nicht die Quelldateien. Normale Backups bleiben sinnvoll.

Saves erhalten BOM, Zeilenenden, Besitzer/Gruppe und normale Modusbits. Eine Mehrdateiänderung wird protokolliert und bei Fehler oder unterbrochener Arbeit zurückgenommen. Hat ein externes Programm inzwischen weitergeschrieben, hält die Wiederherstellung an, statt dessen Arbeit zu ersetzen. Unabhängige Editoren nehmen nicht an `flock` teil: Die sehr kurze Lücke zwischen Vergleich und POSIX-Umbenennung bleibt. Keine Zusage für Netzlaufwerke, spezielle ACLs oder Stromausfallsicherheit des Datenträgers.

## Abnahme und CI

Vertragsbasis: `golddos-engine/main` bei `ec55d6beb926d765c71ad9f975cef0e63afb3bfc`, Schema-Sets `1.0.0`–`1.8.0`, Preview-Protokoll `1`. Siehe **[Abnahmestand je PDF-Abschnitt](docs/abnahme-5.4.md)** für getestete Fälle, Grenzen und ausstehende menschliche Abnahme.

```sh
export GOLDDOS_ENGINE="/pfad/zur/engine"
php tests/storage.php
php tests/locales.php
php tests/handbook.php  # Inhalte, Themenadressen und Querverweise aller Sprachen; ohne Engine
python3 tests/startup.py
python3 tests/browser.py
python3 tests/workflows.py
python3 tests/assets.py
python3 tests/design.py
python3 tests/story.py  # benötigt eine Engine mit Schema 1.9
python3 tests/chapter_overview.py  # Kapitel umordnen, Startkapitel wählen, speichern und neu laden
python3 tests/chapter_detail.py  # Zweites Kapitel, Sprachen, Facheditoren und regulärer Testlauf
python3 tests/chapter_scenes.py  # Startsituationen, Zuordnungen und Rückweg zu den Übergängen
python3 tests/chapter_profiles.py  # Profilentwurf, regulärer Einstieg und Engine-Vorschau mit/ohne Schlüssel
python3 tests/chapter_inventory.py # Inventar zuordnen, Besitzer festlegen und eine Kombination in beiden Reihenfolgen spielen
python3 tests/chapter_puzzles.py   # Kapitelzuordnung und Lösungsversuche vor und nach einer gespeicherten Ablaufänderung
python3 tests/chapter_goals.py     # Ziel-/Belohnungskennungen, Auslöser-Rückwege und beide Enden in der Engine
python3 tests/chapter_values.py    # Typisierte Anfangswerte, Geltungsbereiche, Verwendungen und Profilüberschreibung
python3 tests/navigation.py  # Browser-Zurück/Vorwärts, Direktadressen und Entwurfsschutz
python3 tests/languages.py  # Studio-Sprache wechseln, Spieltext-Entwurf behalten (Schema 1.9)
python3 tests/handbook.py   # Lesewege, Sprachwechsel, Studio-Links und offener Entwurf
python3 tests/editors.py    # Elf Editoren, Kontextwechsel und spielbarer Dialogzweig (Schema 1.9)
python3 tests/game_settings.py  # Mehrsprachiger Entwurf, HUD, Speicherplätze und Browserverlauf
python3 tests/web_settings.py   # Web-Metadaten und portabler Engine-Export (Engine 1.10, node im PATH)
```

Nur die optionalen Browser-/CI-Tests benötigen Python 3 (Standardbibliothek) und einen nativen WebDriver. Standard: Firefox/`geckodriver` (`GECKODRIVER`). Alternativ `STUDIO_BROWSER=chromium` mit `CHROMEDRIVER`, optional `CHROME_BINARY`, oder `STUDIO_BROWSER=webkit` mit `WEBKITDRIVER`/WebKitGTK MiniBrowser. Die Tests arbeiten mit temporären Kopien; keine Schreibvorgänge am Engine-Checkout. Browser und Driver werden nicht mit Studio gestartet.

`STUDIO_TEST_HOST=apache python3 tests/browser.py` testet die kopierte Webinstallation unter `/studio/` statt des CLI-Starters. Dieselbe Auswahl funktioniert u. a. für `tests/handbook.py`, `tests/workflows.py` und `tests/assets.py`. Dieser optionale Testhost nutzt als normaler Benutzer ein separates Apache mit mod_php im Debian-Modulpfad und einem freien Loopback-Port.

Für eine laufende Studio-Instanz, ohne Öffnen des Editors:

```sh
python3 tests/ci.py http://localhost:8000 --profile prototype --scope scene:a
python3 tests/ci.py http://localhost:8000 --profile production --scenarios --export rc-1
```

Bei der Webinstallation stattdessen die normale Studio-URL übergeben, z. B. `http://DEIN-SERVER/studio/`.

JSON auf stdout; Exit `0` bestanden, `1` fehlgeschlagen bzw. unbestätigt, `2` Bedien-/Infrastrukturfehler. Auch hier läuft der Validator **im Browser des CI-Clients**, nicht als Dienst auf dem PHP-Server. Unter „Prüfbericht → Automatische Spielszenarien“ lässt sich eine Liste wie diese hinterlegen:

```json
[{"name":"Exit opens","chapter":"chapter:one","profile":"profile:fresh","scene":"scene:a","steps":[{"click":"Schalter betätigen"},{"click":"Nach Raum B"},{"pointer":"/context/scene","equals":"scene:b"}]}]
```

`click` betätigt eine beschriftete Schaltfläche in der tatsächlichen Engine. `visible` prüft angezeigten Text, `pointer` prüft `engine.inspect()`. Gespeicherte Fälle laufen getrennt vom Bearbeitungstab; bei geänderter Szenariodefinition verfällt der alte Beleg. Für andere Spiele/Sprachen sind eigene Fälle erforderlich.
