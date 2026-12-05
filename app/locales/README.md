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
| Story-Bibliothek und Formulare | `story.json`, `chapters.json`, `places.json`, `figures.json`, `dialogue.json` |
| Szenenfläche, Medien und Textbearbeitung | `scene.json`, `media.json`, `texts.json` |
| Dateien, Prüfung, Freigabe und Verlauf | `files.json`, `validation.json`, `diagnostics.json`, `review.json` |
| Vorschau, Spielszenarien und Export | `preview.json`, `scenario.json`, `export.json` |
| Anzeigenamen für Status- und Typwerte | `labels.json` |
| PHP-Einrichtung und Dateifehler | `server.json` |

**Wortlaut ändern:** Nur den Wert rechts vom Doppelpunkt bearbeiten. Platzhalter wie `{name}` dürfen umgestellt werden, heißen aber in beiden Sprachen gleich. Nach dem Neuladen liest PHP die Dateien direkt.

**Eine Sprache hinzufügen:** `en/` kopieren, den neuen Ordner nach dem Sprachcode benennen (z. B. `fr/`) und die Werte übersetzen. In `languages.json` den Eigennamen eintragen, z. B. `"fr": "Français"`. Damit ist die Sprache im Dropdown wählbar. `php tests/locales.php` prüft alle eingetragenen Sprachen.

**Ein neues Feld hinzufügen:** Den Schlüssel in beiden Sprachen anlegen. In einer HTML-Beschriftung genügt z. B. `<button data-t="story.addChapter"></button>`; für Attribute gibt es `data-t-aria-label`, `data-t-title`, `data-t-placeholder` und `data-t-alt`. In einem Dialog steht `t('story.addChapter')`, bei variablen Texten z. B. `t('scene.location', {name})`. Die Darstellung verwendet Text, kein HTML aus Sprachdateien. Optional prüft `php tests/locales.php` die Schlüssel und Platzhalter.

Spieltexte gehören in die im **Projektmanifest** angegebenen Sprachdateien. Figuren- und Szenennamen, Dateipfade, Schemawerte und technische Originalmeldungen der Engine sind keine Studio-Übersetzungen. `diagnostics.json` enthält ergänzende Hinweise zu häufigen Engine-Meldungen.
