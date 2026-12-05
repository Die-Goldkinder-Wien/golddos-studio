<?php
declare(strict_types=1);
namespace Studio;
require_once __DIR__.'/Locale.php';

function languageOptions(string $current): string {
    $options = [];
    foreach (uiLanguages() as $code => $name) {
        $tag = escaped($code);
        $selected = $code === $current ? ' selected' : '';
        $options[] = "<option value=\"$tag\" lang=\"$tag\"$selected>".escaped($name).'</option>';
    }
    return implode("\n", $options);
}

/** Render Studio-owned markup. Apply both personal preferences before first paint. */
function servePage(string $file, string $setupError = ''): never {
    $language = uiLanguage();
    $theme = $_COOKIE['golddos_studio_theme'] ?? 'dark';
    if (!in_array($theme, ['dark','light','system'], true)) $theme = 'dark';
    $page = file_get_contents($file);
    foreach (['brand', 'preferences'] as $name) {
        $slot = "<!-- $name -->";
        if (str_contains($page, $slot)) {
            $fragment = file_get_contents(dirname(__DIR__)."/app/fragments/$name.html");
            if ($name === 'preferences') {
                $fragment = str_replace("value=\"$theme\"", "value=\"$theme\" selected", $fragment);
                $fragment = str_replace('<!-- language-options -->', languageOptions($language), $fragment);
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
    echo str_replace('<!-- setup-error -->', escaped($setupError), $page);
    exit;
}
