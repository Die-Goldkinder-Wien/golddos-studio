# GoldDOS Studio

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="app/brand/GoldDOS-Studio-dark.svg">
  <img src="app/brand/GoldDOS-Studio-light.svg" alt="GoldDOS Studio" width="360">
</picture>

## Installation & Konfiguration

Du brauchst einen Linux-Webserver mit PHP 8.2 oder neuer, der Pfade wie `index.php/api/project` an PHP weitergibt (`PATH_INFO`).

1. Kopiere `index.php` sowie die Ordner `app/` und `php/` aus dem [Studio-ZIP](https://github.com/philippklinz/golddos-studio/archive/refs/heads/main.zip) nach `/var/www/html/studio/`.
2. Speichere die [Konfigurationsvorlage](studio.config.example.php) als `studio.config.php` neben `index.php`. Trage dort die absoluten Pfade auf dem Server ein:
   - `project`: Arbeitskopie deines Spiels mit `manifest.json`. PHP braucht Lese- und Schreibrechte.
   - `engine`: Verzeichnis der [GoldDOS Engine](https://github.com/philippklinz/golddos-engine) mit `web/` und `dev/`. Leserechte genügen.
   - Optional: `export` für einen vorhandenen, beschreibbaren Ausgabeordner; `cache` für einen dauerhaften Änderungsverlauf. Ohne `cache` nutzt Studio das PHP-Temp-Verzeichnis.
3. Lege Projekt, Cache und Export außerhalb des Webroots ab. Beschränke den Zugriff auf dein Team: Wer Studio erreicht, kann das Spiel bearbeiten.
4. Öffne `http://DEIN-SERVER/studio/`.

## Quellen

- [GoldDOS Engine](https://github.com/philippklinz/golddos-engine) – Projektschemas, Validator und Spielvorschau.
- [LiberationFontsWeb](https://github.com/philippklinz/LiberationFontsWeb/tree/991e89ba225875d100b5bc4048626e8b6ac93927) – die mitgelieferten Schriften Liberation Sans Web, Mono Web und Serif Web. [Mitwirkende](app/fonts/liberation/AUTHORS) · [SIL Open Font License 1.1](app/fonts/liberation/LICENSE).
