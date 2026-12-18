<?php
require_once __DIR__ . '/includes/i18n.php';
require_once __DIR__ . '/includes/markdown.php';

// Конфигурация доступных файлов для скачивания (без доступа к произвольным файлам)
$hardwareDir = __DIR__ . '/hardware';
$downloads = [
    'sketch' => [
        'path' => $hardwareDir . '/cw-keyer/keyer_breadboard.ino',
        'filename' => 'keyer_breadboard.ino',
        'mime' => 'text/plain; charset=utf-8',
    ],
    'guide' => [
        'path' => $hardwareDir . '/cw-keyer/cw-keyer-guide-full.md',
        'filename' => 'cw-keyer-guide-full.md',
        'mime' => 'text/markdown; charset=utf-8',
    ],
    'wiring' => [
        'path' => $hardwareDir . '/cw-keyer/breadboard-wiring.md',
        'filename' => 'breadboard-wiring.md',
        'mime' => 'text/markdown; charset=utf-8',
    ],
    'schematic' => [
        'path' => $hardwareDir . '/cw-keyer/cw-keyer-schematic.md',
        'filename' => 'cw-keyer-schematic.md',
        'mime' => 'text/markdown; charset=utf-8',
    ],
    'schematic_pdf' => [
        'path' => $hardwareDir . '/MorseWave_Pro/MorseWave_Pro_Schematic.pdf',
        'filename' => 'MorseWave_Pro_Schematic.pdf',
        'mime' => 'application/pdf',
    ],
];

// Отдача файлов на скачивание
if (isset($_GET['download'])) {
    $dlKey = (string)$_GET['download'];
    if (isset($downloads[$dlKey]) && file_exists($downloads[$dlKey]['path'])) {
        $item = $downloads[$dlKey];
        header('Content-Type: ' . $item['mime']);
        header('Content-Disposition: attachment; filename="' . $item['filename'] . '"');
        header('Content-Length: ' . filesize($item['path']));
        header('Cache-Control: public, max-age=3600');
        header('X-Robots-Tag: noindex, nofollow');
        readfile($item['path']);
        exit;
    }
    http_response_code(404);
    echo "Файл не найден";
    exit;
}

// Отдача графических ассетов (3D рендеры платы)
$images = [
    'isometric' => $hardwareDir . '/MorseWave_Pro/MorseWave_Pro_3D_Isometric.png',
    'top' => $hardwareDir . '/MorseWave_Pro/MorseWave_Pro_3D.png',
    'rear' => $hardwareDir . '/MorseWave_Pro/MorseWave_Pro_3D_Rear.png',
];

if (isset($_GET['img'])) {
    $imgKey = (string)$_GET['img'];
    if (isset($images[$imgKey]) && file_exists($images[$imgKey])) {
        header('Content-Type: image/png');
        header('Cache-Control: public, max-age=86400');
        header('X-Robots-Tag: noindex, nofollow');
        readfile($images[$imgKey]);
        exit;
    }
    http_response_code(404);
    exit;
}

// Определение активной вкладки
$docKey = $_GET['doc'] ?? 'guide';
$validDocs = ['guide', 'wiring', 'schematic', 'sketch', 'pcb'];
if (!in_array($docKey, $validDocs, true)) {
    $docKey = 'guide';
}

$pageTitleKeys = [
    'guide' => 'seo.title_keydocs_guide',
    'wiring' => 'seo.title_keydocs_wiring',
    'schematic' => 'seo.title_keydocs_schematic',
    'sketch' => 'seo.title_keydocs_sketch',
    'pcb' => 'seo.title_keydocs_pcb',
];

$pageTitle = t($pageTitleKeys[$docKey] ?? 'seo.title_keydocs_guide');
$pageDescription = t('seo.desc_keydocs');
$activePage = 'keyer';
// Документация ключа — русскоязычный контент; EN-версия меняет только
// интерфейс, поэтому канонизируем её на RU-URL и не объявляем hreflang=en.
$pageCanonicalRu = true;

include __DIR__ . '/includes/header.php';
?>

<link rel="stylesheet" href="<?= asset_v('assets/css/keyhardware.css') ?>">

<style>
/* Стили центра документации и просмотрщика схем */
.doc-hub-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 16px;
    margin-bottom: 24px;
}
.doc-hub-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 24px;
    border-bottom: 1px solid var(--border);
    padding-bottom: 12px;
}
.doc-tab-btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 9px 16px;
    border-radius: 8px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--text-muted);
    font-size: 14px;
    font-weight: 600;
    text-decoration: none;
    transition: all 0.15s ease;
}
.doc-tab-btn:hover {
    color: var(--text);
    border-color: rgba(255, 255, 255, 0.2);
    background: var(--surface);
}
.doc-tab-btn.active {
    background: rgba(79, 216, 196, 0.12);
    border-color: #4fd8c4;
    color: #4fd8c4;
}

.doc-article-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 28px 32px;
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
}
@media (max-width: 640px) {
    .doc-article-card {
        padding: 18px 16px;
    }
}

.doc-top-actions {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    padding-bottom: 16px;
    margin-bottom: 24px;
    border-bottom: 1px dashed var(--border);
}

/* Элементы форматирования документа */
.doc-h1 { font-size: 24px; font-weight: 800; margin-top: 0; margin-bottom: 14px; color: var(--text); }
.doc-h2 { font-size: 20px; font-weight: 700; margin-top: 28px; margin-bottom: 12px; color: #4fd8c4; border-bottom: 1px solid rgba(79, 216, 196, 0.2); padding-bottom: 6px; }
.doc-h3 { font-size: 16px; font-weight: 700; margin-top: 22px; margin-bottom: 10px; color: var(--text); }
.doc-p { font-size: 15px; line-height: 1.65; color: var(--text); margin-bottom: 14px; }
.doc-quote {
    background: rgba(79, 216, 196, 0.05);
    border-left: 4px solid #4fd8c4;
    padding: 10px 16px;
    border-radius: 0 8px 8px 0;
    margin: 16px 0;
    color: var(--text-muted);
    font-size: 14px;
}
.doc-quote p { margin: 0; }
.doc-divider { border: 0; border-top: 1px solid var(--border); margin: 28px 0; }

.doc-list, .doc-list-ol {
    margin: 12px 0 16px 20px;
    padding-left: 10px;
    font-size: 15px;
    line-height: 1.65;
    color: var(--text);
}
.doc-list li, .doc-list-ol li { margin-bottom: 6px; }

.doc-inline-code {
    font-family: var(--font-mono);
    font-size: 13px;
    background: rgba(255, 255, 255, 0.08);
    color: #ffd166;
    padding: 2px 6px;
    border-radius: 4px;
    border: 1px solid rgba(255, 255, 255, 0.1);
}

.doc-link {
    color: #4fd8c4;
    text-decoration: underline;
    font-weight: 600;
}
.doc-link:hover {
    color: #7ef5e3;
}

/* Блоки кода и псевдографические схемы */
.doc-code-card {
    background: #06090c;
    border: 1px solid #1c2633;
    border-radius: 10px;
    margin: 18px 0;
    overflow: hidden;
}
.doc-code-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #0c1218;
    border-bottom: 1px solid #1c2633;
    padding: 8px 14px;
}
.doc-code-lang {
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-muted);
}
.btn-copy-code {
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.15);
    color: var(--text);
    padding: 4px 10px;
    border-radius: 5px;
    font-size: 12px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    transition: background 0.15s ease;
}
.btn-copy-code:hover {
    background: rgba(255, 255, 255, 0.16);
    color: #fff;
}
.doc-code-card pre {
    margin: 0;
    padding: 16px;
    overflow-x: auto;
    font-family: var(--font-mono);
    font-size: 13px;
    line-height: 1.5;
    color: #c9d1d9;
    tab-size: 4;
}

/* Таблицы Markdown */
.doc-table-wrap {
    overflow-x: auto;
    margin: 20px 0;
    border: 1px solid var(--border);
    border-radius: 10px;
}
.doc-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 14px;
    line-height: 1.5;
}
.doc-table th {
    background: var(--surface-2);
    padding: 10px 14px;
    font-weight: 700;
    color: #4fd8c4;
    text-align: left;
    border-bottom: 2px solid var(--border);
    white-space: nowrap;
}
.doc-table td {
    padding: 10px 14px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
    color: var(--text);
}
.doc-table tr:last-child td {
    border-bottom: none;
}
.doc-table tr:hover td {
    background: rgba(255, 255, 255, 0.02);
}

/* Стили вкладки скетча */
.sketch-meta-box {
    background: rgba(79, 216, 196, 0.06);
    border: 1px solid rgba(79, 216, 196, 0.25);
    border-radius: 10px;
    padding: 16px 20px;
    margin-bottom: 20px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 14px;
}
.sketch-line-counter {
    font-family: var(--font-mono);
    font-size: 13px;
    color: var(--text-muted);
}

/* Блок «Что нового» на вкладке скетча */
.fw-release-card {
    background: linear-gradient(160deg, rgba(79, 216, 196, 0.09), rgba(79, 216, 196, 0.02));
    border: 1px solid rgba(79, 216, 196, 0.28);
    border-radius: 12px;
    padding: 18px 20px;
    margin-bottom: 20px;
    scroll-margin-top: calc(var(--nav-h, 64px) + 12px);
}
.fw-release-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 16px;
}
.fw-release-eyebrow {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #4fd8c4;
}
.fw-release-title {
    margin: 4px 0 0;
    font-size: 18px;
    color: var(--text);
}
.fw-release-date {
    font-family: var(--font-mono);
    font-size: 12px;
    color: var(--text-muted);
}
.fw-release-intro {
    margin: 10px 0 0;
    font-size: 13.5px;
    line-height: 1.6;
    color: var(--text-muted);
}
.fw-release-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(265px, 1fr));
    gap: 12px;
    margin-top: 14px;
}
.fw-release-item {
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 13px 15px;
}
.fw-release-item-wide {
    grid-column: 1 / -1;
}
.fw-release-item h4 {
    margin: 0 0 7px;
    font-size: 13.5px;
    color: #4fd8c4;
}
.fw-release-item ul {
    margin: 0;
    padding-left: 18px;
    font-size: 13px;
    line-height: 1.6;
    color: var(--text);
}
.fw-release-item li + li {
    margin-top: 5px;
}
.fw-release-item p {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--text);
}
.fw-release-item code {
    font-family: var(--font-mono);
    font-size: 12px;
}
.fw-cmd-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    line-height: 1.5;
}
.fw-cmd-table th {
    text-align: left;
    padding: 6px 10px 6px 0;
    color: var(--text-muted);
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    border-bottom: 1px solid var(--border);
}
.fw-cmd-table td {
    padding: 7px 10px 7px 0;
    vertical-align: top;
    color: var(--text);
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}
.fw-cmd-table tr:last-child td {
    border-bottom: none;
}
.fw-cmd-table td:first-child {
    white-space: nowrap;
    font-family: var(--font-mono);
    color: #4fd8c4;
}
.fw-release-foot {
    margin: 14px 0 0;
    padding-top: 12px;
    border-top: 1px dashed rgba(79, 216, 196, 0.22);
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.6;
    color: var(--text-muted);
}

/* История версий прошивки на вкладке скетча */
.fw-history-card {
    background: rgba(255, 255, 255, 0.02);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 18px 20px;
    margin-bottom: 20px;
    scroll-margin-top: calc(var(--nav-h, 64px) + 12px);
}
.fw-history-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 14px;
}
.fw-history-item {
    background: rgba(255, 255, 255, 0.025);
    border: 1px solid var(--border);
    border-radius: 10px;
    overflow: hidden;
    transition: border-color 0.15s ease, background 0.15s ease;
}
.fw-history-item:hover {
    border-color: rgba(79, 216, 196, 0.35);
    background: rgba(79, 216, 196, 0.04);
}
.fw-history-item summary {
    list-style: none;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 11px 14px;
    user-select: none;
}
.fw-history-item summary::-webkit-details-marker {
    display: none;
}
.fw-history-item summary:focus-visible {
    outline: 2px solid #4fd8c4;
    outline-offset: -2px;
    border-radius: 10px;
}
.fw-history-ver {
    font-family: var(--font-mono);
    font-size: 12px;
    font-weight: 700;
    color: #4fd8c4;
    border: 1px solid rgba(79, 216, 196, 0.3);
    border-radius: 999px;
    padding: 2px 8px;
    flex-shrink: 0;
}
.fw-history-date {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--text-muted);
    flex-shrink: 0;
}
.fw-history-title {
    flex: 1;
    font-size: 13.5px;
    font-weight: 600;
    line-height: 1.4;
    color: var(--text);
}
.fw-history-chevron {
    color: var(--text-muted);
    font-size: 12px;
    flex-shrink: 0;
    transition: transform 0.15s ease;
}
.fw-history-item[open] .fw-history-chevron {
    transform: rotate(90deg);
}
.fw-history-body {
    padding: 4px 16px 14px;
    border-top: 1px solid rgba(255, 255, 255, 0.05);
}
.fw-history-body ul {
    margin: 10px 0 0;
    padding-left: 18px;
    font-size: 13px;
    line-height: 1.6;
    color: var(--text);
}
.fw-history-body li + li {
    margin-top: 5px;
}
.fw-history-body code {
    font-family: var(--font-mono);
    font-size: 12px;
}
@media (max-width: 640px) {
    .fw-history-item summary {
        flex-wrap: wrap;
        gap: 6px 8px;
    }
    .fw-history-title {
        flex-basis: 100%;
        order: 3;
    }
    .fw-history-chevron {
        margin-left: auto;
    }
}

/* Стили вкладки KiCad PCB */
.pcb-gallery-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 16px;
    margin: 20px 0;
}
.pcb-gallery-card {
    background: #090d12;
    border: 1px solid var(--border);
    border-radius: 10px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
}
.pcb-gallery-card img {
    width: 100%;
    height: 220px;
    object-fit: cover;
    background: #040608;
    cursor: zoom-in;
    transition: transform 0.2s ease;
}
.pcb-gallery-card img:hover {
    transform: scale(1.02);
}
.pcb-gallery-info {
    padding: 12px 14px;
    border-top: 1px solid var(--border);
}
.pcb-gallery-title {
    font-weight: 700;
    font-size: 14px;
    color: var(--text);
    margin-bottom: 2px;
}
.pcb-gallery-desc {
    font-size: 12px;
    color: var(--text-muted);
}
</style>

<div class="container mt-3 mb-5">
    
    <!-- Шапка хаба документации -->
    <div class="doc-hub-header">
        <div>
            <div class="hardware-callsign-badge" style="margin-bottom: 6px;">
                <span>⚡</span> R9OGL HARDWARE DOCS · v1.9.0
            </div>
            <h1 style="margin: 0 0 6px; font-size: 26px;">Центр документации и схемотехники</h1>
            <p class="muted mt-0 mb-0" style="font-size: 15px;">
                Инструкции по сборке, монтажные карты, принципиальные схемы и исходный код прошивки для телеграфного ключа MorseWave Pro.
            </p>
        </div>
        <a href="keyer.php" class="btn btn-secondary" style="white-space: nowrap; font-size: 13px; padding: 8px 16px; text-decoration: none; display: inline-flex; align-items: center; gap: 6px;">
            <span>←</span> Вернуться к хабу ключа
        </a>
    </div>

    <!-- Навигационные вкладки документов -->
    <div class="doc-hub-tabs">
        <a href="keydocs.php" class="doc-tab-btn <?= $docKey === 'guide' ? 'active' : '' ?>">
            <span>📘</span> Пошаговый гайд (BOM)
        </a>
        <a href="keydocs.php?doc=wiring" class="doc-tab-btn <?= $docKey === 'wiring' ? 'active' : '' ?>">
            <span>🔌</span> Карта макетки (Wiring)
        </a>
        <a href="keydocs.php?doc=schematic" class="doc-tab-btn <?= $docKey === 'schematic' ? 'active' : '' ?>">
            <span>📐</span> Принципиальная схема
        </a>
        <a href="keydocs.php?doc=sketch" class="doc-tab-btn <?= $docKey === 'sketch' ? 'active' : '' ?>">
            <span>💻</span> Прошивка (.ino)
        </a>
        <a href="keydocs.php?doc=pcb" class="doc-tab-btn <?= $docKey === 'pcb' ? 'active' : '' ?>">
            <span>🏭</span> Заводская плата v2.0 (KiCad)
        </a>
    </div>

    <!-- Основная карточка просмотра документа -->
    <div class="doc-article-card">
        
        <?php if ($docKey === 'sketch'): ?>
            <!-- ================= ВКЛАДКА ПРОШИВКИ СКЕТЧА ================= -->
            <?php
            $sketchFile = $hardwareDir . '/cw-keyer/keyer_breadboard.ino';
            $sketchCode = file_exists($sketchFile) ? file_get_contents($sketchFile) : '// Файл скетча не найден';
            $linesCount = count(explode("\n", $sketchCode));
            ?>
            <div class="doc-top-actions">
                <div>
                    <h2 style="margin: 0; font-size: 20px; color: var(--text);">Исходный код скетча: <code>keyer_breadboard.ino</code></h2>
                    <span class="sketch-line-counter">Версия 1.9.0 · ATmega328P / LGT8F328P (Arduino Uno / Nano) · <?= $linesCount ?> строк кода</span>
                </div>
                <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                    <button type="button" class="btn btn-secondary" onclick="mwCopyFullSketch()" style="font-size: 13px; display: inline-flex; align-items: center; gap: 6px; padding: 7px 14px;">
                        <span>📋</span> Скопировать весь скетч
                    </button>
                    <a href="keydocs.php?download=sketch" rel="nofollow" class="btn btn-primary" style="font-size: 13px; display: inline-flex; align-items: center; gap: 6px; padding: 7px 16px; text-decoration: none; font-weight: 700;">
                        <span>📥</span> Скачать .ino файл
                    </a>
                </div>
            </div>

            <div class="fw-release-card" id="fw-release">
                <div class="fw-release-head">
                    <div>
                        <div class="fw-release-eyebrow"><?= t('keyer.sketch_release_eyebrow') ?></div>
                        <h3 class="fw-release-title"><?= t('keyer.sketch_release_title') ?></h3>
                    </div>
                    <span class="fw-release-date"><?= t('keyer.sketch_release_date') ?></span>
                </div>
                <p class="fw-release-intro"><?= t('keyer.sketch_release_intro') ?></p>
                <div class="fw-release-grid">
                    <div class="fw-release-item">
                        <h4>01 · <?= t('keyer.sketch_release_modes_title') ?></h4>
                        <ul>
                            <li><?= t('keyer.sketch_release_modes_cw') ?></li>
                            <li><?= t('keyer.sketch_release_modes_mcw') ?></li>
                        </ul>
                    </div>
                    <div class="fw-release-item">
                        <h4>02 · <?= t('keyer.sketch_release_ptt_title') ?></h4>
                        <ul>
                            <li><?= t('keyer.sketch_release_ptt_lead') ?></li>
                            <li><?= t('keyer.sketch_release_ptt_tail') ?></li>
                            <li><?= t('keyer.sketch_release_ptt_floor') ?></li>
                        </ul>
                    </div>
                    <div class="fw-release-item fw-release-item-wide">
                        <h4>03 · <?= t('keyer.sketch_release_serial_title') ?></h4>
                        <table class="fw-cmd-table">
                            <thead>
                                <tr>
                                    <th><?= t('keyer.sketch_release_cmd_col') ?></th>
                                    <th><?= t('keyer.sketch_release_desc_col') ?></th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr>
                                    <td>MODE CW / MCW</td>
                                    <td><?= t('keyer.sketch_release_cmd_mode') ?></td>
                                </tr>
                                <tr>
                                    <td>PTT &lt;lead&gt; &lt;tail&gt;</td>
                                    <td><?= t('keyer.sketch_release_cmd_ptt') ?></td>
                                </tr>
                                <tr>
                                    <td>STATUS</td>
                                    <td><?= t('keyer.sketch_release_cmd_status') ?></td>
                                </tr>
                                <tr>
                                    <td>SAVE</td>
                                    <td><?= t('keyer.sketch_release_cmd_save') ?></td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                    <div class="fw-release-item">
                        <h4>04 · <?= t('keyer.sketch_release_eeprom_title') ?></h4>
                        <p><?= t('keyer.sketch_release_eeprom_desc') ?></p>
                    </div>
                    <div class="fw-release-item">
                        <h4>05 · <?= t('keyer.sketch_release_compat_title') ?></h4>
                        <p><?= t('keyer.sketch_release_compat_desc') ?></p>
                    </div>
                    <div class="fw-release-item">
                        <h4>06 · <?= t('keyer.sketch_release_fixes_title') ?></h4>
                        <ul>
                            <li><?= t('keyer.sketch_release_fix_cw_mcw') ?></li>
                            <li><?= t('keyer.sketch_release_fix_webserial') ?></li>
                        </ul>
                    </div>
                </div>
                <p class="fw-release-foot"><?= t('keyer.sketch_release_build') ?></p>
            </div>

            <?php
            $fwHistory = [
                '1.8.0' => ['date' => '2026-12-15', 'key' => '180'],
                '1.7.4' => ['date' => '2026-12-14', 'key' => '174'],
                '1.7.0' => ['date' => '2026-10-17', 'key' => '170'],
                '1.6.0' => ['date' => '2026-10-17', 'key' => '160'],
                '1.5.0' => ['date' => '2026-10-17', 'key' => '150'],
                '1.4.0' => ['date' => '2026-10-17', 'key' => '140'],
                '1.3.0' => ['date' => '2026-10-17', 'key' => '130'],
                '1.2.0' => ['date' => '2026-10-17', 'key' => '120'],
                '1.1.0' => ['date' => '2026-10-17', 'key' => '110'],
                '1.0.0' => ['date' => '2026-10-16', 'key' => '100'],
            ];
            ?>
            <div class="fw-history-card" id="fw-history">
                <div class="fw-release-head">
                    <div>
                        <div class="fw-release-eyebrow"><?= t('keyer.sketch_history_eyebrow') ?></div>
                        <h3 class="fw-release-title"><?= t('keyer.sketch_history_title') ?></h3>
                    </div>
                </div>
                <p class="fw-release-intro"><?= t('keyer.sketch_history_intro') ?></p>
                <div class="fw-history-list">
                    <?php foreach ($fwHistory as $histVer => $histItem): ?>
                        <details class="fw-history-item">
                            <summary>
                                <span class="fw-history-ver">v<?= htmlspecialchars($histVer) ?></span>
                                <span class="fw-history-date"><?= htmlspecialchars($histItem['date']) ?></span>
                                <span class="fw-history-title"><?= t('keyer.sketch_hist_' . $histItem['key'] . '_title') ?></span>
                                <span class="fw-history-chevron" aria-hidden="true">▸</span>
                            </summary>
                            <div class="fw-history-body"><?= t('keyer.sketch_hist_' . $histItem['key'] . '_body') ?></div>
                        </details>
                    <?php endforeach; ?>
                </div>
            </div>

            <div class="sketch-meta-box">
                <div>
                    <strong style="color: #4fd8c4; font-size: 14px;">⚡ Быстрая прошивка за 1 минуту:</strong>
                    <div style="font-size: 13px; color: var(--text); margin-top: 4px; line-height: 1.55;">
                        1. Откройте бесплатную программу <b>Arduino IDE</b>.<br>
                        2. Создайте новый скетч, вставьте скопированный код или откройте скачанный <code>keyer_breadboard.ino</code>.<br>
                        3. В меню <b>Инструменты → Плата</b> выберите <i>Arduino Nano</i> (или Uno, процессор <i>ATmega328P</i> либо <i>Old Bootloader</i>), укажите ваш COM-порт и нажмите <b>Загрузить (Upload)</b>.<br>
                        4. <b>Если у вас китайский клон Nano на чипе <code>LGT8F328P</code>:</b> добавьте в <i>Файл → Настройки → Дополнительные ссылки Менеджера плат</i> адрес <code>https://raw.githubusercontent.com/dbuezas/lgt8fx/master/package_lgt8fx_index.json</code>, установите пакет <b>LGT8fx Boards</b>, выберите плату <b>LGT8F328</b>, вариант <code>328P-LQFP32</code> и частоту <b>Clock Source: External 16MHz</b> (<code>Clock Divider: 1</code>). Скетч v1.9.0 автоматически подстроит шкалу и шаг АЦП под LGT8F328P!
                    </div>
                </div>
            </div>

            <div class="doc-code-card">
                <div class="doc-code-header">
                    <span class="doc-code-lang">Arduino C++ (.ino)</span>
                    <button type="button" class="btn-copy-code" onclick="mwCopyFullSketch()">
                        <span>📋</span> Скопировать код
                    </button>
                </div>
                <pre><code class="language-cpp" id="sketch-full-code"><?= htmlspecialchars($sketchCode) ?></code></pre>
            </div>

        <?php elseif ($docKey === 'pcb'): ?>
            <!-- ================= ВКЛАДКА ЗАВОДСКОЙ ПЛАТЫ KICAD ================= -->
            <div class="doc-top-actions">
                <div>
                    <h2 style="margin: 0; font-size: 20px; color: #4fd8c4;">Заводская печатная плата MorseWave Pro v2.0</h2>
                    <span class="sketch-line-counter">KiCad 8.0 · 100% THT (выводной монтаж) · Встроенный аналоговый фильтр и опторазвязка</span>
                </div>
                <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                    <a href="keydocs.php?download=schematic_pdf" rel="nofollow" class="btn btn-primary" style="font-size: 13px; display: inline-flex; align-items: center; gap: 6px; padding: 7px 16px; text-decoration: none; font-weight: 700;">
                        <span>📄</span> Скачать схему платы (PDF)
                    </a>
                </div>
            </div>

            <p class="doc-p">
                Для тех, кто хочет получить аккуратное фабричное устройство в красивом корпусе вместо проводов на макетке, разработана полноценная заводская двухсторонняя печатная плата <b>MorseWave Pro v2.0</b>. Первая партия плат уже изготовлена на заводе, собрана и успешно испытана в работе!
            </p>

            <div class="alert alert-info" style="background: rgba(79, 216, 196, 0.06); border: 1px solid rgba(79, 216, 196, 0.3); border-radius: 10px; padding: 14px 18px; margin: 16px 0;">
                <div style="font-weight: 700; color: #4fd8c4; margin-bottom: 4px;">✅ Проверено в железе · 100% классический выводной монтаж (THT)</div>
                <div style="font-size: 14px; color: var(--text-muted); line-height: 1.6;">
                    На плате нет ни одного мелкого SMD-компонента — используются стандартные резисторы 0.25 Вт (плюс один балластный 33 Ом 1 Вт), выводные конденсаторы, оптопары <code>PC817B</code> и разъёмы с шагом 2.54 мм. Плату легко спаять за один вечер обычным паяльником по нашей <a href="keydocs.php" class="doc-link">пошаговой инструкции сборки</a>.
                </div>
            </div>

            <h3 class="doc-h3">3D-визуализация готовой платы MorseWave Pro:</h3>
            <div class="pcb-gallery-grid">
                <div class="pcb-gallery-card">
                    <a href="keydocs.php?img=isometric" target="_blank" rel="noopener nofollow" title="Открыть в полном размере">
                        <img src="keydocs.php?img=isometric" alt="MorseWave Pro 3D Isometric View" loading="lazy">
                    </a>
                    <div class="pcb-gallery-info">
                        <div class="pcb-gallery-title">Изометрический вид</div>
                        <div class="pcb-gallery-desc">Расположение OLED 0.96", Arduino Nano, 3 ручек настройки и индикаторных LED</div>
                    </div>
                </div>

                <div class="pcb-gallery-card">
                    <a href="keydocs.php?img=top" target="_blank" rel="noopener nofollow" title="Открыть в полном размере">
                        <img src="keydocs.php?img=top" alt="MorseWave Pro 3D Top View" loading="lazy">
                    </a>
                    <div class="pcb-gallery-info">
                        <div class="pcb-gallery-title">Вид сверху (Монтажная сторона)</div>
                        <div class="pcb-gallery-desc">Чёткая шелкография со всеми позиционными обозначениями и номиналами деталей</div>
                    </div>
                </div>

                <div class="pcb-gallery-card">
                    <a href="keydocs.php?img=rear" target="_blank" rel="noopener nofollow" title="Открыть в полном размере">
                        <img src="keydocs.php?img=rear" alt="MorseWave Pro 3D Rear View" loading="lazy">
                    </a>
                    <div class="pcb-gallery-info">
                        <div class="pcb-gallery-title">Задняя панель интерфейсов</div>
                        <div class="pcb-gallery-desc">Гнезда 3.5 мм для весла и кабеля трансивера, выход звука и разъём USB</div>
                    </div>
                </div>
            </div>

            <h3 class="doc-h3">Технические характеристики платы MorseWave Pro v2.0:</h3>
            <div class="doc-table-wrap">
                <table class="doc-table">
                    <thead>
                        <tr>
                            <th>Параметр</th>
                            <th>Значение</th>
                            <th>Примечание</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td><b>Габариты платы</b></td>
                            <td>100 × 75 мм (крепёж 4× М3)</td>
                            <td>Удобный просторный монтаж и размещение в стандартных приборных корпусах</td>
                        </tr>
                        <tr>
                            <td><b>Тип монтажа</b></td>
                            <td>100% Through-Hole (THT)</td>
                            <td>Сборка без фена и паяльной пасты, обычный паяльник и припой ПОС-61</td>
                        </tr>
                        <tr>
                            <td><b>Микроконтроллер</b></td>
                            <td>Arduino Nano v3.0 (ATmega328P)</td>
                            <td>Устанавливается в гнездовые панельки <code>PBS-40</code> (2×15 пинов, разъёмом USB вниз)</td>
                        </tr>
                        <tr>
                            <td><b>Гальваническая развязка</b></td>
                            <td>2× Оптопары PC817B (<code>KEY OUT</code> и <code>PTT OUT</code>)</td>
                            <td>Изоляция до 5 кВ для безопасного подключения к КВ-трансиверам и УКВ ЧМ-радиостанциям (MCW)</td>
                        </tr>
                        <tr>
                            <td><b>Аналоговый звуковой тракт</b></td>
                            <td>2-звенный ФНЧ Баттерворта + <code>BC547</code></td>
                            <td>Фильтр (1 кОм + 100 нФ → 1 кОм + 47 нФ), демпфер <code>C5 = 100 нФ</code>, выход на динамик 8 Ом (через 33 Ом 1 Вт) и наушники <code>PHONES</code> (150 Ом)</td>
                        </tr>
                        <tr>
                            <td><b>Органы управления и дисплей</b></td>
                            <td>3× <code>B10K</code> (SPEED, TONE, VOLUME) + OLED 0.96"</td>
                            <td>Вертикальные 3-пиновые колодки сверху платы (верх = <code>+5V/IN</code>, центр = <code>A0/A2/WIP</code>, низ = <code>GND</code>) и 4-пиновый разъём Fast I2C 400 кГц (<code>GND · +5V · SCL · SDA</code>)</td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <h3 class="doc-h3">Шпаргалка по сборке первого тиража плат MorseWave Pro v2.0:</h3>
            <ul class="doc-list">
                <li><b>Конденсатор <code>C5</code> (справа от транзистора <code>Q1</code> у разъёма <code>PS/2</code>):</b> несмотря на круглый контур на шелкографии, туда паяется <b>неполярная керамика <code>100 нФ</code> (маркировка <code>104</code>)</b>! Не ставьте туда электролит 10 мкФ — единственный электролит на плате это <b><code>C6</code> (100 мкФ 16 В)</b> слева под OLED (<code>+</code> влево, белая полоса <code>-</code> вправо).</li>
                <li><b>Полярность полупроводников:</b> диод <code>D2 (1N4148)</code> — чёрным кольцом <b>вверх к букве <code>K</code></b>; оптопары <code>U2, U3 (PC817B)</code> — точкой ключа <b>вверх-влево</b> (в квадратную площадку); транзистор <code>Q1 (BC547)</code> — <b>плоской гранью вниз</b>; светодиоды <code>D1, D3</code> — <b>короткой ножкой (катодом <code>-</code>) влево</b> в квадратную площадку.</li>
                <li><b>Пробный пуск без потенциометров:</b> плата сразу работает без <code>OLED</code>, <code>SPEED</code> и <code>TONE</code>, но на разъёме <b><code>VOLUME</code></b> обязательно замкните джампером <b>верхний (<code>IN</code>) и средний (<code>WIP</code>)</b> штырьки (и проверьте заводскую пайку ножки <code>+5V</code> на самой Arduino Nano!).</li>
            </ul>

            <div style="margin-top: 24px; display: flex; gap: 12px; flex-wrap: wrap; align-items: center;">
                <a href="keydocs.php" class="btn btn-primary" style="display: inline-flex; align-items: center; gap: 6px; font-weight: 700;">
                    <span>📘</span> Открыть пошаговую инструкцию пайки и список деталей
                </a>
                <a href="keydocs.php?download=schematic_pdf" rel="nofollow" class="btn btn-ghost" style="display: inline-flex; align-items: center; gap: 6px; font-weight: 700; border: 1px solid rgba(79, 216, 196, 0.35);">
                    <span>📄</span> Скачать схему платы (PDF)
                </a>
                <span style="font-size: 13px; color: #4fd8c4; display: inline-flex; align-items: center; gap: 6px; background: rgba(79, 216, 196, 0.08); padding: 8px 14px; border-radius: 6px; border: 1px solid rgba(79, 216, 196, 0.25);">
                    <span>✅</span> Первая заводская партия плат выпущена, собрана и протестирована
                </span>
            </div>

        <?php else: ?>
            <!-- ================= ВКЛАДКА MARKDOWN ДОКУМЕНТОВ ================= -->
            <?php
            $docFiles = [
                'guide' => $hardwareDir . '/cw-keyer/cw-keyer-guide-full.md',
                'wiring' => $hardwareDir . '/cw-keyer/breadboard-wiring.md',
                'schematic' => $hardwareDir . '/cw-keyer/cw-keyer-schematic.md',
            ];
            $targetPath = $docFiles[$docKey] ?? $docFiles['guide'];
            $mdRaw = file_exists($targetPath) ? file_get_contents($targetPath) : '# Документ не найден';
            $renderedHtml = mw_render_markdown($mdRaw);
            ?>

            <div class="doc-top-actions">
                <div>
                    <span style="font-size: 12px; font-weight: 700; color: #4fd8c4; text-transform: uppercase; letter-spacing: 0.05em;">Документация оборудования</span>
                    <div style="font-size: 13px; color: var(--text-muted);">Исходный файл: <code><?= basename($targetPath) ?></code></div>
                </div>
                <div>
                    <a href="keydocs.php?download=<?= $docKey ?>" rel="nofollow" class="btn btn-primary" style="font-size: 13px; display: inline-flex; align-items: center; gap: 6px; padding: 7px 16px; text-decoration: none; font-weight: 700;">
                        <span>📥</span> Скачать этот документ (.md)
                    </a>
                </div>
            </div>

            <div class="doc-markdown-body">
                <?= $renderedHtml ?>
            </div>

        <?php endif; ?>

    </div>
</div>

<script>
// Быстрое копирование фрагментов кода
function mwCopySnippet(btn) {
    const code = btn.getAttribute('data-code') || '';
    if (!code) return;
    navigator.clipboard.writeText(code).then(() => {
        const orig = btn.innerHTML;
        btn.innerHTML = '<span>✓</span> Скопировано!';
        btn.style.borderColor = '#4fd8c4';
        btn.style.color = '#4fd8c4';
        setTimeout(() => {
            btn.innerHTML = orig;
            btn.style.borderColor = '';
            btn.style.color = '';
        }, 2000);
    }).catch(() => {
        alert('Не удалось скопировать в буфер. Выделите текст вручную.');
    });
}

// Быстрое копирование всего скетча целиком
function mwCopyFullSketch() {
    const codeEl = document.getElementById('sketch-full-code');
    if (!codeEl) return;
    const text = codeEl.innerText || codeEl.textContent;
    navigator.clipboard.writeText(text).then(() => {
        alert('✓ Полный код скетча keyer_breadboard.ino скопирован в буфер обмена!\n\nТеперь откройте Arduino IDE и нажмите Ctrl+V.');
    }).catch(() => {
        alert('Пожалуйста, выделите текст скетча и нажмите Ctrl+C');
    });
}
</script>

<?php include __DIR__ . '/includes/footer.php'; ?>
