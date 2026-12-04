<?php
// Auf dem Webserver als studio.config.php neben index.php ablegen.
// Dateisystempfade auf dem Server, keine Browser-URLs.
return [
    'project' => '/srv/golddos/mein-content-projekt', // lesen und schreiben
    'engine'  => '/srv/golddos/golddos-engine',      // nur lesen, enthält web/ und dev/
    // 'export' => '/srv/golddos/exports',            // optional: bestehender, schreibbarer Ordner
    // 'cache' => '/var/tmp/golddos-studio',         // sonst PHP-Temp-Verzeichnis
];
