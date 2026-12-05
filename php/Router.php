<?php
declare(strict_types=1);
namespace Studio;
require_once __DIR__.'/Project.php';
require_once __DIR__.'/Page.php';

if (!isset($studioRoute) && PHP_SAPI !== 'cli-server') { http_response_code(404); exit; }
ini_set('display_errors','0');
set_error_handler(static function(int $level,string $message) {
    if (error_reporting() & $level) throw new \ErrorException($message,0,$level);
    return false;
});
function respond(mixed $value): never {
    header('Content-Type: application/json; charset=utf-8'); echo json($value); exit;
}
function serveFile(string $f,string $name,bool $content=false): never {
    demand(is_file($f),'NOT_FOUND','server.resourceMissing',404,$name);
    $ext=strtolower(pathinfo($name,PATHINFO_EXTENSION));
    $type=['html'=>'text/html','js'=>'text/javascript','mjs'=>'text/javascript','css'=>'text/css','json'=>'application/json',
        'svg'=>'image/svg+xml','png'=>'image/png','jpg'=>'image/jpeg','jpeg'=>'image/jpeg','gif'=>'image/gif','webp'=>'image/webp',
        'wav'=>'audio/wav','mp3'=>'audio/mpeg','ogg'=>'audio/ogg','glb'=>'model/gltf-binary','woff2'=>'font/woff2','woff'=>'font/woff',
        'ttf'=>'font/ttf','otf'=>'font/otf','txt'=>'text/plain'][$ext]??'application/octet-stream';
    if ($content) {
        header("Content-Security-Policy: sandbox; default-src 'none'");
        if (in_array($ext,['html','js','mjs'],true)) $type='application/octet-stream';
    }
    header("Content-Type: $type"); header('Content-Length: '.filesize($f)); readfile($f); exit;
}
function body(): array {
    $raw=file_get_contents('php://input',false,null,0,24*1024*1024+1);
    demand(strlen($raw)<=24*1024*1024,'BODY_LIMIT','server.requestSize',413);
    try { $v=json_decode($raw,true,512,JSON_THROW_ON_ERROR); }
    catch (\JsonException) { throw new Problem('BAD_JSON','server.invalidJson'); }
    demand(is_array($v),'BAD_JSON','server.expectedJson'); return $v;
}
function settings(bool $hosted): array {
    if (!$hosted) return [
        'project'=>getenv('GOLDDOS_PROJECT'), 'engine'=>getenv('GOLDDOS_ENGINE'),
        'export'=>getenv('GOLDDOS_EXPORT_DIR') ?: null, 'cache'=>getenv('GOLDDOS_CACHE') ?: null,
    ];
    $file=dirname(__DIR__).'/studio.config.php';
    demand(is_readable($file),'CONFIG','server.configMissing',503);
    $config=require $file;
    demand(is_array($config),'CONFIG','server.configArray',503);
    foreach (['project','engine','export','cache'] as $key) {
        if (isset($config[$key]) && !(is_string($config[$key]) && str_starts_with($config[$key],'/'))) {
            throw new Problem('CONFIG','server.configPath',503,'',['key'=>$key]);
        }
    }
    return $config;
}

try {
    header('Cache-Control: no-store'); header('X-Content-Type-Options: nosniff');
    $route=$studioRoute ?? rawurldecode(parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH));
    $method=$_SERVER['REQUEST_METHOD'];
    if ($method==='GET' && in_array($route,['/','/handbook'],true) && supportsUiLanguage($_GET['ui']??null)) {
        // The handbook and setup share the preference of this Studio installation.
        $path=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);
        setcookie('golddos_studio_ui',$_GET['ui'],['expires'=>time()+31536000,
            'path'=>substr($path,0,strrpos($path,'/')+1),'samesite'=>'Lax']);
        $query=$_GET; unset($query['ui']);
        header('Location: ./'.ltrim($route,'/').($query?'?'.http_build_query($query):''),true,303);
        exit;
    }
    if ($method==='GET' && $route==='/handbook') {
        require_once __DIR__.'/Handbook/Page.php';
        Handbook\show($_GET);
    }
    if ($method==='GET' && preg_match('~^/locales/([a-zA-Z0-9-]+)\.json$~D',$route,$match)) {
        demand(supportsUiLanguage($match[1]),'NOT_FOUND','server.resourceMissing',404);
        respond(uiBundle($match[1]));
    }
    // Installation assets, also available on the setup screen before a project is configured.
    if ($method==='GET' && preg_match('~^/(?:styles/[\w-]+\.css|brand/GoldDOS(?:-Studio)?-(?:dark|light)\.svg|fonts/liberation/[\w-]+(?:\.[\w-]+)?\.(?:woff2|css)|(?:preferences|menus)\.js)$~D',$route)) {
        serveFile(dirname(__DIR__).'/app'.$route,basename($route));
    }
    $config=settings(isset($studioRoute));
    demand(!empty($config['project']),'NO_PROJECT','server.projectMissing');
    $w=new Workspace($config['project']);
    $enginePath=$config['engine'] ?? null;
    $engine=$enginePath ? realpath($enginePath) : '';
    demand(!$enginePath || ($engine && is_file("$engine/web/contracts/validate.js") && is_file("$engine/dev/index.html")),
        'ENGINE_PATH','server.enginePath');
    $cache=absoluteTarget(($config['cache'] ?? sys_get_temp_dir().'/golddos-php').'/'.hash('sha256',$w->root.'|'.$engine));
    $exportDir=$config['export'] ?? null;
    if (isset($studioRoute) && !empty($_SERVER['DOCUMENT_ROOT']) && ($public=realpath($_SERVER['DOCUMENT_ROOT']))) {
        demand(!within($w->root,$public) && !within($public,$w->root) && !within($cache,$public) && (!$exportDir || !within(absoluteTarget($exportDir),$public)),
            'CONFIG','server.outsideWebRoot',503);
    }
    demand(!within($w->root,dirname(__DIR__)) && !within(dirname(__DIR__),$w->root) && (!$engine || (!within($w->root,$engine) && !within($engine,$w->root))),
        'SOURCE_OVERLAP','server.sourceOverlap');
    demand(!within($cache,$w->root) && !within($cache,dirname(__DIR__)) && (!$engine || !within($cache,$engine)),'CACHE_PATH','server.cachePath');
    $s=new Store($cache); $p=new Project($w,$s,$engine,$exportDir);
    $path=$_GET['path']??'';
    if ($method==='GET') {
        if ($engine && preg_match('~^/release-test/([a-zA-Z0-9][a-zA-Z0-9_-]{0,79})/(.*)$~D',$route,$m)) {
            $parent=$p->exportDir?realpath($p->exportDir):false;
            $folder=$parent?"$parent/{$m[1]}/content":'';
            demand($parent && realpath($folder)===$folder && is_file("$folder/manifest.json"),'NOT_FOUND','server.noRelease',404);
            $name=$m[2]?:'index.html'; Workspace::relative($name);
            if (str_starts_with($name,'content/')) serveFile((new Workspace($folder))->path(substr($name,8)),$name,true);
            demand($name==='index.html'||preg_match('~^(engine|contracts|vendor)/~',$name),'NOT_FOUND','server.noRuntime',404);
            $f=realpath("$engine/web/$name");demand($f && within($f,"$engine/web"),'NOT_FOUND','server.runtimeMissing',404);
            serveFile($f,$name);
        }
        if ($route==='/api/project') { $s->locked(fn()=>$p->recover()); respond(['name'=>basename($w->root),'project'=>is_file($w->path('manifest.json'))||is_file("$cache/recognised"),
            'engine'=>(bool)$engine,'exportDirectory'=>$p->exportDir]); }
        if ($route==='/api/files') respond($w->list($path));
        if ($route==='/api/document') respond($w->read($path));
        if ($route==='/api/fingerprint') { $f=$w->path($path); respond(['revision'=>is_file($f)?hash_file('sha256',$f):null]); }
        if ($route==='/api/metadata') {
            $f=$w->path('.golddos-studio.json',true);
            $legacy=$w->root.'/.golddos-asset-notes.json';
            $raw=is_file($f)?file_get_contents($f):null;
            $data=$raw===null?(is_file($legacy) && !is_link($legacy)?document(file_get_contents($legacy),'asset notes'):(object)[]):document($raw,'Studio metadata');
            respond(['revision'=>$raw===null?null:hash('sha256',$raw),'data'=>$data]);
        }
        if ($route==='/api/history') {
            $rows=[];
            foreach (glob("$cache/history/*.json") as $f) {
                $r=json_decode(file_get_contents($f),true); $rows[]=['id'=>basename($f,'.json'),'time'=>$r['time'],'paths'=>array_column($r['changes'],0)];
            }
            usort($rows,fn($a,$b)=>$b['time']<=>$a['time']); respond($rows);
        }
        if ($route==='/api/git-status') {
            if (!file_exists($w->root.'/.git')) respond(['status'=>ui('server.noGit'),'repository'=>false]);
            $proc=proc_open(['git','--no-optional-locks','-C',$w->root,'status','--short','--branch'],[1=>['pipe','w'],2=>['pipe','w']],$pipes);
            $status=stream_get_contents($pipes[1]); fclose($pipes[1]); $err=stream_get_contents($pipes[2]); fclose($pipes[2]);
            respond(['status'=>proc_close($proc)===0?$status:$err]);
        }
        if (preg_match('~^/(candidate|dev/published)/([0-9a-f]{32,64})/(.+)$~D',$route,$m)) {
            $c=$s->record($m[1]==='candidate'?'candidates':'published',$m[2]);
            $id=$m[3]==='manifest.json' && isset($_GET['source'])?$c['original']:($c['files'][$m[3]]??null);
            demand($id!==null,'NOT_FOUND','server.notInRevision',404,$m[3]); serveFile($s->blob($id),$m[3],true);
        }
        if ($route==='/dev/config.json') {
            demand(is_file("$cache/active.json"),'NO_PREVIEW','server.noPreview',404);
            $active=json_decode(file_get_contents("$cache/active.json"),true);
            $https=!empty($_SERVER['HTTPS']) && strtolower($_SERVER['HTTPS'])!=='off';
            respond($active+['allowedOrigins'=>[($https?'https':'http').'://'.$_SERVER['HTTP_HOST']]]);
        }
        if ($route==='/dev/' && $engine) {
            header('Content-Type: text/html; charset=utf-8');
            echo str_replace('</head>','<script src="../http-uuid.js"></script></head>',file_get_contents("$engine/dev/index.html")); exit;
        }
        if ($engine && preg_match('~^/(web/(?:engine|contracts|vendor)/.+|dev/(?:bridge\.js|preview\.js|contracts/preview-v1\.json))$~D',$route,$m)) {
            Workspace::relative($m[1]); $f=realpath("$engine/{$m[1]}");
            demand($f && within($f,$engine),'NOT_FOUND','server.noModule',404); serveFile($f,$m[1]);
        }
        if ($route==='/' || preg_match('~^/(?:[\w-]+\.(?:js|html|css)|(?:story|editors)/[\w-]+\.js)$~D',$route)) {
            $name=$route==='/'?'index.html':substr($route,1);
            $file=dirname(__DIR__)."/app/$name";
            if (is_file($file) && str_ends_with($name,'.html')) servePage($file);
            serveFile($file,$name);
        }
    }
    if ($method==='POST') {
        $result=$s->locked(static function() use ($p,$s,$w,$route,$cache) {
            $p->recover();
            if ($route==='/api/upload') {
                $in=fopen('php://input','rb'); try { $id=$s->ingest($in); } finally { fclose($in); }
                return ['hash'=>$id,'size'=>filesize($s->blob($id))];
            }
            $b=body();
            if ($route==='/api/prepare') {
                if (isset($b['expected'])) $p->prepare([], $b['expected']);
                return $p->prepare($b['edits']??[]);
            }
            if ($route==='/api/commit') return $p->commit($b['ticket'],$b['revision']);
            if ($route==='/api/export') return $p->export($b['revision'],$b['name'])+['preview'=>'./release-test/'.$b['name'].'/'];
            if ($route==='/api/revert') {
                $r=$s->record('history',$b['id']); $edits=[];
                foreach ($r['changes'] as [$path,$before,$after]) $edits[]=['path'=>$path,'base'=>$after]+($before===null?['delete'=>true]:['blob'=>$before]);
                return $p->prepare($edits)+['changes'=>$edits];
            }
            if ($route==='/api/metadata') {
                $f=$w->path('.golddos-studio.json',true);
                demand((is_file($f)?hash_file('sha256',$f):null)===($b['revision']??null),'CONFLICT','server.notesChanged',409);
                $raw=json((object)$b['data'])."\n"; demand(strlen($raw)<=4194304,'META_LIMIT','server.metadataLimit',413);
                putAtomic($f,$raw); return ['revision'=>hash('sha256',$raw),'data'=>(object)$b['data']];
            }
            throw new Problem('NOT_FOUND','server.unknownOperation',404);
        });
        respond($result);
    }
    throw new Problem('NOT_FOUND','server.unknownOperation',404);
} catch (\Throwable $e) {
    http_response_code($e instanceof Problem?$e->status:500);
    if (isset($studioRoute) && $studioRoute === '/') {
        servePage(dirname(__DIR__).'/app/setup.html',$e->getMessage());
    }
    respond(['error'=>['code'=>$e instanceof Problem?$e->id:'IO_ERROR','message'=>$e->getMessage(),
        'messageKey'=>$e instanceof Problem?$e->messageKey:null,'values'=>$e instanceof Problem?(object)$e->values:(object)[],
        'path'=>$e instanceof Problem?$e->file:'']]);
}
