<?php
declare(strict_types=1);
namespace Studio;
require_once __DIR__.'/Locale.php';

function languageButtons(string $current): string {
    $buttons = [];
    foreach (uiLanguages() as $code => $name) {
        $tag = escaped($code);
        $selected = $code === $current ? ' aria-current="true"' : '';
        $buttons[] = "<button class=\"menu-entry\" type=\"submit\" name=\"ui\" value=\"$tag\" lang=\"$tag\"$selected>".escaped($name).'</button>';
    }
    return implode("\n", $buttons);
}

/** Render Studio-owned markup. Apply both personal preferences before first paint. */
function servePage(string $file, string $setupError = '', array $slots = []): never {
    $language = uiLanguage();
    $theme = $_COOKIE['golddos_studio_theme'] ?? 'dark';
    if (!in_array($theme, ['dark','light','system'], true)) $theme = 'dark';
    $page = file_get_contents($file);
    foreach (['brand', 'preferences'] as $name) {
        $slot = "<!-- $name -->";
        if (str_contains($page, $slot)) {
            $fragment = file_get_contents(dirname(__DIR__)."/app/fragments/$name.html");
            if ($name === 'preferences') {
                $fragment = strtr($fragment, [
                    '<!-- language-name -->'=>escaped(uiLanguages()[$language]),
                    '<!-- language-buttons -->'=>languageButtons($language),
                    '<!-- theme-name -->'=>escaped(ui('shell.theme'.ucfirst($theme))),
                    "value=\"$theme\""=>"value=\"$theme\" aria-current=\"true\"",
                ]);
            }
            $page = str_replace($slot, $fragment, $page);
        }
    }
    $page = strtr($page, ['lang="{ui}"'=>'lang="'.escaped($language).'"', 'data-theme="{theme}"'=>'data-theme="'.$theme.'"']);
    $page = preg_replace_callback('~\bdata-t-(aria-label|title|alt|placeholder)="([\w.-]+)"~',
        fn($m) => $m[0].' '.$m[1].'="'.escaped(ui($m[2])).'"', $page);
    $page = preg_replace_callback('~\bdata-t="([\w.-]+)"[^<>]*>~',
        fn($m) => $m[0].escaped(ui($m[1])), $page);
    header('Content-Type: text/html; charset=utf-8');
    header('Content-Language: '.$language);
    // Insert server-rendered slots last, so user text never becomes template markup.
    echo strtr($page, ['<!-- setup-error -->'=>escaped($setupError)] + $slots);
    exit;
}
