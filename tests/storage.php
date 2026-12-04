<?php
declare(strict_types=1);
require_once __DIR__.'/../php/Project.php';
use Studio\{Workspace,Store,Project,Problem};
use function Studio\{removeTree,directory,json};

$tmp=sys_get_temp_dir().'/studio-test-'.bin2hex(random_bytes(6));directory($tmp);
$passes=0;
function ok(bool $yes,string $message): void { if (!$yes) throw new Exception($message); }
function rejects(callable $fn,string $code): void {
    try { $fn(); } catch(Problem $e) { ok($e->id===$code,"Expected $code; got $e->id");return; }
    throw new Exception("Expected $code");
}
function testCase(string $name,callable $fn): void { global $passes;$fn();echo "PASS $name\n";$passes++; }
try {
    $src="$tmp/content";directory($src);directory("$tmp/out");
    $w=new Workspace($src);$s=new Store("$tmp/cache");$p=new Project($w,$s,'',"$tmp/out");
    file_put_contents("$src/text.txt","\xEF\xBB\xBFone\r\ntwo\r\n");chmod("$src/text.txt",0640);
    testCase('UTF-8 BOM, CRLF and file permissions survive explicit commit; preparing is read-only',function()use($p,$w,$src){
        $base=$w->read('text.txt'); $c=$p->prepare([['path'=>'text.txt','base'=>$base['revision'],'text'=>"Grüße\n"]]);
        ok($w->read('text.txt')===$base,'prepare mutated source'); $p->commit($c['ticket'],$c['revision']);
        ok(file_get_contents("$src/text.txt")==="\xEF\xBB\xBFGrüße\r\n",'encoding changed'); ok((fileperms("$src/text.txt")&0777)===0640,'mode changed');
    });
    testCase('ordinary directory without Git; external edit and deletion cannot be overwritten',function()use($p,$w,$src){
        $base=$w->read('text.txt'); $c=$p->prepare([['path'=>'text.txt','base'=>$base['revision'],'text'=>'new']]);
        file_put_contents("$src/text.txt",'external');rejects(fn()=>$p->commit($c['ticket'],$c['revision']),'CONFLICT');
        unlink("$src/text.txt");rejects(fn()=>$p->commit($c['ticket'],$c['revision']),'CONFLICT');ok(!file_exists("$src/text.txt"),'recreated file');
    });
    testCase('confined paths, symlink rejection and binary/text separation',function()use($w,$src,$tmp){
        symlink($tmp,"$src/other");rejects(fn()=>$w->path('other/test'),'LINK');
        foreach (['/absolute','../outside','.git/config','a//b','A:\\file'] as $bad) rejects(fn()=>$w->path($bad),'UNSAFE_PATH');
        file_put_contents("$src/binary","\0\1");rejects(fn()=>$w->read('binary'),'TEXT_FORMAT');
        file_put_contents("$src/mixed","a\r\nb\n");rejects(fn()=>$w->read('mixed'),'TEXT_FORMAT');
    });
    testCase('two-file transactions recover on failure, including a previously absent file',function()use($p,$src){
        file_put_contents("$src/block",'not a directory');
        $c=$p->prepare([['path'=>'first','text'=>'new','base'=>null],['path'=>'block/file','text'=>'bad','base'=>null]]);
        rejects(fn()=>$p->commit($c['ticket'],$c['revision']),'DIRECTORY');
        ok(!file_exists("$src/first")&&file_get_contents("$src/block")==='not a directory','failed rollback');
    });
    testCase('recovery does not roll back a newer external edit',function()use($p,$s,$src){
        $a=$s->bytes('A');$b=$s->bytes('B');file_put_contents("$src/record",'C');
        file_put_contents("$s->dir/transaction.json",json(['rows'=>[['record',$a,$b]],'touched'=>1,'project'=>false,'ticket'=>str_repeat('f',32),'hadHistory'=>false]));
        rejects(fn()=>$p->recover(),'RECOVERY_CONFLICT');ok(file_get_contents("$src/record")==='C','lost external edit');
        file_put_contents("$src/record",'B');$p->recover();ok(file_get_contents("$src/record")==='A','did not recover');
    });
    testCase('revoked permission refuses replacement; a changed file blocks history replay',function()use($p,$w,$src){
        file_put_contents("$src/memo",'before');$base=$w->read('memo');
        $c=$p->prepare([['path'=>'memo','base'=>$base['revision'],'text'=>'after']]);
        if(posix_geteuid()===0)throw new Exception('Run the permission acceptance test as a non-root account.');
        chmod("$src/memo",0400);try{rejects(fn()=>$p->commit($c['ticket'],$c['revision']),'READ_ONLY');}finally{chmod("$src/memo",0600);}
        ok(file_get_contents("$src/memo")==='before','read-only overwritten');
        $p->commit($c['ticket'],$c['revision']);file_put_contents("$src/memo",'externally modified');
        rejects(fn()=>$p->prepare([['path'=>'memo','base'=>hash('sha256','after'),'blob'=>$base['revision']]]),'CONFLICT');
    });
    if (getenv('GOLDDOS_ENGINE')) testCase('Engine fixture: dependency changes, stable published bytes, export/no overwrite and no source metadata',function()use($tmp,$s){
        $src="$tmp/fixture";$engine=realpath(getenv('GOLDDOS_ENGINE'));directory($src);
        $template=new Project(new Workspace("$engine/web/content-test"),$s,$engine,null);
        $t=$template->prepare();$files=(array)$t['files'];$files['manifest.json']=$s->record('candidates',$t['ticket'])['original'];
        foreach($files as $name=>$id){directory(dirname("$src/$name"));copy($s->blob($id),"$src/$name");}
        $w=new Workspace($src);$p=new Project($w,$s,$engine,"$tmp/out"); $c=$p->prepare();
        $p->commit($c['ticket'],$c['revision']); $base=$w->read('scenes/a.json');
        $edit=$p->prepare([['path'=>'scenes/a.json','base'=>$base['revision'],'text'=>$base['text']."\n"]]);
        file_put_contents("$src/location.json",'{}');rejects(fn()=>$p->commit($edit['ticket'],$edit['revision']),'CONFLICT');
        file_put_contents("$src/.golddos-studio.json",'{}');$r=$p->export($c['revision'],'sample');
        ok(file_get_contents($r['destination'].'/location.json')!=='{}','export read later loose bytes');
        ok(!file_exists($r['destination'].'/.golddos-studio.json'),'metadata in export');
        rejects(fn()=>$p->export($c['revision'],'sample'),'EXPORT_EXISTS');
        $p->exportDir=$src;rejects(fn()=>$p->export($c['revision'],'sample'),'EXPORT_SOURCE');
    });
    echo "$passes groups passed.\n";
} finally { removeTree($tmp); }
