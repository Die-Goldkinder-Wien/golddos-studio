# GoldDOS Studio

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="app/brand/GoldDOS-Studio-dark.svg">
    <img src="app/brand/GoldDOS-Studio-light.svg" alt="GoldDOS Studio" width="720">
  </picture>
</p>

## Installation & Configuration

Use a Linux web server with PHP 8.2 or later. Configure it to pass paths such as `index.php/api/project` to PHP (`PATH_INFO`).

1. Download the [Studio ZIP](https://github.com/Die-Goldkinder-Wien/golddos-studio/archive/refs/heads/main.zip) and copy `index.php`, `app/`, and `php/` to `/var/www/html/studio/`.
2. Save the [configuration template](studio.config.example.php) as `studio.config.php` next to `index.php`. Set these paths to absolute directories on the server:
   - `project`: Your working copy of the game, including `manifest.json`. PHP needs read and write access.
   - `engine`: The [GoldDOS Engine](https://github.com/philippklinz/golddos-engine) directory containing `web/` and `dev/`. PHP only needs read access.
   - `export` (optional): An existing, writable directory for exported games.
   - `cache` (optional): A writable directory for persistent edit history. Defaults to PHP’s temporary directory.
3. Keep the project, cache, and export directories outside the web root. Restrict access to your team: anyone who can open Studio can edit the game.
4. Open `http://YOUR-SERVER/studio/`.

## Credits

- [GoldDOS Engine](https://github.com/philippklinz/golddos-engine) provides the project schemas, validator, and game preview.
- [LiberationFontsWeb](https://github.com/philippklinz/LiberationFontsWeb/tree/991e89ba225875d100b5bc4048626e8b6ac93927) provides the bundled Liberation Sans Web, Mono Web, and Serif Web fonts. [Contributors](app/fonts/liberation/AUTHORS) · [SIL Open Font License 1.1](app/fonts/liberation/LICENSE).
