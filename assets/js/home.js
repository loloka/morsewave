(async function () {
    const DOMAIN_NOTICE_DISMISSED_KEY = 'morsewave_domain_notice_dismissed_v1';
    const QSY_CARD_DISMISSED_KEY = 'morsewave_qsy_card_dismissed_v1';
    const NEW_DOMAIN_URL = 'https://morsewave.ru/';

    const qsyCardCloseBtn = document.getElementById('qsy-card-close');
    if (qsyCardCloseBtn) {
        qsyCardCloseBtn.addEventListener('click', () => {
            const card = document.getElementById('qsy-card');
            if (card) card.style.display = 'none';
            try { localStorage.setItem(QSY_CARD_DISMISSED_KEY, '1'); } catch {}
        });
    }

    function encodeBase64Url(str) {
        const bytes = new TextEncoder().encode(str);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) {
            bin += String.fromCharCode(bytes[i]);
        }
        return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function decodeBase64Url(b64url) {
        const pad = (4 - (b64url.length % 4)) % 4;
        const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad);
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
            bytes[i] = bin.charCodeAt(i);
        }
        return new TextDecoder().decode(bytes);
    }

    function hasMeaningfulProgress(p) {
        if (!p) return false;
        if ((p.xp || 0) > 0) return true;
        if ((p.learnedLetters || []).length > 0) return true;
        if ((p.recognizedUniqueLetters || []).length > 0) return true;
        if ((p.rhythmMasteredLetters || []).length > 0) return true;
        if ((p.unlockedAchievements || []).length > 0) return true;
        if (p.stats && Object.values(p.stats).some((v) => typeof v === 'number' && v > 0)) return true;
        return false;
    }

    function showImportNotice(kind, badgeText, titleText, bodyText, actionHref, actionLabel) {
        const container = document.querySelector('main.page > .container');
        if (!container) return;
        const banner = document.createElement('aside');
        banner.className = 'domain-move-banner ' + (kind === 'success' ? 'domain-move-banner-success' : 'domain-move-banner-warn');
        banner.setAttribute('role', 'status');
        const iconHtml = (typeof MWIcon === 'function')
            ? MWIcon(kind === 'success' ? 'check-circle' : 'info', 15)
            : '';
        const actionHtml = (actionHref && actionLabel)
            ? `<div class="domain-move-actions"><a href="${escapeHtml(actionHref)}" class="btn btn-sm">${escapeHtml(actionLabel)}</a></div>`
            : '';
        banner.innerHTML = `
            <div class="domain-move-top">
                <div class="domain-move-eyebrow mono">
                    <span class="tag-pulse ${kind === 'success' ? 'tag-pulse-phosphor' : 'tag-pulse-amber'}" aria-hidden="true"></span>
                    <span class="domain-move-icon">${iconHtml}</span>
                    <span>QSY</span>
                    <span class="domain-move-sep">·</span>
                    <span>morsewave.ru</span>
                    <span class="promo-badge mono ${kind === 'success' ? 'badge-key' : 'badge-contest'}">${escapeHtml(badgeText)}</span>
                </div>
                <button type="button" class="domain-move-close" aria-label="${escapeHtml(t('index.domain_move_close'))}">×</button>
            </div>
            <div class="domain-move-body">
                <div class="domain-move-copy">
                    <h2 class="domain-move-title">${escapeHtml(titleText)}</h2>
                    <p class="domain-move-desc">${escapeHtml(bodyText)}</p>
                </div>
                ${actionHtml}
            </div>
        `;
        banner.querySelector('.domain-move-close').addEventListener('click', () => banner.remove());
        container.prepend(banner);
    }

    // Если пользователь перешёл по кнопке переноса со старого домена (#mw_import=...),
    // импортируем прогресс ДО чтения state, чтобы статистика и задание дня сразу обновились.
    (function handleIncomingProgressTransfer() {
        const prefix = '#mw_import=';
        if (!location.hash || !location.hash.startsWith(prefix)) return;
        const payload = location.hash.slice(prefix.length);
        try {
            history.replaceState(null, '', location.pathname + location.search);
        } catch {}
        if (!payload) return;
        try {
            const parsed = JSON.parse(decodeBase64Url(payload));
            const merged = Progress.importBackup(parsed);
            showImportNotice(
                'success',
                t('js.home.domain_import_badge'),
                t('js.home.domain_import_title'),
                t('js.home.domain_import_text', {
                    '{xp}': String(merged.xp || 0),
                    '{letters}': String((merged.learnedLetters || []).length),
                }),
                'account.php',
                t('js.home.domain_import_login_btn')
            );
        } catch {
            showImportNotice(
                'warn',
                t('index.domain_move_badge'),
                t('js.home.domain_import_title'),
                t('js.home.domain_import_failed')
            );
        }
    })();

    // Декоративная, но честная демонстрация сигнальной линии
    const heroEl = document.getElementById('hero-signal');
    const heroLine = new SignalLine(heroEl, 46);
    const DEMO_PHRASES = [
        'CQ CQ CQ DE MORSEWAVE PSE K ',
        'GM UR RST 599 5NN FB 73 ES GL DE MORSEWAVE ',
        'QRZ DE MORSEWAVE OP ALEX QTH NOVOSIBIRSK HW CPY? ',
        'CQ CONTEST MORSEWAVE TEST ',
        'CW IS NOT DEAD IT IS ART ',
        'RADIO WAVE CONNECTS THE WORLD 73 ',
        'TNX FER QSO 73 SK DE MORSEWAVE EE '
    ];

    // Предзаполняем ленту с самого старта, чтобы блок сразу был полон символов,
    // и пользователь видел поток, а не пустую коробку
    (function prefillSignalLine() {
        const seed = 'MORSEWAVE CQ ';
        for (const ch of seed) {
            if (ch === ' ') {
                heroLine.gap('word-gap');
                continue;
            }
            const code = (typeof MORSE_CODE !== 'undefined') ? MORSE_CODE[ch] : null;
            if (code) {
                for (const sym of code) {
                    const bar = document.createElement('div');
                    bar.className = `signal-bar ${sym === '.' ? 'dot' : 'dash'}`;
                    heroEl.appendChild(bar);
                }
                heroLine.gap('char-gap');
            }
        }
        while (heroEl.children.length > 46) {
            heroEl.removeChild(heroEl.firstChild);
        }
    })();

    // Бесконечный цикл: новый символ рождается справа, ярко подсвечивается,
    // а предыдущие плавно уплывают влево.
    (async function visualOnlyLoop() {
        let phraseIdx = 0;
        while (true) {
            const phrase = DEMO_PHRASES[phraseIdx % DEMO_PHRASES.length];
            phraseIdx++;
            for (let i = 0; i < phrase.length; i++) {
                const ch = phrase[i];
                if (ch === ' ') {
                    heroLine.gap('word-gap');
                    await new Promise((r) => setTimeout(r, 450));
                    continue;
                }
                const code = (typeof MORSE_CODE !== 'undefined') ? MORSE_CODE[ch] : null;
                if (code) {
                    for (let s = 0; s < code.length; s++) {
                        const sym = code[s];
                        const dur = sym === '.' ? 130 : 270;
                        heroLine.pulse(sym === '.' ? 'dot' : 'dash', dur);
                        await new Promise((r) => setTimeout(r, dur + 90));
                    }
                    heroLine.gap('char-gap');
                    await new Promise((r) => setTimeout(r, 260));
                }
            }
            await new Promise((r) => setTimeout(r, 1200));
        }
    })();

    // Счётчик выученных символов
    const state = Progress.load();
    document.getElementById('home-learned-count').textContent = state.learnedLetters.length;

    // Номер сегодняшнего ежедневного выпуска по единому UTC (эпоха 2026-12-07 = #1, #2 с 2026-12-08 00:00 UTC)
    function getTodayDailyPuzzleNum(now = new Date()) {
        const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
        const epochUtc = Date.UTC(2026, 11, 7);
        const diff = Math.floor((todayUtc - epochUtc) / 86400000);
        return Math.max(1, diff + 1);
    }

    // Живой статус карточки morsewave / daily в правой колонке Hero
    function renderDailyHubCard() {
        if (typeof Progress === 'undefined' || typeof Progress.getDailyHubStatus !== 'function') return;
        const puzzleNum = getTodayDailyPuzzleNum();
        const status = Progress.getDailyHubStatus(puzzleNum);
        if (!status) return;

        const num = status.puzzleNum || puzzleNum;
        const ditSolved = Boolean(status.ditSolvedAnyLang);
        const phraseDone = Boolean(status.phraseAnsweredAnyLang);
        const phraseSuccess = Boolean(status.phraseCorrectAnyLang);
        const doneCount = (ditSolved ? 1 : 0) + (phraseDone ? 1 : 0);

        const numEl = document.getElementById('hero-daily-num');
        if (numEl) {
            const numLabel = t('daily.puzzle_num', { '{num}': String(num) });
            numEl.textContent = (numLabel && numLabel !== 'daily.puzzle_num') ? numLabel : ('#' + num);
        }

        const statusEl = document.getElementById('hero-daily-status');
        if (statusEl) {
            statusEl.classList.remove('is-done', 'is-partial');
            if (doneCount === 2) {
                if (phraseSuccess) {
                    statusEl.textContent = '✅ 2/2';
                    statusEl.classList.add('is-done');
                } else {
                    statusEl.textContent = '2/2';
                    statusEl.classList.add('is-partial');
                }
            } else if (doneCount === 1) {
                statusEl.textContent = '1/2 · ' + (ditSolved ? t('daily.hub_left_phrase') : t('daily.hub_left_dit'));
                statusEl.classList.add('is-partial');
            } else {
                statusEl.innerHTML = '<span class="tag-pulse tag-pulse-daily" aria-hidden="true"></span>' + escapeHtml(t('daily.hub_status_todo'));
            }
        }

        function makeDitLangPill(code, entry) {
            const pill = document.createElement('span');
            pill.className = 'daily-lang-pill';
            if (entry && entry.solved) {
                const rawWpm = Number(entry.wpm);
                const wpm = Number.isFinite(rawWpm) && rawWpm > 0 ? Math.round(rawWpm) : null;
                pill.classList.add('is-done');
                pill.textContent = wpm ? `${code} ✅ ${wpm}` : `${code} ✅`;
                pill.title = wpm ? `${code}: ${t('daily.hub_status_done')} (${wpm} WPM)` : `${code}: ${t('daily.hub_status_done')}`;
            } else {
                pill.textContent = `${code} ·`;
                pill.title = `${code}: ${t('daily.hub_status_todo')}`;
            }
            return pill;
        }

        function makePhraseLangPill(code, entry) {
            const pill = document.createElement('span');
            pill.className = 'daily-lang-pill';
            if (entry && entry.answered) {
                if (entry.correct) {
                    pill.classList.add('is-done');
                    pill.textContent = `${code} ✅`;
                    pill.title = `${code}: ${t('daily.hub_status_done')}`;
                } else {
                    pill.classList.add('is-wrong');
                    pill.textContent = `${code} ×`;
                    pill.title = `${code}: ${t('daily.hub_status_wrong')}`;
                }
            } else {
                pill.textContent = `${code} ·`;
                pill.title = `${code}: ${t('daily.hub_status_todo')}`;
            }
            return pill;
        }

        const ditBadgeEl = document.getElementById('hero-dit-badge');
        if (ditBadgeEl) {
            ditBadgeEl.className = 'daily-lang-pills mono';
            ditBadgeEl.replaceChildren(
                makeDitLangPill('RU', status.ditRu),
                makeDitLangPill('EN', status.ditEn)
            );
        }

        const phraseBadgeEl = document.getElementById('hero-phrase-badge');
        if (phraseBadgeEl) {
            phraseBadgeEl.className = 'daily-lang-pills mono';
            phraseBadgeEl.replaceChildren(
                makePhraseLangPill('RU', status.phraseRu),
                makePhraseLangPill('EN', status.phraseEn)
            );
        }

        const ctaEl = document.getElementById('hero-daily-cta');
        if (ctaEl) {
            if (ditSolved && !phraseDone) {
                ctaEl.href = 'daily.php?mode=phrase';
                ctaEl.textContent = t('daily.hub_cta_phrase');
            } else if (doneCount === 2) {
                ctaEl.href = 'daily.php';
                ctaEl.textContent = t('index.daily_hub_cta_done');
            } else {
                ctaEl.href = 'daily.php';
                ctaEl.textContent = t('daily.hub_cta');
            }
        }
    }

    renderDailyHubCard();
    window.addEventListener('progress:updated', renderDailyHubCard);

    // Баннер переезда на новый домен (показывается на старом домене / локально)
    (function initDomainMoveBanner() {
        const banner = document.getElementById('domain-move-banner');
        if (!banner) return;

        const closeBtn = document.getElementById('domain-move-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                banner.style.display = 'none';
                try { localStorage.setItem(DOMAIN_NOTICE_DISMISSED_KEY, '1'); } catch {}
            });
        }

        const cta = document.getElementById('domain-move-cta');
        const xpPill = document.getElementById('domain-move-xp-pill');
        if (!cta) return;

        function syncTransferCta(currentState) {
            if (!hasMeaningfulProgress(currentState)) {
                cta.href = NEW_DOMAIN_URL;
                cta.textContent = t('index.domain_move_btn_open');
                if (xpPill) xpPill.style.display = 'none';
                return;
            }
            cta.textContent = t('index.domain_move_btn_transfer');
            if (xpPill) {
                xpPill.textContent = t('js.home.domain_move_local_xp', { '{xp}': String(currentState.xp || 0) });
                xpPill.style.display = 'inline-flex';
            }
            try {
                const encoded = encodeBase64Url(JSON.stringify(Progress.exportBackup()));
                cta.href = NEW_DOMAIN_URL + '#mw_import=' + encoded;
            } catch {
                cta.href = NEW_DOMAIN_URL;
            }
        }

        syncTransferCta(state);
        window.addEventListener('progress:updated', (ev) => syncTransferCta(ev.detail || Progress.load()));
    })();

    // Задание дня: целевое под этап игрока (новичку — изучить буквы, дальше —
    // приём на слух, знающему алфавит — группы). Единый расчёт в daily.js,
    // чтобы главная и режим-исполнитель не разошлись.
    (function renderDailyChallenge() {
        const dateStr = DailyChallenge.todayStr();
        const task = DailyChallenge.forToday(state);

        document.getElementById('daily-title').textContent = task.title;
        document.getElementById('daily-desc').textContent = task.desc;

        const link = document.getElementById('daily-link');
        link.href = task.href;

        if (state.dailyChallengeDate === dateStr) {
            // Явная отметка «пройдено» — заметная плашка на карточке, а не
            // только текст ссылки (его легко не заметить).
            const card = document.getElementById('daily-card');
            card.classList.add('daily-card-done');

            const badge = document.createElement('div');
            badge.className = 'daily-done-badge';
            badge.textContent = t('js.home.daily_done_badge');
            card.querySelector('.card-eyebrow').after(badge);

            document.getElementById('daily-desc').textContent = t('js.home.daily_done_desc');
            link.textContent = t('js.home.daily_repeat_no_bonus');
            link.classList.remove('btn-primary');
            link.classList.add('btn');
        }
    })();

    // Общая статистика сообщества + таблица лидеров — раньше два отдельных
    // fetch'а (stats.php, leaderboard.php), теперь один batch-запрос к
    // api/dashboard.php (см. progress.js: fetchDashboard кэширует ответ в
    // sessionStorage на минуту, повторные заходы на главную в той же
    // вкладке БД не дёргают). Общий try/catch — если запрос не прошёл,
    // отваливаются обе секции разом, но это один сетевой сбой, не два.
    let dash = {};
    try {
        dash = await Progress.fetchDashboard(['stats', 'leaderboard']);
    } catch { /* обработка ниже — dash остаётся {} */ }

    const stats = dash.stats || null;
    document.getElementById('stat-groups').textContent = stats ? (stats.total_groups ?? 0) : '—';
    document.getElementById('stat-callsigns').textContent = stats ? (stats.total_callsigns ?? 0) : '—';

    // Таблица лидеров: топ-10 + (если пользователь опубликован, но не попал
    // в десятку) отдельной строкой его настоящее место — "…" перед ней,
    // только если между концом десятки и его местом есть разрыв (иначе на
    // 11-м месте многоточие перед единственной пропущенной строкой смотрится
    // странно — там и так ничего не пропущено).
    function renderLeaderboard(el, rows, valueKey, rankKey, me) {
        if (!rows.length && !(me && me[rankKey])) {
            el.innerHTML = '<p class="muted" style="font-size:13px;">' + t('js.home.leaderboard_empty') + '</p>';
            return;
        }
        function getSponsorBadgeHtml(item) {
            if (!item || !item.is_sponsor) return '';
            const slug = item.sponsor_badge || 'crown';
            if (slug === 'none') return '';
            const cleanSlug = ['crown', 'heart', 'lightning', 'radio', 'star', 'sparkles'].includes(slug) ? slug : 'crown';
            const iconName = cleanSlug === 'lightning' ? 'zap' : cleanSlug;
            const icon = (typeof MWIcon === 'function')
                ? MWIcon(iconName, 14)
                : ({ crown: '👑', heart: '💖', lightning: '⚡', radio: '📻', star: '⭐', sparkles: '✨' }[cleanSlug] || '👑');
            const tooltip = t('leaderboard.sponsor_tooltip') || 'Спонсор проекта MorseWave';
            const sparkIcon = (typeof MWIcon === 'function') ? MWIcon('sparkles', 11) : '✨';
            return `<span class="sponsor-badge-wrap" data-badge="${cleanSlug}" role="img" aria-label="${escapeHtml(tooltip)}"><span class="sponsor-crown">${icon}</span><span class="sponsor-tooltip" role="tooltip"><span class="sponsor-tooltip-spark">${sparkIcon}</span><span class="sponsor-tooltip-text">${escapeHtml(tooltip)}</span></span></span>`;
        }

        const medals = ['🥇', '🥈', '🥉'];
        let html = rows.map((row, i) => {
            const isMe = me && me.user_id === row.user_id;
            return `
            <div class="leaderboard-row${isMe ? ' leaderboard-row-me' : ''}">
                <span class="leaderboard-rank">${medals[i] || (i + 1)}</span>
                <div class="leaderboard-user">
                    <span class="leaderboard-name" title="${escapeHtml(row.name)}">${escapeHtml(row.name)}</span>
                    ${getSponsorBadgeHtml(row)}
                    ${isMe ? '<span class="leaderboard-you-badge">' + t('leaderboard.you_badge') + '</span>' : ''}
                </div>
                <span class="leaderboard-value">${row[valueKey]}</span>
            </div>
        `;
        }).join('');

        if (me && me[rankKey] && me[rankKey] > rows.length) {
            if (me[rankKey] > rows.length + 1) {
                html += '<div class="leaderboard-row leaderboard-row-ellipsis"><span class="leaderboard-rank">⋯</span></div>';
            }
            html += `
                <div class="leaderboard-row leaderboard-row-me">
                    <span class="leaderboard-rank">${me[rankKey]}</span>
                    <div class="leaderboard-user">
                        <span class="leaderboard-name" title="${escapeHtml(me.name)}">${escapeHtml(me.name)}</span>
                        ${getSponsorBadgeHtml(me)}
                        <span class="leaderboard-you-badge">${t('leaderboard.you_badge')}</span>
                    </div>
                    <span class="leaderboard-value">${me[valueKey]}</span>
                </div>
            `;
        }

        el.innerHTML = html;
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    if (dash.leaderboard) {
        renderLeaderboard(document.getElementById('leaderboard-xp'), dash.leaderboard.byXp || [], 'xp', 'xp_rank', dash.leaderboard.me);
        renderLeaderboard(document.getElementById('leaderboard-streak'), dash.leaderboard.byStreak || [], 'streak_count', 'streak_rank', dash.leaderboard.me);
    } else {
        document.getElementById('leaderboard-xp').innerHTML = '<p class="muted">' + t('js.home.leaderboard_load_failed') + '</p>';
        document.getElementById('leaderboard-streak').innerHTML = '<p class="muted">' + t('js.home.leaderboard_load_failed') + '</p>';
    }

    document.querySelectorAll('#leaderboard-section .chip[data-board]').forEach(chip => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('#leaderboard-section .chip[data-board]').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            const board = chip.dataset.board;
            document.getElementById('leaderboard-xp').style.display = board === 'xp' ? 'block' : 'none';
            document.getElementById('leaderboard-streak').style.display = board === 'streak' ? 'block' : 'none';
        });
    });
})();
