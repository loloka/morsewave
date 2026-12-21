(function () {
    const listEl = document.getElementById('admin-users-list');
    const countEl = document.getElementById('admin-user-count');
    if (!listEl) return; // не админ — страница уже показала отказ на сервере

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    async function loadUsers() {
        listEl.innerHTML = '<p class="muted">' + t('admin.loading') + '</p>';
        try {
            const res = await fetch('api/admin_users.php?sort=' + document.getElementById('admin-sort-select').value);
            const data = await res.json();
            if (!res.ok) {
                listEl.innerHTML = `<p class="feedback show bad" style="display:block;">${escapeHtml(data.error || t('js.admin.load_error_default'))}</p>`;
                return;
            }
            renderUsers(data.users || []);
        } catch {
            listEl.innerHTML = '<p class="feedback show bad" style="display:block;">' + t('js.admin.network_error') + '</p>';
        }
    }

    function renderUsers(users) {
        countEl.textContent = users.length;
        if (!users.length) {
            listEl.innerHTML = '<p class="muted">' + t('js.admin.no_users_yet') + '</p>';
            return;
        }
        listEl.innerHTML = users.map(u => `
            <div class="card mt-2" data-user-id="${u.id}" data-user-name="${escapeHtml(u.name)}">
                <div class="flex-between flex-wrap gap-2">
                    <div>
                        <div style="font-weight:700; font-size:15px;">
                            ${u.is_online ? `<span class="admin-online-dot" title="Онлайн (${Math.max(1, Math.round((u.online_ago_sec || 0) / 60))} мин назад)"></span>` : ''}${escapeHtml(u.name)}
                            ${u.email_verified_at ? `<span title="${t('js.admin.email_verified_title')}">✅</span>` : `<span title="${t('js.admin.email_not_verified_title')}" style="opacity:.5;">✉️</span>`}
                            ${Number(u.is_admin) ? `<span title="${t('js.admin.admin_title')}" style="color:var(--accent);">🛠 ${t('js.admin.admin_label')}</span>` : ''}
                            ${Number(u.is_sponsor) ? `<span title="Спонсор проекта" style="color:var(--accent);">${({crown:'👑',heart:'💖',lightning:'⚡',radio:'📻',star:'⭐',sparkles:'✨',none:''}[u.sponsor_badge] || u.sponsor_badge || '👑')} Спонсор</span>` : ''}
                            ${Number(u.recent_anomalies) ? `<span title="Подозрительная активность" style="color:var(--danger);">🚩</span>` : ''}
                        </div>
                        <div class="muted" style="font-size:12px;">${escapeHtml(u.email)} · ${t('js.admin.registered_on')} ${escapeHtml((u.created_at || '').slice(0, 10))}</div>
                        <div class="mono muted" style="font-size:12px; margin-top:4px;">
                            XP: ${u.xp ?? '—'} · ${t('js.admin.streak_label')}: ${u.streak_count ?? '—'}
                        </div>
                    </div>
                    <div class="btn-row">
                        <button class="btn btn-sm xp-stats-btn" style="border-color:#3498db; color:#3498db;">📊 Статистика XP</button>
                        ${Number(u.is_sponsor)
                            ? `<button class="btn btn-sm sponsor-toggle-btn" data-make="0">${t('js.admin.remove_sponsor_btn')}</button>`
                            : `<button class="btn btn-sm sponsor-toggle-btn" data-make="1" style="border-color:#f1c40f; color:#f1c40f;">${t('js.admin.make_sponsor_btn')}</button>`}
                        ${Number(u.is_admin)
                            ? `<button class="btn btn-sm admin-toggle-btn" data-make="0">${t('js.admin.remove_admin_btn')}</button>`
                            : `<button class="btn btn-sm admin-toggle-btn" data-make="1" style="border-color:var(--accent); color:var(--accent);">${t('js.admin.make_admin_btn')}</button>`}
                        <button class="btn btn-sm rename-btn">${t('js.admin.rename_btn')}</button>
                        <button class="btn btn-sm delete-btn" style="border-color:var(--danger); color:var(--danger);">${t('js.admin.delete_btn')}</button>
                    </div>
                </div>
            </div>
        `).join('');

        listEl.querySelectorAll('.rename-btn').forEach(btn => {
            btn.addEventListener('click', () => renameUser(btn.closest('[data-user-id]')));
        });
        listEl.querySelectorAll('.delete-btn').forEach(btn => {
            btn.addEventListener('click', () => deleteUser(btn.closest('[data-user-id]')));
        });
        listEl.querySelectorAll('.sponsor-toggle-btn').forEach(btn => {
            btn.addEventListener('click', () => setSponsor(btn.closest('[data-user-id]'), btn.dataset.make === '1'));
        });
        listEl.querySelectorAll('.admin-toggle-btn').forEach(btn => {
            btn.addEventListener('click', () => setAdmin(btn.closest('[data-user-id]'), btn.dataset.make === '1'));
        });
        listEl.querySelectorAll('.xp-stats-btn').forEach(btn => {
            btn.addEventListener('click', () => showXpStats(btn.closest('[data-user-id]')));
        });
    }

    async function setSponsor(card, makeSponsor) {
        const id = card.dataset.userId;
        try {
            const res = await fetch('api/admin_set_sponsor.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, is_sponsor: makeSponsor }),
            });
            const data = await res.json();
            if (res.ok) {
                loadUsers();
            } else {
                alert(data.error || 'Не удалось изменить статус спонсора');
            }
        } catch {
            alert(t('js.admin.network_error'));
        }
    }

    async function setAdmin(card, makeAdmin) {
        const id = card.dataset.userId;
        const sure = confirm(makeAdmin
            ? t('js.admin.confirm_make_admin')
            : t('js.admin.confirm_remove_admin'));
        if (!sure) return;

        try {
            const res = await fetch('api/admin_set_admin.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, is_admin: makeAdmin }),
            });
            const data = await res.json();
            if (res.ok) {
                loadUsers();
            } else {
                alert(data.error || t('js.admin.change_rights_failed'));
            }
        } catch {
            alert(t('js.admin.network_error'));
        }
    }

    async function renameUser(card) {
        const id = card.dataset.userId;
        const currentName = card.querySelector('div[style*="font-weight:700"]').textContent.trim().replace(/[✅✉️]/g, '').trim();
        const newName = prompt(t('js.admin.rename_prompt'), currentName);
        if (!newName || newName.trim() === currentName) return;

        try {
            const res = await fetch('api/admin_rename_user.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, name: newName.trim() }),
            });
            const data = await res.json();
            if (res.ok) {
                loadUsers();
            } else {
                alert(data.error || t('js.admin.rename_failed'));
            }
        } catch {
            alert(t('js.admin.network_error'));
        }
    }

    async function deleteUser(card) {
        const id = card.dataset.userId;
        const sure = confirm(t('js.admin.confirm_delete_user'));
        if (!sure) return;

        try {
            const res = await fetch('api/admin_delete_user.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id }),
            });
            const data = await res.json();
            if (res.ok) {
                loadUsers();
            } else {
                alert(data.error || t('js.admin.delete_failed'));
            }
        } catch {
            alert(t('js.admin.network_error'));
        }
    }

    // Человекочитаемые названия и цвета режимов для аналитики и модалки XP
    const MODE_META = {
        callsigns:        { label: 'Позывные',         color: '#e8a33d' },
        contest:          { label: 'Контест',          color: '#f97316' },
        invaders2:        { label: 'Вторжение-2',      color: '#4fd8c4' },
        invasion:         { label: 'Вторжение-1',      color: '#2dd4bf' },
        groups:           { label: 'Группы',           color: '#60a5fa' },
        groups_exam:      { label: 'Экзамен групп',    color: '#3b82f6' },
        groups_abbrev:    { label: 'Сокращения',       color: '#818cf8' },
        koch:             { label: 'Метод Коха',       color: '#a78bfa' },
        koch_paper:       { label: 'Кох (бумага)',     color: '#c084fc' },
        learn_send:       { label: 'Буквы (ключ)',     color: '#34d399' },
        learn_listen:     { label: 'Буквы (слух)',     color: '#10b981' },
        learn_rhythm:     { label: 'Ритм ключа',       color: '#22c55e' },
        dosaaf_words:     { label: 'ДОСААФ (слова)',   color: '#f472b6' },
        dosaaf_exam_pass: { label: 'ДОСААФ (зачёт)',   color: '#ec4899' },
        dosaaf_exam_words:{ label: 'ДОСААФ (экзамен)', color: '#db2777' },
        daily_dit:        { label: 'Слово дня',        color: '#facc15' },
        daily_phrase:     { label: 'Фраза дня',        color: '#eab308' },
        keyer_echo:       { label: 'Эхо-тренажёр (ключ)', color: '#14b8a6' },
        keyer_timing:     { label: 'Тайминг (ключ)',   color: '#0ea5e9' },
        qso:              { label: 'Эфир (QSO)',       color: '#f43f5e' },
    };

    function getModeMeta(source) {
        if (MODE_META[source]) return MODE_META[source];
        return { label: source || 'unknown', color: '#94a3b8' };
    }

    function formatNum(n) {
        return Number(n || 0).toLocaleString('ru-RU');
    }

    function formatDur(sec) {
        const total = Math.round(Number(sec || 0));
        if (total <= 0) return '—';
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        if (h > 0) return `${h}ч ${m}м`;
        if (m > 0) return `${m}м ${s}с`;
        return `${s}с`;
    }

    function showXpStats(card) {
        const id = card.dataset.userId;
        const name = card.dataset.userName || card.querySelector('div[style*="font-weight:700"]').textContent.trim().replace(/[✅✉️]/g, '').trim();
        showXpStatsById(id, name);
    }

    async function showXpStatsById(id, name) {
        document.getElementById('xp-modal-username').textContent = name;
        document.getElementById('xp-modal').style.display = 'block';
        const distEl = document.getElementById('xp-modal-distribution');
        if (distEl) distEl.innerHTML = '';
        document.getElementById('xp-modal-log').innerHTML = '<tr><td colspan="7" class="muted">Загрузка...</td></tr>';
        
        try {
            const res = await fetch(`api/admin_user_xp.php?id=${encodeURIComponent(id)}`);
            const data = await res.json();
            
            if (!res.ok) {
                document.getElementById('xp-modal-log').innerHTML = `<tr><td colspan="7">${escapeHtml(data.error || 'Ошибка загрузки')}</td></tr>`;
                return;
            }

            // Показываем распределение XP по режимам в шапке модалки
            if (distEl && Array.isArray(data.distribution) && data.distribution.length > 0) {
                const grandTotal = data.distribution.reduce((sum, item) => sum + Number(item.total || 0), 0) || 1;
                distEl.innerHTML = data.distribution.map(item => {
                    const meta = getModeMeta(item.source);
                    const pct = Math.round((Number(item.total || 0) / grandTotal) * 100);
                    return `<span class="analytics-mode-chip">
                        <span class="analytics-mode-dot" style="background:${meta.color};"></span>
                        <span>${escapeHtml(meta.label)}</span>
                        <b class="mono">${formatNum(item.total)} XP</b>
                        <span class="muted">(${pct}%)</span>
                    </span>`;
                }).join('');
            }
            
            // Заполняем ленту
            const logEl = document.getElementById('xp-modal-log');
            if (!data.log || data.log.length === 0) {
                logEl.innerHTML = '<tr><td colspan="7" class="muted" style="padding:14px;">Нет данных</td></tr>';
            } else {
                logEl.innerHTML = data.log.map(row => {
                    const isAnomaly = parseInt(row.amount, 10) >= 1500;
                    const meta = getModeMeta(row.source);
                    
                    let wpmStr = '—';
                    let durStr = '—';
                    let errStr = '—';
                    let accStr = '—';
                    let extraChips = [];
                    let historyHtml = '';
                    
                    if (row.details) {
                        try {
                            const d = typeof row.details === 'string' ? JSON.parse(row.details) : row.details;
                            if (d.wpm) wpmStr = `${d.wpm}${d.fw ? ' (fw:' + d.fw + ')' : ''}`;
                            if (d.dur !== undefined && d.dur !== null) {
                                durStr = formatDur(d.dur);
                            }
                            if (d.err !== undefined && d.err !== null) errStr = d.err;
                            if (d.acc !== undefined && d.acc !== null) accStr = `${d.acc}%`;

                            // Дополнительные поля (Вторжение-2, Контест, Кох-бумага, Слово дня)
                            if (d.input) {
                                const inputLabels = {
                                    serial: '🔌 USB WebSerial',
                                    space: '⌨️ Пробел',
                                    touch: '👆 Экран',
                                    mixed: '🔀 Микс',
                                };
                                if (inputLabels[d.input]) {
                                    extraChips.push(`<span class="xp-detail-chip ${d.input === 'serial' ? 'is-crit' : ''}">${inputLabels[d.input]}</span>`);
                                }
                            }
                            if (d.wave !== undefined) extraChips.push(`<span class="xp-detail-chip">Волна ${escapeHtml(String(d.wave))}</span>`);
                            if (d.kills !== undefined) extraChips.push(`<span class="xp-detail-chip">Целей: ${escapeHtml(String(d.kills))}</span>`);
                            if (d.crits !== undefined) {
                                const critPct = (d.kills && d.kills > 0) ? Math.round((d.crits / d.kills) * 100) : null;
                                extraChips.push(`<span class="xp-detail-chip is-crit">Крит: ${escapeHtml(String(d.crits))}${critPct !== null ? ' (' + critPct + '%)' : ''}</span>`);
                            }
                            if (d.bestCombo !== undefined) extraChips.push(`<span class="xp-detail-chip">Комбо ×${escapeHtml(String(d.bestCombo))}</span>`);
                            if (d.score !== undefined) extraChips.push(`<span class="xp-detail-chip">Score ${formatNum(d.score)}</span>`);
                            if (d.qsos !== undefined) extraChips.push(`<span class="xp-detail-chip is-crit">${escapeHtml(String(d.qsos))} QSO</span>`);
                            if (d.call) extraChips.push(`<span class="xp-detail-chip">${escapeHtml(String(d.call))}</span>`);
                            if (d.paper) extraChips.push(`<span class="xp-detail-chip">Бумага · ${escapeHtml(String(d.groups || 0))} гр.</span>`);
                            if (d.tries !== undefined) extraChips.push(`<span class="xp-detail-chip">Попыток: ${escapeHtml(String(d.tries))}</span>`);
                            
                            if (d.history && Array.isArray(d.history) && d.history.length > 0) {
                                historyHtml = `
                                <details style="margin-top: 5px; font-size: 12px; cursor: pointer;">
                                    <summary class="muted">Подробно (${d.history.length})</summary>
                                    <div style="max-height: 150px; overflow-y: auto; background: var(--bg); padding: 5px; border-radius: 4px; margin-top: 5px; border: 1px solid var(--border);">
                                        ${d.history.map((h) => {
                                            const isCorrect = h.e === h.t;
                                            return `<div style="display:flex; justify-content:space-between; margin-bottom: 2px;">
                                                <span class="mono">
                                                    ${escapeHtml(h.e)} → 
                                                    <span style="color: ${isCorrect ? 'var(--success)' : 'var(--danger)'}">${escapeHtml(h.t)}</span>
                                                </span>
                                                <span style="color:var(--text); font-weight:bold;">+${h.xp} XP</span>
                                            </div>`;
                                        }).join('')}
                                    </div>
                                </details>`;
                            }
                        } catch (_) {}
                    }

                    const chipsHtml = extraChips.length ? `<div class="xp-detail-chips">${extraChips.join('')}</div>` : '';
                    
                    return `<tr style="${isAnomaly ? 'background:rgba(248,113,113,0.08);' : ''}">
                        <td style="padding:10px; border-bottom:1px solid var(--border); font-size:12px; white-space:nowrap;" class="muted mono">${escapeHtml(row.created_at)}</td>
                        <td style="padding:10px; border-bottom:1px solid var(--border); font-size:13px; vertical-align: top;">
                            <div style="display:flex; align-items:center; gap:6px; font-weight:600;">
                                <span class="analytics-mode-dot" style="background:${meta.color};"></span>
                                <span>${escapeHtml(meta.label)}</span>
                                <span class="muted mono" style="font-size:11px; font-weight:400;">${escapeHtml(row.source)}</span>
                            </div>
                            ${chipsHtml}
                            ${historyHtml}
                        </td>
                        <td class="mono" style="padding:10px; border-bottom:1px solid var(--border); font-size:13px; font-weight:bold; vertical-align: top; white-space:nowrap; ${isAnomaly ? 'color:var(--danger);' : ''}">+${formatNum(row.amount)}</td>
                        <td class="mono" style="padding:10px; border-bottom:1px solid var(--border); font-size:13px; vertical-align: top;">${escapeHtml(String(wpmStr))}</td>
                        <td class="mono" style="padding:10px; border-bottom:1px solid var(--border); font-size:13px; vertical-align: top; white-space:nowrap;">${escapeHtml(String(durStr))}</td>
                        <td class="mono" style="padding:10px; border-bottom:1px solid var(--border); font-size:13px; vertical-align: top;">${escapeHtml(String(errStr))}</td>
                        <td class="mono" style="padding:10px; border-bottom:1px solid var(--border); font-size:13px; vertical-align: top;">${escapeHtml(String(accStr))}</td>
                    </tr>`;
                }).join('');
            }
        } catch (err) {
            document.getElementById('xp-modal-log').innerHTML = '<tr><td colspan="7">Ошибка сети</td></tr>';
        }
    }

    document.getElementById('xp-modal-close')?.addEventListener('click', () => {
        document.getElementById('xp-modal').style.display = 'none';
    });
    
    // Close modal on outside click
    document.getElementById('xp-modal')?.addEventListener('click', (e) => {
        if (e.target.id === 'xp-modal') e.target.style.display = 'none';
    });

    document.getElementById('admin-sort-select')?.addEventListener('change', loadUsers);
    loadUsers();

    // =========================================================
    // Вкладки: Пользователи / Аналитика / Донаты и Стена / Чат поддержки
    // =========================================================
    const adminTabs = document.querySelectorAll('#admin-tabs .segmented-tab');
    adminTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            adminTabs.forEach(item => item.classList.remove('active'));
            tab.classList.add('active');

            const target = tab.dataset.tab;
            document.getElementById('tab-content-users').style.display = target === 'users' ? 'block' : 'none';
            document.getElementById('tab-content-analytics').style.display = target === 'analytics' ? 'block' : 'none';
            document.getElementById('tab-content-donations').style.display = target === 'donations' ? 'block' : 'none';
            document.getElementById('tab-content-orders').style.display = target === 'orders' ? 'block' : 'none';
            document.getElementById('tab-content-chat').style.display = target === 'chat' ? 'block' : 'none';

            if (target === 'analytics') loadAnalytics();
            if (target === 'donations') loadDonations();
            if (target === 'orders') loadHardwareOrders();
            if (target === 'chat') loadChatThreads();
        });
    });

    // =========================================================
    // Аналитика тренировок (xp_log)
    // =========================================================
    let analyticsState = {
        days: 30,
        metric: 'sessions',
        modeFilter: 'all',
        userSort: 'period_xp',
        data: null,
    };

    async function loadAnalytics() {
        const dailyEl = document.getElementById('analytics-daily-chart');
        const modesEl = document.getElementById('analytics-modes-list');
        const tbodyEl = document.getElementById('analytics-users-tbody');
        if (!dailyEl || !modesEl || !tbodyEl) return;

        dailyEl.innerHTML = '<p class="muted">' + t('admin.loading') + '</p>';
        modesEl.innerHTML = '<p class="muted">' + t('admin.loading') + '</p>';
        tbodyEl.innerHTML = '<tr><td colspan="8" class="muted">' + t('admin.loading') + '</td></tr>';

        try {
            const res = await fetch(`api/admin_analytics.php?days=${analyticsState.days}`);
            const data = await res.json();
            if (!res.ok || !data.ok) {
                const msg = escapeHtml(data.error || t('js.admin.load_error_default'));
                dailyEl.innerHTML = `<p class="feedback show bad" style="display:block;">${msg}</p>`;
                modesEl.innerHTML = '';
                tbodyEl.innerHTML = `<tr><td colspan="8">${msg}</td></tr>`;
                return;
            }
            analyticsState.data = data;
            renderAnalyticsAll();
        } catch (_) {
            const msg = t('js.admin.network_error');
            dailyEl.innerHTML = `<p class="feedback show bad" style="display:block;">${msg}</p>`;
            modesEl.innerHTML = '';
            tbodyEl.innerHTML = `<tr><td colspan="8">${msg}</td></tr>`;
        }
    }

    function renderAnalyticsAll() {
        const data = analyticsState.data;
        if (!data) return;

        // 1. KPI Strip
        const s = data.summary || {};
        document.getElementById('kpi-active-users').textContent = formatNum(s.active_users);
        document.getElementById('kpi-active-sub').innerHTML = s.online_now > 0
            ? `<span class="admin-online-dot" style="margin-right:4px;"></span>онлайн сейчас: <b style="color:var(--text);">${formatNum(s.online_now)}</b>`
            : `за последние ${data.days} дн.`;

        document.getElementById('kpi-sessions').textContent = formatNum(s.total_sessions);
        document.getElementById('kpi-sessions-sub').textContent = s.total_dur > 0
            ? `время: ${formatDur(s.total_dur)}`
            : 'по таблице xp_log';

        document.getElementById('kpi-total-xp').textContent = formatNum(s.total_xp);
        document.getElementById('kpi-xp-sub').textContent = `средн. ${formatNum(s.avg_xp)} XP / сессия`;

        document.getElementById('kpi-avg-wpm').textContent = s.avg_wpm !== null ? `${s.avg_wpm}` : '—';
        const speedSubParts = [];
        if (s.avg_acc !== null) speedSubParts.push(`точн. ${s.avg_acc}%`);
        if (s.anomalies_count > 0) speedSubParts.push(`🚩 ≥1500 XP: ${s.anomalies_count}`);
        document.getElementById('kpi-speed-sub').textContent = speedSubParts.join(' · ') || 'нет данных WPM';

        // 2. Daily Bar Chart
        renderDailyChart(data.by_day || []);

        // 3. Mode Economy Breakdown
        renderModesBreakdown(data.by_mode || []);

        // 4. Populate mode filter dropdown
        const filterEl = document.getElementById('analytics-mode-filter');
        if (filterEl) {
            const prev = analyticsState.modeFilter;
            const opts = [`<option value="all">${escapeHtml(t('admin.analytics.filter_all_modes'))}</option>`];
            (data.by_mode || []).forEach(m => {
                const meta = getModeMeta(m.source);
                opts.push(`<option value="${escapeHtml(m.source)}">${escapeHtml(meta.label)} (${m.sessions})</option>`);
            });
            filterEl.innerHTML = opts.join('');
            filterEl.value = Array.from(filterEl.options).some(o => o.value === prev) ? prev : 'all';
            analyticsState.modeFilter = filterEl.value;
        }

        // 5. Users Breakdown Table
        renderAnalyticsUsersTable(data.users || []);
    }

    function renderDailyChart(byDay) {
        const wrap = document.getElementById('analytics-daily-chart');
        if (!wrap) return;
        if (!byDay.length) {
            wrap.innerHTML = `<p class="muted">${escapeHtml(t('admin.analytics.empty'))}</p>`;
            return;
        }

        const metric = analyticsState.metric;
        const maxVal = Math.max(1, ...byDay.map(d => Number(d[metric] || 0)));

        const barsHtml = byDay.map(d => {
            const val = Number(d[metric] || 0);
            const pct = val > 0 ? Math.max(4, Math.round((val / maxVal) * 100)) : 0;
            const dateShort = d.day.slice(5).split('-').reverse().join('.');
            return `<div class="analytics-bar-col">
                <div class="analytics-bar-tooltip">
                    <div style="font-weight:700; color:var(--text); margin-bottom:2px;">${escapeHtml(dateShort)}</div>
                    <div>Сессий: <b>${formatNum(d.sessions)}</b></div>
                    <div>Юзеров: <b>${formatNum(d.active_users)}</b></div>
                    <div>XP: <b style="color:var(--accent);">+${formatNum(d.total_xp)}</b></div>
                </div>
                <div class="analytics-bar-fill ${val === 0 ? 'is-zero' : ''}" style="height:${val === 0 ? 2 : pct}%;"></div>
            </div>`;
        }).join('');

        const firstDay = byDay[0].day.slice(5).split('-').reverse().join('.');
        const midDay = byDay[Math.floor(byDay.length / 2)].day.slice(5).split('-').reverse().join('.');
        const lastDay = byDay[byDay.length - 1].day.slice(5).split('-').reverse().join('.');

        wrap.innerHTML = `
            <div class="analytics-bars-canvas">${barsHtml}</div>
            <div class="analytics-axis-labels mono">
                <span>${escapeHtml(firstDay)}</span>
                <span>${escapeHtml(midDay)}</span>
                <span>${escapeHtml(lastDay)}</span>
            </div>
        `;
    }

    function renderModesBreakdown(byMode) {
        const list = document.getElementById('analytics-modes-list');
        const countBadge = document.getElementById('analytics-modes-count');
        if (!list) return;

        if (countBadge) countBadge.textContent = byMode.length ? `${byMode.length} реж.` : '';

        if (!byMode.length) {
            list.innerHTML = `<p class="muted">${escapeHtml(t('admin.analytics.empty'))}</p>`;
            return;
        }

        const totalXp = byMode.reduce((sum, m) => sum + Number(m.total_xp || 0), 0) || 1;
        list.innerHTML = byMode.map(m => {
            const meta = getModeMeta(m.source);
            const xp = Number(m.total_xp || 0);
            const pct = Math.round((xp / totalXp) * 100);
            const maxXp = Number(m.max_xp || 0);
            const isHot = maxXp >= 1500;
            return `<div class="analytics-mode-row">
                <div class="analytics-mode-top">
                    <span class="analytics-mode-name">
                        <span class="analytics-mode-dot" style="background:${meta.color};"></span>
                        <span>${escapeHtml(meta.label)}</span>
                    </span>
                    <span class="analytics-mode-metrics mono">
                        <b style="color:var(--text);">${formatNum(xp)} XP</b>
                        <span class="muted">${pct}%</span>
                    </span>
                </div>
                <div class="analytics-mode-track">
                    <div class="analytics-mode-bar" style="width:${Math.max(2, pct)}%; background:${meta.color};"></div>
                </div>
                <div class="analytics-mode-sub mono">
                    <span>${formatNum(m.sessions)} сес. · ${formatNum(m.unique_users)} юз.${m.avg_wpm ? ` · ${m.avg_wpm} WPM` : ''}</span>
                    <span style="${isHot ? 'color:#f87171; font-weight:600;' : ''}">сред. ${formatNum(m.avg_xp)} · макс. ${formatNum(maxXp)} XP${isHot ? ' 🚩' : ''}</span>
                </div>
            </div>`;
        }).join('');
    }

    function renderAnalyticsUsersTable(users) {
        const tbody = document.getElementById('analytics-users-tbody');
        if (!tbody) return;

        let filtered = users.slice();
        if (analyticsState.modeFilter !== 'all') {
            filtered = filtered.filter(u => (u.modes || []).some(m => m.source === analyticsState.modeFilter));
        }

        const sortBy = analyticsState.userSort;
        filtered.sort((a, b) => {
            const va = Number(a[sortBy] || 0);
            const vb = Number(b[sortBy] || 0);
            return vb - va;
        });

        if (!filtered.length) {
            tbody.innerHTML = `<tr><td colspan="8" class="muted" style="padding:14px;">${escapeHtml(t('admin.analytics.empty'))}</td></tr>`;
            return;
        }

        const badgeMap = { crown: '👑', heart: '💖', lightning: '⚡', radio: '📻', star: '⭐', sparkles: '✨', none: '' };

        tbody.innerHTML = filtered.map(u => {
            const modes = u.modes || [];
            const totalUserXp = u.period_xp || 1;
            const stackSegs = modes.slice(0, 5).map(m => {
                const meta = getModeMeta(m.source);
                const w = Math.max(2, Math.round((m.xp / totalUserXp) * 100));
                return `<div class="analytics-user-stack-seg" style="width:${w}%; background:${meta.color};" title="${escapeHtml(meta.label)}: ${formatNum(m.xp)} XP (${m.sessions} сес.)"></div>`;
            }).join('');

            const topChips = modes.slice(0, 3).map(m => {
                const meta = getModeMeta(m.source);
                const pct = Math.round((m.xp / totalUserXp) * 100);
                return `<span class="analytics-mode-chip">
                    <span class="analytics-mode-dot" style="background:${meta.color};"></span>
                    <span>${escapeHtml(meta.label)}</span>
                    <span class="muted mono">${pct}%</span>
                </span>`;
            }).join('');

            const sponsorIcon = u.is_sponsor ? (badgeMap[u.sponsor_badge] ?? u.sponsor_badge ?? '👑') : '';
            const wpmText = u.avg_wpm !== null
                ? `${u.avg_wpm}${u.max_wpm && Number(u.max_wpm) > Number(u.avg_wpm) ? `<div class="muted" style="font-size:11px;">макс ${u.max_wpm}</div>` : ''}`
                : '—';

            return `<tr>
                <td>
                    <div style="font-weight:700; white-space:nowrap;">
                        ${u.is_online ? `<span class="admin-online-dot" title="Онлайн (${Math.max(1, Math.round((u.online_ago_sec || 0) / 60))} мин назад)"></span>` : ''}${escapeHtml(u.name)}
                        ${u.email_verified_at ? '<span title="Email подтверждён">✅</span>' : ''}
                        ${sponsorIcon ? `<span title="Спонсор">${sponsorIcon}</span>` : ''}
                        ${u.anomalies > 0 ? `<span title="Сессий ≥1500 XP: ${u.anomalies}" style="color:var(--danger);">🚩</span>` : ''}
                    </div>
                    <div class="muted mono" style="font-size:11px;">всего ${formatNum(u.profile_xp)} XP · 🔥${u.streak_count}</div>
                </td>
                <td>
                    <div class="analytics-user-stack">${stackSegs}</div>
                    <div class="analytics-mode-chips">${topChips}</div>
                </td>
                <td class="num mono">${formatNum(u.sessions)}</td>
                <td class="num mono">
                    <div style="font-weight:700; color:var(--accent);">+${formatNum(u.period_xp)}</div>
                    <div class="muted" style="font-size:11px; ${u.max_xp >= 1500 ? 'color:#f87171;' : ''}">${formatNum(u.avg_xp)} / ${formatNum(u.max_xp)}</div>
                </td>
                <td class="num mono">${wpmText}</td>
                <td class="num mono">${u.avg_acc !== null ? `${u.avg_acc}%` : '—'}</td>
                <td class="num mono">${formatDur(u.total_dur)}</td>
                <td class="num">
                    <button type="button" class="btn btn-sm analytics-open-log-btn" data-uid="${u.id}" data-uname="${escapeHtml(u.name)}" style="border-color:#3498db; color:#3498db;">🔍</button>
                </td>
            </tr>`;
        }).join('');

        tbody.querySelectorAll('.analytics-open-log-btn').forEach(btn => {
            btn.addEventListener('click', () => showXpStatsById(btn.dataset.uid, btn.dataset.uname));
        });
    }

    // Привязка контролов аналитики
    document.querySelectorAll('#analytics-period-group .analytics-pill').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('#analytics-period-group .analytics-pill').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            analyticsState.days = parseInt(btn.dataset.days, 10) || 30;
            loadAnalytics();
        });
    });

    document.querySelectorAll('#analytics-metric-group .analytics-pill').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('#analytics-metric-group .analytics-pill').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            analyticsState.metric = btn.dataset.metric || 'sessions';
            if (analyticsState.data) renderDailyChart(analyticsState.data.by_day || []);
        });
    });

    document.getElementById('analytics-refresh-btn')?.addEventListener('click', loadAnalytics);
    document.getElementById('analytics-mode-filter')?.addEventListener('change', (e) => {
        analyticsState.modeFilter = e.target.value;
        if (analyticsState.data) renderAnalyticsUsersTable(analyticsState.data.users || []);
    });
    document.getElementById('analytics-user-sort')?.addEventListener('change', (e) => {
        analyticsState.userSort = e.target.value;
        if (analyticsState.data) renderAnalyticsUsersTable(analyticsState.data.users || []);
    });

    // =========================================================
    // Модерация донатов и Стены признания
    // =========================================================
    const donationsListEl = document.getElementById('admin-donations-list');

    async function loadDonations() {
        if (!donationsListEl) return;
        donationsListEl.innerHTML = '<p class="muted">' + t('admin.loading') + '</p>';

        try {
            const res = await fetch('api/admin_donations.php');
            const data = await res.json();
            const list = data.donations || [];

            if (!list.length) {
                donationsListEl.innerHTML = '<p class="muted">Пока нет входящих донатов или сообщений.</p>';
                return;
            }

            donationsListEl.innerHTML = list.map(d => {
                const isApproved = d.status === 'approved';
                const isRejected = d.status === 'rejected';
                const isPending = d.status === 'pending';
                const hasUser = !!d.user_id;

                let statusBadge = `<span class="wall-badge" style="background:rgba(255,255,255,0.1); color:var(--text-muted);">${escapeHtml(t('admin.donations.status_pending'))}</span>`;
                if (isApproved) statusBadge = `<span class="wall-badge" style="background:rgba(46,204,113,0.2); color:#2ecc71; border-color:#2ecc71;">${escapeHtml(t('admin.donations.status_approved'))}</span>`;
                if (isRejected) statusBadge = `<span class="wall-badge" style="background:rgba(231,76,60,0.2); color:#e74c3c; border-color:#e74c3c;">${escapeHtml(t('admin.donations.status_rejected'))}</span>`;

                return `
                    <div class="card mt-2" data-donation-id="${d.id}" data-user-id="${d.user_id || ''}">
                        <div class="flex-between flex-wrap gap-2">
                            <div>
                                <div style="font-weight:700; font-size:15px; display:flex; align-items:center; gap:8px;">
                                    <span>${escapeHtml(d.callsign)}</span>
                                    ${d.is_anonymous ? '<span class="muted" style="font-size:11px;">(Анонимно)</span>' : ''}
                                    ${d.is_sponsor ? `<span title="Спонсор проекта" style="color:var(--accent);">${({crown:'👑',heart:'💖',lightning:'⚡',radio:'📻',star:'⭐',sparkles:'✨',none:''}[d.sponsor_badge] || d.sponsor_badge || '👑')} Спонсор</span>` : ''}
                                    ${statusBadge}
                                </div>
                                <div class="muted" style="font-size:12px; margin-top:3px;">
                                    Сумма: <b class="mono" style="color:var(--accent);">${d.amount} ₽</b> · 
                                    Тариф: <i>${escapeHtml(d.tier_title || '—')}</i> · 
                                    Дата: ${escapeHtml((d.created_at || '').slice(0, 19))}
                                    ${hasUser ? ` · Аккаунт: <b>${escapeHtml(d.user_name || '')}</b> (${escapeHtml(d.user_email || '')})` : ' · <i>(Гость)</i>'}
                                </div>
                                ${d.message ? `<div style="font-size:13.5px; margin-top:6px; padding:6px 10px; background:var(--surface-2); border-radius:6px; border-left:3px solid var(--accent);">«${escapeHtml(d.message)}»</div>` : ''}
                            </div>
                            <div class="btn-row" style="align-self:center;">
                                ${!isApproved ? `<button class="btn btn-sm donation-status-btn" data-status="approved" style="border-color:#2ecc71; color:#2ecc71;">${escapeHtml(t('admin.donations.approve_btn'))}</button>` : ''}
                                ${!isRejected ? `<button class="btn btn-sm donation-status-btn" data-status="rejected" style="border-color:var(--danger); color:var(--danger);">${escapeHtml(t('admin.donations.reject_btn'))}</button>` : ''}
                                ${hasUser ? (
                                    d.is_sponsor
                                        ? `<button class="btn btn-sm donation-sponsor-btn" data-make="0">${escapeHtml(t('admin.donations.remove_sponsor_btn'))}</button>`
                                        : `<button class="btn btn-sm donation-sponsor-btn" data-make="1" style="border-color:#f1c40f; color:#f1c40f;">${escapeHtml(t('admin.donations.make_sponsor_btn'))}</button>`
                                ) : ''}
                                <button class="btn btn-sm donation-delete-btn" style="border-color:rgba(231,76,60,0.5); color:#e74c3c;" title="${escapeHtml(t('admin.donations.delete_btn'))}">🗑️ ${escapeHtml(t('admin.donations.delete_btn'))}</button>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');

            // Навешиваем обработчики
            donationsListEl.querySelectorAll('.donation-status-btn').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const card = btn.closest('[data-donation-id]');
                    const id = card.dataset.donationId;
                    const status = btn.dataset.status;
                    try {
                        const res = await fetch('api/admin_donations.php', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'set_status', id, status })
                        });
                        if (res.ok) loadDonations();
                        else alert('Ошибка изменения статуса');
                    } catch {
                        alert(t('js.admin.network_error'));
                    }
                });
            });

            donationsListEl.querySelectorAll('.donation-sponsor-btn').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const card = btn.closest('[data-donation-id]');
                    const id = card.dataset.donationId;
                    const make = btn.dataset.make === '1';
                    try {
                        const res = await fetch('api/admin_donations.php', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'make_sponsor', id, is_sponsor: make })
                        });
                        if (res.ok) loadDonations();
                        else alert('Ошибка назначения спонсора');
                    } catch {
                        alert(t('js.admin.network_error'));
                    }
                });
            });

            donationsListEl.querySelectorAll('.donation-delete-btn').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const card = btn.closest('[data-donation-id]');
                    const id = card.dataset.donationId;
                    if (!confirm(t('admin.donations.delete_confirm'))) return;
                    try {
                        const res = await fetch('api/admin_donations.php', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'delete', id })
                        });
                        if (res.ok) loadDonations();
                        else alert('Ошибка при удалении');
                    } catch {
                        alert(t('js.admin.network_error'));
                    }
                });
            });

        } catch {
            donationsListEl.innerHTML = '<p class="muted">Ошибка загрузки донатов.</p>';
        }
    }

    // =========================================================
    // Заказы плат и наборов MorseWave Pro
    // =========================================================
    const ordersListEl = document.getElementById('admin-orders-list');
    const ORDER_STATUSES = ['new', 'processing', 'shipped', 'done', 'cancelled'];

    async function loadHardwareOrders() {
        if (!ordersListEl) return;
        ordersListEl.innerHTML = '<p class="muted">' + escapeHtml(t('admin.loading')) + '</p>';

        try {
            const res = await fetch('api/admin_hardware_orders.php');
            const data = await res.json();
            if (!res.ok || !data || data.error) {
                ordersListEl.innerHTML = '<p class="muted">' + escapeHtml((data && data.error) || t('admin.orders.load_error')) + '</p>';
                return;
            }
            const list = data.orders || [];
            if (!list.length) {
                ordersListEl.innerHTML = '<p class="muted">' + escapeHtml(t('admin.orders.empty')) + '</p>';
                return;
            }

            const statusBadge = (status) => {
                const colors = {
                    new: { color: 'var(--signal)', bg: 'rgba(79,216,196,0.12)', border: 'rgba(79,216,196,0.35)' },
                    processing: { color: '#f59e0b', bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.35)' },
                    shipped: { color: '#60a5fa', bg: 'rgba(96,165,250,0.12)', border: 'rgba(96,165,250,0.35)' },
                    done: { color: '#2ecc71', bg: 'rgba(46,204,113,0.15)', border: 'rgba(46,204,113,0.4)' },
                    cancelled: { color: '#e74c3c', bg: 'rgba(231,76,60,0.12)', border: 'rgba(231,76,60,0.35)' },
                };
                const c = colors[status] || colors.new;
                return `<span class="wall-badge" style="color:${c.color}; background:${c.bg}; border-color:${c.border};">${escapeHtml(t('admin.orders.status_' + status))}</span>`;
            };

            ordersListEl.innerHTML = list.map(o => {
                const kitLabel = o.kit === 'kit' ? t('admin.orders.kit_kit') : t('admin.orders.kit_board');
                const status = ORDER_STATUSES.includes(o.status) ? o.status : 'new';
                const hasUser = !!o.user_id;
                const statusOptions = ORDER_STATUSES.map(s => `<option value="${s}"${s === status ? ' selected' : ''}>${escapeHtml(t('admin.orders.status_' + s))}</option>`).join('');
                return `
                    <div class="card mt-2" data-order-id="${o.id}">
                        <div class="flex-between flex-wrap gap-2">
                            <div style="min-width:0;">
                                <div style="font-weight:700; font-size:15px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                    <span>#${o.id} · ${escapeHtml(o.callsign)}</span>
                                    ${statusBadge(status)}
                                </div>
                                <div class="muted" style="font-size:12px; margin-top:3px;">
                                    ${escapeHtml(kitLabel)} × <b>${o.quantity}</b> ·
                                    <b class="mono" style="color:var(--accent);">${formatNum(o.total_amount)} ₽</b>
                                    (<span class="mono">${formatNum(o.price_per_unit)} ₽</span>/${escapeHtml(t('admin.orders.qty_short') || 'шт')})
                                    · ${escapeHtml((o.created_at || '').slice(0, 19))}
                                    ${hasUser
                                        ? ` · ${escapeHtml(t('admin.orders.account'))}: <b>${escapeHtml(o.user_name || '')}</b> (${escapeHtml(o.user_email || '')})`
                                        : ` · <i>${escapeHtml(t('admin.orders.guest'))}</i>`}
                                </div>
                                <div style="font-size:13px; margin-top:6px;">
                                    <span class="muted">${escapeHtml(t('admin.orders.contact'))}:</span>
                                    <b>${escapeHtml(o.contact)}</b>
                                    ${o.city ? `<span class="muted"> · ${escapeHtml(t('admin.orders.city'))}:</span> ${escapeHtml(o.city)}` : ''}
                                </div>
                                ${o.notes ? `<div style="font-size:13px; margin-top:6px; padding:6px 10px; background:var(--surface-2); border-radius:6px; border-left:3px solid var(--accent); white-space:pre-wrap;">${escapeHtml(o.notes)}</div>` : ''}
                            </div>
                            <div class="btn-row" style="align-self:center; align-items:center;">
                                <select class="order-status-select" data-order-id="${o.id}" aria-label="${escapeHtml(t('admin.orders.status_new'))}">
                                    ${statusOptions}
                                </select>
                                <button type="button" class="btn btn-sm order-delete-btn" style="border-color:rgba(231,76,60,0.5); color:#e74c3c;">🗑️ ${escapeHtml(t('admin.orders.delete_btn'))}</button>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');

            ordersListEl.querySelectorAll('.order-status-select').forEach(select => {
                select.addEventListener('change', async () => {
                    const id = Number(select.dataset.orderId || 0);
                    const status = select.value;
                    select.disabled = true;
                    try {
                        const res = await fetch('api/admin_hardware_orders.php', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'set_status', id, status })
                        });
                        if (res.ok) {
                            loadHardwareOrders();
                        } else {
                            select.disabled = false;
                            alert(t('admin.orders.status_error'));
                        }
                    } catch {
                        select.disabled = false;
                        alert(t('js.admin.network_error'));
                    }
                });
            });

            ordersListEl.querySelectorAll('.order-delete-btn').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const card = btn.closest('[data-order-id]');
                    const id = Number(card?.dataset.orderId || 0);
                    if (!id || !confirm(t('admin.orders.delete_confirm'))) return;
                    try {
                        const res = await fetch('api/admin_hardware_orders.php', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'delete', id })
                        });
                        if (res.ok) loadHardwareOrders();
                        else alert(t('admin.orders.delete_error'));
                    } catch {
                        alert(t('js.admin.network_error'));
                    }
                });
            });
        } catch {
            ordersListEl.innerHTML = '<p class="muted">' + escapeHtml(t('admin.orders.load_error')) + '</p>';
        }
    }

    // =========================================================
    // Чат поддержки со спонсорами (Админка)
    // =========================================================
    const threadsListEl = document.getElementById('admin-threads-list');
    const chatWindowEl = document.getElementById('admin-chat-window');
    const chatTargetUserEl = document.getElementById('admin-chat-target-user');
    const chatUserStatusEl = document.getElementById('admin-chat-user-status');
    const chatMessagesEl = document.getElementById('admin-chat-messages');
    const chatFormEl = document.getElementById('admin-chat-form');
    const chatInputEl = document.getElementById('admin-chat-input');
    const chatFileEl = document.getElementById('admin-chat-file');
    const chatAttachBtn = document.getElementById('admin-chat-attach');
    const chatPendingEl = document.getElementById('admin-chat-pending');

    let activeChatUserId = null;

    async function loadChatThreads() {
        if (!threadsListEl) return;
        threadsListEl.innerHTML = '<p class="muted p-2" style="padding:12px;">' + t('admin.loading') + '</p>';

        try {
            const res = await fetch('api/admin_support_threads.php');
            const data = await res.json();
            const threads = data.threads || [];

            if (!threads.length) {
                threadsListEl.innerHTML = '<p class="muted p-2" style="padding:12px;">' + escapeHtml(t('admin.chat.no_threads')) + '</p>';
                return;
            }

            threadsListEl.innerHTML = threads.map(th => `
                <div class="admin-thread-item ${activeChatUserId === th.user_id ? 'active' : ''}" data-user-id="${th.user_id}" data-user-name="${escapeHtml(th.name)}" data-is-sponsor="${th.is_sponsor ? '1' : '0'}">
                    <div class="admin-thread-name">
                        <span>${escapeHtml(th.name)} ${th.is_sponsor ? ({crown:'👑',heart:'💖',lightning:'⚡',radio:'📻',star:'⭐',sparkles:'✨',none:''}[th.sponsor_badge] || th.sponsor_badge || '👑') : ''}</span>
                        ${th.unread_count > 0 ? `<span class="unread-badge">${th.unread_count}</span>` : ''}
                    </div>
                    <div class="admin-thread-preview">
                        ${escapeHtml(th.last_message_text || '')}
                    </div>
                </div>
            `).join('');

            threadsListEl.querySelectorAll('.admin-thread-item').forEach(item => {
                item.addEventListener('click', () => {
                    const uid = parseInt(item.dataset.userId, 10);
                    const name = item.dataset.userName;
                    const isSponsor = item.dataset.isSponsor === '1';
                    openAdminChat(uid, name, isSponsor);
                });
            });

            // Если уже выбран пользователь — обновляем подсветку
            if (activeChatUserId) {
                const activeEl = threadsListEl.querySelector(`[data-user-id="${activeChatUserId}"]`);
                if (activeEl) activeEl.classList.add('active');
            }
        } catch {
            threadsListEl.innerHTML = '<p class="muted p-2" style="padding:12px;">Ошибка загрузки обращений.</p>';
        }
    }

    async function openAdminChat(userId, userName, isSponsor) {
        activeChatUserId = userId;
        chatWindowEl.style.display = 'flex';
        chatTargetUserEl.innerHTML = `${escapeHtml(userName)} ${isSponsor ? '<span class="sponsor-crown">👑</span>' : ''}`;
        chatUserStatusEl.textContent = isSponsor ? 'Спонсор проекта' : 'Пользователь';
        chatMessagesEl.innerHTML = '<p class="muted" style="text-align:center;">' + t('admin.loading') + '</p>';

        // Подсвечиваем в списке
        threadsListEl.querySelectorAll('.admin-thread-item').forEach(item => {
            item.classList.toggle('active', parseInt(item.dataset.userId, 10) === userId);
        });

        try {
            const res = await fetch(`api/support_chat.php?user_id=${userId}`);
            const data = await res.json();
            const messages = data.messages || [];

            renderChatMessages(messages);
            // Прокручиваем вниз
            chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
        } catch {
            chatMessagesEl.innerHTML = '<p class="muted">Ошибка загрузки сообщений.</p>';
        }
    }

    function renderChatMessages(messages) {
        if (!messages.length) {
            chatMessagesEl.innerHTML = '<p class="muted" style="text-align:center;">Диалог пуст.</p>';
            return;
        }

        chatMessagesEl.innerHTML = messages.map(m => {
            const isAdmin = m.sender_type === 'admin';
            const bubbleClass = isAdmin ? 'chat-bubble-admin' : 'chat-bubble-user';
            const timeStr = (m.created_at || '').slice(11, 16);
            const bodyHtml = window.SupportChatUI
                ? window.SupportChatUI.renderBubbleContent(m)
                : `<div>${escapeHtml(m.message)}</div>`;

            return `
                <div class="chat-bubble ${bubbleClass}">
                    ${bodyHtml}
                    <span class="chat-bubble-time">${escapeHtml(timeStr)}</span>
                </div>
            `;
        }).join('');
    }

    if (chatFormEl && window.SupportChatUI) {
        window.SupportChatUI.bindForm({
            formEl: chatFormEl,
            inputEl: chatInputEl,
            fileInputEl: chatFileEl,
            attachBtnEl: chatAttachBtn,
            previewEl: chatPendingEl,
            getExtraFields: () => activeChatUserId ? { user_id: activeChatUserId } : null,
            onSent: async () => {
                if (!activeChatUserId) return;
                const r = await fetch(`api/support_chat.php?user_id=${activeChatUserId}`);
                const d = await r.json();
                renderChatMessages(d.messages || []);
                chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
                loadChatThreads();
            }
        });
    }
})();
