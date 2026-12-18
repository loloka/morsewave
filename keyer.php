<?php
require_once __DIR__ . '/includes/i18n.php';
require_once __DIR__ . '/includes/auth.php';

$pageTitle = t('keyer.page_title');
$pageDescription = t('seo.desc_keyer');
$activePage = 'keyer';
$pageScript = 'keyhardware.js';
$extraScripts = ['timinglab.js'];
$fwVersion = 'v1.9.0';

$currentUser = !empty($pdo) ? current_user($pdo) : null;
$prefillCallsign = $currentUser['name'] ?? '';

include __DIR__ . '/includes/header.php';
?>

<link rel="stylesheet" href="<?= asset_v('assets/css/keyhardware.css') ?>">

<header class="keyer-hero">
    <div class="keyer-hero-top">
        <span class="hardware-callsign-badge"><span>⚡</span> <?= t('keyer.badge_version', ['{ver}' => $fwVersion]) ?></span>
        <span class="keyer-hero-chip">USB · WebSerial · 115200</span>
    </div>
    <h1><?= t('keyer.hero_title') ?></h1>
    <p class="keyer-hero-desc"><?= t('keyer.hero_desc') ?></p>
    <div class="keyer-hero-actions">
        <a href="#live-bench" class="btn btn-primary"><?= t('keyer.hero_connect_btn') ?></a>
        <a href="keydocs.php" class="btn btn-secondary"><?= t('keyer.docs_footer_btn') ?></a>
        <a href="invaders.php" class="btn btn-ghost"><?= t('invaders.promo_in_keyer_btn') ?></a>
    </div>
    <div class="keyer-browser-note">
        <span class="keyer-browser-mark" aria-hidden="true">🌐</span>
        <div class="keyer-browser-copy">
            <strong><?= t('keyer.browsers_supported') ?></strong>
            <span><?= t('keyer.browsers_desc') ?></span>
        </div>
        <span class="keyer-browser-unsupported"><?= t('keyer.browsers_unsupported') ?></span>
    </div>
</header>

<!-- =========================================================
     РАБОЧАЯ ПАНЕЛЬ: ЖИВОЙ OLED + ПОДКЛЮЧЕНИЕ
     ========================================================= -->
<section class="keyer-workbench" id="live-bench">
    <div class="keyer-card oled-card">
        <div class="keyer-card-head">
            <div>
                <div class="card-eyebrow"><?= t('keyer.oled_live_eyebrow') ?></div>
                <h2><?= t('keyer.oled_title') ?></h2>
            </div>
            <div class="oled-status-bar">
                <div class="key-led-wrapper">
                    <div class="key-led" id="key-led-indicator" title="<?= htmlspecialchars(t('keyer.led_title')) ?>"></div>
                    <span><?= t('keyer.tx_label') ?></span>
                </div>
                <label class="keyer-switch">
                    <input type="checkbox" id="sidetone-toggle">
                    <span class="keyer-switch-track" aria-hidden="true"></span>
                    <span><?= t('keyer.oled_audio_toggle') ?></span>
                </label>
            </div>
        </div>

        <div class="oled-bezel" id="oled-bezel" aria-live="polite">
            <div class="oled-header-line">
                <span class="oled-speed-meta"><span id="oled-wpm-text">20 WPM</span> <span id="oled-pitch-text">700 Hz</span></span>
                <span class="oled-pipe" aria-hidden="true">|</span>
                <span class="oled-morse-code" id="oled-morse-display">READY</span>
            </div>
            <div class="oled-rule" aria-hidden="true"></div>
            <div class="oled-text-grid" id="oled-text-grid"></div>
            <div class="oled-tune-overlay" id="oled-tune-overlay" aria-hidden="true" hidden>
                <span class="oled-tune-label" id="oled-tune-label"><?= t('keyer.oled_tune_speed') ?></span>
                <div class="oled-tune-reading">
                    <strong id="oled-tune-value">20</strong>
                    <span id="oled-tune-unit">WPM</span>
                </div>
                <div class="oled-tune-track" aria-hidden="true">
                    <div class="oled-tune-fill" id="oled-tune-fill"></div>
                </div>
                <div class="oled-tune-range">
                    <span id="oled-tune-min">10</span>
                    <span id="oled-tune-max">60</span>
                </div>
            </div>
            <div class="oled-footer-row">
                <span class="oled-last-char-label"><?= t('keyer.oled_last_char') ?> <b class="oled-char-badge" id="oled-last-char">_</b></span>
                <button type="button" id="btn-clear-oled" class="oled-clear-btn" title="<?= htmlspecialchars(t('keyer.oled_clear_tooltip')) ?>">✕</button>
            </div>
        </div>

        <div class="oled-telemetry">
            <div class="oled-metro-head">
                <span><?= t('keyer.metro_title') ?></span>
                <span class="oled-standard"><?= t('keyer.metro_standard') ?></span>
            </div>
            <div class="oled-metro-grid">
                <div class="oled-metro-cell">
                    <span class="oled-metro-label"><?= t('keyer.metro_dit') ?></span>
                    <strong id="val-dit-ms">60 ms</strong>
                </div>
                <div class="oled-metro-cell">
                    <span class="oled-metro-label"><?= t('keyer.metro_dah') ?></span>
                    <strong id="val-dah-ms">180 ms</strong>
                </div>
                <div class="oled-metro-cell">
                    <span class="oled-metro-label"><?= t('keyer.metro_char_pause') ?></span>
                    <strong id="val-char-pause-ms">180 ms</strong>
                </div>
                <div class="oled-metro-cell">
                    <span class="oled-metro-label"><?= t('keyer.metro_word_pause') ?></span>
                    <strong id="val-word-pause-ms">420 ms</strong>
                </div>
            </div>
            <div class="oled-formula"><?= t('keyer.metro_formula') ?></div>
            <div class="oled-tip-list">
                <div class="oled-tip" title="<?= htmlspecialchars(t('keyer.metro_curtis_tip')) ?>">
                    <span class="oled-tip-dot"></span>
                    <span><b><?= t('keyer.metro_curtis_title') ?></b> <?= t('keyer.metro_curtis_desc') ?></span>
                </div>
                <div class="oled-tip" title="<?= htmlspecialchars(t('keyer.metro_memory_tip')) ?>">
                    <span class="oled-tip-dot amber"></span>
                    <span><b><?= t('keyer.metro_memory_title') ?></b> <?= t('keyer.metro_memory_desc') ?></span>
                </div>
                <div class="oled-tip" title="<?= htmlspecialchars(t('keyer.metro_debounce_tip')) ?>">
                    <span class="oled-tip-dot silver"></span>
                    <span><b><?= t('keyer.metro_debounce_title') ?></b> <?= t('keyer.metro_debounce_desc') ?></span>
                </div>
            </div>
        </div>
    </div>

    <aside class="connect-panel">
        <div class="keyer-card connect-card">
            <div class="keyer-card-head">
                <div>
                    <div class="card-eyebrow">USB · WEBSERIAL</div>
                    <h2><?= t('keyer.card_arduino') ?></h2>
                </div>
                <span id="serial-status-badge" class="keyer-status-badge"><?= t('keyer.status_disconnected') ?></span>
            </div>
            <button id="btn-connect-serial" class="btn-usb-connect" type="button">
                <?= mw_icon('zap', 18) ?>
                <span><?= t('keyer.btn_connect') ?></span>
            </button>
            <div class="keyer-engine-notice"><?= t('keyer.engine_notice') ?></div>

            <div class="telemetry-gauges">
                <div class="gauge-box">
                    <span class="gauge-title"><?= t('keyer.gauge_wpm') ?></span>
                    <span class="gauge-value" id="gauge-wpm-value">20</span>
                    <div class="gauge-bar-track">
                        <div class="gauge-bar-fill wpm" id="gauge-wpm-bar" style="width: 20%;"></div>
                    </div>
                </div>
                <div class="gauge-box">
                    <span class="gauge-title"><?= t('keyer.gauge_pitch') ?></span>
                    <span class="gauge-value" id="gauge-pitch-value">700</span>
                    <div class="gauge-bar-track">
                        <div class="gauge-bar-fill pitch" id="gauge-pitch-bar" style="width: 37%;"></div>
                    </div>
                </div>
            </div>
        </div>

        <div class="keyer-card serial-terminal-card">
            <div class="terminal-header">
                <span><?= t('keyer.terminal_title') ?></span>
                <button type="button" id="btn-clear-terminal"><?= t('keyer.terminal_clear') ?></button>
            </div>
            <div class="terminal-log-box" id="terminal-log-stream">
                <span class="log-sys"><?= t('keyer.terminal_initial_sys') ?></span>
            </div>
        </div>
    </aside>
</section>

<!-- =========================================================
     ПРОШИВКА v1.9.0 + ПРОМО ВТОРЖЕНИЯ-2
     ========================================================= -->
<section class="keyer-split-row">
    <div class="keyer-card firmware-card">
        <div class="keyer-card-head">
            <div>
                <div class="card-eyebrow"><?= t('keyer.fw_eyebrow') ?></div>
                <h2><?= t('keyer.fw_title', ['{ver}' => $fwVersion]) ?></h2>
            </div>
            <span class="keyer-version-pill"><?= htmlspecialchars($fwVersion) ?></span>
        </div>
        <p class="keyer-card-lead"><?= t('keyer.fw_desc') ?></p>
        <div class="fw-features-grid">
            <div class="fw-feature">
                <span class="fw-feature-num">01</span>
                <div>
                    <strong><?= t('keyer.fw_item1_title') ?></strong>
                    <p><?= t('keyer.fw_item1_desc') ?></p>
                </div>
            </div>
            <div class="fw-feature">
                <span class="fw-feature-num">02</span>
                <div>
                    <strong><?= t('keyer.fw_item2_title') ?></strong>
                    <p><?= t('keyer.fw_item2_desc') ?></p>
                </div>
            </div>
            <div class="fw-feature">
                <span class="fw-feature-num">03</span>
                <div>
                    <strong><?= t('keyer.fw_item3_title') ?></strong>
                    <p><?= t('keyer.fw_item3_desc') ?></p>
                </div>
            </div>
            <div class="fw-feature">
                <span class="fw-feature-num">04</span>
                <div>
                    <strong><?= t('keyer.fw_item4_title') ?></strong>
                    <p><?= t('keyer.fw_item4_desc') ?></p>
                </div>
            </div>
        </div>
        <div class="fw-actions">
            <a href="keydocs.php?doc=sketch#fw-release" class="btn btn-primary btn-sm"><?= t('keyer.fw_details_btn') ?></a>
            <a href="keydocs.php?doc=sketch" class="btn btn-secondary btn-sm"><?= t('keyer.info_open_sketch') ?></a>
            <a href="keydocs.php?download=sketch" class="btn btn-ghost btn-sm"><?= t('keyer.info_download_ino') ?></a>
        </div>
    </div>

    <div class="keyer-card invaders-promo-card">
        <div class="invaders-promo-badge">MORSEWAVE ARCADE</div>
        <h2><?= t('invaders.promo_in_keyer') ?></h2>
        <p><?= t('invaders.promo_in_keyer_desc') ?></p>
        <div class="invaders-promo-actions">
            <a href="invaders.php" class="btn btn-primary"><?= t('invaders.promo_in_keyer_btn') ?></a>
            <a href="keydocs.php" class="btn btn-ghost btn-sm"><?= t('keyer.diy_guide_title') ?></a>
        </div>
    </div>
</section>

<!-- =========================================================
     ЭХО-ТРЕНАЖЁР
     ========================================================= -->
<section class="keyer-card keyer-echo-test">
    <div class="keyer-card-head">
        <div>
            <div class="card-eyebrow"><?= t('keyer.echo_eyebrow') ?></div>
            <h2><?= t('keyer.echo_title') ?></h2>
        </div>
        <div class="echo-stats-pill">
            <span><?= t('keyer.echo_streak') ?> <b id="echo-streak-val">0</b></span>
            <span class="echo-stats-sep" aria-hidden="true">·</span>
            <span><?= t('keyer.echo_copied') ?> <b id="echo-score-val">0</b></span>
            <span class="echo-stats-sep" aria-hidden="true">·</span>
            <span><?= t('keyer.echo_stat_wpm') ?> <b id="echo-wpm-val">20</b></span>
            <span class="echo-stats-sep" aria-hidden="true">·</span>
            <span><?= t('keyer.echo_stat_reaction') ?> <b id="echo-reaction-val">—</b></span>
            <span class="echo-stats-sep" aria-hidden="true">·</span>
            <span><?= t('keyer.echo_stat_errors') ?> <b id="echo-errors-val">0</b></span>
            <span class="echo-stats-sep" aria-hidden="true">·</span>
            <span><?= t('keyer.echo_stat_progress') ?> <b id="echo-progress-val">0</b></span>
        </div>
    </div>

    <div class="echo-controls-bar">
        <div class="echo-mode-switch" role="group">
            <button type="button" class="btn echo-mode-btn active" data-mode="audio" id="btn-mode-echo" aria-pressed="true"><?= t('keyer.echo_mode_audio') ?></button>
            <button type="button" class="btn echo-mode-btn" data-mode="visual" id="btn-mode-visual" aria-pressed="false"><?= t('keyer.echo_mode_visual') ?></button>
            <button type="button" class="btn echo-mode-btn" data-mode="both" id="btn-mode-both" aria-pressed="false"><?= t('keyer.echo_mode_both') ?></button>
        </div>
        <div class="echo-category-wrap">
            <label for="echo-category-select"><?= t('keyer.echo_category_label') ?></label>
            <select id="echo-category-select">
                <option value="callsigns" selected><?= t('keyer.echo_cat_callsigns') ?></option>
                <option value="qcodes"><?= t('keyer.echo_cat_qcodes') ?></option>
                <option value="contest"><?= t('keyer.echo_cat_contest') ?></option>
                <option value="groups"><?= t('keyer.echo_cat_groups') ?></option>
            </select>
        </div>
    </div>

    <div class="echo-options-bar">
        <label class="keyer-switch echo-option-switch">
            <input type="checkbox" id="echo-adaptive-enabled">
            <span class="keyer-switch-track" aria-hidden="true"></span>
            <span><?= t('keyer.echo_adaptive_label') ?></span>
        </label>
        <label class="echo-option">
            <span><?= t('keyer.echo_think_label') ?></span>
            <select id="echo-think-time">
                <option value="0" selected><?= t('keyer.echo_think_off') ?></option>
                <option value="2000"><?= t('keyer.echo_think_sec', ['{n}' => 2]) ?></option>
                <option value="5000"><?= t('keyer.echo_think_sec', ['{n}' => 5]) ?></option>
                <option value="10000"><?= t('keyer.echo_think_sec', ['{n}' => 10]) ?></option>
            </select>
        </label>
        <label class="echo-option">
            <span><?= t('keyer.echo_repeats_label') ?></span>
            <select id="echo-repeat-when-wrong">
                <option value="0"><?= t('keyer.echo_repeats_off') ?></option>
                <option value="1" selected><?= t('keyer.echo_repeats_n', ['{n}' => 1]) ?></option>
                <option value="2"><?= t('keyer.echo_repeats_n', ['{n}' => 2]) ?></option>
                <option value="3"><?= t('keyer.echo_repeats_n', ['{n}' => 3]) ?></option>
            </select>
        </label>
        <label class="echo-option">
            <span><?= t('keyer.echo_max_words_label') ?></span>
            <select id="echo-max-words">
                <option value="0" selected><?= t('keyer.echo_unlimited') ?></option>
                <option value="10">10</option>
                <option value="20">20</option>
                <option value="30">30</option>
                <option value="50">50</option>
            </select>
        </label>
    </div>

    <p class="muted echo-instructions" id="echo-instructions-text"><?= t('keyer.echo_instructions') ?></p>

    <div class="echo-target-line">
        <div class="echo-target-copy">
            <span class="echo-label"><?= t('keyer.echo_target_label') ?></span>
            <span id="echo-target-text">R9OGL</span>
        </div>
        <div class="echo-actions">
            <button type="button" id="btn-toggle-echo" class="btn btn-primary echo-toggle-btn">
                <span>▶</span> <span id="echo-toggle-label"><?= t('keyer.echo_btn_start') ?></span>
            </button>
            <button type="button" id="btn-play-echo" class="btn btn-secondary" title="<?= htmlspecialchars(t('keyer.echo_play_tip')) ?>">
                <span>🔊</span> <span><?= t('keyer.echo_btn_repeat') ?></span>
            </button>
            <button type="button" id="btn-reset-echo" class="btn btn-secondary" title="<?= htmlspecialchars(t('keyer.echo_reset_tip')) ?>">
                ⌫ <?= t('keyer.echo_btn_reset') ?>
            </button>
            <button type="button" id="btn-next-echo" class="btn btn-ghost"><?= t('keyer.echo_btn_next') ?></button>
        </div>
    </div>

    <div class="echo-response">
        <span class="echo-label"><?= t('keyer.echo_user_label') ?></span>
        <div class="echo-user-result" id="echo-result-text"><?= t('keyer.echo_user_prompt') ?></div>
    </div>
</section>

<!-- =========================================================
     ЛАБОРАТОРИЯ ТАЙМИНГОВ
     ========================================================= -->
<section class="keyer-card keyer-timing-lab" id="keyer-timing-lab">
    <div class="timing-lab-header">
        <div>
            <div class="card-eyebrow"><?= t('keyer.timing_eyebrow') ?></div>
            <h2><?= t('keyer.timing_title') ?></h2>
            <p class="keyer-card-lead"><?= t('keyer.timing_desc') ?></p>
        </div>
        <div class="timing-lab-actions">
            <div class="timing-badge-status" id="timing-status-badge"><?= t('keyer.timing_status_ready') ?></div>
            <button type="button" id="btn-timing-start" class="btn btn-primary timing-start-btn">
                <span>▶</span> <span><?= t('keyer.timing_btn_start') ?></span>
            </button>
            <button type="button" id="btn-timing-reset" class="btn btn-secondary" title="<?= htmlspecialchars(t('keyer.timing_reset_tip')) ?>">
                ↺ <?= t('keyer.timing_btn_reset') ?>
            </button>
        </div>
    </div>

    <div class="timing-presets-bar">
        <div class="timing-presets-group">
            <span class="timing-presets-label"><?= t('keyer.timing_preset_label') ?></span>
            <button type="button" class="timing-preset-btn active" data-preset="paris"><?= t('keyer.timing_preset_paris') ?></button>
            <button type="button" class="timing-preset-btn" data-preset="contest"><?= t('keyer.timing_preset_contest') ?></button>
            <button type="button" class="timing-preset-btn" data-preset="russian"><?= t('keyer.timing_preset_russian') ?></button>
            <button type="button" class="timing-preset-btn" data-preset="custom"><?= t('keyer.timing_preset_custom') ?></button>
        </div>
        <div class="timing-class-badge" id="timing-class-badge">
            <span><?= t('keyer.timing_accuracy_label') ?> <b id="timing-badge-pct">--%</b> <?= t('keyer.timing_waiting') ?></span>
        </div>
    </div>

    <div id="timing-custom-wrap" class="timing-custom-wrap">
        <input type="text" id="timing-custom-input" placeholder="<?= htmlspecialchars(t('keyer.timing_custom_ph')) ?>">
        <button type="button" id="btn-apply-custom" class="btn btn-secondary btn-sm"><?= t('keyer.timing_custom_apply') ?></button>
    </div>

    <div class="timing-target-card">
        <div class="timing-target-label"><?= t('keyer.timing_target_bar_title') ?></div>
        <div class="timing-target-chars" id="timing-target-chars"></div>
    </div>

    <div class="timing-gauges-grid">
        <div class="timing-gauge-card">
            <div class="timing-gauge-title"><?= t('keyer.timing_gauge_ratio_title') ?></div>
            <div class="timing-gauge-value" id="gauge-ratio-val">3.00×</div>
            <div class="timing-gauge-sub"><?= t('keyer.timing_gauge_ratio_norm') ?></div>
            <div class="timing-gauge-track">
                <div class="timing-gauge-fill" id="gauge-ratio-bar" style="width:50%;"></div>
            </div>
            <div class="timing-gauge-status" id="gauge-ratio-status">
                <span class="ok"><?= t('keyer.timing_gauge_ratio_perfect') ?></span>
            </div>
        </div>

        <div class="timing-gauge-card">
            <div class="timing-gauge-title"><?= t('keyer.timing_gauge_char_title') ?></div>
            <div class="timing-gauge-value" id="gauge-char-pause-val">3.0T</div>
            <div class="timing-gauge-sub"><?= t('keyer.timing_gauge_char_norm') ?></div>
            <div class="timing-gauge-track">
                <div class="timing-gauge-fill" id="gauge-char-pause-bar" style="width:50%;"></div>
            </div>
            <div class="timing-gauge-status" id="gauge-char-pause-status">
                <span class="ok"><?= t('keyer.timing_gauge_char_perfect') ?></span>
            </div>
        </div>

        <div class="timing-gauge-card">
            <div class="timing-gauge-title"><?= t('keyer.timing_gauge_word_title') ?></div>
            <div class="timing-gauge-value" id="gauge-word-pause-val">7.0T</div>
            <div class="timing-gauge-sub"><?= t('keyer.timing_gauge_word_norm') ?></div>
            <div class="timing-gauge-track">
                <div class="timing-gauge-fill" id="gauge-word-pause-bar" style="width:50%;"></div>
            </div>
            <div class="timing-gauge-status" id="gauge-word-pause-status">
                <span class="ok"><?= t('keyer.timing_gauge_word_perfect') ?></span>
            </div>
        </div>

        <div class="timing-gauge-card">
            <div class="timing-gauge-title"><?= t('keyer.timing_gauge_speed_title') ?></div>
            <div class="timing-gauge-value" id="timing-wpm-val">20 WPM</div>
            <div class="timing-gauge-sub"><?= t('keyer.timing_gauge_actual_pace') ?> <b id="timing-cpm-val">~100 cpm</b></div>
            <div class="timing-gauge-track">
                <div class="timing-gauge-fill" id="timing-score-bar" style="width:96%;"></div>
            </div>
            <div class="timing-gauge-status">
                <?= t('keyer.timing_gauge_accuracy_status') ?> <b id="timing-score-val">100%</b>
            </div>
        </div>
    </div>

    <div class="timing-timeline-wrap">
        <div class="timing-timeline-header">
            <span><?= t('keyer.timing_timeline_title') ?></span>
            <span class="timing-timeline-clock"><?= t('keyer.timing_timeline_clock') ?></span>
        </div>
        <canvas id="timing-canvas" height="80"></canvas>
    </div>

    <div class="timing-audit-wrap">
        <div class="timing-audit-head">
            <span><?= t('keyer.timing_audit_title') ?></span>
            <span><?= t('keyer.timing_audit_rule') ?></span>
        </div>
        <table class="timing-audit-table">
            <thead>
                <tr>
                    <th><?= t('keyer.timing_col_char') ?></th>
                    <th><?= t('keyer.timing_col_ratio') ?></th>
                    <th><?= t('keyer.timing_col_pause') ?></th>
                    <th><?= t('keyer.timing_col_verdict') ?></th>
                    <th><?= t('keyer.timing_col_score') ?></th>
                </tr>
            </thead>
            <tbody id="timing-audit-body">
                <tr>
                    <td colspan="5" class="timing-empty-cell">
                        <?= t('keyer.timing_empty_prompt') ?>
                    </td>
                </tr>
            </tbody>
        </table>
    </div>
</section>

<!-- =========================================================
     АРХИТЕКТУРА, ПЛАТА, СРАВНЕНИЕ, DIY
     ========================================================= -->
<section class="keyer-docs-section">
    <div class="keyer-section-head">
        <div class="card-eyebrow"><?= t('keyer.specs_eyebrow') ?></div>
        <h2><?= t('keyer.specs_title') ?></h2>
        <p class="muted"><?= t('keyer.specs_intro') ?></p>
    </div>

    <div class="specs-grid">
        <div class="spec-item">
            <div class="spec-item-icon">⚡</div>
            <div class="spec-item-title"><?= t('keyer.spec_curtis_title') ?></div>
            <div class="spec-item-desc"><?= t('keyer.spec_curtis_desc') ?></div>
        </div>
        <div class="spec-item">
            <div class="spec-item-icon">🛡️</div>
            <div class="spec-item-title"><?= t('keyer.spec_debounce_title') ?></div>
            <div class="spec-item-desc"><?= t('keyer.spec_debounce_desc') ?></div>
        </div>
        <div class="spec-item">
            <div class="spec-item-icon">🎛</div>
            <div class="spec-item-title"><?= t('keyer.spec_pots_title') ?></div>
            <div class="spec-item-desc"><?= t('keyer.spec_pots_desc') ?></div>
        </div>
        <div class="spec-item">
            <div class="spec-item-icon">🔊</div>
            <div class="spec-item-title"><?= t('keyer.spec_audio_title') ?></div>
            <div class="spec-item-desc"><?= t('keyer.spec_audio_desc') ?></div>
        </div>
        <div class="spec-item">
            <div class="spec-item-icon">📟</div>
            <div class="spec-item-title"><?= t('keyer.spec_oled_title') ?></div>
            <div class="spec-item-desc"><?= t('keyer.spec_oled_desc') ?></div>
        </div>
        <div class="spec-item">
            <div class="spec-item-icon">🧠</div>
            <div class="spec-item-title"><?= t('keyer.spec_decoder_title') ?></div>
            <div class="spec-item-desc"><?= t('keyer.spec_decoder_desc') ?></div>
        </div>
        <div class="spec-item">
            <div class="spec-item-icon">🎯</div>
            <div class="spec-item-title"><?= t('keyer.spec_latch_title') ?></div>
            <div class="spec-item-desc"><?= t('keyer.spec_latch_desc') ?></div>
        </div>
        <div class="spec-item">
            <div class="spec-item-icon">⏱️</div>
            <div class="spec-item-title"><?= t('keyer.spec_threshold_title') ?></div>
            <div class="spec-item-desc"><?= t('keyer.spec_threshold_desc') ?></div>
        </div>
    </div>

    <div class="keyer-card pcb-showcase">
        <div class="pcb-showcase-grid">
            <div>
                <div class="pcb-showcase-badges">
                    <span class="keyer-pill teal"><?= t('keyer.pcb_badge_platform') ?></span>
                    <span class="keyer-pill red"><?= t('keyer.pcb_badge_dev') ?></span>
                    <span class="keyer-pill amber"><?= t('keyer.pcb_in_stock') ?></span>
                </div>
                <h3><?= t('keyer.pcb_title') ?></h3>
                <p class="muted"><?= t('keyer.pcb_desc') ?></p>
                <div class="pcb-price-row">
                    <span class="pcb-price-chip"><strong><?= t('keyer.pcb_price_board') ?></strong></span>
                    <span class="pcb-price-chip accent"><strong><?= t('keyer.pcb_price_kit') ?></strong></span>
                </div>
                <div class="pcb-tags">
                    <span class="badge">100% THT Classic (0 SMD)</span>
                    <span class="badge"><?= t('keyer.pcb_badge_drc') ?></span>
                    <span class="badge"><?= t('keyer.pcb_badge_gnd') ?></span>
                    <span class="badge"><?= t('keyer.pcb_badge_pots') ?></span>
                </div>
                <div class="pcb-actions">
                    <a href="#pcb-order" class="btn btn-primary btn-sm"><?= t('keyer.pcb_btn_order') ?></a>
                    <a href="keydocs.php?doc=pcb" class="btn btn-secondary btn-sm"><?= t('keyer.pcb_btn_docs') ?></a>
                </div>
            </div>

            <div class="pcb-preview-card">
                <div class="pcb-preview-head">
                    <span><?= t('keyer.pcb_view_label') ?></span>
                    <div class="pcb-view-switch">
                        <button type="button" id="btn-pcb-top" class="is-active"><?= t('keyer.pcb_view_top') ?></button>
                        <button type="button" id="btn-pcb-iso"><?= t('keyer.pcb_view_iso') ?></button>
                    </div>
                </div>
                <div class="pcb-preview-frame">
                    <img id="pcb-preview-img" src="<?= asset_v('assets/img/morsewave_pro_3d_top.png') ?>" data-top="<?= asset_v('assets/img/morsewave_pro_3d_top.png') ?>" data-iso="<?= asset_v('assets/img/morsewave_pro_3d_iso.png') ?>" alt="<?= htmlspecialchars(t('keyer.pcb_alt')) ?>">
                </div>
            </div>
        </div>
    </div>

    <!-- Форма заказа платы / набора -->
    <div class="keyer-card pcb-order-card" id="pcb-order">
        <div class="keyer-card-head">
            <div>
                <div class="card-eyebrow"><?= t('keyer.order_eyebrow') ?></div>
                <h2><?= t('keyer.order_title') ?></h2>
            </div>
            <span class="keyer-pill teal"><?= t('keyer.pcb_in_stock') ?></span>
        </div>
        <p class="keyer-card-lead"><?= t('keyer.order_desc') ?></p>

        <div class="pcb-order-layout">
            <div class="pcb-gallery" aria-label="<?= htmlspecialchars(t('keyer.order_eyebrow')) ?>">
                <figure class="pcb-gallery-item pcb-gallery-main">
                    <img src="<?= asset_v('assets/img/morsewave_pro_pcb_bare.jpg') ?>" alt="<?= htmlspecialchars(t('keyer.pcb_photo_bare_alt')) ?>" loading="lazy">
                </figure>
                <figure class="pcb-gallery-item">
                    <img src="<?= asset_v('assets/img/morsewave_pro_pcb_batch.jpg') ?>" alt="<?= htmlspecialchars(t('keyer.pcb_photo_batch_alt')) ?>" loading="lazy">
                </figure>
                <figure class="pcb-gallery-item">
                    <img src="<?= asset_v('assets/img/morsewave_pro_keyer_assembled.jpg') ?>" alt="<?= htmlspecialchars(t('keyer.pcb_photo_assembled_alt')) ?>" loading="lazy">
                </figure>
            </div>

            <form id="pcb-order-form" class="pcb-order-form" novalidate>
                <div class="pcb-option-grid" role="radiogroup" aria-label="<?= htmlspecialchars(t('keyer.order_title')) ?>">
                    <label class="pcb-option-card">
                        <input type="radio" name="pcb-kit" value="board" checked>
                        <span class="pcb-option-head">
                            <strong><?= t('keyer.order_option_board_title') ?></strong>
                            <span class="pcb-option-price"><?= t('keyer.order_price_board') ?></span>
                        </span>
                        <span class="pcb-option-desc"><?= t('keyer.order_option_board_desc') ?></span>
                        <span class="pcb-option-stock"><?= t('keyer.order_stock_short') ?></span>
                    </label>
                    <label class="pcb-option-card is-soldout" aria-disabled="true">
                        <input type="radio" name="pcb-kit" value="kit" disabled>
                        <span class="pcb-option-head">
                            <strong><?= t('keyer.order_option_kit_title') ?></strong>
                            <span class="pcb-option-price"><?= t('keyer.order_price_kit') ?></span>
                        </span>
                        <span class="pcb-option-desc"><?= t('keyer.order_option_kit_desc') ?></span>
                        <span class="pcb-option-stock"><?= t('keyer.order_stock_kit_short') ?></span>
                    </label>
                </div>

                <div class="pcb-order-row">
                    <label class="pcb-order-field pcb-order-qty">
                        <span><?= t('keyer.order_qty_label') ?></span>
                        <select id="order-quantity">
                            <option value="1" selected>1</option>
                            <option value="2">2</option>
                            <option value="3">3</option>
                            <option value="4">4</option>
                            <option value="5">5</option>
                            <option value="6">6</option>
                        </select>
                    </label>
                    <label class="pcb-order-field">
                        <span><?= t('keyer.order_callsign_label') ?></span>
                        <input type="text" id="order-callsign" name="callsign" value="<?= htmlspecialchars($prefillCallsign) ?>" maxlength="64" autocomplete="nickname" required>
                    </label>
                </div>

                <label class="pcb-order-field">
                    <span><?= t('keyer.order_contact_label') ?></span>
                    <input type="text" id="order-contact" name="contact" maxlength="160" placeholder="<?= htmlspecialchars(t('keyer.order_contact_ph')) ?>" required>
                </label>

                <label class="pcb-order-field">
                    <span><?= t('keyer.order_city_label') ?></span>
                    <input type="text" id="order-city" name="city" maxlength="128" placeholder="<?= htmlspecialchars(t('keyer.order_city_ph')) ?>">
                </label>

                <label class="pcb-order-field">
                    <span><?= t('keyer.order_notes_label') ?></span>
                    <textarea id="order-notes" name="notes" rows="3" maxlength="1000" placeholder="<?= htmlspecialchars(t('keyer.order_notes_ph')) ?>"></textarea>
                </label>

                <input type="text" id="order-website" name="website" class="pcb-hp" tabindex="-1" autocomplete="off" aria-hidden="true">

                <div class="pcb-order-total-row">
                    <span><?= t('keyer.order_total_label') ?></span>
                    <strong id="order-total"><?= t('keyer.order_price_board') ?></strong>
                </div>

                <button type="submit" class="btn btn-primary pcb-order-submit" id="order-submit-btn">
                    <?= t('keyer.order_submit') ?>
                </button>
                <div class="pcb-order-status" id="order-form-status" role="status" aria-live="polite"></div>
                <p class="muted pcb-order-note"><?= t('keyer.order_delivery_note') ?></p>
            </form>
        </div>
    </div>

    <div class="keyer-card keyer-compare-card">
        <div class="keyer-card-head">
            <div>
                <div class="card-eyebrow"><?= t('keyer.compare_eyebrow') ?></div>
                <h2><?= t('keyer.compare_title') ?></h2>
            </div>
            <span class="keyer-pill teal"><?= t('keyer.compare_badge') ?></span>
        </div>
        <p class="keyer-card-lead"><?= t('keyer.compare_desc') ?></p>
        <div class="keyer-table-wrap">
            <table class="keyer-compare-table">
                <thead>
                    <tr>
                        <th><?= t('keyer.comp_col_param') ?></th>
                        <th><?= t('keyer.comp_col_mxk2') ?></th>
                        <th class="accent"><?= t('keyer.comp_col_mwpro') ?></th>
                    </tr>
                </thead>
                <tbody>
                    <?php for ($i = 1; $i <= 8; $i++): ?>
                    <tr>
                        <th scope="row"><?= t('keyer.comp_row' . $i . '_param') ?></th>
                        <td><?= t('keyer.comp_row' . $i . '_mxk2') ?></td>
                        <td class="accent"><?= t('keyer.comp_row' . $i . '_mwpro') ?></td>
                    </tr>
                    <?php endfor; ?>
                </tbody>
            </table>
        </div>
    </div>

    <div class="keyer-card keyer-diy-card" id="diy-keyer">
        <div class="keyer-card-head">
            <div>
                <div class="card-eyebrow"><?= t('keyer.diy_eyebrow') ?></div>
                <h2><?= t('keyer.diy_title') ?></h2>
                <p class="keyer-card-lead"><?= t('keyer.diy_desc') ?></p>
            </div>
            <span class="keyer-pill teal"><?= t('keyer.diy_badge_dev') ?></span>
        </div>
        <div class="diy-links-grid">
            <a href="keydocs.php?doc=guide" class="diy-link-card">
                <span class="diy-link-icon">📘</span>
                <span><strong><?= t('keyer.diy_guide_title') ?></strong><small><?= t('keyer.diy_guide_desc') ?></small></span>
            </a>
            <a href="keydocs.php?doc=wiring" class="diy-link-card">
                <span class="diy-link-icon">🔌</span>
                <span><strong><?= t('keyer.diy_wiring_title') ?></strong><small><?= t('keyer.diy_wiring_desc') ?></small></span>
            </a>
            <a href="keydocs.php?doc=schematic" class="diy-link-card">
                <span class="diy-link-icon">📐</span>
                <span><strong><?= t('keyer.diy_schematic_title') ?></strong><small><?= t('keyer.diy_schematic_desc') ?></small></span>
            </a>
            <a href="keydocs.php?doc=sketch" class="diy-link-card">
                <span class="diy-link-icon">💻</span>
                <span><strong><?= t('keyer.diy_sketch_title') ?></strong><small><?= t('keyer.diy_sketch_desc') ?></small></span>
            </a>
            <a href="keydocs.php?doc=pcb" class="diy-link-card">
                <span class="diy-link-icon">🏭</span>
                <span><strong><?= t('keyer.diy_pcb_title') ?></strong><small><?= t('keyer.diy_pcb_desc') ?></small></span>
            </a>
        </div>
        <div class="diy-footer">
            <span><?= t('keyer.docs_footer_note') ?></span>
            <a href="keydocs.php" class="btn btn-secondary btn-sm"><?= t('keyer.docs_footer_btn') ?></a>
        </div>
    </div>

    <div class="keyer-fund-banner">
        <div>
            <div class="card-eyebrow"><?= t('keyer.fund_eyebrow') ?></div>
            <h3><?= t('keyer.fund_title') ?></h3>
            <p><?= t('keyer.fund_desc') ?></p>
        </div>
        <a href="donate.php" class="btn btn-primary"><?= t('keyer.fund_btn') ?></a>
    </div>
</section>

<?php include __DIR__ . '/includes/footer.php'; ?>
