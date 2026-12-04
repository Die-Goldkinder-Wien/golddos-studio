<?php
declare(strict_types=1);

// DirectoryIndex on an existing PHP webserver. All virtual resources are
// children of the same script, so native ES module URLs need no rewrite rules.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$script = $_SERVER['SCRIPT_NAME'];
$studioRoute = $_SERVER['PATH_INFO'] ?? '';
if ($studioRoute === '' && str_starts_with($path, $script.'/')) {
    $studioRoute = rawurldecode(substr($path, strlen($script)));
}
if ($studioRoute === '') {
    header('Location: ./index.php/'.(isset($_SERVER['QUERY_STRING']) && $_SERVER['QUERY_STRING'] !== '' ? '?'.$_SERVER['QUERY_STRING'] : ''), true, 307);
    exit;
}
require __DIR__.'/php/Router.php';
