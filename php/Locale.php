<?php
declare(strict_types=1);
namespace Studio;

// These catalogues belong to Studio. Project locale files are never consulted.
function uiLanguages(): array {
    static $languages;
    return $languages ??= json_decode(file_get_contents(dirname(__DIR__).'/app/locales/languages.json'), true, 512, JSON_THROW_ON_ERROR);
}

function supportsUiLanguage(mixed $language): bool {
    return is_string($language) && isset(uiLanguages()[$language]);
}

function uiLanguage(): string {
    $language = $_SERVER['HTTP_X_STUDIO_LANGUAGE'] ?? $_COOKIE['golddos_studio_ui'] ?? 'de';
    return supportsUiLanguage($language) ? $language : 'de';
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
