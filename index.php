<?php
require_once __DIR__ . '/includes/i18n.php';
$pageTitle = null; // на главной используем полный SEO-заголовок site.title_home
$activePage = 'index';
$pageScript = 'home.js';
$mwCurrentHost = strtolower(preg_replace('/:\d+$/', '', $_SERVER['HTTP_HOST'] ?? ''));
$mwIsNewDomain = in_array($mwCurrentHost, ['morsewave.ru', 'www.morsewave.ru'], true);
include __DIR__ . '/includes/header.php';
?>

<?php if (!$mwIsNewDomain): ?>
<aside class="domain-move-banner" id="domain-move-banner" aria-label="<?= htmlspecialchars(t('index.domain_move_aria')) ?>">
    <div class="domain-move-top">
        <div class="domain-move-eyebrow mono">
            <span class="tag-pulse tag-pulse-amber" aria-hidden="true"></span>
            <span class="domain-move-icon"><?= mw_icon('antenna', 15) ?></span>
            <span>QSY</span>
            <span class="domain-move-sep">·</span>
            <span class="domain-move-route">morse.r9old.ru → morsewave.ru</span>
            <span class="promo-badge mono badge-contest"><?= t('index.domain_move_badge') ?></span>
        </div>
        <button type="button" class="domain-move-close" id="domain-move-close" aria-label="<?= htmlspecialchars(t('index.domain_move_close')) ?>" title="<?= htmlspecialchars(t('index.domain_move_close')) ?>">×</button>
    </div>

    <div class="domain-move-body">
        <div class="domain-move-copy">
            <h2 class="domain-move-title"><?= t('index.domain_move_title') ?></h2>
            <p class="domain-move-desc"><?= t('index.domain_move_text') ?></p>
        </div>
        <div class="domain-move-actions">
            <a href="https://morsewave.ru/" class="btn btn-contest btn-sm" id="domain-move-cta"><?= t('index.domain_move_btn_open') ?></a>
            <a href="account.php?tab=backup" class="btn btn-sm"><?= t('index.domain_move_btn_backup') ?></a>
            <span class="domain-move-xp-pill mono" id="domain-move-xp-pill" style="display:none;"></span>
        </div>
    </div>
</aside>
<script>try{if(localStorage.getItem('morsewave_domain_notice_dismissed_v1')==='1'){var b=document.getElementById('domain-move-banner');if(b)b.style.display='none';}}catch(e){}</script>
<?php endif; ?>

<!-- Герой — раньше h1/lead были жёстко ограничены по ширине (max-width,
     см. .hero h1/.hero p.lead в style.css) просто для читаемости строки, и
     на широких экранах это оставляло пустой прямоугольник справа от текста
     (реальный фидбек владельца, 2026-08-01: "смотри какой там пустующий
     квадрат"). Промо мини-игры раньше стояло отдельной секцией НИЖЕ hero —
     теперь это вторая колонка .hero-grid, занимает именно то пустое место.
     На мобильном/узком экране .hero-grid схлопывается в одну колонку (см.
     media query в style.css) — получается ровно то же поведение, что было
     раньше у отдельной секции: промо идёт в потоке сразу за текстом и
     честно попадает на первый экран, без отдельных мобильных правил под
     эту карточку. Ссылка по-прежнему ведёт СРАЗУ в режим
     (learn.php?mode=invasion — см. applyModeFromUrl в learn.js). -->
<section class="hero">
    <div class="hero-grid">
        <div class="hero-main">
            <div class="card-eyebrow">· − · · · − &nbsp;· · − &nbsp;· −</div>
            <h1><?= t('index.hero_title') ?></h1>
            <p class="lead"><?= t('index.hero_lead') ?></p>

            <div id="hero-signal" class="signal-line" style="margin: 20px 0;"></div>

            <div class="btn-row" style="align-items:center;">
                <a href="learn.php" class="btn btn-primary"><?= t('index.start_letters') ?></a>
                <a href="dosaaf.php" class="btn"><?= t('index.dosaaf_method') ?></a>
                <a href="koch.php" class="btn-quiet"><?= t('index.koch_method') ?></a>
            </div>

            <div class="hero-auth-note mt-2">
                <a href="account.php?mode=register" class="hero-account-link" style="display:inline-flex; align-items:center; gap:6px; font-size:13px; color:var(--text-muted); text-decoration:none;">
                    <?= mw_icon('user', 14) ?>
                    <span><?= t('index.hero_create_account') ?></span>
                </a>
            </div>
        </div>

        <div class="hero-promo">
            <div class="card promo-card promo-card-contest" id="qsy-card">
                <div class="promo-header">
                    <div class="promo-terminal-path mono">
                        <span class="path-root">morsewave</span><span class="path-slash">/</span><span class="path-name path-amber">qsy</span>
                    </div>
                    <div class="promo-badges">
                        <span class="promo-badge mono badge-v"><?= MW_VERSION ?></span>
                        <span class="promo-badge mono badge-contest"><?= mw_icon('antenna', 11) ?> <?= t('index.server_move_badge') ?></span>
                        <button type="button" class="domain-move-close promo-close" id="qsy-card-close" aria-label="<?= htmlspecialchars(t('index.domain_move_close')) ?>" title="<?= htmlspecialchars(t('index.domain_move_close')) ?>">×</button>
                    </div>
                </div>

                <div class="promo-card-body">
                    <h3 class="promo-card-title"><?= t('index.server_move_title') ?></h3>
                    <p class="promo-card-desc"><?= t('index.server_move_text') ?></p>

                    <div class="promo-tags-row mono">
                        <span class="promo-tag"><span class="tag-pulse tag-pulse-amber"></span><?= mw_icon('zap', 12) ?> <?= t('index.server_move_tag_server') ?></span>
                        <span class="promo-tag"><?= mw_icon('globe', 12) ?> <?= t('index.server_move_tag_domain') ?></span>
                        <span class="promo-tag"><?= mw_icon('lock', 12) ?> <?= t('index.server_move_tag_saved') ?></span>
                    </div>

                    <div class="promo-card-footer">
                        <a href="account.php" class="btn btn-contest btn-sm"><?= t('index.server_move_btn') ?></a>
                        <span class="promo-sub-meta mono muted">account.php</span>
                    </div>
                </div>
            </div>
            <script>try{if(localStorage.getItem('morsewave_qsy_card_dismissed_v1')==='1'){var qc=document.getElementById('qsy-card');if(qc)qc.style.display='none';}}catch(e){}</script>

            <div class="card promo-card promo-card-invaders2">
                <div class="promo-header">
                    <div class="promo-terminal-path mono">
                        <span class="path-root">morsewave</span><span class="path-slash">/</span><span class="path-name path-phosphor">arcade</span>
                    </div>
                    <div class="promo-badges">
                        <span class="promo-badge mono badge-key">👾 <?= t('index.arcade_badge') ?></span>
                        <span class="promo-badge mono badge-beta">BETA</span>
                    </div>
                </div>

                <div class="promo-card-body">
                    <h3 class="promo-card-title"><?= t('index.arcade_title') ?></h3>
                    <p class="promo-card-desc"><?= t('index.arcade_text') ?></p>

                    <div class="promo-tags-row mono">
                        <span class="promo-tag"><span class="tag-pulse tag-pulse-phosphor"></span><?= t('index.arcade_tag_audio') ?></span>
                        <span class="promo-tag"><?= mw_icon('zap', 12) ?> <?= t('index.arcade_tag_key') ?></span>
                        <span class="promo-tag"><?= mw_icon('star', 12) ?> <?= t('index.arcade_tag_bosses') ?></span>
                    </div>

                    <div class="promo-card-footer">
                        <div class="flex gap-1 flex-wrap">
                            <a href="learn.php?mode=invasion" class="btn btn-sm"><?= t('index.arcade_btn_inv1') ?></a>
                            <a href="invaders.php" class="btn btn-invaders2 btn-sm"><?= t('index.arcade_btn_inv2') ?></a>
                        </div>
                        <span class="promo-sub-meta mono muted">learn.php · invaders.php</span>
                    </div>
                </div>
            </div>
        </div>
    </div>
</section>

<section class="section">
    <!-- Пробовали "тихую" строку без карточек — стало сложнее считывать
         на глаз, что вообще происходит на странице (владелец: "хоть и
         шумно, но раньше было понятно"). Вернули крупные карточки. -->
    <div class="grid grid-4">
        <div class="card stat">
            <span class="label"><?= t('index.stat_xp') ?></span>
            <span class="value" data-nav-xp>0</span>
        </div>
        <div class="card stat">
            <span class="label"><?= t('index.stat_level') ?></span>
            <span class="value" data-nav-level>1</span>
        </div>
        <div class="card stat">
            <span class="label"><?= t('index.stat_streak') ?></span>
            <span class="value flex gap-1" style="align-items:center; color:var(--accent);"><?= mw_icon('flame', 22) ?> <span data-nav-streak>0</span></span>
        </div>
        <div class="card stat">
            <span class="label"><?= t('index.stat_learned') ?></span>
            <span class="value" id="home-learned-count">0</span>
        </div>
    </div>
</section>

<section class="section" id="leaderboard-section">
    <div class="flex-between flex-wrap gap-2">
        <h2 class="mt-0 flex gap-1" style="align-items:center;"><?= mw_icon('trophy', 20) ?> <?= t('index.leaderboard_title') ?></h2>
        <a href="account.php?mode=register" class="btn btn-sm"><?= t('index.leaderboard_join') ?></a>
    </div>
    <p class="muted mt-0" style="font-size:13px;"><?= t('index.leaderboard_intro') ?></p>

    <div class="card mt-2">
        <div class="chip-row">
            <div class="chip active" data-board="xp"><?= t('index.board_by_xp') ?></div>
            <div class="chip" data-board="streak"><?= t('index.board_by_streak') ?></div>
        </div>
        <div class="mt-2" id="leaderboard-xp"><p class="muted"><?= t('index.loading') ?></p></div>
        <div class="mt-2" id="leaderboard-streak" style="display:none;"><p class="muted"><?= t('index.loading') ?></p></div>
        <div class="mt-2" style="text-align:right;">
            <a href="leaderboard.php" class="link" style="font-size:13px;"><?= t('index.leaderboard_view_all') ?></a>
        </div>
    </div>
</section>

<section class="section">
    <div class="card-eyebrow"><?= t('index.start_eyebrow') ?></div>
    <h2><?= t('index.start_h2') ?></h2>
    <p class="muted"><?= t('index.start_intro') ?></p>

    <div class="onboarding-steps mt-3">
        <div class="onboarding-step">
            <div class="step-num">1</div>
            <div class="step-content">
                <div class="step-icon"><?= mw_icon('book', 22) ?></div>
                <h3><?= t('index.step1_title') ?></h3>
                <p><?= t('index.step1_text') ?></p>
                <a href="learn.php" class="btn btn-primary btn-sm"><?= t('index.step1_btn') ?></a>
            </div>
        </div>

        <div class="onboarding-step">
            <div class="step-num">2</div>
            <div class="step-content">
                <div class="step-icon"><?= mw_icon('graduate', 22) ?></div>
                <h3><?= t('index.step2_title') ?></h3>
                <p><?= t('index.step2_text') ?></p>
                <div class="btn-row">
                    <a href="dosaaf.php" class="btn btn-primary btn-sm"><?= t('index.step2_btn_dosaaf') ?></a>
                    <a href="koch.php" class="btn btn-sm"><?= t('index.step2_btn_koch') ?></a>
                </div>
            </div>
        </div>

        <div class="onboarding-step">
            <div class="step-num">3</div>
            <div class="step-content">
                <div class="step-icon"><?= mw_icon('levels', 22) ?></div>
                <h3><?= t('index.step3_title') ?></h3>
                <p><?= t('index.step3_text') ?></p>
                <a href="groups.php" class="btn btn-primary btn-sm"><?= t('index.step3_btn') ?></a>
            </div>
        </div>

        <div class="onboarding-step">
            <div class="step-num">4</div>
            <div class="step-content">
                <div class="step-icon"><?= mw_icon('tower', 22) ?></div>
                <h3><?= t('index.step4_title') ?></h3>
                <p><?= t('index.step4_text') ?></p>
                <div class="btn-row">
                    <a href="callsigns.php" class="btn btn-primary btn-sm"><?= t('index.step4_btn_callsigns') ?></a>
                    <a href="groups.php?mode=abbrev" class="btn btn-sm"><?= t('index.step4_btn_abbrev') ?></a>
                </div>
            </div>
        </div>

        <!-- Пятым шагом — связка с родственным проектом Morse Walker (r9o.ru).
             Сознательно внутри «пути новичка», а не отдельной секцией ниже:
             это логичное продолжение маршрута (приём отдельных знаков → работа
             в эфире), и так «Задание дня» не уезжает вниз страницы. -->
        <div class="onboarding-step">
            <div class="step-num">5</div>
            <div class="step-content">
                <div class="step-icon"><?= mw_icon('radio', 22) ?></div>
                <h3><?= t('index.step5_title') ?></h3>
                <p><?= t('index.step5_text') ?></p>
                <p class="muted" style="font-size:12px;"><?= strtr(t('index.step5_credit'), [
                    '{author}' => '<a href="https://github.com/sc0tfree/morsewalker" target="_blank" rel="noopener">W6NYC</a>',
                    '{adapter}' => '<b>R9OGL</b>',
                ]) ?></p>
                <a href="https://morse.r9o.ru" class="btn btn-primary btn-sm" target="_blank" rel="noopener"><?= t('index.step5_btn') ?></a>
            </div>
        </div>
    </div>
</section>

<section class="section card daily-card" id="daily-card">
    <div class="card-eyebrow flex gap-1" style="align-items:center;"><?= mw_icon('target', 14) ?> <?= t('index.daily_eyebrow') ?></div>
    <h3 id="daily-title"><?= t('index.loading') ?></h3>
    <p id="daily-desc" class="mt-0"></p>
    <a href="#" id="daily-link" class="btn btn-primary"><?= t('index.daily_btn') ?></a>
</section>

<section class="section card" id="community-stats">
    <div class="card-eyebrow"><?= t('index.community_eyebrow') ?></div>
    <p class="mt-0"><?= strtr(t('index.community_text'), [
        '{groups}' => '<b class="mono" id="stat-groups">…</b>',
        '{callsigns}' => '<b class="mono" id="stat-callsigns">…</b>',
    ]) ?></p>
</section>

<?php include __DIR__ . '/includes/footer.php'; ?>
