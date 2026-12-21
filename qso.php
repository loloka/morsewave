<?php
require_once __DIR__ . '/includes/i18n.php';
$pageTitle = t('qso.title');
$pageDescription = t('seo.desc_qso');
$activePage = 'qso';
$extraScripts = ['qso-data.js', 'qso-engine.js'];
$pageScript = 'qso.js';
include __DIR__ . '/includes/header.php';
?>

<link rel="stylesheet" href="<?= asset_v('assets/css/qso.css') ?>">

<div class="card-eyebrow"><?= t('qso.eyebrow') ?></div>
<div class="qso-hero-head">
    <div>
        <h1><?= t('qso.h1') ?></h1>
        <p class="qso-intro"><?= t('qso.intro') ?></p>
    </div>
    <div class="qso-hero-badges" aria-hidden="true">
        <span class="qso-hero-badge"><?= mw_icon('headphones', 15) ?> <?= t('qso.highlight_listen') ?></span>
        <span class="qso-hero-badge"><?= mw_icon('zap', 15) ?> <?= t('qso.highlight_send') ?></span>
        <span class="qso-hero-badge"><?= mw_icon('notebook', 15) ?> <?= t('qso.highlight_log') ?></span>
    </div>
</div>

<!-- ======================= НАСТРОЙКА ЭФИРА ======================= -->
<div class="card mt-3" id="qso-setup">
    <div class="flex-between flex-wrap gap-2" style="align-items:flex-start;">
        <div>
            <h2 class="mt-0"><?= t('qso.setup_title') ?></h2>
            <p class="muted mt-0" style="font-size:13px;"><?= t('qso.setup_sub') ?></p>
        </div>
        <div class="qso-logbook-mini muted" id="qso-setup-stats"></div>
    </div>

    <div class="qso-setup-grid mt-2">
        <div class="qso-setup-col">
            <div class="qso-field-label" id="qso-mode-label"><?= t('qso.mode_label') ?></div>
            <div class="chip-row" id="qso-mode-chips" role="group" aria-labelledby="qso-mode-label">
                <button type="button" class="chip active" data-mode="guided" aria-pressed="true"><?= t('qso.mode_guided') ?></button>
                <button type="button" class="chip" data-mode="contact" aria-pressed="false"><?= t('qso.mode_contact') ?></button>
                <button type="button" class="chip" data-mode="ragchew" aria-pressed="false"><?= t('qso.mode_ragchew') ?></button>
            </div>
            <div class="qso-chip-desc" id="qso-mode-desc"></div>

            <div class="qso-field-label mt-3" id="qso-role-label"><?= t('qso.role_label') ?></div>
            <div class="chip-row" id="qso-role-chips" role="group" aria-labelledby="qso-role-label">
                <button type="button" class="chip active" data-role="answer" aria-pressed="true"><?= t('qso.role_answer') ?></button>
                <button type="button" class="chip" data-role="call" aria-pressed="false"><?= t('qso.role_call') ?></button>
            </div>
            <div class="qso-chip-desc" id="qso-role-desc"></div>
        </div>

        <div class="qso-setup-col">
            <label class="qso-field-label" for="qso-wpm" id="qso-wpm-label"><?= t('qso.speed_label') ?></label>
            <div class="speed-control qso-speed-control">
                <input type="range" id="qso-wpm" name="wpm" min="8" max="28" step="1" value="12" aria-describedby="qso-wpm-cpm">
                <span class="speed-value mono" id="qso-wpm-value">12</span> <span class="speed-unit">wpm</span>
                <span class="muted cpm-hint" id="qso-wpm-cpm"></span>
            </div>

            <div class="qso-field-label mt-3" id="qso-noise-label"><?= t('qso.noise_label') ?></div>
            <div class="chip-row" id="qso-noise-chips" role="group" aria-labelledby="qso-noise-label">
                <button type="button" class="chip chip-sm active" data-noise="0" aria-pressed="true"><?= t('acc.cw_noise_off') ?></button>
                <button type="button" class="chip chip-sm" data-noise="0.035" aria-pressed="false"><?= t('acc.cw_noise_low') ?></button>
                <button type="button" class="chip chip-sm" data-noise="0.07" aria-pressed="false"><?= t('acc.cw_noise_med') ?></button>
            </div>

            <div class="chip-row mt-3">
                <label class="chip qso-toggle-chip">
                    <input type="checkbox" id="qso-qsb" name="qsb">
                    <span><?= t('qso.qsb_label') ?></span>
                </label>
                <label class="chip qso-toggle-chip" title="<?= htmlspecialchars(t('qso.subtitles_hint')) ?>">
                    <input type="checkbox" id="qso-subtitles" name="subtitles">
                    <span><?= t('qso.subtitles_label') ?></span>
                </label>
            </div>
            <div class="qso-chip-desc"><?= t('qso.subtitles_hint') ?></div>
        </div>
    </div>

    <div class="mt-3">
        <div class="flex-between flex-wrap gap-1" style="align-items:baseline;">
            <div class="qso-field-label" style="margin-bottom:0;"><?= t('qso.operator_title') ?></div>
            <div class="muted" style="font-size:12px;"><?= t('qso.operator_hint') ?></div>
        </div>
        <div class="qso-operator-grid mt-2">
            <label class="qso-input-wrap">
                <span><?= t('qso.field_call') ?></span>
                <input type="text" id="qso-my-call" name="callsign" class="answer-input qso-input" maxlength="10" autocomplete="off" autocapitalize="characters" spellcheck="false">
            </label>
            <label class="qso-input-wrap">
                <span><?= t('qso.field_name') ?></span>
                <input type="text" id="qso-my-name" name="name" class="answer-input qso-input" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false">
            </label>
            <label class="qso-input-wrap">
                <span><?= t('qso.field_qth') ?></span>
                <input type="text" id="qso-my-qth" name="qth" class="answer-input qso-input" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false">
            </label>
            <label class="qso-input-wrap">
                <span><?= t('qso.field_rig') ?></span>
                <input type="text" id="qso-my-rig" name="rig" class="answer-input qso-input" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false">
            </label>
            <label class="qso-input-wrap">
                <span><?= t('qso.field_ant') ?></span>
                <input type="text" id="qso-my-ant" name="ant" class="answer-input qso-input" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false">
            </label>
            <label class="qso-input-wrap">
                <span><?= t('qso.field_wx') ?></span>
                <input type="text" id="qso-my-wx" name="wx" class="answer-input qso-input" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false">
            </label>
        </div>
        <div class="feedback mt-1" id="qso-profile-error" role="status" aria-live="polite"></div>
    </div>

    <div class="btn-row mt-3" style="align-items:center;">
        <button type="button" class="btn btn-primary" id="qso-start-btn"><?= t('qso.start_btn') ?> <?= mw_icon('radio', 16) ?></button>
        <button type="button" class="btn qso-serial-btn" id="qso-serial-btn-setup">
            <?= mw_icon('zap', 15) ?> <span data-serial-label><?= t('qso.serial_connect') ?></span>
        </button>
        <span class="qso-serial-status muted" data-serial-status></span>
    </div>
    <div class="feedback mt-1" id="qso-serial-feedback" role="status" aria-live="polite"></div>
    <div class="muted mt-1" style="font-size:12px;"><?= t('qso.start_hint') ?></div>

    <details class="qso-cheatsheet mt-3">
        <summary><?= mw_icon('book-open', 15) ?> <?= t('qso.cheatsheet_title') ?></summary>
        <div class="qso-cheat-grid mt-2" translate="no">
            <div><code>CQ</code><span><?= t('qso.cheat_cq') ?></span></div>
            <div><code>DE</code><span><?= t('qso.cheat_de') ?></span></div>
            <div><code>K</code><span><?= t('qso.cheat_k') ?></span></div>
            <div><code>R</code><span><?= t('qso.cheat_r') ?></span></div>
            <div><code>5NN / 599</code><span><?= t('qso.cheat_5nn') ?></span></div>
            <div><code>TU</code><span><?= t('qso.cheat_tu') ?></span></div>
            <div><code>73</code><span><?= t('qso.cheat_73') ?></span></div>
            <div><code>SK</code><span><?= t('qso.cheat_sk') ?></span></div>
            <div><code>NAME / QTH</code><span><?= t('qso.cheat_name_qth') ?></span></div>
            <div><code>RIG / ANT / WX</code><span><?= t('qso.cheat_rig_ant_wx') ?></span></div>
            <div><code>AGN? / PSE RPT</code><span><?= t('qso.cheat_agn') ?></span></div>
            <div><code>QRZ?</code><span><?= t('qso.cheat_qrz') ?></span></div>
        </div>
    </details>
</div>

<!-- ======================= СЕССИЯ ЭФИРА ======================= -->
<div class="card mt-3" id="qso-session" style="display:none;" tabindex="-1">
    <h2 class="qso-sr-only"><?= t('qso.session_eyebrow') ?></h2>
    <div class="qso-session-top">
        <div class="qso-session-heading">
            <div class="card-eyebrow" style="margin-bottom:2px;"><?= t('qso.session_eyebrow') ?></div>
            <div class="qso-session-meta mono" id="qso-session-meta"></div>
        </div>
        <div class="qso-session-controls">
            <div class="qso-status-pill" id="qso-status" role="status" aria-live="polite">
                <span class="qso-status-dot" aria-hidden="true"></span>
                <span id="qso-status-text"></span>
            </div>
            <button type="button" class="btn btn-sm" id="qso-stop-btn"><?= t('qso.stop_btn') ?> <kbd class="btn-kbd">Esc</kbd></button>
        </div>
    </div>

    <div class="qso-prompt mt-2" id="qso-prompt">
        <div class="qso-prompt-title" id="qso-prompt-title"></div>
        <div class="qso-prompt-text" id="qso-prompt-text"></div>
    </div>

    <div class="qso-guide" id="qso-guide-box" style="display:none;">
        <div class="qso-guide-head">
            <span class="qso-guide-label"><?= t('qso.guide_label') ?></span>
            <button type="button" class="btn btn-sm" id="qso-hint-btn" style="display:none;"><?= t('qso.hint_btn') ?></button>
        </div>
        <div class="qso-guide-text mono" id="qso-guide-text" translate="no"></div>
    </div>

    <div class="qso-radio-row mt-2">
        <div class="lamp-row">
            <div class="morse-lamp" id="qso-lamp"></div>
            <button type="button" class="btn btn-sm" id="qso-signal-toggle"></button>
            <button type="button" class="btn btn-sm qso-serial-btn" id="qso-serial-btn-session">
                <?= mw_icon('zap', 14) ?> <span data-serial-label><?= t('qso.serial_connect') ?></span>
            </button>
            <span class="qso-serial-status muted" data-serial-status></span>
        </div>
        <div class="muted qso-key-reminder"><?= mw_icon('info', 13) ?> <?= t('qso.esc_hint') ?></div>
    </div>
    <div class="signal-line mt-2" id="qso-signal"></div>

    <div class="qso-log" id="qso-log" aria-live="polite"></div>

    <div class="qso-checks" id="qso-checks"></div>

    <div class="qso-transmit" id="qso-transmit">
        <div class="qso-transmit-head">
            <div class="qso-field-label" style="margin-bottom:0;"><?= t('qso.transmit_title') ?></div>
            <div class="qso-tx-status muted" id="qso-tx-status"></div>
        </div>
        <div class="qso-tx-display mono" id="qso-tx-display" translate="no"><span class="qso-tx-placeholder" id="qso-tx-placeholder"><?= htmlspecialchars(t('qso.tx_placeholder')) ?></span><span class="qso-tx-text" id="qso-tx-text"></span><span class="qso-tx-caret" aria-hidden="true">▌</span></div>
        <div class="qso-transmit-grid">
            <div class="qso-key-wrap">
                <div class="telegraph-key qso-key-pad" id="qso-key" tabindex="0"><?= t('qso.key_label') ?></div>
            </div>
            <div class="qso-tx-controls">
                <div class="qso-field-label"><?= t('qso.tx_howto_label') ?></div>
                <div class="qso-tx-controls-hint" id="qso-transmit-hint"><?= t('qso.tx_hint') ?></div>
                <div class="btn-row mt-2">
                    <button type="button" class="btn btn-primary" id="qso-send-btn"><?= t('qso.send_btn') ?> <kbd class="btn-kbd">Enter</kbd></button>
                    <button type="button" class="btn btn-sm" id="qso-erase-btn"><?= t('qso.erase_btn') ?> <kbd class="btn-kbd">⌫</kbd></button>
                    <button type="button" class="btn btn-sm" id="qso-clear-btn"><?= t('qso.clear_btn') ?></button>
                </div>
                <div class="qso-dots-hint"><?= mw_icon('info', 13) ?> <?= t('qso.dots_clear_hint') ?></div>
            </div>
        </div>
        <div class="feedback mt-2" id="qso-feedback" role="status" aria-live="polite"></div>
    </div>
</div>

<!-- ======================= QSL-ЖУРНАЛ ======================= -->
<div class="card mt-3" id="qso-journal" style="display:none;" tabindex="-1">
    <div class="card-eyebrow"><?= t('qso.journal_eyebrow') ?></div>
    <h2 class="mt-0"><?= t('qso.journal_title') ?></h2>
    <p class="muted"><?= t('qso.journal_sub') ?></p>
    <div class="qso-journal-grid mt-2" id="qso-journal-fields"></div>
    <div class="btn-row mt-3">
        <button type="button" class="btn btn-primary" id="qso-journal-submit"><?= t('qso.journal_submit') ?></button>
    </div>
    <div class="feedback mt-2" id="qso-journal-feedback" role="status" aria-live="polite"></div>
</div>

<!-- ======================= РЕЗУЛЬТАТ ======================= -->
<div class="card mt-3 qso-result-card" id="qso-result" style="display:none;" tabindex="-1">
    <div id="qso-result-body"></div>
    <div class="btn-row mt-3">
        <button type="button" class="btn btn-primary" id="qso-again-btn"><?= t('qso.again_btn') ?></button>
        <button type="button" class="btn" id="qso-setup-btn"><?= t('qso.setup_btn') ?></button>
    </div>
</div>

<!-- ======================= АППАРАТНЫЙ ЖУРНАЛ ======================= -->
<div class="card mt-3" id="qso-logbook">
    <div class="flex-between flex-wrap gap-2" style="align-items:baseline;">
        <div>
            <div class="card-eyebrow"><?= t('qso.log_eyebrow') ?></div>
            <h2 class="mt-0" style="margin-bottom:2px;"><?= t('qso.log_title') ?></h2>
            <p class="muted mt-0" style="font-size:13px;"><?= t('qso.log_sub') ?></p>
        </div>
        <div class="qso-logbook-stats" id="qso-logbook-stats"></div>
    </div>
    <div class="qso-logbook-body mt-2" id="qso-logbook-body"></div>
</div>

<?php include __DIR__ . '/includes/footer.php'; ?>
