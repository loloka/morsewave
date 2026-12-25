<?php
require_once __DIR__ . '/includes/i18n.php';
$pageTitle = t('groups.title');
$pageDescription = t('seo.desc_groups');
$activePage = 'groups';
$pageScript = 'groups.js';
include __DIR__ . '/includes/header.php';
?>

<div class="groups-header-wrap">
    <div class="card-eyebrow"><?= t('groups.eyebrow') ?></div>
    <h1><?= t('groups.h1') ?></h1>
    <p class="groups-page-intro"><?= t('groups.intro') ?></p>
</div>

<div class="mode-switch groups-mode-switch">
    <button type="button" class="chip active" data-mode="groups"><?= t('groups.mode_groups') ?></button>
    <button type="button" class="chip" data-mode="words"><?= t('groups.mode_words') ?></button>
    <button type="button" class="chip" data-mode="abbrev"><?= t('groups.mode_abbrev') ?></button>
</div>
<div id="live-daily-timer-mount"></div>

<!-- ======================= РЕЖИМ: ГРУППЫ СИМВОЛОВ ======================= -->
<div id="groups-mode">

<div class="card mt-2" id="setup-panel">
    <h3 class="groups-settings-title"><?= t('groups.settings') ?></h3>

    <div class="segmented-nav mt-1" id="groups-exam-toggle">
        <button type="button" class="segmented-tab active" data-type="training"><?= t('groups.mode_training') ?></button>
        <button type="button" class="segmented-tab" data-type="pairs"><?= t('groups.mode_pairs') ?></button>
        <button type="button" class="segmented-tab" data-type="qrq"><?= t('groups.mode_qrq') ?></button>
        <button type="button" class="segmented-tab" data-type="exam"><?= t('groups.mode_exam') ?></button>
    </div>

    <div id="groups-training-config">
        <!-- 1. Набор символов: отдельный аккуратный блок со сворачиванием -->
        <div class="groups-charset-card mt-2" id="groups-charset-card">
            <div class="groups-charset-header" id="groups-charset-header" role="button" tabindex="0" aria-expanded="false" aria-controls="groups-charset-body" title="<?= t('groups.change_charset') ?>">
                <div class="groups-charset-summary">
                    <span class="groups-charset-icon"><?= mw_icon('layers', 20) ?></span>
                    <div class="groups-charset-info">
                        <span class="groups-charset-caption"><?= t('groups.charset_label') ?></span>
                        <div class="groups-charset-current">
                            <span class="bold" id="groups-charset-current-name"><?= t('groups.set_letters') ?></span>
                            <span class="badge-mini" id="groups-charset-current-badge">26 букв</span>
                        </div>
                    </div>
                </div>
                <div class="groups-charset-toggle-btn" id="groups-charset-toggle-btn">
                    <span id="groups-charset-toggle-text"><?= t('groups.change_charset') ?></span>
                    <span class="groups-chevron" id="groups-charset-chevron">▾</span>
                </div>
            </div>

            <!-- Раскрывающееся тело с чипами и поднастройками -->
            <div class="groups-charset-body" id="groups-charset-body" style="display:none;">
                <div class="muted small mb-1" style="font-size:12px; margin-top:8px;"><?= t('groups.choose_charset_desc') ?></div>
                <div class="chip-row" id="charset-chips">
                    <button type="button" class="chip active" data-set="letters"><?= t('groups.set_letters') ?></button>
                    <button type="button" class="chip" data-set="cyrillic"><?= t('groups.set_cyrillic') ?></button>
                    <button type="button" class="chip" data-set="digits"><?= t('groups.set_digits') ?></button>
                    <button type="button" class="chip" data-set="mixed"><?= t('groups.set_mixed') ?></button>
                    <button type="button" class="chip" data-set="cyrillic_digits"><?= t('groups.set_cyrillic_digits') ?></button>
                    <button type="button" class="chip" data-set="learned"><?= t('groups.set_learned') ?></button>
                    <button type="button" class="chip" data-set="koch" id="chip-set-koch"><?= t('groups.set_koch') ?></button>
                    <button type="button" class="chip" data-set="custom"><?= t('groups.set_custom') ?></button>
                </div>

                <!-- Подпанель для режима «Только выученные» -->
                <div id="learned-charset-panel" class="subcard mt-2" style="display:none; border-left:3px solid var(--accent);">
                    <div class="flex-between flex-wrap gap-2" style="align-items:center;">
                        <div>
                            <div style="font-weight:700; font-size:13px;"><?= t('groups.learned_alphabet_label') ?></div>
                            <div class="muted" style="font-size:12px; margin-top:2px;"><?= t('groups.learned_alphabet_desc') ?></div>
                        </div>
                        <div class="chip-row" id="learned-alphabet-chips">
                            <button type="button" class="chip active" data-alphabet="latin" id="chip-learned-latin">
                                <span><?= t('groups.learned_latin') ?></span>
                                <span class="chip-count" id="learned-latin-count">0</span>
                            </button>
                            <button type="button" class="chip" data-alphabet="cyrillic" id="chip-learned-cyrillic">
                                <span><?= t('groups.learned_cyrillic') ?></span>
                                <span class="chip-count" id="learned-cyrillic-count">0</span>
                            </button>
                        </div>
                    </div>

                    <!-- Предупреждение, если нет выученных букв в выбранном алфавите -->
                    <div id="learned-none-warning" class="mt-2" style="display:none; background:rgba(239, 68, 68, 0.1); border:1px solid rgba(239, 68, 68, 0.3); border-radius:8px; padding:12px 14px; font-size:13px; line-height:1.45;">
                        <div class="flex gap-2" style="align-items:flex-start;">
                            <span style="font-size:18px; line-height:1; flex-shrink:0;">⚠️</span>
                            <div style="flex:1;">
                                <div style="font-weight:700; color:var(--text);" id="learned-none-title"><?= t('groups.learned_none_title') ?></div>
                                <div class="muted" style="margin-top:4px; font-size:12px; line-height:1.45;" id="learned-none-text"></div>
                                <div class="mt-2">
                                    <a href="learn.php" id="learned-none-link" class="btn btn-sm btn-primary" style="display:inline-flex; align-items:center; gap:6px; text-decoration:none;">
                                        <?= mw_icon('book-open', 14) ?> <span><?= t('groups.learned_go_to_learn') ?></span>
                                    </a>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- Список выученных символов (превью) -->
                    <div class="muted mt-2" id="learned-chars-preview" style="display:none; font-size:12px; line-height:1.45; border-top:1px solid rgba(255,255,255,0.06); padding-top:8px;">
                        <span class="muted"><?= t('groups.learned_chars_list') ?>:</span> <span class="mono bold" id="learned-chars-text" style="color:var(--text); letter-spacing:0.04em; margin-left:4px;"></span>
                    </div>
                </div>

                <!-- Подсказка для режима Коха -->
                <div class="muted" id="koch-charset-hint" style="display:none; font-size:12px; margin-top:6px; line-height:1.45;">
                    <span id="koch-charset-text"></span>
                    <a href="koch.php" style="color:var(--accent);margin-left:6px;text-decoration:underline;"><?= t('groups.koch_open_mode') ?></a>
                </div>

                <!-- Ввод для «Свои символы» -->
                <input type="text" id="custom-charset-input" class="answer-input mt-2"
                       placeholder="<?= htmlspecialchars(t('groups.custom_placeholder')) ?>"
                       style="display:none; text-transform:uppercase; font-family:var(--font-mono); letter-spacing:0.06em;" autocomplete="off">
                <div class="muted" id="custom-charset-hint" style="display:none; font-size:12px; margin-top:4px;"><?= t('groups.custom_hint') ?></div>

                <!-- Предупреждение о конфликте латиницы и кириллицы в своих символах -->
                <div id="custom-charset-conflict" class="mt-2" style="display:none; background:rgba(239, 68, 68, 0.1); border:1px solid rgba(239, 68, 68, 0.3); border-radius:8px; padding:12px 14px; font-size:12px; line-height:1.45; color:var(--text);">
                    <div class="flex gap-2" style="align-items:flex-start;">
                        <span style="font-size:18px; line-height:1; flex-shrink:0;">⚠️</span>
                        <div style="flex:1;">
                            <div style="font-weight:700; color:var(--danger, #ef4444);"><?= t('groups.conflict_title') ?></div>
                            <div class="muted" style="margin-top:4px; font-size:12px; line-height:1.45;" id="custom-charset-conflict-text"><?= t('groups.custom_conflict_warning') ?></div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- 2. Быстрые параметры тренировки (компактная сетка) -->
        <div class="groups-quick-row mt-2">
            <div class="groups-quick-col">
                <div class="groups-param-label"><?= t('groups.length_label') ?></div>
                <div class="chip-row" id="length-chips">
                    <button type="button" class="chip" data-len="2">2</button>
                    <button type="button" class="chip active" data-len="3">3</button>
                    <button type="button" class="chip" data-len="4">4</button>
                    <button type="button" class="chip" data-len="5">5</button>
                </div>
            </div>

            <div class="groups-quick-col">
                <div class="groups-param-label"><?= t('groups.groups_per_session') ?></div>
                <div class="groups-select-wrap">
                    <select id="groups-count" class="select-styled">
                        <option value="10">10 <?= t('groups.groups_unit') ?></option>
                        <option value="20" selected>20 <?= t('groups.groups_unit') ?></option>
                        <option value="30">30 <?= t('groups.groups_unit') ?></option>
                        <option value="50">50 <?= t('groups.groups_unit') ?></option>
                    </select>
                </div>
            </div>
        </div>

        <!-- 3. Скорость (WPM) -->
        <div class="groups-speed-bar mt-2">
            <div class="speed-control" id="groups-wpm-control">
                <span class="speed-label"><?= t('groups.speed') ?></span>
                <input type="range" id="groups-wpm" min="5" max="60" step="1" value="12"
                       aria-label="<?= htmlspecialchars(t('groups.speed')) ?>">
                <span class="speed-value" id="groups-wpm-value">12</span> <span class="speed-unit">wpm</span>
                <span class="muted cpm-hint" id="groups-wpm-cpm"><?= t('js.common.cpm_hint', ['{cpm}' => 60]) ?></span>
            </div>
        </div>

        <!-- Динамическая скорость (адаптивный темп) -->
        <div id="groups-dynamic-speed-wrap" class="subcard mt-2" style="border-left:3px solid var(--accent); padding:10px 14px;">
            <div class="flex-between flex-wrap gap-2" style="align-items:center;">
                <label class="chip" style="gap:8px; font-weight:700; cursor:pointer; margin:0;">
                    <input type="checkbox" id="groups-dynamic-speed-enabled">
                    <?= mw_icon('zap', 14) ?> <?= t('groups.dynamic_speed_toggle') ?>
                </label>
                <div class="muted mono" style="font-size:12px;" id="groups-dynamic-speed-status">
                    <?= t('groups.dynamic_speed_badge') ?>
                </div>
            </div>
            <div class="muted mt-1" style="font-size:12px; line-height:1.4;">
                <?= t('groups.dynamic_speed_desc') ?>
            </div>
        </div>

        <!-- 4. Дополнительные опции (Фарнсворт, Буфер, Бумага) -->
        <div class="groups-extra-wrapper mt-2">
            <button type="button" class="groups-extra-btn" id="groups-extra-toggle-btn" aria-expanded="false" aria-controls="groups-extra-content">
                <span class="groups-extra-btn-left">
                    <span class="groups-extra-icon"><?= mw_icon('sliders', 14) ?></span>
                    <span><?= t('groups.extra_settings') ?></span>
                    <span class="badge-active-dot" id="groups-extra-active-dot" style="display:none;" title="Включены доп. параметры"></span>
                </span>
                <span class="groups-chevron" id="groups-extra-chevron">▾</span>
            </button>

            <div class="groups-extra-content subcard mt-1" id="groups-extra-content" style="display:none;">
                <div class="chip-row" style="gap:8px;">
                    <label class="chip" style="gap:8px;">
                        <input type="checkbox" id="groups-farnsworth-enabled"> <?= t('groups.farnsworth') ?>
                    </label>
                    <label class="chip" style="gap:8px;" id="groups-buffer-label">
                        <input type="checkbox" id="groups-buffer-enabled"> <?= t('groups.buffer_input') ?>
                    </label>
                    <label class="chip" style="gap:8px;">
                        <input type="checkbox" id="groups-paper-enabled"> <?= t('groups.paper_mode') ?>
                    </label>
                    <label class="chip" style="gap:8px;">
                        <input type="checkbox" id="groups-ready-signal-enabled"> <?= t('groups.ready_signal_chip') ?>
                    </label>
                </div>

                <!-- Панель настройки Фарнсворта -->
                <div id="groups-farnsworth-panel" class="extra-panel mt-2" style="display:none;">
                    <div class="setting-row">
                        <div>
                            <div class="setting-title"><?= t('groups.farnsworth') ?></div>
                            <div class="setting-desc"><?= t('groups.farnsworth_speed_desc') ?></div>
                        </div>
                        <div class="speed-control" id="groups-farnsworth-wrap">
                            <input type="range" id="groups-farnsworth" min="5" max="30" step="1" value="10"
                               aria-label="<?= htmlspecialchars(t('groups.farnsworth')) ?>">
                            <span class="speed-value" id="groups-farnsworth-value">10</span> wpm
                            <span class="muted cpm-hint" id="groups-farnsworth-cpm"><?= t('js.common.cpm_hint', ['{cpm}' => 50]) ?></span>
                        </div>
                    </div>
                    <div class="panel-note">
                        <?= mw_icon('info', 14) ?> <?= t('groups.farnsworth_tooltip') ?>
                    </div>
                </div>

                <!-- Панель настройки буфера памяти -->
                <div id="groups-buffer-panel" class="extra-panel mt-2" style="display:none;">
                    <div class="setting-row">
                        <div>
                            <div class="setting-title"><?= t('groups.buffer_depth_label') ?></div>
                            <div class="setting-desc"><?= t('groups.buffer_depth_desc') ?></div>
                        </div>
                        <div class="chip-row" id="buffer-depth-chips">
                            <button type="button" class="chip" data-depth="1">1 <?= t('groups.chars_short') ?></button>
                            <button type="button" class="chip" data-depth="2">2 <?= t('groups.chars_short') ?></button>
                            <button type="button" class="chip" data-depth="3">3 <?= t('groups.chars_short') ?></button>
                            <button type="button" class="chip" data-depth="4">4 <?= t('groups.chars_short') ?></button>
                            <button type="button" class="chip active" data-depth="all"><?= t('groups.buffer_depth_all') ?></button>
                        </div>
                    </div>
                    <div class="panel-note" id="groups-buffer-tip-text">
                        <?= mw_icon('info', 14) ?> <?= t('groups.buffer_tooltip') ?>
                    </div>
                    <div class="muted mt-1" style="font-size:12px; opacity:0.85;">
                        <?= t('groups.buffer_hint') ?>
                    </div>
                </div>

                <!-- Панель настройки приёма на бумагу -->
                <div id="groups-paper-panel" class="extra-panel mt-2" style="display:none;">
                    <div class="setting-row">
                        <div>
                            <div class="setting-title"><?= t('groups.paper_gap_label') ?></div>
                            <div class="setting-desc"><?= t('groups.paper_gap_desc') ?></div>
                        </div>
                        <div class="speed-control" id="groups-paper-gap-wrap">
                            <input type="range" id="groups-paper-gap" min="1" max="10" step="0.5" value="3"
                               aria-label="<?= htmlspecialchars(t('groups.paper_gap_label')) ?>">
                            <span class="speed-value" id="groups-paper-gap-value">3.0</span> <?= t('groups.seconds_short') ?>
                        </div>
                    </div>
                    <div class="panel-note">
                        <?= mw_icon('info', 14) ?> <?= t('groups.paper_tooltip') ?>
                    </div>
                </div>

                <!-- Панель настройки Тона и Шума эфира -->
                <div class="extra-panel mt-2">
                    <div class="setting-row">
                        <div>
                            <div class="setting-title"><?= t('groups.extra_audio_title') ?></div>
                            <div class="setting-desc"><?= t('groups.extra_audio_desc') ?></div>
                        </div>
                        <div class="speed-control">
                            <input type="range" id="groups-tone-freq" min="300" max="1000" step="10" value="600"
                                   aria-label="<?= htmlspecialchars(t('groups.exam_tone_title')) ?>">
                            <span class="speed-value mono" id="groups-tone-freq-value">600</span> Hz
                        </div>
                    </div>
                    <div class="setting-row">
                        <div>
                            <div class="setting-title"><?= t('groups.volume_title') ?></div>
                            <div class="setting-desc"><?= t('groups.volume_desc') ?></div>
                        </div>
                        <div class="speed-control">
                            <input type="range" id="groups-volume" min="0" max="100" step="5" value="80"
                                   aria-label="<?= htmlspecialchars(t('groups.volume_title')) ?>">
                            <span class="speed-value mono" id="groups-volume-value">80</span> %
                        </div>
                    </div>
                    <div class="setting-row">
                        <div class="setting-title" style="font-size:12px;"><?= t('groups.cw_noise_title') ?></div>
                        <div class="chip-row" id="groups-cw-noise-chips" style="gap:6px;">
                            <button type="button" class="chip chip-sm active" data-noise="0"><?= t('acc.cw_noise_off') ?></button>
                            <button type="button" class="chip chip-sm" data-noise="0.035"><?= t('acc.cw_noise_low') ?></button>
                            <button type="button" class="chip chip-sm" data-noise="0.07"><?= t('acc.cw_noise_med') ?></button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <!-- ======================= РЕЖИМ: ЛЕЧЕНИЕ ПАР ======================= -->
    <div id="groups-pairs-config" style="display:none;">
        <p class="muted mt-1" style="font-size:13px; line-height:1.5;">
            <?= t('groups.pairs_intro') ?>
        </p>

        <div id="pairs-smart-info" class="card mt-2" style="background:var(--surface-2); border:1px dashed var(--border); padding:12px 16px;">
            <div class="flex gap-2" style="align-items:center;">
                <span class="flex" style="align-items:center; color:var(--accent);"><?= mw_icon('target', 20) ?></span>
                <div style="font-size:12px; line-height:1.4;">
                    <b style="color:var(--text);"><?= t('groups.pairs_smart_active_title') ?>:</b> 
                    <span class="muted"><?= t('groups.pairs_smart_active_desc') ?></span>
                </div>
            </div>
        </div>

        <div id="pairs-smart-recommendation" class="card mt-2" style="display:none; background:var(--surface-2); border:1px solid var(--accent); padding:12px 16px;">
            <div class="flex-between flex-wrap gap-2" style="align-items:center;">
                <div>
                    <span style="font-weight:700; color:var(--accent);"><?= t('groups.pairs_recommendation') ?></span>
                    <span id="pairs-rec-name" class="mono" style="font-size:16px; font-weight:bold; margin-left:6px;">S / H</span>
                    <span class="muted" style="font-size:12px; margin-left:8px;" id="pairs-rec-reason">(<?= t('groups.pairs_recommendation_reason') ?>)</span>
                </div>
                <button class="btn btn-sm btn-primary" id="pairs-apply-rec-btn" type="button"><?= t('groups.pairs_recommendation_btn') ?></button>
            </div>
        </div>

        <!-- 1. Набор символов (фон радиограммы) -->
        <div class="mt-2">
            <div class="muted" style="font-size:13px; margin-bottom:6px;"><?= t('groups.pairs_charset_label') ?></div>
            <div class="chip-row" id="pairs-charset-chips">
                <button type="button" class="chip active" data-set="latin"><?= t('groups.set_letters') ?></button>
                <button type="button" class="chip" data-set="cyrillic"><?= t('groups.set_cyrillic') ?></button>
                <button type="button" class="chip" data-set="mixed"><?= t('groups.set_mixed') ?></button>
                <button type="button" class="chip" data-set="cyrillic_digits"><?= t('groups.set_cyrillic_digits') ?></button>
                <button type="button" class="chip" data-set="digits"><?= t('groups.set_digits') ?></button>
            </div>
        </div>

        <!-- 2. Выбор пары знаков -->
        <div class="mt-3">
            <div class="muted" style="font-size:13px; margin-bottom:6px;"><?= t('groups.pairs_choose_pair') ?></div>
            <div class="chip-row pairs-chip-grid" id="pairs-chips">
                <button type="button" class="chip active" data-pair="SH" data-alphabet="latin">S / H</button>
                <button type="button" class="chip" data-pair="BD" data-alphabet="latin">B / D</button>
                <button type="button" class="chip" data-pair="UV" data-alphabet="latin">U / V</button>
                <button type="button" class="chip" data-pair="FL" data-alphabet="latin">F / L</button>
                <button type="button" class="chip" data-pair="PJ" data-alphabet="latin">P / J</button>
                <button type="button" class="chip" data-pair="ШЩ" data-alphabet="cyrillic">Ш / Щ</button>
                <button type="button" class="chip" data-pair="ЧЦ" data-alphabet="cyrillic">Ч / Ц</button>
                <button type="button" class="chip" data-pair="ДБ" data-alphabet="cyrillic">Д / Б</button>
                <button type="button" class="chip" data-pair="УЖ" data-alphabet="cyrillic">У / Ж</button>
                <button type="button" class="chip" data-pair="ГЗ" data-alphabet="cyrillic">Г / З</button>
                <button type="button" class="chip" data-pair="ПЛ" data-alphabet="cyrillic">П / Л</button>
                <button type="button" class="chip" data-pair="H5" data-alphabet="mixed">H / 5</button>
                <button type="button" class="chip" data-pair="B6" data-alphabet="mixed">B / 6</button>
                <button type="button" class="chip" data-pair="78" data-alphabet="digits">7 / 8</button>
                <button type="button" class="chip" data-pair="custom"><?= t('groups.pairs_custom') ?></button>
            </div>

            <div id="custom-pair-wrap" class="subcard mt-2" style="display:none; border-left:3px solid var(--accent);">
                <div class="config-section-title"><?= t('groups.pairs_custom_enter_title') ?></div>
                <div class="flex gap-2" style="align-items:center;">
                    <input type="text" id="custom-pair-a" class="custom-pair-input-char mono" maxlength="1"
                           placeholder="S" autocomplete="off">
                    <span style="font-size:22px; font-weight:900; color:var(--accent);">/</span>
                    <input type="text" id="custom-pair-b" class="custom-pair-input-char mono" maxlength="1"
                           placeholder="H" autocomplete="off">
                    <span class="muted" style="font-size:12px; margin-left:8px;"><?= t('groups.pairs_custom_hint') ?></span>
                </div>
                <div id="custom-pair-conflict" class="mt-2" style="display:none; background:rgba(239, 68, 68, 0.1); border:1px solid rgba(239, 68, 68, 0.3); border-radius:8px; padding:8px 12px; font-size:12px; line-height:1.45; color:var(--text);">
                    <?= t('groups.pairs_conflict_warning') ?>
                </div>
            </div>
        </div>

        <div class="mt-3">
            <div class="muted" style="font-size:13px; margin-bottom:6px;"><?= t('groups.pairs_stage_label') ?></div>
            <div class="chip-row" id="pairs-stage-chips">
                <button type="button" class="chip active" data-stage="1" id="pairs-stage-1-chip">1. <?= t('groups.pairs_stage_1', ['{A}' => 'S']) ?></button>
                <button type="button" class="chip" data-stage="2" id="pairs-stage-2-chip">2. <?= t('groups.pairs_stage_2', ['{B}' => 'H']) ?></button>
                <button type="button" class="chip" data-stage="3" id="pairs-stage-3-chip">3. <?= t('groups.pairs_stage_3', ['{A}' => 'S', '{B}' => 'H']) ?></button>
            </div>
            <div class="muted mt-1" id="pairs-stage-desc" style="font-size:12px; line-height:1.4;">
                <?= t('groups.pairs_stage_1_desc', ['{A}' => 'S', '{B}' => 'H']) ?>
            </div>
        </div>

        <div class="mt-3">
            <div class="muted" style="font-size:13px; margin-bottom:6px;"><?= t('groups.length_label') ?></div>
            <div class="chip-row" id="pairs-length-chips">
                <button type="button" class="chip" data-len="3">3</button>
                <button type="button" class="chip" data-len="4">4</button>
                <button type="button" class="chip active" data-len="5">5</button>
            </div>
        </div>

        <div class="flex-wrap gap-2 mt-3" style="align-items:center;">
            <div class="speed-control">
                <?= t('groups.speed') ?>
                <input type="range" id="pairs-wpm" min="5" max="60" step="1" value="12"
                       aria-label="<?= htmlspecialchars(t('groups.speed')) ?>">
                <span class="speed-value" id="pairs-wpm-value">12</span> wpm
                <span class="muted cpm-hint" id="pairs-wpm-cpm"><?= t('js.common.cpm_hint', ['{cpm}' => 60]) ?></span>
            </div>

            <label class="chip" style="gap:8px;">
                <input type="checkbox" id="pairs-farnsworth-enabled"> <?= t('groups.farnsworth') ?>
            </label>

            <label class="chip" style="gap:8px;">
                <input type="checkbox" id="pairs-buffer-enabled"> <?= t('groups.buffer_input') ?>
            </label>

            <label class="chip"><?= t('groups.groups_per_session') ?>
                <select id="pairs-count" style="background:transparent;border:none;color:var(--text);margin-left:6px;">
                    <option value="10" selected>10</option><option value="20">20</option>
                    <option value="30">30</option><option value="50">50</option>
                </select>
            </label>
        </div>

        <!-- Панель настройки Фарнсворта для пар -->
        <div id="pairs-farnsworth-panel" class="extra-panel mt-2" style="display:none;">
            <div class="setting-row">
                <div>
                    <div class="setting-title"><?= t('groups.farnsworth') ?></div>
                    <div class="setting-desc"><?= t('groups.farnsworth_speed_desc') ?></div>
                </div>
                <div class="speed-control" id="pairs-farnsworth-wrap">
                    <input type="range" id="pairs-farnsworth" min="5" max="30" step="1" value="10"
                           aria-label="<?= htmlspecialchars(t('groups.farnsworth')) ?>">
                    <span class="speed-value" id="pairs-farnsworth-value">10</span> wpm
                    <span class="muted cpm-hint" id="pairs-farnsworth-cpm"><?= t('js.common.cpm_hint', ['{cpm}' => 50]) ?></span>
                </div>
            </div>
            <div class="panel-note">
                <?= mw_icon('info', 14) ?> <?= t('groups.farnsworth_tooltip') ?>
            </div>
        </div>

        <!-- Панель настройки буфера памяти для пар -->
        <div id="pairs-buffer-panel" class="extra-panel mt-2" style="display:none;">
            <div class="setting-row">
                <div>
                    <div class="setting-title"><?= t('groups.buffer_depth_label') ?></div>
                    <div class="setting-desc"><?= t('groups.buffer_depth_desc') ?></div>
                </div>
                <div class="chip-row" id="pairs-buffer-depth-chips">
                    <button type="button" class="chip" data-depth="1">1 <?= t('groups.chars_short') ?></button>
                    <button type="button" class="chip" data-depth="2">2 <?= t('groups.chars_short') ?></button>
                    <button type="button" class="chip" data-depth="3">3 <?= t('groups.chars_short') ?></button>
                    <button type="button" class="chip" data-depth="4">4 <?= t('groups.chars_short') ?></button>
                    <button type="button" class="chip active" data-depth="all"><?= t('groups.buffer_depth_all') ?></button>
                </div>
            </div>
            <div class="panel-note" id="pairs-buffer-tip-text">
                <?= mw_icon('info', 14) ?> <?= t('groups.buffer_tooltip') ?>
            </div>
        </div>
    </div>

    <!-- ======================= РЕЖИМ: QRQ РАЗМИНКА ======================= -->
    <div id="groups-qrq-config" style="display:none;">
        <p class="muted mt-1" style="font-size:13px; line-height:1.5;">
            <?= t('groups.qrq_intro', ['{wpm}' => 12]) ?>
        </p>

        <div class="card mt-2" style="background:var(--surface-2); padding:16px; border:1px solid var(--border);">
            <div class="flex-between flex-wrap gap-2" style="align-items:center;">
                <div>
                    <div class="muted" style="font-size:12px;"><?= t('groups.qrq_speed_label') ?></div>
                    <div style="font-size:22px; font-weight:800; color:var(--accent);">
                        <span id="qrq-base-wpm-val">12</span> wpm ➔ <span id="qrq-boost-wpm-val">18</span> wpm
                    </div>
                </div>
                <div class="muted" style="font-size:12px;" id="qrq-speed-diff-text">
                    <?= t('groups.qrq_speed_diff', ['{base}' => 12]) ?>
                </div>
            </div>
        </div>
    </div>

    <!-- ======================= РЕЖИМ: ЭКЗАМЕН ======================= -->
    <div id="groups-exam-config" style="display:none;" class="extra-panel mt-2">
        <div class="setting-row">
            <div>
                <div class="setting-title"><?= t('groups.exam_pace_title') ?></div>
                <div class="setting-desc" id="groups-exam-pace-desc"><?= t('groups.exam_pace_official_desc') ?></div>
            </div>
            <div class="chip-row" id="groups-exam-pace-chips">
                <button type="button" class="chip active" data-pace="official"><?= t('groups.exam_pace_official') ?></button>
                <button type="button" class="chip" data-pace="training"><?= t('groups.exam_pace_training') ?></button>
            </div>
        </div>

        <div id="groups-exam-custom-speed-wrap" class="mt-2" style="display:none; border-top:1px solid rgba(255,255,255,0.06); padding-top:10px;">
            <div class="setting-row">
                <div>
                    <div class="setting-title" style="font-weight:600;"><?= t('groups.speed_label') ?></div>
                    <div class="setting-desc"><?= t('groups.exam_training_speed_desc') ?></div>
                </div>
                <div class="speed-control">
                    <input type="range" id="groups-exam-custom-wpm" min="8" max="25" step="1" value="12"
                           aria-label="<?= htmlspecialchars(t('groups.speed_label')) ?>">
                    <span class="speed-value" id="groups-exam-custom-wpm-val">12</span> wpm
                    <span class="muted cpm-hint" id="groups-exam-wpm-cpm"><?= t('js.common.cpm_hint', ['{cpm}' => 60]) ?></span>
                </div>
            </div>

            <!-- Фарнсворт (пауза между знаками) в тренировочном темпе экзамена -->
            <div class="setting-row" style="margin-top:10px; padding-top:8px; border-top:1px solid rgba(255,255,255,0.06);">
                <label class="chip" style="gap:8px; margin:0; cursor:pointer;">
                    <input type="checkbox" id="groups-exam-farnsworth-enabled"> <?= t('groups.farnsworth') ?>
                </label>
                <div class="speed-control" id="groups-exam-farnsworth-wrap" style="display:none;">
                    <input type="range" id="groups-exam-farnsworth" min="5" max="25" step="1" value="10"
                           aria-label="<?= htmlspecialchars(t('groups.farnsworth')) ?>">
                    <span class="speed-value" id="groups-exam-farnsworth-val">10</span> wpm
                    <span class="muted cpm-hint" id="groups-exam-farnsworth-cpm"><?= t('js.common.cpm_hint', ['{cpm}' => 50]) ?></span>
                </div>
            </div>
            <div class="muted mt-1" id="groups-exam-farnsworth-desc" style="display:none; font-size:12px;">
                <?= t('groups.farnsworth_speed_desc') ?>
            </div>
        </div>

        <!-- Тон сигнала экзамена (синхронизируется с настройкой тона сайта) -->
        <div class="setting-row" style="border-top:1px solid rgba(255,255,255,0.06); padding-top:10px;">
            <div>
                <div class="setting-title"><?= t('groups.exam_tone_title') ?></div>
                <div class="setting-desc"><?= t('groups.exam_tone_desc') ?></div>
            </div>
            <div class="speed-control">
                <input type="range" id="groups-exam-tone-freq" min="300" max="1000" step="10" value="600"
                       aria-label="<?= htmlspecialchars(t('groups.exam_tone_title')) ?>">
                <span class="speed-value mono" id="groups-exam-tone-freq-value">600</span> Hz
            </div>
        </div>

        <div class="panel-note" id="groups-exam-hint-text">
            <?= t('groups.exam_hint') ?>
        </div>
    </div>

    <div class="btn-row mt-2" style="align-items:center;">
        <button class="btn btn-primary" id="start-session" title="<?= t('common.shortcut_enter') ?>"><?= t('groups.start_session') ?> <kbd class="btn-kbd">Enter</kbd></button>
        <button class="btn btn-sm" id="method-tips-toggle" type="button"><?= t('groups.method_tips_btn') ?></button>
    </div>

    <div id="method-tips-box" class="card mt-2" style="display:none; background:var(--surface-2); border-left:3px solid var(--accent); padding:16px;">
        <h4 class="mt-0" style="color:var(--accent);"><?= t('groups.method_tips_title') ?></h4>
        <div style="display:flex; flex-direction:column; gap:12px; font-size:13px; line-height:1.5;">
            <div><b><?= t('groups.tip_1_title') ?>:</b> <?= t('groups.tip_1_text') ?></div>
            <div><b><?= t('groups.tip_2_title') ?>:</b> <?= t('groups.tip_2_text') ?></div>
            <div><b><?= t('groups.tip_3_title') ?>:</b> <?= t('groups.tip_3_text') ?></div>
            <div><b><?= t('groups.tip_4_title') ?>:</b> <?= t('groups.tip_4_text') ?></div>
            <div><b><?= t('groups.tip_5_title') ?>:</b> <?= t('groups.tip_5_text') ?></div>
        </div>
    </div>
</div>

<div class="card mt-3" id="session-panel" style="display:none;">
    <div id="pairs-disabled-banner" class="alert-banner mb-2" style="display:none; background:rgba(226, 88, 79, 0.15); border:1px solid var(--danger); color:var(--text); padding:10px 14px; border-radius:8px; font-size:13px; font-weight:600; text-align:center;"></div>

    <div class="flex-between flex-wrap gap-1">
        <div class="muted mono flex gap-2" style="align-items:center;">
            <span><?= t('groups.group_label') ?> <span id="group-index">1</span> / <span id="group-total">10</span></span>
            <span id="groups-live-wpm-badge" class="badge" style="display:none; font-size:12px; background:rgba(255,255,255,0.08); padding:2px 7px; border-radius:4px; font-family:var(--font-mono); font-weight:700; color:var(--accent);">⚡ <span id="groups-live-wpm">12</span> wpm</span>
        </div>
        <button class="btn btn-sm groups-mobile-stop" id="groups-stop-btn-mobile" type="button"><?= t('groups.words_stop') ?></button>
        <div class="lamp-row">
            <div class="morse-lamp" id="groups-lamp"></div>
            <button class="btn btn-sm" id="groups-signal-toggle"></button>
            <button class="btn btn-sm" id="replay-btn" title="F7"><?= t('groups.replay') ?> <span style="opacity: 0.6; font-size: 0.9em; margin-left: 4px;">[F7]</span></button>
            <button class="btn btn-sm" id="qrq-stop-btn" style="display:none;"><?= t('groups.words_stop') ?> <kbd class="btn-kbd">Esc</kbd></button>
        </div>
    </div>
    <div class="signal-line mt-2" id="groups-signal"></div>

    <div id="qrq-session-display" style="display:none; text-align:center; padding:20px 0;">
        <div id="qrq-status-msg" class="flex gap-1" style="align-items:center; justify-content:center; font-size:18px; color:var(--text); font-weight:700;"><?= mw_icon('headphones', 20) ?> <?= t('js.groups.qrq_active_listening') ?></div>
        <div id="qrq-tip-msg" class="muted mt-2" style="font-size:14px; min-height:42px; line-height:1.4;"></div>
        <div id="qrq-revealed-group" class="mono mt-2" style="font-size:36px; letter-spacing:6px; color:var(--signal); min-height:50px; font-weight:bold;"></div>
    </div>

    <!-- Режим приёма на бумагу: индикатор воспроизведения / паузы -->
    <div id="paper-session-display" style="display:none; text-align:center; padding:24px 0;">
        <div class="flex gap-1" style="align-items:center; justify-content:center; font-size:13px; text-transform:uppercase; letter-spacing:1px; color:var(--accent); font-weight:700;"><?= mw_icon('notebook', 16) ?> <?= t('groups.paper_mode') ?></div>
        <div id="paper-status-msg" class="flex gap-1" style="align-items:center; justify-content:center; font-size:22px; color:var(--text); font-weight:700; margin-top:8px;"><?= mw_icon('headphones', 22) ?> <?= t('groups.paper_listening') ?></div>
        <div id="paper-sub-msg" class="muted mt-2" style="font-size:14px; min-height:24px;"></div>
        <div id="paper-progress-wrap" style="max-width:320px; margin:16px auto 0; background:rgba(255,255,255,0.08); height:6px; border-radius:3px; overflow:hidden; display:none;">
            <div id="paper-progress-bar" style="width:100%; height:100%; background:var(--accent); transition:width 0.1s linear;"></div>
        </div>
    </div>

    <input type="text" id="groups-answer" class="answer-input mt-2" placeholder="<?= htmlspecialchars(t('groups.answer_placeholder')) ?>" autocomplete="off">
    <div class="btn-row mt-2" id="paper-controls-row" style="display:none;">
        <button class="btn" id="paper-stop-btn" type="button"><?= t('groups.words_stop') ?> <kbd class="btn-kbd">Esc</kbd></button>
    </div>

    <textarea id="exam-answer" class="answer-input mt-2" style="display:none; min-height:180px; resize:vertical;"
        placeholder="<?= htmlspecialchars(t('groups.exam_placeholder')) ?>"></textarea>
    <div class="btn-row mt-2" id="exam-submit-row" style="display:none;">
        <button class="btn btn-primary" id="exam-submit-btn" disabled><?= t('groups.exam_transmitting') ?></button>
    </div>

    <div class="vkb mt-2" id="groups-vkb" style="display:none;"></div>
    <div class="btn-row mt-2" id="groups-submit-row">
        <button class="btn btn-primary" id="submit-answer"><?= t('groups.check') ?> <kbd class="btn-kbd">Enter</kbd></button>
        <button class="btn" id="groups-stop-btn" type="button"><?= t('groups.words_stop') ?> <kbd class="btn-kbd">Esc</kbd></button>
        <button class="btn groups-vkb-backspace" id="groups-vkb-backspace" type="button"><?= t('js.koch.erase') ?></button>
    </div>

    <div class="feedback mt-3" id="groups-feedback" style="margin-top:24px;"></div>
</div>

<div class="card mt-3" id="result-panel" style="display:none;">
    <h3><?= t('groups.result_title') ?></h3>
    <div class="grid grid-3 mt-1" id="standard-stat-grid">
        <div class="stat"><span class="value" id="result-accuracy">0%</span><span class="label"><?= t('groups.result_accuracy') ?></span></div>
        <div class="stat"><span class="value" id="result-correct">0</span><span class="label" id="result-correct-label"><?= t('groups.result_correct') ?></span></div>
        <div class="stat"><span class="value" id="result-xp">0</span><span class="label"><?= t('groups.result_xp') ?></span></div>
    </div>
    
    <div id="exam-diff-block" class="mt-2" style="display:none; font-family: var(--font-mono); font-size: 15px; letter-spacing: 1px; color: var(--text); background: var(--surface-2); padding: 15px; border-radius: 8px; max-height: 300px; overflow-y: auto; white-space: pre-wrap; line-height: 1.5; text-align: left;"></div>

    <!-- Блок результатов для пар -->
    <div class="card mt-2" id="pairs-result-block" style="display:none; background:var(--surface-2); padding:16px;">
        <h4 class="mt-0" style="color:var(--accent);"><?= t('groups.pairs_title') ?></h4>
        <div class="grid grid-3 mt-2">
            <div class="stat"><span class="value" id="pairs-res-pair-acc">0%</span><span class="label" id="pairs-res-pair-label"><?= t('groups.pairs_accuracy_pair', ['{PAIR}' => '']) ?></span></div>
            <div class="stat"><span class="value" id="pairs-res-a-acc">0%</span><span class="label" id="pairs-res-a-label">Символ A</span></div>
            <div class="stat"><span class="value" id="pairs-res-b-acc">0%</span><span class="label" id="pairs-res-b-label">Символ B</span></div>
        </div>
        <div class="btn-row mt-3">
            <button class="btn btn-primary" id="pairs-next-stage-btn"><?= t('groups.pairs_next_stage', ['{next}' => 2]) ?></button>
            <button class="btn" id="pairs-repeat-stage-btn"><?= t('groups.pairs_repeat_stage') ?></button>
        </div>
    </div>

    <!-- Блок результатов для QRQ -->
    <div class="card mt-2" id="qrq-result-block" style="display:none; background:var(--surface-2); padding:16px; text-align:center;">
        <h3 style="color:var(--success); margin-bottom:8px;"><?= t('groups.qrq_finished_title') ?></h3>
        <p class="muted" style="margin-bottom:16px;"><?= t('groups.qrq_finished_desc') ?></p>
        <button class="btn btn-primary" id="qrq-return-btn"><?= t('groups.qrq_back_to_training') ?></button>
    </div>

    <!-- Блок результатов приёма на бумагу -->
    <div class="card mt-2" id="paper-result-block" style="display:none; background:var(--surface-2); padding:16px;">
        <div class="flex-between flex-wrap gap-2" style="align-items:center;">
            <h4 class="mt-0" style="color:var(--accent);"><?= t('groups.paper_result_title') ?></h4>
            <button class="btn btn-sm btn-primary" id="paper-copy-btn" type="button"><?= t('groups.paper_copy_btn') ?></button>
        </div>
        <p class="muted mt-1" style="font-size:13px;"><?= t('groups.paper_result_desc') ?></p>
        <pre id="paper-radiogram-text" class="mono mt-2" style="font-size:15px; letter-spacing:1.5px; line-height:1.9; color:var(--text); background:rgba(0,0,0,0.3); padding:16px; border-radius:8px; border:1px solid var(--border); max-height:360px; overflow-y:auto; user-select:text; white-space:pre-wrap; margin:0;"></pre>
    </div>

    <!-- Блок результатов динамической скорости -->
    <div class="card mt-2" id="groups-dynamic-speed-result-block" style="display:none; background:var(--surface-2); padding:16px;">
        <h4 class="mt-0" style="color:var(--accent); display:flex; align-items:center; gap:6px;">
            <?= mw_icon('zap', 16) ?> <?= t('groups.dynamic_speed_res_title') ?>
        </h4>
        <div class="grid grid-3 mt-2">
            <div class="stat"><span class="value mono" id="groups-dyn-start-wpm">12</span><span class="label"><?= t('groups.dynamic_speed_res_start') ?></span></div>
            <div class="stat"><span class="value mono" id="groups-dyn-peak-wpm" style="color:var(--accent);">18</span><span class="label"><?= t('groups.dynamic_speed_res_peak') ?></span></div>
            <div class="stat"><span class="value mono" id="groups-dyn-final-wpm">16</span><span class="label"><?= t('groups.dynamic_speed_res_final') ?></span></div>
        </div>
        <div id="groups-dyn-chart-wrap" class="mt-2" style="max-width:100%; overflow:hidden;">
            <svg id="groups-dyn-svg" viewBox="0 0 500 120" style="width:100%; height:auto; display:block; background:rgba(0,0,0,0.25); border-radius:6px; border:1px solid rgba(255,255,255,0.06);"></svg>
        </div>
    </div>

    <div class="card mt-2" id="mistakes-block" style="display:none; background:var(--surface-2);">
        <p class="mt-0" style="font-size:14px;"><?= t('groups.mistakes_hint') ?></p>
        <button class="btn btn-primary" id="retrain-mistakes-btn"><?= t('groups.retrain_mistakes') ?><span id="mistake-count">0</span>)</button>
    </div>

    <!-- Деликатная рекомендация тренировки проблемной пары -->
    <div class="card mt-2" id="pair-prompt-block" style="display:none; background:var(--surface-2); border-left:3px solid var(--accent); padding:12px 16px;">
        <div class="flex-between flex-wrap gap-2" style="align-items:center;">
            <div>
                <div style="font-weight:700; font-size:13px; color:var(--accent); display:flex; align-items:center; gap:4px;"><?= mw_icon('zap', 14) ?> <?= t('groups.pair_prompt_title') ?></div>
                <div class="muted mt-1" style="font-size:12px;" id="pair-prompt-text"></div>
            </div>
            <button class="btn btn-sm btn-primary" id="pair-prompt-btn" type="button"><?= t('groups.pair_prompt_btn') ?></button>
        </div>
    </div>

    <div class="card mt-2" id="groups-daily-time-block" style="display:none; background:var(--surface-2); padding:10px 14px; text-align:center; font-size:13px; color:var(--text-muted);">
        <span id="groups-daily-time-text"></span>
        <div class="muted mt-1" style="font-size:12px;"><?= t('groups.daily_time_change_hint') ?></div>
    </div>

    <button class="btn btn-primary mt-2" id="restart-btn" title="<?= t('common.shortcut_enter') ?>"><?= t('groups.new_session') ?> <kbd class="btn-kbd">Enter</kbd></button>
</div>

</div>

<!-- ======================= РЕЖИМ: РЕАЛЬНЫЕ СЛОВА ======================= -->
<div id="words-mode" style="display:none;">

<div class="card mt-2" id="words-setup">
    <p class="mt-0"><?= t('groups.words_intro') ?></p>

    <div class="mt-2">
        <div class="muted" style="font-size:13px;margin-bottom:6px;"><?= t('groups.words_what') ?></div>
        <div class="chip-row" id="words-set-chips">
            <button type="button" class="chip active" data-wset="words"><?= t('groups.wset_words') ?></button>
            <button type="button" class="chip" data-wset="phrases"><?= t('groups.wset_phrases') ?></button>
            <button type="button" class="chip" data-wset="mixed"><?= t('groups.wset_mixed') ?></button>
            <button type="button" class="chip" data-wset="custom"><?= t('groups.wset_custom') ?></button>
        </div>
        <div class="muted mt-1" style="font-size:12px;" id="words-set-hint">
            <?= t('groups.wset_hint_words') ?>
        </div>
    </div>

    <div class="mt-3">
        <div class="grid grid-2" style="gap:10px;">
            <label class="muted" style="font-size:12px;"><?= t('groups.words_custom_callsign') ?>
                <input type="text" id="words-custom-callsign" class="answer-input mt-1" maxlength="12" autocomplete="off" placeholder="<?= htmlspecialchars(t('groups.words_custom_callsign_ph')) ?>">
            </label>
            <label class="muted" style="font-size:12px;"><?= t('groups.words_custom_name') ?>
                <input type="text" id="words-custom-name" class="answer-input mt-1" maxlength="16" autocomplete="off" placeholder="<?= htmlspecialchars(t('groups.words_custom_name_ph')) ?>">
            </label>
        </div>
    </div>

    <div class="mt-3" id="words-custom-box" style="display:none;">
        <label class="muted" style="font-size:12px; display:block;"><?= t('groups.words_custom_list') ?>
            <textarea id="words-custom-list" class="answer-input mt-1" rows="4" style="width:100%; resize:vertical;" placeholder="<?= htmlspecialchars(t('groups.words_custom_list_ph')) ?>"></textarea>
        </label>
        <div class="muted mt-1" style="font-size:12px;" id="words-custom-status"><?= t('groups.words_custom_hint') ?></div>
    </div>

    <div class="flex-wrap gap-2 mt-3" style="align-items:center;">
        <div class="speed-control">
            <?= t('groups.speed') ?>
            <input type="range" id="words-wpm" min="5" max="60" step="1" value="12"
                   aria-label="<?= htmlspecialchars(t('groups.speed')) ?>">
            <span class="speed-value" id="words-wpm-value">12</span> wpm
            <span class="muted cpm-hint" id="words-wpm-cpm"><?= t('js.common.cpm_hint', ['{cpm}' => 60]) ?></span>
        </div>

        <label class="chip" style="gap:8px;">
            <input type="checkbox" id="words-farnsworth-enabled" checked> <?= t('groups.farnsworth') ?>
        </label>
        <div class="speed-control" id="words-farnsworth-wrap">
            <input type="range" id="words-farnsworth" min="5" max="30" step="1" value="9"
                   aria-label="<?= htmlspecialchars(t('groups.farnsworth')) ?>">
            <span class="speed-value" id="words-farnsworth-value">9</span> wpm
            <span class="muted cpm-hint" id="words-farnsworth-cpm"><?= t('js.common.cpm_hint', ['{cpm}' => 45]) ?></span>
        </div>

        <label class="chip"><?= t('groups.words_per_session') ?>
            <select id="words-count" style="background:transparent;border:none;color:var(--text);margin-left:6px;">
                <option value="10" selected>10</option><option value="20">20</option>
                <option value="30">30</option><option value="50">50</option>
            </select>
        </label>
    </div>
    <p class="muted mt-1" style="font-size:12px;">
        <?= t('groups.words_farnsworth_note') ?>
    </p>

    <div class="btn-row mt-2">
        <button class="btn btn-primary" id="words-start-btn" title="<?= t('common.shortcut_enter') ?>"><?= t('groups.start_session') ?> <kbd class="btn-kbd">Enter</kbd></button>
    </div>
</div>

<div class="card mt-3" id="words-session" style="display:none;">
    <div class="flex-between">
        <div class="muted mono"><span id="words-index">1</span> / <span id="words-total">10</span></div>
        <div class="lamp-row">
            <div class="morse-lamp" id="words-lamp"></div>
            <button class="btn btn-sm" id="words-signal-toggle"></button>
            <button class="btn btn-sm" id="words-replay-btn" title="F7"><?= t('groups.replay') ?> <span style="opacity: 0.6; font-size: 0.9em; margin-left: 4px;">[F7]</span></button>
        </div>
    </div>
    <div class="signal-line mt-2" id="words-signal"></div>
    <input type="text" id="words-answer" class="answer-input mt-2" placeholder="<?= htmlspecialchars(t('groups.words_answer_placeholder')) ?>" autocomplete="off">
    <div class="vkb mt-2" id="words-vkb" style="display:none;"></div>
    <div class="btn-row mt-2">
        <button class="btn btn-primary" id="words-submit-btn"><?= t('groups.check') ?> <kbd class="btn-kbd">Enter</kbd></button>
        <button class="btn" id="words-stop-btn"><?= t('groups.words_stop') ?> <kbd class="btn-kbd">Esc</kbd></button>
    </div>
    <div class="feedback mt-3" id="words-feedback" style="margin-top:24px;"></div>
</div>

<div class="card mt-3" id="words-result" style="display:none;">
    <h3><?= t('groups.result_title') ?></h3>
    <div class="grid grid-3 mt-1">
        <div class="stat"><span class="value" id="words-result-accuracy">0%</span><span class="label"><?= t('groups.result_accuracy') ?></span></div>
        <div class="stat"><span class="value" id="words-result-correct">0</span><span class="label"><?= t('groups.words_result_correct') ?></span></div>
        <div class="stat"><span class="value" id="words-result-xp">0</span><span class="label"><?= t('groups.result_xp') ?></span></div>
    </div>
    <div class="mt-2" id="words-mistakes" style="display:none;"></div>

    <div class="mt-3">
        <div class="muted" style="font-size:13px;margin-bottom:6px;"><?= t('groups.words_what') ?></div>
        <div class="chip-row" id="words-result-set-chips">
            <button type="button" class="chip active" data-wset="words"><?= t('groups.wset_words') ?></button>
            <button type="button" class="chip" data-wset="phrases"><?= t('groups.wset_phrases') ?></button>
            <button type="button" class="chip" data-wset="mixed"><?= t('groups.wset_mixed') ?></button>
            <button type="button" class="chip" data-wset="custom"><?= t('groups.wset_custom') ?></button>
        </div>
        <div class="muted mt-1" style="font-size:12px;" id="words-result-set-hint">
            <?= t('groups.wset_hint_words') ?>
        </div>
    </div>

    <div class="card mt-2" id="words-daily-time-block" style="display:none; background:var(--surface-2); padding:10px 14px; text-align:center; font-size:13px; color:var(--text-muted);">
        <span id="words-daily-time-text"></span>
        <div class="muted mt-1" style="font-size:12px;"><?= t('groups.daily_time_change_hint') ?></div>
    </div>

    <div class="btn-row mt-3">
        <button class="btn btn-primary" id="words-restart-btn" title="<?= t('common.shortcut_enter') ?>"><?= t('groups.new_session') ?> <kbd class="btn-kbd">Enter</kbd></button>
        <button class="btn" id="words-settings-btn"><?= t('groups.settings') ?></button>
    </div>
</div>

</div>

<!-- ======================= РЕЖИМ: СОКРАЩЕНИЯ ======================= -->
<div id="abbrev-mode" style="display:none;">
    <div class="card mt-2">
        <p class="mt-0"><?= t('groups.abbrev_intro') ?></p>

        <div class="flex-between flex-wrap gap-2">
            <div class="speed-control">
                <?= t('groups.speed') ?>
                <input type="range" id="abbrev-wpm" min="10" max="35" step="1" value="12"
                       aria-label="<?= htmlspecialchars(t('groups.speed')) ?>">
                <span class="speed-value" id="abbrev-wpm-value">12</span> wpm
                <span class="muted cpm-hint" id="abbrev-wpm-cpm"><?= t('js.common.cpm_hint', ['{cpm}' => 60]) ?></span>
            </div>
            <div class="lamp-row">
                <div class="morse-lamp" id="abbrev-lamp"></div>
                <button class="btn btn-sm" id="abbrev-signal-toggle"></button>
                <button class="btn btn-primary btn-sm" id="abbrev-start-btn" title="<?= t('common.shortcut_enter') ?>"><?= t('groups.abbrev_start') ?> <kbd class="btn-kbd">Enter</kbd></button>
                <button class="btn btn-sm" id="abbrev-stop-btn" style="display:none;"><?= t('groups.abbrev_stop') ?></button>
            </div>
        </div>

        <div class="signal-line mt-2" id="abbrev-signal"></div>

        <div class="flex-between mt-2" id="abbrev-stats">
            <div class="muted mono"><?= t('groups.abbrev_streak') ?> <b id="abbrev-streak">0</b> · <?= t('groups.abbrev_correct') ?> <b id="abbrev-correct">0</b> <?= t('groups.abbrev_of') ?> <b id="abbrev-total">0</b></div>
        </div>

        <div class="chip-row mt-2" id="abbrev-mode-chips">
            <button type="button" class="chip active" data-abbrev-mode="codes"><?= t('groups.abbrev_mode_codes') ?></button>
            <button type="button" class="chip" data-abbrev-mode="meanings"><?= t('groups.abbrev_mode_meanings') ?></button>
        </div>

        <!-- Системные сообщения (например, "Остановлено") — короткие и
             разовые, для них старого поведения (появилось/исчезло) хватает. -->
        <div class="feedback mt-2" id="abbrev-feedback"></div>

        <!-- История ответов — раньше расшифровка "верно/неверно" была одной
             строкой, которая гасла уже через ~0.9с (со стартом следующего
             сокращения) — на телефоне прочитать не успевал. Теперь ответы
             копятся списком (последний сверху) и остаются на экране, пока
             их не вытеснят более новые. -->
        <div class="mt-2" id="abbrev-history"></div>

        <div class="tile-grid mt-2" id="abbrev-grid"></div>
        <div class="grid grid-2 mt-2" id="abbrev-meaning-grid" style="display:none;"></div>

        <button class="btn btn-sm mt-3" id="abbrev-reference-toggle"><?= t('groups.abbrev_reference_toggle') ?></button>
        <div id="abbrev-reference" class="mt-2" style="display:none;"></div>
    </div>
</div>

<?php include __DIR__ . '/includes/footer.php'; ?>
