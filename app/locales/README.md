# Studio-Übersetzungen

`de/` und `en/` enthalten dieselben UTF-8-JSON-Dateien. Der Dateiname ist der Bereich, der Schlüssel bezeichnet den Text. Beispiel **`story.addChapter`**:

| Datei | Eintrag |
|---|---|
| `de/story.json` | `"addChapter": "Kapitel anlegen"` |
| `en/story.json` | `"addChapter": "Create chapter"` |

**Wo suche ich?**

| Bereich | Dateien |
|---|---|
| Menüs, Navigation, Speichern und Hilfe | `shell.json`, `common.json`, `guide.json` |
| Handbuch: Navigation, Suche und Beschriftungen | `handbook.json` |
| Handbuch: Kapitel, Erklärungen und Beispiele | `handbook/*.json` (eine Datei pro Kapitel) |
| Story-Bibliothek und Formulare | `story.json`, `chapters.json`, `places.json`, `figures.json`, `dialogue.json` |
| Editorwahl, Rücksprünge und Animationen | `editors.json` |
| Figurensteckbrief, Gegenstände und Gesprächsverläufe | `characters.json`, `objects.json`, `conversations.json` |
| Ablauf-, Bedingungs- und Rätselbearbeitung, Detailseiten | `rules.json` |
| Klickflächen, Eingänge und Gehbereich | `stage.json` |
| Szenenfläche, Medien und Textbearbeitung | `scene.json`, `media.json`, `texts.json` |
| Dateien, Prüfung, Freigabe und Verlauf | `files.json`, `validation.json`, `diagnostics.json`, `review.json` |
| Vorschau, Spielszenarien und Export | `preview.json`, `scenario.json`, `export.json` |
| Anzeigenamen für Status- und Typwerte | `labels.json` |
| PHP-Einrichtung und Dateifehler | `server.json` |

**Wortlaut ändern:** Nur den Wert rechts vom Doppelpunkt bearbeiten. Platzhalter wie `{name}` dürfen umgestellt werden, heißen aber in beiden Sprachen gleich. Nach dem Neuladen liest PHP die Dateien direkt.

**Eine Sprache hinzufügen:** `en/` einschließlich `handbook/` kopieren, den neuen Ordner nach dem Sprachcode benennen (z. B. `fr/`) und die Werte übersetzen. In `languages.json` den Eigennamen eintragen, z. B. `"fr": "Français"`. Damit ist die Sprache im Dropdown wählbar. `php tests/locales.php` prüft die Beschriftungen, `php tests/handbook.php` die Kapitel und Verweise aller eingetragenen Sprachen.

**Handbuch übersetzen:** Dateiname und Themenschlüssel sind Teil der Adresse und bleiben in jeder Sprache gleich. Beispiel: In `handbook/world.json` verweist `[Schauplatz](location)` auf dieselbe Erklärung wie `[location](location)` in der englischen Fassung. Übersetze den sichtbaren Text in den eckigen Klammern; das Ziel in den runden Klammern bleibt gleich. Diese Verweise funktionieren in Einleitung, Schrittfolge, Begriffserklärungen, Beispielen und Verständnisfrage samt Antwort. Für Titel und Leitfragen genügt reiner Text. Unter `aliases` stehen die landesüblichen Suchbegriffe, z. B. „Charakter“ für „Figur“. Sie erscheinen zugleich im A–Z. Die Kapiteldateien werden nur im Handbuch geladen.

**Ein neues Feld hinzufügen:** Den Schlüssel in beiden Sprachen anlegen. In einer HTML-Beschriftung genügt z. B. `<button data-t="story.addChapter"></button>`; für Attribute gibt es `data-t-aria-label`, `data-t-title`, `data-t-placeholder` und `data-t-alt`. In einem Dialog steht `t('story.addChapter')`, bei variablen Texten z. B. `t('scene.location', {name})`. Die Darstellung verwendet Text, kein HTML aus Sprachdateien. Optional prüft `php tests/locales.php` die Schlüssel und Platzhalter.

Spieltexte gehören in die im **Projektmanifest** angegebenen Sprachdateien. Figuren- und Szenennamen, Dateipfade, Schemawerte und technische Originalmeldungen der Engine sind keine Studio-Übersetzungen. `diagnostics.json` enthält ergänzende Hinweise zu häufigen Engine-Meldungen.
