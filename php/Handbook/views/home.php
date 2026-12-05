<?php namespace Studio\Handbook; use function Studio\escaped; ?>
<header class="book-intro">
  <span class="eyebrow"><?= label('edition') ?></span>
  <h1><?= label('title') ?></h1>
  <p><?= label('lead') ?></p>
</header>
<div class="book-start">
  <section>
    <h2><?= label('learn') ?></h2>
    <p><?= label('learnHint') ?></p>
    <a class="book-primary" href="./handbook?chapter=world"><?= label('start') ?> →</a>
  </section>
  <section>
    <h2><?= label('lookup') ?></h2>
    <?php require __DIR__.'/search.php'; ?>
    <a href="./handbook?index=az"><?= label('allTerms') ?> →</a>
  </section>
</div>
<h2><?= label('contents') ?></h2>
<ol class="book-contents">
  <?php foreach (Book::ORDER as $n=>$id): $lesson=$book->chapters[$id]; ?>
  <li><a href="./handbook?chapter=<?= $id ?>">
    <span class="chapter-number" aria-hidden="true"><?= sprintf('%02d',$n+1) ?></span>
    <span><strong><?= escaped($lesson['title']) ?></strong><small><?= escaped($lesson['question']) ?></small></span>
  </a></li>
  <?php endforeach; ?>
</ol>
<p class="book-note"><?= label('scope') ?></p>
