<?php namespace Studio\Handbook; use function Studio\escaped; ?>
<form class="book-search" action="./handbook" method="get" role="search">
  <label for="lookup"><?= label('searchLabel') ?></label>
  <div>
    <input id="lookup" type="search" name="q" maxlength="160" value="<?= escaped($search) ?>" placeholder="<?= label('searchHint') ?>">
    <button type="submit"><?= label('search') ?></button>
  </div>
</form>
