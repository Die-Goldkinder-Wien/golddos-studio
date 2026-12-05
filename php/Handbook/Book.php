<?php
declare(strict_types=1);
namespace Studio\Handbook;

use function Studio\escaped;

/** Shipped lessons only. A topic has one home and the same address in every language. */
final class Book {
    private const LINK = '~\[([^][\n]+)\]\(([a-z][a-z0-9-]*)\)~';
    public const ORDER = ['world','cast','actions','conversation','staging','inventory','progress','interface'];
    public const EDITORS = [
        'chapter'=>['chapters','story.chapters'], 'location'=>['places','story.places'],
        'scene'=>['scenes','shell.currentScene'], 'character'=>['figures','story.figures'],
        'object'=>['objects','editors.objects'], 'dialogue'=>['dialogues','editors.dialogues'],
        'event'=>['interactions','editors.interactions'], 'puzzle'=>['interactions','editors.interactions'],
        'item'=>['objects','editors.objects'], 'media'=>['media','editors.media'], 'translation'=>['texts','editors.texts'],
        'title-screen'=>['game-settings','chapters.gameSettings'],
    ];
    public readonly array $chapters;
    public readonly array $topics;

    public function __construct(string $language) {
        $chapters = $topics = [];
        $folder = dirname(__DIR__,2)."/app/locales/$language/handbook";
        foreach (self::ORDER as $chapter) {
            $lesson = json_decode(file_get_contents("$folder/$chapter.json"),true,512,JSON_THROW_ON_ERROR);
            $chapters[$chapter] = $lesson;
            foreach ($lesson['topics'] as $id=>$topic) {
                if (isset($topics[$id])) throw new \LogicException("Duplicate handbook topic: $id");
                $topics[$id] = $topic + ['chapter'=>$chapter, 'aliases'=>[]];
            }
        }
        $this->chapters = $chapters;
        $this->topics = $topics;
    }

    public function href(string $topic): string {
        if (!isset($this->topics[$topic])) throw new \LogicException("Unknown handbook topic: $topic");
        return './handbook?chapter='.$this->topics[$topic]['chapter'].'#'.$topic;
    }

    // The only markup in a lesson is [the words to display](topic-id).
    public function prose(string $text): string {
        return preg_replace_callback(self::LINK,
            fn($m)=>'<a href="'.escaped($this->href($m[2])).'">'.$m[1].'</a>', escaped($text));
    }

    public static function plain(string $text): string {
        return preg_replace(self::LINK,'$1',$text);
    }

    /** Sort/search the DE and EN vocabulary without depending on optional PHP extensions. */
    public static function fold(string $text): string {
        $text = strtr($text,[
            'Ä'=>'ae','ä'=>'ae','Ö'=>'oe','ö'=>'oe','Ü'=>'ue','ü'=>'ue','ß'=>'ss','ẞ'=>'ss',
        ]);
        $text = function_exists('mb_strtolower') ? mb_strtolower($text,'UTF-8') : strtolower($text);
        return trim(preg_replace('/[^\p{L}\p{N}]+/u',' ',$text) ?? '');
    }

    /** Include alternative names at their own letter; each points to the canonical topic. */
    public function alphabet(): array {
        $terms = [];
        foreach ($this->topics as $id=>$topic) {
            foreach ([$topic['title'], ...$topic['aliases']] as $term) {
                $terms[] = ['term'=>$term, 'id'=>$id, 'sort'=>self::fold($term)];
            }
        }
        usort($terms,fn($a,$b)=>strcmp($a['sort'],$b['sort']));
        $groups = [];
        foreach ($terms as $entry) {
            preg_match('/^./u',$entry['sort'],$first);
            $letter = $first[0] ?? '#';
            $groups[function_exists('mb_strtoupper') ? mb_strtoupper($letter,'UTF-8') : strtoupper($letter)][] = $entry;
        }
        return $groups;
    }

    /** Prefer a name or synonym over a passing mention in someone else's explanation. */
    public function search(string $query): array {
        $needle = self::fold($query);
        if ($needle==='') return [];
        $words = explode(' ',$needle);
        $found = [];
        foreach ($this->topics as $id=>$topic) {
            $names = array_map(self::fold(...),[$topic['title'], ...$topic['aliases']]);
            $body = self::plain($topic['body'].' '.$topic['example']);
            $all = implode(' ',$names).' '.self::fold($body);
            foreach ($words as $word) if (!str_contains($all,$word)) continue 2;
            $rank = in_array($needle,$names,true) ? 0 : (str_contains(implode(' ',$names),$needle) ? 1 : 2);
            $found[$id] = [$rank,$names[0]];
        }
        asort($found);
        return array_keys($found);
    }
}
