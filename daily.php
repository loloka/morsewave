<?php
require_once __DIR__ . '/includes/i18n.php';
$activePage = 'daily';
$pageTitle = t('daily.page_title');
$pageDescription = t('seo.desc_daily');
$initialMode = (($_GET['mode'] ?? '') === 'phrase') ? 'phrase' : 'dit';
require __DIR__ . '/includes/header.php';
?>
<link rel="stylesheet" href="<?= asset_v('assets/css/daily-puzzle.css') ?>">

<div class="page-header daily-page-header">
    <span class="eyebrow"><?= t('daily.eyebrow') ?></span>
    <h1><?= t('daily.h1') ?></h1>
    <p class="subtitle"><?= t('daily.subtitle') ?></p>
    <div class="daily-meta-bar">
        <span class="daily-pill" id="daily-puzzle-badge"><?= t('daily.puzzle_num', ['{num}' => '1']) ?></span>
        <span class="daily-pill daily-pill-archive" id="daily-archive-badge" hidden><?= t('daily.archive_badge') ?></span>
        <span class="daily-countdown" id="daily-countdown"></span>
        <button type="button" class="btn btn-secondary btn-sm" id="daily-back-today-btn" hidden><?= t('daily.back_to_today') ?></button>
    </div>
</div>

<div id="live-daily-timer-mount"></div>

<div class="daily-top-controls">
    <div class="mode-switch" role="tablist" aria-label="<?= t('daily.h1') ?>">
        <button type="button"
                class="mode-btn<?= $initialMode === 'dit' ? ' active' : '' ?>"
                data-daily-mode="dit"
                role="tab"
                aria-selected="<?= $initialMode === 'dit' ? 'true' : 'false' ?>">
            <?= t('daily.tab_dit') ?>
        </button>
        <button type="button"
                class="mode-btn<?= $initialMode === 'phrase' ? ' active' : '' ?>"
                data-daily-mode="phrase"
                role="tab"
                aria-selected="<?= $initialMode === 'phrase' ? 'true' : 'false' ?>">
            <?= t('daily.tab_phrase') ?>
        </button>
    </div>

    <div class="daily-lang-switch" role="group" aria-label="<?= t('daily.dict_lang_label') ?>">
        <button type="button" class="chip" data-dict-lang="ru"><?= t('daily.lang_ru') ?></button>
        <button type="button" class="chip" data-dict-lang="en"><?= t('daily.lang_en') ?></button>
    </div>
</div>

<!-- ========== Режим 1: Слово дня (Daily Dit) ========== -->
<section id="daily-dit-section" class="daily-section<?= $initialMode === 'dit' ? '' : ' hidden' ?>">
    <div class="panel daily-card">
        <div class="daily-card-head">
            <div>
                <h2 class="daily-card-title"><?= t('daily.dit_title') ?></h2>
                <p class="daily-card-desc"><?= t('daily.dit_desc') ?></p>
            </div>
            <div class="daily-stats-row">
                <span class="daily-stat-pill" id="dit-streak-pill"><?= t('daily.dit_streak', ['{streak}' => 0]) ?></span>
                <span class="daily-stat-pill" id="dit-tries-pill"><?= t('daily.dit_tries', ['{tries}' => 0]) ?></span>
                <span class="daily-stat-pill" id="dit-listens-pill"><?= t('daily.dit_listens', ['{listens}' => 0]) ?></span>
            </div>
        </div>

        <div class="daily-audio-controls">
            <div class="daily-play-group">
                <button type="button" class="btn btn-primary" id="dit-play-btn" title="F7"><?= t('daily.dit_play') ?> <kbd class="btn-kbd">F7</kbd></button>
                <button type="button" class="btn btn-secondary" id="dit-stop-btn" disabled><?= t('daily.dit_stop') ?></button>
                <button type="button" class="btn btn-secondary" id="dit-giveup-btn" hidden><?= t('daily.dit_give_up') ?></button>
            </div>

            <div class="daily-wpm-box">
                <div class="daily-wpm-header">
                    <label for="dit-wpm-range"><?= t('daily.dit_speed_label') ?></label>
                    <strong id="dit-wpm-value">25 WPM</strong>
                </div>
                <input type="range" id="dit-wpm-range" min="15" max="75" step="1" value="25">
                <div class="daily-wpm-hint" id="dit-wpm-hint"></div>
            </div>
        </div>

        <div class="daily-visual-bar">
            <label class="daily-visual-toggle">
                <input type="checkbox" id="dit-visual-toggle">
                <span><?= t('daily.dit_visual_hint') ?></span>
            </label>
            <span class="daily-visual-warn" id="dit-visual-warn" hidden>
                <?= t('daily.dit_visual_warn', ['{xp}' => 15]) ?>
            </span>
        </div>

        <div class="daily-signal-wrap" id="dit-signal-wrap" hidden>
            <div class="morse-lamp" id="dit-morse-lamp" aria-hidden="true"></div>
            <div class="signal-line" id="dit-signal-line" aria-hidden="true"></div>
        </div>

        <div class="daily-wordle-wrap">
            <div class="wordle-grid" id="dit-grid" aria-live="polite"></div>
            <div class="daily-feedback" id="dit-feedback" role="status"></div>
        </div>

        <div class="daily-result-banner" id="dit-result-banner" hidden>
            <div class="daily-result-title" id="dit-result-title"></div>
            <div class="daily-result-sub" id="dit-result-sub"></div>
        </div>

        <div class="daily-keyboard" id="dit-keyboard" aria-label="<?= t('daily.keyboard_aria') ?>"></div>

        <div class="daily-legend">
            <span class="legend-item"><span class="legend-swatch exact"></span> <?= t('daily.dit_legend_exact') ?></span>
            <span class="legend-item"><span class="legend-swatch present"></span> <?= t('daily.dit_legend_present') ?></span>
            <span class="legend-item"><span class="legend-swatch absent"></span> <?= t('daily.dit_legend_absent') ?></span>
        </div>
    </div>
</section>

<!-- ========== Режим 2: Фраза дня (Daily Phrase) ========== -->
<section id="daily-phrase-section" class="daily-section<?= $initialMode === 'phrase' ? '' : ' hidden' ?>">
    <div class="panel daily-card">
        <div class="daily-card-head">
            <div>
                <h2 class="daily-card-title"><?= t('daily.phrase_title') ?></h2>
                <p class="daily-card-desc"><?= t('daily.phrase_desc') ?></p>
            </div>
            <div class="daily-stats-row">
                <span class="daily-stat-pill" id="phrase-lang-pill">RU</span>
                <span class="daily-stat-pill" id="phrase-listens-pill"><?= t('daily.phrase_listens', ['{listens}' => 0]) ?></span>
                <span class="daily-stat-pill"><?= t('daily.phrase_one_try', ['{xp}' => 20]) ?></span>
            </div>
        </div>

        <div class="daily-audio-controls">
            <div class="daily-play-group">
                <button type="button" class="btn btn-primary" id="phrase-play-btn" title="F7"><?= t('daily.phrase_play') ?> <kbd class="btn-kbd">F7</kbd></button>
                <button type="button" class="btn btn-secondary" id="phrase-stop-btn" disabled><?= t('daily.dit_stop') ?></button>
            </div>

            <div class="daily-wpm-box">
                <div class="daily-wpm-header">
                    <label for="phrase-wpm-range"><?= t('daily.dit_speed_label') ?></label>
                    <strong id="phrase-wpm-value">18 WPM</strong>
                </div>
                <input type="range" id="phrase-wpm-range" min="10" max="45" step="1" value="18">
            </div>
        </div>

        <div class="phrase-quiz-box">
            <div class="phrase-question-eyebrow">❓ <?= t('daily.phrase_question_label') ?></div>
            <h3 class="phrase-question" id="phrase-question"></h3>
            <div class="phrase-options" id="phrase-options"></div>
            <div class="daily-feedback" id="phrase-feedback" role="status"></div>
        </div>

        <div class="daily-result-banner" id="phrase-result-banner" hidden>
            <div class="daily-result-title" id="phrase-result-title"></div>
            <div class="daily-phrase-reveal">
                <span class="daily-phrase-label"><?= t('daily.phrase_explanation') ?>:</span>
                <code id="phrase-reveal-text"></code>
            </div>
            <div class="daily-result-sub" id="phrase-result-sub"></div>
        </div>
    </div>
</section>

<!-- ========== Архив (30 дней) ========== -->
<section class="panel daily-archive-panel">
    <details id="daily-archive-details">
        <summary class="daily-archive-summary">
            <span><?= t('daily.archive_title') ?> (30)</span>
            <span class="daily-archive-summary-hint"><?= t('daily.archive_btn') ?></span>
        </summary>
        <p class="daily-archive-note"><?= t('daily.archive_note') ?></p>
        <div class="daily-archive-grid" id="daily-archive-grid"></div>
    </details>
</section>

<!-- ========== SEO-описание ========== -->
<section class="panel daily-seo-panel">
    <h2><?= t('daily.seo_h2') ?></h2>
    <p><?= t('daily.seo_p1') ?></p>
    <p><?= t('daily.seo_p2') ?></p>
</section>

<div class="daily-toast" id="daily-toast" role="status" aria-live="polite"></div>

<?php
$extraScripts = ['daily-words-en.js', 'daily-words-ru.js', 'daily-guesses-en.js', 'daily-guesses-ru.js', 'daily-phrases.js'];
$pageScript = 'daily-puzzle.js';
require __DIR__ . '/includes/footer.php';
?>
