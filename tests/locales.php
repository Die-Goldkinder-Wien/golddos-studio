<?php
declare(strict_types=1);
require_once __DIR__.'/../php/Locale.php';

// Translator check: missing labels or a renamed {parameter} should identify the exact key.
function signatures(string $language): array {
    $keys = [];
    foreach (Studio\uiBundle($language) as $feature => $table) {
        foreach ($table as $name => $text) {
            $key = "$feature.$name";
            if (!is_string($text) || trim($text)==='') throw new RuntimeException("$language: $key");
            preg_match_all('/\{(\w+)\}/', $text, $matches);
            $parameters = array_unique($matches[1]);
            sort($parameters);
            $keys[$key] = implode(', ', $parameters);
        }
    }
    ksort($keys);
    return $keys;
}
$de = signatures('de');
if (!$de || !Studio\supportsUiLanguage('de')) throw new RuntimeException('Missing default catalogue: de');
foreach (Studio\uiLanguages() as $code => $name) {
    if (!preg_match('/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/D',$code) || !is_string($name) || trim($name)==='') {
        throw new RuntimeException("Invalid language entry: $code");
    }
    $keys = signatures($code);
    $different = array_diff_assoc($de, $keys) + array_diff_assoc($keys, $de);
    if ($different) throw new RuntimeException("$code: catalogue mismatch: ".implode(', ', array_keys($different)));
}
foreach ([...glob(__DIR__.'/../app/*.html'), ...glob(__DIR__.'/../app/fragments/*.html')] as $file) {
    preg_match_all('/\bdata-t(?:-[a-z-]+)?="([^"]+)"/', file_get_contents($file), $matches);
    foreach ($matches[1] as $key) if (!isset($de[$key])) throw new RuntimeException("$file: $key");
}
echo 'PASS: matching keys and parameters for ',implode(', ', array_keys(Studio\uiLanguages())),' (',count($de),").\n";
