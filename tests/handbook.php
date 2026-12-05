<?php
declare(strict_types=1);
require_once __DIR__.'/../php/Locale.php';
require_once __DIR__.'/../php/Handbook/Book.php';
use Studio\Handbook\Book;

// Translator check: all editions must preserve bookmarked topics and contextual links.
function handbookText(mixed $value, string $where): string {
    if (!is_string($value) || trim($value)==='') throw new RuntimeException("Missing text: $where");
    return $value;
}

function handbookLinks(Book $book, mixed $value, string $where): int {
    $text = handbookText($value,$where);
    if (strpbrk(Book::plain($text),'[]')!==false) throw new RuntimeException("Malformed link: $where");
    try { return substr_count($book->prose($text),'<a href='); }
    catch (LogicException $e) { throw new RuntimeException("$where: ".$e->getMessage(),0,$e); }
}

$addresses = null;
foreach (array_keys(Studio\uiLanguages()) as $code) {
    $folder = __DIR__."/../app/locales/$code/handbook";
    $files = array_map(fn($f)=>basename($f,'.json'),glob("$folder/*.json"));
    $expected = Book::ORDER;
    sort($expected);
    if ($files!==$expected) throw new RuntimeException("Wrong set of chapter files in $folder");
    $book = new Book($code);
    $homes = [];
    foreach ($book->chapters as $id=>$lesson) {
        $where = "$code/handbook/$id";
        foreach (['title','question'] as $key) handbookText($lesson[$key]??null,"$where.$key");
        handbookText($lesson['walk']['title']??null,"$where.walk.title");
        $steps = $lesson['walk']['steps']??null;
        if (!is_array($steps) || !array_is_list($steps) || count($steps)<2) throw new RuntimeException("$where.walk.steps");
        handbookLinks($book,$lesson['intro']??null,"$where.intro");
        foreach ($steps as $n=>$step) handbookLinks($book,$step,"$where.walk.steps.$n");
        foreach (['question','answer'] as $key) handbookLinks($book,$lesson['check'][$key]??null,"$where.check.$key");
        if (!$lesson['topics']) throw new RuntimeException("Empty chapter: $where");
        foreach ($lesson['topics'] as $topic=>$entry) {
            $at = "$where#$topic";
            if (!preg_match('/^[a-z][a-z0-9-]*$/D',$topic)) throw new RuntimeException("Invalid address: $at");
            handbookText($entry['title']??null,"$at.title");
            $aliases = $entry['aliases']??[];
            if (!is_array($aliases) || !array_is_list($aliases)) throw new RuntimeException("$at.aliases");
            foreach ($aliases as $alias) handbookText($alias,"$at.aliases");
            $links = handbookLinks($book,$entry['body']??null,"$at.body") + handbookLinks($book,$entry['example']??null,"$at.example");
            if (!$links) throw new RuntimeException("No related topic: $at");
            $homes[$topic] = $book->href($topic);
        }
    }
    ksort($homes);
    $addresses ??= $homes;
    $different = array_diff_assoc($homes,$addresses) + array_diff_assoc($addresses,$homes);
    if ($different) throw new RuntimeException("Different $code topic addresses: ".implode(', ',array_keys($different)));
    echo "PASS: $code — ",count($book->chapters),' chapters, ',count($homes)," topics; examples and cross-references checked.\n";
}
