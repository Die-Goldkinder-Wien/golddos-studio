<?php
declare(strict_types=1);
namespace Studio\Handbook;
require_once __DIR__.'/Book.php';

use function Studio\{escaped, servePage, ui, uiLanguage};

function label(string $key, array $values = []): string {
    return escaped(ui("handbook.$key",$values));
}

function show(array $query): never {
    $book = new Book(uiLanguage());
    $chapter = $query['chapter'] ?? null;
    $search = is_string($query['q'] ?? null) ? trim($query['q']) : '';
    $state = [];
    $title = ui('handbook.title');
    if ($chapter !== null) {
        if (is_string($chapter) && isset($book->chapters[$chapter])) {
            $view = 'chapter';
            $lesson = $book->chapters[$chapter];
            $position = array_search($chapter,Book::ORDER,true);
            $title = $lesson['title'].' · '.$title;
            $state = ['chapter'=>$chapter];
        } else {
            http_response_code(404);
            $view = 'missing';
        }
    } elseif (isset($query['index']) || isset($query['q'])) {
        $view = 'index';
        $title = ui('handbook.index').' · '.$title;
        $state = $search==='' ? ['index'=>'az'] : ['q'=>$search];
    } else {
        $view = 'home';
    }

    ob_start();
    require __DIR__."/views/$view.php";
    $content = ob_get_clean();
    $hidden = '';
    foreach ($state as $key=>$value) $hidden .= '<input type="hidden" name="'.$key.'" value="'.escaped($value).'">';
    servePage(dirname(__DIR__,2).'/app/handbook.html', slots:[
        '<!-- book-title -->'=>escaped($title),
        '<!-- book-content -->'=>$content,
        '<!-- book-state -->'=>$hidden,
    ]);
}
