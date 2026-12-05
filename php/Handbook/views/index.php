<?php namespace Studio\Handbook; use function Studio\escaped; ?>
<p class="book-crumb"><a href="./handbook"><?= label('title') ?></a> / <?= label('index') ?></p>
<header class="book-intro">
  <h1><?= label('index') ?></h1>
  <p><?= label('indexHint') ?></p>
</header>
<?php require __DIR__.'/search.php'; ?>
<?php if ($search!==''): $matches=$book->search($search); ?>
  <h2><?= label('results',['query'=>$search,'count'=>count($matches)]) ?></h2>
  <?php if (!$matches): ?><p><?= label('noResults') ?></p><?php endif; ?>
  <ul class="book-results">
    <?php foreach ($matches as $id): $topic=$book->topics[$id]; ?>
    <li><small><?= escaped($book->chapters[$topic['chapter']]['title']) ?></small>
      <a href="<?= escaped($book->href($id)) ?>"><?= escaped($topic['title']) ?></a>
      <p><?= escaped(preg_split('/(?<=[.!?])\s+/u',Book::plain($topic['body']),2)[0]) ?></p>
    </li>
    <?php endforeach; ?>
  </ul>
  <a href="./handbook?index=az"><?= label('allTerms') ?> →</a>
<?php else: $alphabet=$book->alphabet(); ?>
  <nav class="book-letters" aria-label="<?= label('letters') ?>">
    <?php foreach (array_keys($alphabet) as $letter): ?><a class="menu-entry" href="#letter-<?= escaped($letter) ?>"><?= escaped($letter) ?></a><?php endforeach; ?>
  </nav>
  <?php foreach ($alphabet as $letter=>$terms): ?>
  <section class="book-letter" id="letter-<?= escaped($letter) ?>">
    <h2><?= escaped($letter) ?></h2>
    <ul><?php foreach ($terms as $entry): $name=$book->topics[$entry['id']]['title']; ?>
      <li><a href="<?= escaped($book->href($entry['id'])) ?>"><?= escaped($entry['term']) ?><?php if ($name!==$entry['term']): ?> <small>→ <?= escaped($name) ?></small><?php endif; ?></a></li>
    <?php endforeach; ?></ul>
  </section>
  <?php endforeach; ?>
<?php endif; ?>
