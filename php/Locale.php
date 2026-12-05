<?php
declare(strict_types=1);
namespace Studio;

// These catalogues belong to Studio. Project locale files are never consulted.
function uiLanguage(): string {
    $language = $_SERVER['HTTP_X_STUDIO_LANGUAGE'] ?? $_COOKIE['golddos_studio_ui'] ?? 'de';
    return in_array($language, ['de', 'en'], true) ? $language : 'de';
}

function uiCatalogue(string $language, string $feature): array {
    static $files = [];
    return $files[$language][$feature] ??= json_decode(
        file_get_contents(dirname(__DIR__)."/app/locales/$language/$feature.json"),
        true, 512, JSON_THROW_ON_ERROR
    );
}

function uiBundle(string $language): array {
    $bundle = [];
    foreach (glob(dirname(__DIR__)."/app/locales/$language/*.json") as $file) {
        $feature = basename($file, '.json');
        $bundle[$feature] = uiCatalogue($language, $feature);
    }
    return $bundle;
}

function ui(string $key, array $values = []): string {
    [$feature, $name] = explode('.', $key, 2);
    $message = uiCatalogue(uiLanguage(), $feature)[$name];
    $tokens = [];
    foreach ($values as $k => $v) $tokens['{'.$k.'}'] = $v;
    return strtr($message, $tokens);
}

function escaped(string $s): string {
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** Render the Studio's own marked HTML slots, including labels before JS starts. */
function servePage(string $file): never {
    $page = str_replace('lang="{ui}"', 'lang="'.uiLanguage().'"', file_get_contents($file));
    $page = preg_replace_callback('~\bdata-t-(aria-label|title|alt|placeholder)="([\w.-]+)"~',
        fn($m) => $m[0].' '.$m[1].'="'.escaped(ui($m[2])).'"', $page);
    $page = preg_replace_callback('~\bdata-t="([\w.-]+)"[^<>]*>~',
        fn($m) => $m[0].escaped(ui($m[1])), $page);
    header('Content-Type: text/html; charset=utf-8');
    header('Content-Language: '.uiLanguage());
    echo $page;
    exit;
}
