<?php
declare(strict_types=1);
namespace Studio;
require_once __DIR__.'/Files.php';

final class Project {
    public function __construct(public Workspace $w, public Store $store, public string $engine, public ?string $exportDir) {}
    public function checkBases(array $observed): void {
        foreach ($observed as $path=>$base) {
            $file=$this->w->path($path); $now=is_file($file)?hash_file('sha256',$file):null;
            demand($now===$base,'CONFLICT','File changed on disk. Compare or rescan before saving.',409,$path);
        }
    }
    /** Snapshot only declared runtime resources. PHP does not validate gameplay. */
    public function prepare(array $edits = [], ?string $expected = null): array {
        demand(count($edits)<=128,'BATCH_LIMIT','At most 128 targeted changes per proposal.');
        $observed=[]; $overlay=[]; $files=[]; $size=0;
        foreach ($edits as $edit) {
            $p=$edit['path']; Workspace::relative($p);
            demand(!array_key_exists($p,$overlay),'DUPLICATE','Duplicate operation.',400,$p);
            demand(array_key_exists('base',$edit),'BASE_REQUIRED','An explicit base revision is required.',409,$p);
            $old=$this->store->source($this->w,$p);
            demand($old===$edit['base'],'CONFLICT','File changed on disk. Compare or reload.',409,$p);
            $observed[$p]=$old;
            if (array_key_exists('text',$edit)) $overlay[$p]=$this->store->bytes($this->w->encode($p,$edit['text']));
            elseif (!empty($edit['delete'])) $overlay[$p]=null;
            else {
                $id=$edit['blob']??''; demand(is_file($this->store->blob($id)),'NO_UPLOAD','Upload unavailable.');
                $overlay[$p]=$id;
            }
        }
        $take=function(string $path) use (&$files,&$size,&$observed,$overlay): ?string {
            if (isset($files[$path])) return $files[$path];
            Workspace::relative($path);
            demand(!array_key_exists($path,$overlay)||$overlay[$path]!==null,'REFERENCED','Remove or update the runtime reference before deleting this file.',422,$path);
            if (!array_key_exists($path,$observed)) $observed[$path]=$this->store->source($this->w,$path);
            $id=array_key_exists($path,$overlay)?$overlay[$path]:$observed[$path];
            if ($id!==null) {
                $files[$path]=$id; $size+=filesize($this->store->blob($id));
                demand(count($observed)<=8192 && $size<=1073741824,'PACKAGE_LIMIT','Package exceeds workspace snapshot limit.',413);
            }
            return $id;
        };
        $read=function(string $path) use ($take) {
            $id=$take($path);
            if ($id===null) return null;
            $blob=$this->store->blob($id); demand(filesize($blob)<=4194304,'TEXT_LIMIT','Definition exceeds 4 MiB.',413,$path);
            return document(file_get_contents($blob),$path);
        };
        $manifest=$read('manifest.json');
        // Never allow deleting the manifest to bypass contract preflight.
        demand(!array_key_exists('manifest.json',$overlay) || $manifest instanceof \stdClass,'MANIFEST','The runtime manifest must be an object.',422,'manifest.json');
        $project=is_file($this->w->path('manifest.json')) || $manifest!==null;
        if (!$project) demand(!is_file($this->store->dir.'/recognised'),'MANIFEST_MISSING','Restore the missing project manifest.',409,'manifest.json');
        $assignments=[];
        if ($project) {
            if (is_file($this->w->path('manifest.json')) && !is_file($this->store->dir.'/recognised')) putAtomic($this->store->dir.'/recognised','1');
            demand(is_object($manifest) && is_object($manifest->definitions??null) && is_string($manifest->assetRegistry??null) && is_object($manifest->locales->files??null),
                'MANIFEST','Invalid definitions, assetRegistry or locales.files.',422,'manifest.json');
            foreach ([...array_values((array)$manifest->definitions), ...array_values((array)$manifest->locales->files), ...($manifest->notices??[])] as $p) $take($p);
            $gamePath=$manifest->definitions->{$manifest->entryGame??''}??null;
            if ($gamePath && ($css=$read($gamePath)?->hud->stylesheet??null)) $take($css);
            $registry=$read($manifest->assetRegistry);
            foreach ((array)$registry as $id=>$asset) {
                $variants=[];
                foreach ($asset->variants??[] as $variant) if (isset($variant->path)) {
                    $take($variant->path);$variants[]=[$variant->path,$variant->language??null,$files[$variant->path]??null];
                }
                $assignments[$id]=hash('sha256',json($variants));
            }
        }
        ksort($files,SORT_STRING);
        $revision=hash('sha256',json($files));
        if ($expected !== null && !$edits) demand($expected===$revision,'CONFLICT','Saved package changed. Rescan.',409);
        $original=$files['manifest.json']??null;
        if ($project) { $manifest->revision=$revision; $files['manifest.json']=$this->store->bytes(json($manifest)); }
        $this->checkBases($observed);
        $ticket=bin2hex(random_bytes(16));
        $candidate=compact('revision','observed','overlay','files','original','project');
        $this->store->record('candidates',$ticket,$candidate);
        return ['ticket'=>$ticket,'revision'=>$revision,'originalManifest'=>$original,'project'=>$project,'files'=>(object)$files,'assignments'=>(object)$assignments,'manifest'=>$manifest,
            'name'=>basename($this->w->root),'exportDirectory'=>$this->exportDir,'engine'=>(bool)$this->engine];
    }
    private function install(string $p, ?string $id, ?string $base, ?callable $verify=null, ?callable $announce=null): void {
        $f=$this->w->path($p); $this->checkBases([$p=>$base]);
        if ($id===$base) return;
        if ($base!==null) demand(is_writable($f),'READ_ONLY','File is not writable.',403,$p);
        if ($id===null) { if($verify)$verify(); if($announce)$announce(); demand(unlink($f),'WRITE_FAILED','Delete failed.',500,$p); return; }
        directory(dirname($f)); $this->w->path($p);
        $temp=dirname($f).'/.studio-'.bin2hex(random_bytes(10));
        try {
            $out=fopen($temp,'xb'); $in=fopen($this->store->blob($id),'rb');
            try {
                demand(stream_copy_to_stream($in,$out)===filesize($this->store->blob($id)) && fflush($out) && fsync($out),'NO_SPACE','Staging failed.',507,$p);
            } finally { fclose($out); fclose($in); }
            if ($base!==null) {
                $s=stat($f); $n=stat($temp);
                demand(($s['uid']===$n['uid'] || chown($temp,$s['uid'])) && ($s['gid']===$n['gid'] || chgrp($temp,$s['gid']))
                    && chmod($temp,$s['mode'] & 0777),'PERMISSION','Cannot preserve ownership/mode.',403,$p);
            }
            if($verify)$verify();
            $this->w->path($p); $this->checkBases([$p=>$base]);
            if($announce)$announce();
            demand($base===null ? link($temp,$f) : rename($temp,$f),'WRITE_FAILED','Atomic install failed.',409,$p);
        } finally { if (file_exists($temp)) unlink($temp); }
    }
    public function recover(): void {
        $journal=$this->store->dir.'/transaction.json';
        if (!is_file($journal)) return;
        $tx=json_decode(file_get_contents($journal),true,512,JSON_THROW_ON_ERROR);
        foreach (array_reverse(array_slice($tx['rows'],0,$tx['touched'])) as [$p,$before,$after]) {
            $f=$this->w->path($p); $current=is_file($f)?hash_file('sha256',$f):null;
            if ($current===$before) continue;
            demand($current===$after,'RECOVERY_CONFLICT','Recovery paused: preserve the externally edited file and resolve the transaction.',409,$p);
            $this->install($p,$before,$after);
        }
        if ($tx['project']) {
            $active=$this->store->dir.'/active.json';
            if ($tx['oldActive']!==null) putAtomic($active,$tx['oldActive']);
            elseif (file_exists($active)) unlink($active);
            $pub=$this->store->dir.'/published/'.$tx['revision'].'.json';
            if (!$tx['hadPublication'] && is_file($pub)) unlink($pub);
        }
        $history=$this->store->dir.'/history/'.$tx['ticket'].'.json';
        if (!$tx['hadHistory'] && is_file($history)) unlink($history);
        unlink($journal);
    }
    public function commit(string $ticket, string $revision): array {
        $c=$this->store->record('candidates',$ticket);
        demand($revision===$c['revision'],'STALE_CANDIDATE','The checked candidate does not match.',409);
        $this->checkBases($c['observed']);
        $rows=[];
        foreach ($c['overlay'] as $p=>$id) if ($id!==$c['observed'][$p]) $rows[]=[$p,$c['observed'][$p],$id];
        $active=$this->store->dir.'/active.json';
        $tx=['rows'=>$rows,'touched'=>0,'ticket'=>$ticket,'revision'=>$revision,'project'=>$c['project'],
            'oldActive'=>is_file($active)?file_get_contents($active):null,'hadPublication'=>is_file($this->store->dir."/published/$revision.json"),
            'hadHistory'=>is_file($this->store->dir."/history/$ticket.json")];
        if ($rows) putAtomic($this->store->dir.'/transaction.json',json($tx));
        try {
            if ($rows) {
                $expected=$c['observed'];
                foreach ($rows as [$p,$before,$after]) {
                    $this->install($p,$after,$before,fn()=>$this->checkBases($expected),function()use(&$tx){
                        $tx['touched']++;
                        putAtomic($this->store->dir.'/transaction.json',json($tx));
                    });
                    $expected[$p]=$after;
                }
                $this->checkBases($expected);
                $this->store->record('history',$ticket,['time'=>time(),'changes'=>$rows]);
            }
            if ($c['project']) {
                if (!$tx['hadPublication']) $this->store->record('published',$revision,['files'=>$c['files'],'original'=>$c['original']]);
                $m=document(file_get_contents($this->store->blob($c['original'])),'manifest.json');
                $config=json(['packageId'=>$m->packageId,'schemaSet'=>$m->schemaSet,'defaultRevision'=>$revision]);
                if ($tx['oldActive']!==$config) putAtomic($active,$config);
            }
            if ($rows) unlink($this->store->dir.'/transaction.json');
        } catch (\Throwable $e) { if ($rows) $this->recover(); throw $e; }
        return ['revision'=>$revision,'changed'=>array_column($rows,0)];
    }
    public function export(string $revision,string $name): array {
        demand($this->exportDir && preg_match('/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/D',$name),'EXPORT_DESTINATION','Select a new release folder in GOLDDOS_EXPORT_DIR.');
        $parent=realpath($this->exportDir);
        demand($parent && is_dir($parent) && !within($parent,$this->w->root) && !within($parent,dirname(__DIR__)) && (!$this->engine || !within($parent,$this->engine)),
            'EXPORT_SOURCE','Choose an existing export directory outside the Content Project and Engine.');
        $c=$this->store->record('published',$revision); $files=$c['files']; $files['manifest.json']=$c['original'];
        $manifest=document(file_get_contents($this->store->blob($c['original'])),'manifest.json');
        $dest="$parent/$name"; demand(@mkdir($dest,0755),'EXPORT_EXISTS','Cannot reserve a new release folder; existing output preserved.',409);
        $stage=$dest.'/.preparing'; $portable=[];
        try {
            directory($stage);
            foreach ($files as $p=>$id) {
                $prefix='';
                foreach (explode('/',$p) as $part) {
                    $prefix.='/'.$part; $lower=strtolower($prefix);
                    demand(!preg_match('/[.]$|^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i',$part) && (!isset($portable[$lower]) || $portable[$lower]===$prefix),
                        'EXPORT_PATH','Non-portable filename.',422,$p); $portable[$lower]=$prefix;
                }
                directory(dirname("$stage/$p"));
                demand(copy($this->store->blob($id),"$stage/$p") && hash_file('sha256',"$stage/$p")===$id,'EXPORT_INTEGRITY','Export verification failed.',500,$p);
            }
            foreach(new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($stage,\FilesystemIterator::SKIP_DOTS),\RecursiveIteratorIterator::CHILD_FIRST) as $entry)
                demand(chmod($entry->getPathname(),$entry->isDir()?0755:0644),'EXPORT_FAILED','Cannot set portable output permissions.',500);
            chmod($stage,0755);
            demand(rename($stage,"$dest/content"),'EXPORT_FAILED','Cannot publish staged export.',500);
            return ['files'=>count($files),'revision'=>$revision,'packageId'=>$manifest->packageId,'packageVersion'=>$manifest->packageVersion,
                'contentRevision'=>$manifest->revision,'schemaSet'=>$manifest->schemaSet,'requires'=>$manifest->requires,'sha256'=>(object)$files,'destination'=>"$dest/content"];
        } catch (\Throwable $e) { if (is_dir($stage)) removeTree($stage); @rmdir($dest); throw $e; }
    }
}
