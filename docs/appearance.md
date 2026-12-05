# Studio-Design pflegen

Grundlage ist der **GoldDOS Visual Style Guide** (Modern Objectivity). Die Oberfläche nutzt einen 4‑px-Abstandsrhythmus, rechte Winkel, 44‑px-Bedienelemente und Gold `#D7A20E` für Marke, Auswahl und Hauptaktion. Bereit, Warnung und Fehler haben eigene Statusfarben und Textbeschriftungen.

| Änderung | Ort |
|---|---|
| Farben, Kontrast, Typografie, Wortmarke | `app/styles/brand.css` |
| Buttons, Eingaben, Fokus, Dialoge | `app/styles/controls.css` |
| Kopfzeile, Navigation, Inspektor, responsive Aufteilung | `app/styles/shell.css` |
| Klappmenüs für Befehle, Editoren, Sprache und Farbschema | `app/styles/menus.css`, `app/menus.js` |
| Szenenfläche, Medien, Texte, Dateiansicht | `app/styles/workspace.css` |
| Story-Bibliothek und Formulare | `app/styles/story.css` |
| Handbuch: Lesespalte, Beispiele, Inhaltsverzeichnisse und Suche | `app/styles/handbook.css` |

Die Farbpaare in `light-dark(hell, dunkel)` halten beide Fassungen einer Rolle beieinander. Kleine Schrift auf hellen Flächen verwendet einen dunkleren Goldton; auf goldenen Schaltflächen steht dunkle Schrift. Das jeweils zur Fläche passende **Studio-SVG** erscheint unbeschnitten und ohne Farbfilter. Die Dateien in `app/brand/` sind Originale; `app/fragments/brand.html` wird an allen Studio-Einstiegspunkten verwendet.

**Schriften:** Sans für Bedienung und Labels, Mono für Kennungen, Status und Quelltext, Serif für Spieltext und Dialogzeilen. Die drei Familien in `app/fonts/liberation/` stammen unverändert aus [LiberationFontsWeb, Stand `991e89b`](https://github.com/philippklinz/LiberationFontsWeb/tree/991e89ba225875d100b5bc4048626e8b6ac93927). Enthalten sind die zugehörigen CSS-Dateien, ihre WOFF2-Teilschriften sowie `LICENSE` und `AUTHORS`. Der Browser lädt die benötigten Schriftschnitte vom Studio-Server.

**Darstellung pro Person:** `php/Page.php` setzt das gespeicherte Schema vor dem ersten Zeichnen der Seite. `app/preferences.js` wechselt es direkt am Studio-Element und merkt die Wahl im Cookie `golddos_studio_theme`. Im Systemmodus reagiert CSS auf das Farbschema des Geräts. Sprache und Farbschema verwenden dieselben rahmenlosen Menüauslöser; ihre zugänglichen Namen stehen in den Sprachdateien.
