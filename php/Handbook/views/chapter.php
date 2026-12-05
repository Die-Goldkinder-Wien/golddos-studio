<?php namespace Studio\Handbook; use function Studio\{escaped,ui}; ?>
<p class="book-crumb"><a href="./handbook"><?= label('title') ?></a> / <?= label('chapterNumber',['number'=>$position+1,'total'=>count(Book::ORDER)]) ?></p>
<header class="book-intro">
  <h1><?= escaped($lesson['title']) ?></h1>
  <p class="book-question"><?= escaped($lesson['question']) ?></p>
  <p><?= $book->prose($lesson['intro']) ?></p>
</header>
<div class="book-reading">
  <nav class="book-toc" aria-labelledby="topics-label">
    <h2 id="topics-label"><?= label('onPage') ?></h2>
    <ul><?php foreach ($lesson['topics'] as $id=>$topic): ?>
      <li><a class="menu-entry" href="#<?= $id ?>"><?= escaped($topic['title']) ?></a></li>
    <?php endforeach; ?></ul>
  </nav>
  <div class="book-prose">
    <section class="book-walk">
      <span class="eyebrow"><?= label('walk') ?></span>
      <h2><?= escaped($lesson['walk']['title']) ?></h2>
      <ol><?php foreach ($lesson['walk']['steps'] as $step): ?><li><?= $book->prose($step) ?></li><?php endforeach; ?></ol>
    </section>
    <?php foreach ($lesson['topics'] as $id=>$topic): ?>
    <article id="<?= $id ?>" tabindex="-1" aria-labelledby="heading-<?= $id ?>">
      <h2 id="heading-<?= $id ?>"><?= escaped($topic['title']) ?></h2>
      <p><?= $book->prose($topic['body']) ?></p>
      <p class="book-example"><strong><?= label('example') ?></strong> <?= $book->prose($topic['example']) ?></p>
      <?php if (isset(Book::EDITORS[$id])): [$view,$name]=Book::EDITORS[$id]; ?>
      <a class="book-tool" href="./?workspace=<?= $view ?>"><?= label('openWorkspace',['name'=>ui($name)]) ?> →</a>
      <?php endif; ?>
    </article>
    <?php endforeach; ?>
    <section class="book-check">
      <h2><?= label('check') ?></h2>
      <p><?= $book->prose($lesson['check']['question']) ?></p>
      <details><summary><?= label('answer') ?></summary><p><?= $book->prose($lesson['check']['answer']) ?></p></details>
    </section>
  </div>
</div>
<nav class="book-turn" aria-label="<?= label('readingOrder') ?>">
  <?php if ($position>0): $previous=Book::ORDER[$position-1]; ?>
  <a class="menu-entry" rel="prev" href="./handbook?chapter=<?= $previous ?>"><span><small>← <?= label('previous') ?></small><?= escaped($book->chapters[$previous]['title']) ?></span></a>
  <?php endif; ?>
  <?php if (isset(Book::ORDER[$position+1])): $next=Book::ORDER[$position+1]; ?>
  <a class="menu-entry" rel="next" href="./handbook?chapter=<?= $next ?>"><span><small><?= label('next') ?> →</small><?= escaped($book->chapters[$next]['title']) ?></span></a>
  <?php else: ?>
  <a class="menu-entry" href="./handbook?index=az"><?= label('allTerms') ?> →</a>
  <?php endif; ?>
</nav>
