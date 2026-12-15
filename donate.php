<?php
require_once __DIR__ . '/includes/i18n.php';
require_once __DIR__ . '/includes/auth.php';
require_once __DIR__ . '/includes/donation_service.php';
ensure_donation_tables($pdo);

$pageTitle = t('donate.h1');
$pageDescription = t('seo.desc_donate');
$activePage = 'donate';
$pageScript = 'donate.js';
$currentUser = current_user($pdo);

include __DIR__ . '/includes/header.php';
?>

<header class="donate-hero">
    <div class="donate-hero-top">
        <span class="card-eyebrow"><?= t('donate.eyebrow') ?></span>
        <span class="donate-hero-chip">R9OGL · 73 · CW</span>
    </div>
    <h1><?= t('donate.h1') ?></h1>
    <p class="donate-hero-desc"><?= t('donate.intro') ?></p>
    <div class="donate-hero-actions">
        <a href="#hardware" class="btn btn-primary"><?= t('donate.hw_cta') ?></a>
        <a href="#sbp-block" class="btn btn-secondary"><?= t('donate.sbp_cta') ?></a>
    </div>
</header>

<!-- Appreciation Tiers -->
<section class="mt-5" id="tiers-section">
    <div class="donate-section-head">
        <div class="card-eyebrow">CW SUPPORT TIERS</div>
        <h2><?= t('donate.cards_title') ?></h2>
    </div>

    <div class="donate-tiers-grid">
        <div class="donate-tier-card" role="button" tabindex="0" data-amount="150" data-tier="<?= htmlspecialchars(t('donate.tier1_title')) ?>">
            <div class="donate-tier-header">
                <span class="donate-tier-amount">150 ₽</span>
                <span class="donate-tier-icon">☕</span>
            </div>
            <div class="donate-tier-title"><?= t('donate.tier1_title') ?></div>
            <div class="donate-tier-desc"><?= t('donate.tier1_desc') ?></div>
        </div>

        <div class="donate-tier-card" role="button" tabindex="0" data-amount="350" data-tier="<?= htmlspecialchars(t('donate.tier2_title')) ?>">
            <div class="donate-tier-header">
                <span class="donate-tier-amount">350 ₽</span>
                <span class="donate-tier-icon">⚡</span>
            </div>
            <div class="donate-tier-title"><?= t('donate.tier2_title') ?></div>
            <div class="donate-tier-desc"><?= t('donate.tier2_desc') ?></div>
        </div>

        <div class="donate-tier-card" role="button" tabindex="0" data-amount="750" data-tier="<?= htmlspecialchars(t('donate.tier3_title')) ?>">
            <div class="donate-tier-header">
                <span class="donate-tier-amount">750 ₽</span>
                <span class="donate-tier-icon">📻</span>
            </div>
            <div class="donate-tier-title"><?= t('donate.tier3_title') ?></div>
            <div class="donate-tier-desc"><?= t('donate.tier3_desc') ?></div>
        </div>

        <div class="donate-tier-card active" role="button" tabindex="0" data-amount="1500" data-tier="<?= htmlspecialchars(t('donate.tier4_title')) ?>">
            <div class="donate-tier-header">
                <span class="donate-tier-amount">1 500 ₽</span>
                <span class="donate-tier-icon">📡</span>
            </div>
            <div class="donate-tier-title"><?= t('donate.tier4_title') ?></div>
            <div class="donate-tier-desc"><?= t('donate.tier4_desc') ?></div>
        </div>

        <div class="donate-tier-card" role="button" tabindex="0" data-amount="0" data-tier="<?= htmlspecialchars(t('donate.tier0_title')) ?>">
            <div class="donate-tier-header">
                <span class="donate-tier-amount signal">0 ₽</span>
                <span class="donate-tier-icon">💌</span>
            </div>
            <div class="donate-tier-title"><?= t('donate.tier0_title') ?></div>
            <div class="donate-tier-desc"><?= t('donate.tier0_desc') ?></div>
        </div>
    </div>

    <p class="donate-humor"><?= t('donate.critique_humor') ?></p>
</section>

<!-- Hardware rewards: boards & kits -->
<section class="donate-hardware-section" id="hardware">
    <div class="donate-section-head">
        <div class="card-eyebrow"><?= t('donate.hw_eyebrow') ?></div>
        <h2><?= t('donate.hw_title') ?></h2>
        <p><?= t('donate.hw_intro') ?></p>
    </div>

    <div class="donate-gallery">
        <figure class="donate-gallery-item donate-gallery-main">
            <img src="<?= asset_v('assets/img/morsewave_pro_pcb_bare.jpg') ?>" alt="<?= htmlspecialchars(t('donate.hw_gallery_alt_bare')) ?>" loading="lazy">
        </figure>
        <figure class="donate-gallery-item">
            <img src="<?= asset_v('assets/img/morsewave_pro_pcb_batch.jpg') ?>" alt="<?= htmlspecialchars(t('donate.hw_gallery_alt_batch')) ?>" loading="lazy">
        </figure>
        <figure class="donate-gallery-item">
            <img src="<?= asset_v('assets/img/morsewave_pro_keyer_assembled.jpg') ?>" alt="<?= htmlspecialchars(t('donate.hw_gallery_alt_assembled')) ?>" loading="lazy">
        </figure>
    </div>

    <div class="donate-hardware-grid">
        <div class="donate-tier-card hardware-tier-card"
             role="button" tabindex="0"
             data-amount="1000"
             data-tier="<?= htmlspecialchars(t('donate.hw_board_title')) ?>">
            <div class="donate-tier-header">
                <span class="donate-tier-amount"><?= t('donate.hw_price_board') ?></span>
                <span class="hardware-badge"><?= t('donate.hw_board_badge') ?></span>
            </div>
            <div class="donate-tier-title"><?= t('donate.hw_board_title') ?></div>
            <div class="donate-tier-desc"><?= t('donate.hw_board_desc') ?></div>
            <div class="hardware-meta"><?= t('donate.hw_board_meta') ?></div>
        </div>

        <div class="donate-tier-card hardware-tier-card"
             role="button" tabindex="0"
             data-amount="3000"
             data-tier="<?= htmlspecialchars(t('donate.hw_kit_title')) ?>">
            <div class="donate-tier-header">
                <span class="donate-tier-amount"><?= t('donate.hw_price_kit') ?></span>
                <span class="hardware-badge teal"><?= t('donate.hw_kit_badge') ?></span>
            </div>
            <div class="donate-tier-title"><?= t('donate.hw_kit_title') ?></div>
            <div class="donate-tier-desc"><?= t('donate.hw_kit_desc') ?></div>
            <div class="hardware-meta"><?= t('donate.hw_kit_meta') ?></div>
        </div>
    </div>

    <div class="donate-hardware-footer">
        <div class="muted">
            <div><?= t('donate.hw_pick_hint') ?></div>
            <div><?= t('donate.hw_delivery_note') ?></div>
        </div>
        <a href="keyer.php#pcb-order" class="btn btn-secondary"><?= t('donate.hw_order_link') ?></a>
    </div>
</section>

<!-- SBP Payment Box -->
<section class="sbp-card mt-5" id="sbp-block">
    <div class="donate-section-head compact">
        <div class="card-eyebrow"><?= t('donate.sbp_eyebrow') ?></div>
        <h2><?= t('donate.sbp_title') ?></h2>
        <p><?= t('donate.sbp_desc') ?></p>
    </div>

    <?php if (mw_current_lang() === 'en'): ?>
    <div class="donate-intl-notice">
        <div class="donate-intl-title">🌍 <?= t('donate.intl_notice_title') ?></div>
        <div><?= t('donate.intl_notice_desc') ?></div>
    </div>
    <?php endif; ?>

    <div class="sbp-qr-wrap">
        <img src="assets/img/ozon_sbp_qr.png" alt="<?= htmlspecialchars(t('donate.sbp_qr_alt')) ?>" class="sbp-qr-img" />
    </div>

    <div class="sbp-meta">
        <span><span class="muted"><?= t('donate.sbp_recipient') ?>:</span> <strong><?= t('donate.sbp_recipient_name') ?></strong></span>
        <span class="dot">·</span>
        <span><span class="muted"><?= t('donate.sbp_bank') ?>:</span> <strong><?= t('donate.sbp_bank_name') ?></strong></span>
    </div>

    <div class="sbp-actions">
        <a href="https://finance.ozon.ru/apps/sbp/ozonbankpay/01a0c427-d792-7435-8819-ce9c84f7b78e" target="_blank" rel="noopener" class="btn btn-primary">
            <?= t('donate.sbp_open_app') ?>
        </a>
        <button type="button" id="copy-sbp-link-btn" class="btn btn-secondary" data-link="https://finance.ozon.ru/apps/sbp/ozonbankpay/01a0c427-d792-7435-8819-ce9c84f7b78e">
            <?= t('donate.sbp_copy_link') ?>
        </button>
    </div>

    <p class="sbp-note">ℹ️ <?= t('donate.sbp_note') ?></p>
</section>

<!-- Report / Send Thanks Form -->
<section class="card donate-form-card mt-5" id="donate-report-form-card">
    <div class="donate-section-head compact">
        <h3>💬 <?= t('donate.form_title') ?></h3>
        <p><?= t('donate.form_desc') ?></p>
    </div>

    <form id="donate-report-form">
        <div class="donate-form-grid">
            <div class="donate-form-field">
                <label for="donate-callsign"><?= t('donate.form_callsign') ?></label>
                <input type="text" id="donate-callsign" name="callsign" value="<?= htmlspecialchars($currentUser['name'] ?? '') ?>" placeholder="R9OGL / Иван" required />
            </div>
            <div class="donate-form-field">
                <label for="donate-amount"><?= t('donate.form_amount') ?></label>
                <input type="number" id="donate-amount" name="amount" value="1500" min="0" step="50" />
            </div>
        </div>

        <div class="donate-form-field mt-2">
            <label for="donate-message"><?= t('donate.form_message') ?></label>
            <textarea id="donate-message" name="message" rows="3" placeholder="Спасибо за отличный тренажёр! 73 & DX..."></textarea>
        </div>

        <label class="donate-anon-row" for="donate-anonymous">
            <input type="checkbox" id="donate-anonymous" name="is_anonymous" />
            <span><?= t('donate.form_anonymous') ?></span>
        </label>

        <input type="hidden" id="donate-tier-title" name="tier_title" value="<?= htmlspecialchars(t('donate.tier4_title')) ?>" />

        <div class="donate-form-actions">
            <button type="submit" class="btn btn-primary"><?= t('donate.form_submit') ?></button>
            <span id="donate-form-status" class="donate-form-status"></span>
        </div>
    </form>
</section>

<!-- Wall of Fame -->
<section class="mt-5" id="wall-section">
    <div class="donate-section-head">
        <div class="card-eyebrow">WALL OF APPRECIATION</div>
        <h2><?= t('donate.wall_title') ?></h2>
        <p><?= t('donate.wall_intro') ?></p>
    </div>

    <div class="wall-grid" id="wall-grid">
        <p class="muted"><?= t('index.loading') ?></p>
    </div>
</section>

<!-- Other Payment Methods -->
<section class="card donate-other-card mt-4">
    <h4>🌍 <?= t('donate.other_methods_title') ?></h4>
    <p class="muted"><?= t('donate.other_methods_desc') ?></p>
</section>

<?php include __DIR__ . '/includes/footer.php'; ?>
