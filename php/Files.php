<?php
declare(strict_types=1);
namespace Studio;

final class Problem extends \RuntimeException {
    public function __construct(public string $id, string $message, public int $status = 400, public string $file = '') {
        parent::__construct($message);
    }
}
function demand(bool $ok, string $id, string $message, int $status = 400, string $file = ''): void {
    if (!$ok) throw new Problem($id, $message, $status, $file);
}
function json(mixed $value): string {
    return json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
}
function document(string $bytes, string $file): mixed {
    try { return json_decode(preg_replace('/^\xEF\xBB\xBF/', '', $bytes), false, 512, JSON_THROW_ON_ERROR); }
    catch (\JsonException $e) { throw new Problem('LOAD.INVALID', $e->getMessage(), 422, $file); }
}
function within(string $path, string $root): bool { return $path === $root || str_starts_with($path, rtrim($root, '/') . '/'); }
// Resolve existing ancestors before creating a cache/project/output directory.
function absoluteTarget(string $path): string {
    demand($path!=='' && !str_contains($path,"\0"),'DIRECTORY','Empty or invalid directory.');
    $real=realpath($path);
    if ($real!==false) return $real;
    demand(!is_link($path) && !in_array(basename($path),['.','..'],true),'DIRECTORY','Invalid directory target.');
    return rtrim(absoluteTarget(dirname($path)),'/').'/'.basename($path);
}
function directory(string $path): void {
    demand(is_dir($path) || @mkdir($path, 0700, true) || is_dir($path), 'DIRECTORY', 'Cannot create directory.', 500);
}
function removeTree(string $dir): void {
    if (!is_dir($dir) || is_link($dir)) { if (file_exists($dir) || is_link($dir)) unlink($dir); return; }
    foreach (new \FilesystemIterator($dir) as $entry) removeTree($entry->getPathname());
    rmdir($dir);
}
function putAtomic(string $path, string $bytes): void {
    $tmp = dirname($path) . '/.studio-' . bin2hex(random_bytes(12));
    $out = fopen($tmp, 'xb');
    try {
        try { demand(fwrite($out, $bytes) === strlen($bytes) && fflush($out) && fsync($out), 'WRITE_FAILED', 'Could not flush file.', 507); }
        finally { fclose($out); }
        demand(rename($tmp, $path), 'WRITE_FAILED', 'Could not replace file.', 500);
    } finally { if (file_exists($tmp)) unlink($tmp); }
}

/** Project paths are data, never document-root scripts or PHP includes. */
final class Workspace {
    public string $root;
    public function __construct(string $root) {
        $real = realpath($root);
        demand($real !== false && is_dir($real), 'NO_PROJECT', 'Choose an existing Content Project directory.');
        $this->root = $real;
    }
    public static function relative(string $path): void {
        demand($path !== '' && strlen($path) <= 4096 && !preg_match('~(?:^|/)(?:\.|/|$)|[\\\\:\x00-\x1f\x7f]~', $path),
            'UNSAFE_PATH', 'Expected a non-hidden project-relative path.', 403, $path);
    }
    public function path(string $relative, bool $metadata = false): string {
        if (!$metadata || $relative !== '.golddos-studio.json') self::relative($relative);
        $path = $this->root;
        foreach (explode('/', $relative) as $part) {
            $path .= '/' . $part;
            clearstatcache(true, $path);
            demand(!is_link($path), 'LINK', 'Linked paths cannot be edited or published.', 403, $relative);
        }
        if (is_file($path)) demand(stat($path)['nlink'] === 1, 'LINK', 'Multiply-linked file.', 403, $relative);
        return $path;
    }
    public function list(string $relative): array {
        $dir = $relative === '' ? $this->root : $this->path($relative);
        demand(is_dir($dir), 'NOT_DIRECTORY', 'Directory not found.', 404, $relative);
        $rows = [];
        foreach (new \FilesystemIterator($dir) as $e) {
            if ($e->getFilename()[0] === '.' || $e->isLink() || (!$e->isDir() && !$e->isFile())) continue;
            $rows[] = ['name'=>$e->getFilename(), 'kind'=>$e->isDir() ? 'directory':'file'];
        }
        usort($rows, fn($a,$b)=>[$a['kind'],$a['name']] <=> [$b['kind'],$b['name']]);
        return $rows;
    }
    public function read(string $path): array {
        $f = $this->path($path);
        demand(is_file($f), 'NOT_FOUND', 'File not found.', 404, $path);
        demand(is_readable($f) && filesize($f) <= 4*1024*1024, 'TEXT_LIMIT', 'Unreadable file or larger than 4 MiB.', 422, $path);
        $raw = file_get_contents($f);
        [$text] = self::format($raw);
        return ['path'=>$path, 'revision'=>hash('sha256',$raw), 'text'=>$text];
    }
    public static function format(string $bytes): array {
        $bom = str_starts_with($bytes, "\xEF\xBB\xBF") ? "\xEF\xBB\xBF" : '';
        $text = substr($bytes, strlen($bom));
        demand(preg_match('//u',$text) === 1 && !preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f]/',$text),
            'TEXT_FORMAT','Only UTF-8 text can be edited.',415);
        $eol = preg_match('/\r\n|\r|\n/', $text, $m) ? $m[0] : "\n";
        demand(!preg_match('/[\r\n]/', str_replace($eol,'',$text)), 'TEXT_FORMAT','Mixed line endings.',415);
        return [str_replace($eol,"\n",$text), $bom, $eol];
    }
    public function encode(string $path, string $text): string {
        demand(strlen($text)<=4*1024*1024 && !str_contains($text,"\r"),'TEXT_FORMAT','Expected a UTF-8 draft with LF newlines.',415,$path);
        self::format($text);
        $f = $this->path($path);
        if (!is_file($f)) return $text;
        $this->read($path);
        [, $bom,$eol] = self::format(file_get_contents($f));
        return $bom . str_replace("\n",$eol,$text);
    }
}

/** Content-addressed disk cache shared between independent PHP requests. */
final class Store {
    const FILE_LIMIT = 268435456;
    const TOTAL_LIMIT = 2147483648;
    public function __construct(public string $dir) {
        foreach (['blobs','candidates','published','history'] as $name) directory("$dir/$name");
    }
    public function locked(callable $fn): mixed {
        $lock = fopen("$this->dir/work.lock",'c');
        try { demand(flock($lock,LOCK_EX),'LOCK','Could not lock workspace.',503); return $fn(); }
        finally { flock($lock,LOCK_UN); fclose($lock); }
    }
    public function record(string $area, string $id, ?array $value = null): array {
        demand((bool)preg_match('/^[a-f0-9]{32,64}$/D',$id),'REVISION','Invalid revision identifier.');
        $f = "$this->dir/$area/$id.json";
        if ($value !== null) {
            if ($area==='candidates') {
                $tickets=glob("$this->dir/candidates/*.json");
                if(count($tickets)>=512) {
                    usort($tickets,fn($a,$b)=>filemtime($a)<=>filemtime($b));
                    foreach(array_slice($tickets,0,count($tickets)-448) as $old) unlink($old);
                }
            }
            putAtomic($f,json($value)); return $value;
        }
        demand(is_file($f),'NOT_FOUND','Candidate or revision unavailable.',404);
        return json_decode(file_get_contents($f),true,512,JSON_THROW_ON_ERROR);
    }
    public function blob(string $id): string {
        demand((bool)preg_match('/^[a-f0-9]{64}$/D',$id),'BLOB','Invalid file hash.');
        return "$this->dir/blobs/$id";
    }
    public function ingest($in): string {
        $tmp=tempnam($this->dir,'incoming-'); $out=fopen($tmp,'wb'); $hash=hash_init('sha256'); $n=0;
        try {
            try {
                while (!feof($in)) {
                    $b=fread($in,262144);
                    demand($b!==false,'READ_FAILED','Cannot read resource.',500);
                    $n+=strlen($b); demand($n<=self::FILE_LIMIT,'RESOURCE_LIMIT','Resource exceeds 256 MiB.',413);
                    hash_update($hash,$b);
                    demand(fwrite($out,$b) === strlen($b),'NO_SPACE','Staging failed.',507);
                }
                demand(fflush($out) && fsync($out),'NO_SPACE','Staging failed.',507);
            } finally { fclose($out); }
            $id=hash_final($hash); $file=$this->blob($id);
            if (!file_exists($file)) {
                $total=(int)@file_get_contents("$this->dir/size")+ $n;
                demand($total<=self::TOTAL_LIMIT,'CACHE_FULL','Session cache full. Restart Studio.',507);
                putAtomic("$this->dir/size",(string)$total);
                demand(rename($tmp,$file),'NO_SPACE','Cannot store staged resource.',507);
            }
            return $id;
        } finally { if (file_exists($tmp)) unlink($tmp); }
    }
    public function bytes(string $bytes): string {
        $id=hash('sha256',$bytes);
        if (!is_file($this->blob($id))) {
            $s=fopen('php://temp','w+b');
            try { fwrite($s,$bytes); rewind($s); $this->ingest($s); } finally { fclose($s); }
        }
        return $id;
    }
    public function source(Workspace $w, string $path): ?string {
        $file=$w->path($path);
        if (!file_exists($file)) return null;
        demand(is_file($file) && is_readable($file),'READ_FAILED','Unreadable project resource.',403,$path);
        demand(filesize($file)<=self::FILE_LIMIT,'RESOURCE_LIMIT','Resource exceeds 256 MiB.',413,$path);
        $known=hash_file('sha256',$file);
        if (is_file($this->blob($known))) return $known;
        $in=fopen($file,'rb');
        try {
            $before=fstat($in);
            demand($before['size']<=self::FILE_LIMIT,'RESOURCE_LIMIT','Resource exceeds 256 MiB.',413,$path);
            $id=$this->ingest($in);
            clearstatcache(true,$file); $after=@stat($file);
            demand($after && $after['ino']===$before['ino'] && $after['dev']===$before['dev'] && $after['size']===$before['size']
                && hash_file('sha256',$file)===$id,'CONFLICT','File changed during capture.',409,$path);
            return $id;
        } finally { fclose($in); }
    }
}
