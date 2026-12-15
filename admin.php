<?php
require __DIR__ . '/includes/auth.php';
require_once __DIR__ . '/includes/i18n.php';
$pageTitle = t('admin.title');
$pageNoIndex = true;
$activePage = 'admin';
$pageScript = 'admin.js';
$loggedInUser = current_user($pdo);
include __DIR__ . '/includes/header.php';

if (!is_admin_user($loggedInUser)) {
    echo '<div class="card"><p>' . htmlspecialchars(t('admin.forbidden')) . '</p></div>';
    include __DIR__ . '/includes/footer.php';
    exit;
}
?>

<div class="card-eyebrow"><?= t('admin.eyebrow') ?></div>
<h1><?= t('admin.h1') ?></h1>

<!-- Segmented Navigation for Admin Sections -->
<div class="segmented-nav mb-3" id="admin-tabs" style="max-width: 980px; margin-bottom: 20px;">
    <button type="button" class="segmented-tab active" data-tab="users"><?= t('admin.tab_users') ?></button>
    <button type="button" class="segmented-tab" data-tab="analytics"><?= t('admin.tab_analytics') ?></button>
    <button type="button" class="segmented-tab" data-tab="donations"><?= t('admin.tab_donations') ?></button>
    <button type="button" class="segmented-tab" data-tab="orders"><?= t('admin.tab_orders') ?></button>
    <button type="button" class="segmented-tab" data-tab="chat"><?= t('admin.tab_chat') ?></button>
</div>

<!-- TAB 1: USERS -->
<div id="tab-content-users">
    <p class="muted"><?= t('admin.total_accounts') ?> <b class="mono" id="admin-user-count">…</b></p>

    <div style="margin-bottom: 20px;">
        <label for="admin-sort-select" style="margin-right: 10px;">Сортировка:</label>
        <select id="admin-sort-select" style="padding: 5px; border-radius: 4px; border: 1px solid var(--border); background: var(--bg); color: var(--text);">
            <option value="date_desc">По дате регистрации</option>
            <option value="active_desc">По последней активности</option>
            <option value="xp_desc">По макс опыту</option>
        </select>
    </div>

    <div id="admin-users-list"><p class="muted"><?= t('admin.loading') ?></p></div>
</div>

<!-- TAB 2: ANALYTICS -->
<div id="tab-content-analytics" style="display:none;">
    <div class="admin-analytics-head">
        <div>
            <h2 class="mt-0" style="margin-bottom:4px;"><?= t('admin.analytics.title') ?></h2>
            <p class="muted" style="margin:0; font-size:13px;"><?= t('admin.analytics.subtitle') ?></p>
        </div>
        <div class="admin-analytics-controls">
            <div class="analytics-pill-group" id="analytics-period-group" role="group">
                <button type="button" class="analytics-pill" data-days="7"><?= t('admin.analytics.period_7') ?></button>
                <button type="button" class="analytics-pill" data-days="14"><?= t('admin.analytics.period_14') ?></button>
                <button type="button" class="analytics-pill active" data-days="30"><?= t('admin.analytics.period_30') ?></button>
            </div>
            <button type="button" class="btn btn-sm" id="analytics-refresh-btn">↻ <?= t('admin.analytics.refresh') ?></button>
        </div>
    </div>

    <!-- KPI Strip -->
    <div class="analytics-kpi-grid" id="analytics-kpi-grid">
        <div class="analytics-kpi-card">
            <div class="analytics-kpi-label"><?= t('admin.analytics.kpi_users') ?></div>
            <div class="analytics-kpi-value mono" id="kpi-active-users">—</div>
            <div class="analytics-kpi-sub muted" id="kpi-active-sub">&nbsp;</div>
        </div>
        <div class="analytics-kpi-card">
            <div class="analytics-kpi-label"><?= t('admin.analytics.kpi_sessions') ?></div>
            <div class="analytics-kpi-value mono" id="kpi-sessions">—</div>
            <div class="analytics-kpi-sub muted" id="kpi-sessions-sub">&nbsp;</div>
        </div>
        <div class="analytics-kpi-card">
            <div class="analytics-kpi-label"><?= t('admin.analytics.kpi_xp') ?></div>
            <div class="analytics-kpi-value mono" id="kpi-total-xp">—</div>
            <div class="analytics-kpi-sub muted" id="kpi-xp-sub">&nbsp;</div>
        </div>
        <div class="analytics-kpi-card">
            <div class="analytics-kpi-label"><?= t('admin.analytics.kpi_speed') ?></div>
            <div class="analytics-kpi-value mono" id="kpi-avg-wpm">—</div>
            <div class="analytics-kpi-sub muted" id="kpi-speed-sub">&nbsp;</div>
        </div>
    </div>

    <!-- Charts Row -->
    <div class="analytics-charts-grid">
        <div class="card analytics-panel">
            <div class="analytics-panel-head">
                <h3 class="mt-0" style="margin:0; font-size:15px;"><?= t('admin.analytics.chart_daily') ?></h3>
                <div class="analytics-pill-group analytics-pill-group-sm" id="analytics-metric-group" role="group">
                    <button type="button" class="analytics-pill active" data-metric="sessions"><?= t('admin.analytics.metric_sessions') ?></button>
                    <button type="button" class="analytics-pill" data-metric="total_xp"><?= t('admin.analytics.metric_xp') ?></button>
                    <button type="button" class="analytics-pill" data-metric="active_users"><?= t('admin.analytics.metric_users') ?></button>
                </div>
            </div>
            <div class="analytics-daily-chart-wrap" id="analytics-daily-chart">
                <p class="muted"><?= t('admin.loading') ?></p>
            </div>
        </div>

        <div class="card analytics-panel">
            <div class="analytics-panel-head">
                <h3 class="mt-0" style="margin:0; font-size:15px;"><?= t('admin.analytics.chart_modes') ?></h3>
                <span class="muted mono" style="font-size:11px;" id="analytics-modes-count"></span>
            </div>
            <div id="analytics-modes-list">
                <p class="muted"><?= t('admin.loading') ?></p>
            </div>
        </div>
    </div>

    <!-- Users Breakdown Table -->
    <div class="card analytics-panel" style="margin-top:16px;">
        <div class="analytics-panel-head analytics-table-head">
            <h3 class="mt-0" style="margin:0; font-size:15px;"><?= t('admin.analytics.table_title') ?></h3>
            <div class="analytics-table-filters">
                <select id="analytics-mode-filter" class="analytics-select">
                    <option value="all"><?= t('admin.analytics.filter_all_modes') ?></option>
                </select>
                <select id="analytics-user-sort" class="analytics-select">
                    <option value="period_xp"><?= t('admin.analytics.sort_xp') ?></option>
                    <option value="sessions"><?= t('admin.analytics.sort_sessions') ?></option>
                    <option value="avg_wpm"><?= t('admin.analytics.sort_wpm') ?></option>
                    <option value="max_xp"><?= t('admin.analytics.sort_max_xp') ?></option>
                </select>
            </div>
        </div>
        <div class="analytics-table-scroll">
            <table class="analytics-table">
                <thead>
                    <tr>
                        <th><?= t('admin.analytics.col_user') ?></th>
                        <th><?= t('admin.analytics.col_modes') ?></th>
                        <th class="num"><?= t('admin.analytics.col_sessions') ?></th>
                        <th class="num"><?= t('admin.analytics.col_xp') ?></th>
                        <th class="num"><?= t('admin.analytics.col_wpm') ?></th>
                        <th class="num"><?= t('admin.analytics.col_acc') ?></th>
                        <th class="num"><?= t('admin.analytics.col_time') ?></th>
                        <th class="num"><?= t('admin.analytics.col_action') ?></th>
                    </tr>
                </thead>
                <tbody id="analytics-users-tbody">
                    <tr><td colspan="8" class="muted"><?= t('admin.loading') ?></td></tr>
                </tbody>
            </table>
        </div>
    </div>
</div>

<!-- TAB 2: DONATIONS & WALL OF FAME -->
<div id="tab-content-donations" style="display:none;">
    <h3 class="mt-0"><?= t('admin.donations.title') ?></h3>
    <div id="admin-donations-list"><p class="muted"><?= t('admin.loading') ?></p></div>
</div>

<!-- TAB 4: HARDWARE ORDERS -->
<div id="tab-content-orders" style="display:none;">
    <h3 class="mt-0" style="margin-bottom:4px;"><?= t('admin.orders.title') ?></h3>
    <p class="muted" style="margin:0 0 14px; font-size:13px;"><?= t('admin.orders.subtitle') ?></p>
    <div id="admin-orders-list"><p class="muted"><?= t('admin.loading') ?></p></div>
</div>

<!-- TAB 5: SUPPORT CHAT -->
<div id="tab-content-chat" style="display:none;">
    <h3 class="mt-0"><?= t('admin.chat.threads_title') ?></h3>
    <div class="admin-chat-layout mt-3">
        <div class="admin-threads-list" id="admin-threads-list">
            <p class="muted p-2" style="padding:12px;"><?= t('admin.loading') ?></p>
        </div>
        <div class="chat-window" id="admin-chat-window" style="display:none;">
            <div style="padding:10px 14px; background:var(--surface-2); border-bottom:1px solid var(--border); font-weight:700; display:flex; justify-content:space-between; align-items:center;">
                <span id="admin-chat-target-user">—</span>
                <span id="admin-chat-user-status" style="font-size:12px;" class="muted"></span>
            </div>
            <div class="chat-messages" id="admin-chat-messages"></div>
            <div class="chat-pending-files" id="admin-chat-pending" style="display:none;"></div>
            <form id="admin-chat-form" class="chat-input-bar">
                <input type="file" id="admin-chat-file" accept="image/*" multiple style="display:none;" />
                <button type="button" id="admin-chat-attach" class="chat-attach-btn" title="Прикрепить фото (или Ctrl+V)">📷</button>
                <input type="text" id="admin-chat-input" placeholder="<?= htmlspecialchars(t('admin.chat.type_reply')) ?>" autocomplete="off" />
                <button type="submit" class="btn" style="background:var(--accent); color:#111; font-weight:700;"><?= t('admin.chat.send_reply') ?></button>
            </form>
        </div>
    </div>
</div>

<!-- Modal for XP Stats -->
<div id="xp-modal" class="modal" style="display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.8); z-index:9999; overflow-y:auto;">
    <div style="background:var(--surface); border:1px solid var(--border); margin: 4% auto; padding: 22px; width: 92%; max-width: 900px; border-radius: 12px; position:relative;">
        <button id="xp-modal-close" style="position:absolute; right:15px; top:15px; background:transparent; border:none; color:var(--text); font-size:24px; cursor:pointer; line-height:1;">&times;</button>
        <h2 style="margin-top:0; margin-bottom:12px;">Статистика XP (<span id="xp-modal-username"></span>)</h2>
        <div id="xp-modal-distribution" class="xp-modal-dist"></div>
        
        <div style="margin-top:16px;">
            <div style="max-height:520px; overflow-y:auto; border:1px solid var(--border); border-radius:8px;">
                <table style="width:100%; text-align:left; border-collapse: collapse;">
                    <thead style="background: var(--surface-2); position: sticky; top: 0; z-index: 1;">
                        <tr style="border-bottom:1px solid var(--border);">
                            <th style="padding:10px; font-size:12px;">Время</th>
                            <th style="padding:10px; font-size:12px;">Режим и детали</th>
                            <th style="padding:10px; font-size:12px;">XP</th>
                            <th style="padding:10px; font-size:12px;">WPM</th>
                            <th style="padding:10px; font-size:12px;">Длительность</th>
                            <th style="padding:10px; font-size:12px;">Ошибки</th>
                            <th style="padding:10px; font-size:12px;">Точность</th>
                        </tr>
                    </thead>
                    <tbody id="xp-modal-log">
                        <!-- log populated by JS -->
                    </tbody>
                </table>
            </div>
        </div>
    </div>
</div>

<?php include __DIR__ . '/includes/footer.php'; ?>
