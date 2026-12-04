<?php
declare(strict_types=1);
use function Studio\{demand, directory, removeTree, within, absoluteTarget};
use Studio\{Workspace,Store,Project};
require_once __DIR__.'/php/Project.php';
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
try {
    $engine=getenv('GOLDDOS_ENGINE') ? realpath(getenv('GOLDDOS_ENGINE')) : false;
    if (($argv[1]??null)==='--create') {
        demand($engine && isset($argv[2]),'CREATE','Usage: GOLDDOS_ENGINE=... php studio.php --create NEW_DIRECTORY');
        $dest=absoluteTarget($argv[2]); $source="$engine/web/content-test";
        demand(!within($dest,$engine) && !within($dest,__DIR__) && is_dir(dirname($dest)) && !file_exists($dest),'CREATE','Choose a new directory outside the installations.');
        $staging=dirname($dest).'/.studio-new-'.bin2hex(random_bytes(6));directory($staging);
        $scratch=sys_get_temp_dir().'/studio-create-'.bin2hex(random_bytes(6));
        try {
            $s=new Store($scratch);$p=new Project(new Workspace($source),$s,$engine,null);
            $c=$p->prepare();$r=$s->record('candidates',$c['ticket']);$files=$r['files'];$files['manifest.json']=$r['original'];
            foreach ($files as $name=>$id) {directory(dirname("$staging/$name"));demand(copy($s->blob($id),"$staging/$name"),'CREATE','Copy failed.');}
            demand(!file_exists($dest) && rename($staging,$dest),'CREATE','Cannot finish project creation.');
        } finally { if(is_dir($staging))removeTree($staging);if(is_dir($scratch))removeTree($scratch); }
        $argv[1]=$dest;
    }
    $root=realpath($argv[1]??getenv('GOLDDOS_PROJECT') ?: '/nonexistent');
    demand($root && is_dir($root),'NO_PROJECT','Usage: php studio.php "/path/to/Content Project"');
    if (getenv('GOLDDOS_ENGINE')) {
        demand($engine && is_file("$engine/web/contracts/validate.js") && !within($root,$engine) && !within($engine,$root),
            'ENGINE_PATH','Select a trusted Engine installation and a separate, editable Content Project.');
        putenv("GOLDDOS_ENGINE=$engine");
    }
    $host=getenv('GOLDDOS_HOST') ?: '0.0.0.0'; $port=getenv('GOLDDOS_PORT'); $port=$port===false?'8000':$port;
    demand(filter_var(trim($host,'[]'),FILTER_VALIDATE_IP) || filter_var($host,FILTER_VALIDATE_DOMAIN,FILTER_FLAG_HOSTNAME),'HOST','Invalid GOLDDOS_HOST.');
    demand(ctype_digit($port) && (int)$port<=65535,'PORT','Invalid GOLDDOS_PORT.');
    $bind=str_contains($host,':')?'['.trim($host,'[]').']':$host;
    if ((int)$port===0) {
        $probe=stream_socket_server("tcp://$bind:0"); demand((bool)$probe,'PORT','Cannot allocate port.');
        $addr=stream_socket_get_name($probe,false); $port=substr($addr,strrpos($addr,':')+1); fclose($probe);
    }
    putenv("GOLDDOS_PROJECT=$root");
    $browser=in_array($host,['0.0.0.0','::'],true)?gethostname():$bind;
    echo "GoldDOS Studio · $root\nhttp://$browser:$port/ · listening on $bind:$port\n";
    // Replace the launcher so Ctrl+C/signals reach PHP's own HTTP server.
    pcntl_exec(PHP_BINARY,['-d','display_errors=0','-d','post_max_size=258M','-S',"$bind:$port",'-t',__DIR__.'/app',__DIR__.'/php/Router.php']);
    throw new RuntimeException('Cannot start PHP HTTP server.');
} catch (Throwable $e) { fwrite(STDERR,$e->getMessage()."\n"); exit(1); }
