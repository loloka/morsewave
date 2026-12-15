/**
 * Общая логика для всех страниц: статистика в шапке + всплывающие
 * уведомления о новых достижениях.
 */
function renderNavStats() {
    const state = Progress.load();
    const level = Progress.levelFromXp(state.xp);
    document.querySelectorAll('[data-nav-xp]').forEach(el => { el.textContent = state.xp; });
    document.querySelectorAll('[data-nav-level]').forEach(el => { el.textContent = level; });
    document.querySelectorAll('[data-nav-streak]').forEach(el => { el.textContent = state.streak.count; });
}

function showAchievementToast(achievement) {
    const toast = document.createElement('div');
    toast.className = 'card';
    toast.style.cssText = `
        position: fixed; bottom: 24px; right: 24px; max-width: 320px;
        display: flex; gap: 12px; align-items: center; z-index: 999;
        border-color: var(--accent); animation: slideIn .25s ease;
    `;
    toast.innerHTML = `
        <div style="font-size:28px">${achievement.icon}</div>
        <div>
            <div style="font-weight:700;font-size:13px;color:var(--accent)">${t('js.app.achievement_unlocked')}</div>
            <div style="font-weight:600">${achievement.title}</div>
            <div class="muted" style="font-size:12px">${achievement.description}</div>
        </div>
    `;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 5000);
}

const NAV_AUTH_CACHE_KEY = 'mw_nav_user';

window.updateNavAuthState = function(userName) {
    const clean = (typeof userName === 'string' && userName.trim()) ? userName.trim() : null;
    const fallbackLabel = (typeof t === 'function' && t('nav.login') !== 'nav.login') ? t('nav.login') : 'Войти';
    const labelText = clean || fallbackLabel;

    document.querySelectorAll('[data-nav-account-label]').forEach(el => {
        el.textContent = labelText;
    });
    document.querySelectorAll('[data-nav-account-link]').forEach(el => {
        el.classList.toggle('is-logged-in', !!clean);
        if (clean) {
            el.setAttribute('title', clean);
        } else if (typeof t === 'function') {
            el.setAttribute('title', t('nav.open_profile'));
        }
    });

    try {
        if (clean) sessionStorage.setItem(NAV_AUTH_CACHE_KEY, clean);
        else sessionStorage.removeItem(NAV_AUTH_CACHE_KEY);
    } catch (_) {}
};

window.addEventListener('DOMContentLoaded', () => {
    try {
        const cachedUser = sessionStorage.getItem(NAV_AUTH_CACHE_KEY);
        if (cachedUser) window.updateNavAuthState(cachedUser);
    } catch (_) {}
    renderNavStats();
    Progress.checkAchievements();
    // Самовосстановление после сбоя push'а — было заведено как простой
    // Progress.pushNow() на каждой странице, и это оказалось БАГОМ: push
    // ничего не мержит, он слепо перезаписывает сервер тем, что лежит
    // локально. На устройстве, которое давно не тренировались (localStorage
    // отстал), это на каждой открытой странице затирало на сервере более
    // свежий прогресс с ДРУГОГО устройства меньшим числом — ровно то, на что
    // пожаловались (реальный инцидент, см. CHANGELOG v2.46). Правильный
    // самовосстанавливающийся вызов — syncWithServer(): тянет с сервера,
    // мержит с локальным ПО МАКСИМУМУ (см. Progress.mergeFromServer) и
    // только потом пушит результат — грузит чуть больше, но никогда не
    // может откатить прогресс назад. Без логина эндпоинты внутри тихо
    // отвечают not_logged_in/401, ничего не ломается.
    Progress.syncWithServer();
});
window.addEventListener('auth:updated', (e) => {
    const detail = e.detail || {};
    window.updateNavAuthState(detail.loggedIn ? detail.userName : null);
});
window.addEventListener('progress:updated', renderNavStats);
window.addEventListener('achievements:unlocked', (e) => {
    e.detail.forEach((a, i) => setTimeout(() => showAchievementToast(a), i * 400));
});

window.showLayoutHint = function(msg) {
    if (!window.__layoutHintEl) {
        const hint = document.createElement('div');
        hint.style.cssText = `
            position: fixed; bottom: 20px; right: 20px; background: var(--primary); color: #fff; padding: 15px 20px; border-radius: 8px; box-shadow: 0 4px 15px rgba(0,0,0,0.3); font-family: var(--font-ui); font-weight: 700; font-size: 15px; z-index: 9999; opacity: 0; transform: translateY(20px); transition: opacity 0.4s, transform 0.4s; pointer-events: none;
        `;
        document.body.appendChild(hint);
        window.__layoutHintEl = hint;
    }
    const defaultText = (typeof t === 'function' && t('js.app.layout_warn_ru'))
        ? t('js.app.layout_warn_ru')
        : 'Включена русская раскладка!<br><span style="font-size:12px;opacity:0.8;">Переключите язык в системе (возле часов ↘), чтобы избежать проблем с горячими клавишами.</span>';
    window.__layoutHintEl.innerHTML = msg || defaultText;
    clearTimeout(window.__layoutHintTimer);
    window.__layoutHintEl.style.display = 'block';
    requestAnimationFrame(() => {
        if (window.__layoutHintEl) {
            window.__layoutHintEl.style.opacity = '1';
            window.__layoutHintEl.style.transform = 'translateY(0)';
        }
    });
};

window.hideLayoutHint = function() {
    if (window.__layoutHintEl && window.__layoutHintEl.style.opacity === '1') {
        window.__layoutHintEl.style.opacity = '0';
        window.__layoutHintEl.style.transform = 'translateY(20px)';
        window.__layoutHintTimer = setTimeout(() => {
            if (window.__layoutHintEl) window.__layoutHintEl.style.display = 'none';
        }, 400);
    }
};

// Перехват физической клавиатуры для ввода ответов на русской/английской раскладке
// Позволяет печатать ответы, не переключая ОС между языками.
document.addEventListener('keydown', (e) => {
    // Горячая клавиша F7 — Повторить (общепринятый стандарт в Morse-софте)
    if (e.key === 'F7') {
        e.preventDefault();
        const replayBtns = document.querySelectorAll('#replay-btn, #words-replay-btn, #dosaaf-play-word-btn, #dosaaf-exam-play-btn, #dit-play-btn, #phrase-play-btn');
        for (const btn of replayBtns) {
            const isVisible = (typeof btn.checkVisibility === 'function')
                ? btn.checkVisibility()
                : (btn.offsetParent !== null);
            if (isVisible && !btn.disabled) {
                btn.click();
                break;
            }
        }
        return;
    }

    // Только для текстовых полей, где вбиваются ответы
    const targetIds = ['groups-answer', 'exam-answer', 'koch-answer', 'words-answer', 'cs-answer'];
    if (!e.target || !e.target.id || !targetIds.includes(e.target.id)) return;
    
    // Игнорируем шорткаты (Ctrl+C, Ctrl+V и т.д.)
    if (e.ctrlKey || e.altKey || e.metaKey) return;

    // Игнорируем цифры и пробелы — они не зависят от раскладки (0-9 и Space одинаковы в RU/EN)
    if (/^[0-9\s]$/.test(e.key)) {
        if (window.hideLayoutHint) window.hideLayoutHint();
        return;
    }

    // Определяем, ожидает ли поле кириллицу или латиницу
    let isCyr = false;
    if (e.target.dataset && e.target.dataset.layout) {
        isCyr = (e.target.dataset.layout === 'cyrillic');
    } else if (e.target.id === 'groups-answer' && typeof window.isGroupsCyrillic === 'function') {
        isCyr = !!window.isGroupsCyrillic();
    }

    // Если введена буква в целевой раскладке — скрываем подсказку и разрешаем ввод
    if (isCyr) {
        if (/^[а-яА-ЯёЁ]$/.test(e.key)) {
            if (window.hideLayoutHint) window.hideLayoutHint();
            return;
        }
    } else {
        if (/^[a-zA-Z]$/.test(e.key)) {
            if (window.hideLayoutHint) window.hideLayoutHint();
            return;
        }
    }

    const RU_TO_EN = {
        'й': 'q', 'ц': 'w', 'у': 'e', 'к': 'r', 'е': 't', 'н': 'y', 'г': 'u', 'ш': 'i', 'щ': 'o', 'з': 'p', 'х': '[', 'ъ': ']',
        'ф': 'a', 'ы': 's', 'в': 'd', 'а': 'f', 'п': 'g', 'р': 'h', 'о': 'j', 'л': 'k', 'д': 'l', 'ж': ';', 'э': "'",
        'я': 'z', 'ч': 'x', 'с': 'c', 'м': 'v', 'и': 'b', 'т': 'n', 'ь': 'm', 'б': ',', 'ю': '.', 'ё': '`',
        'Й': 'Q', 'Ц': 'W', 'У': 'E', 'К': 'R', 'Е': 'T', 'Н': 'Y', 'Г': 'U', 'Ш': 'I', 'Щ': 'O', 'З': 'P', 'Х': '{', 'Ъ': '}',
        'Ф': 'A', 'Ы': 'S', 'В': 'D', 'А': 'F', 'П': 'G', 'Р': 'H', 'О': 'J', 'Л': 'K', 'Д': 'L', 'Ж': ':', 'Э': '"',
        'Я': 'Z', 'Ч': 'X', 'С': 'C', 'М': 'V', 'И': 'B', 'Т': 'N', 'Ь': 'M', 'Б': '<', 'Ю': '>', 'Ё': '~'
    };

    const EN_TO_RU = {
        'q': 'й', 'w': 'ц', 'e': 'у', 'r': 'к', 't': 'е', 'y': 'н', 'u': 'г', 'i': 'ш', 'o': 'щ', 'p': 'з', '[': 'х', ']': 'ъ',
        'a': 'ф', 's': 'ы', 'd': 'в', 'f': 'а', 'g': 'п', 'h': 'р', 'j': 'о', 'k': 'л', 'l': 'д', ';': 'ж', "'": 'э',
        'z': 'я', 'x': 'ч', 'c': 'с', 'v': 'м', 'b': 'и', 'n': 'т', 'm': 'ь', ',': 'б', '.': 'ю', '`': 'ё',
        'Q': 'Й', 'W': 'Ц', 'E': 'У', 'R': 'К', 'T': 'Е', 'Y': 'Н', 'U': 'Г', 'I': 'Ш', 'O': 'Щ', 'P': 'З', '{': 'Х', '}': 'Ъ',
        'A': 'Ф', 'S': 'Ы', 'D': 'В', 'F': 'А', 'G': 'П', 'H': 'Р', 'J': 'О', 'K': 'Л', 'L': 'Д', ':': 'Ж', '"': 'Э',
        'Z': 'Я', 'X': 'Ч', 'C': 'С', 'V': 'М', 'B': 'И', 'N': 'Т', 'M': 'Ь', '<': 'Б', '>': 'Ю', '~': 'Ё'
    };

    if (isCyr) {
        if (EN_TO_RU[e.key]) {
            e.preventDefault();
            const ruChar = EN_TO_RU[e.key];
            const target = e.target;
            const start = target.selectionStart ?? target.value.length;
            const end = target.selectionEnd ?? target.value.length;
            const val = target.value;

            target.value = val.slice(0, start) + ruChar + val.slice(end);
            target.setSelectionRange(start + 1, start + 1);
            target.dispatchEvent(new Event('input', { bubbles: true }));

            if (window.showLayoutHint) {
                const hintMsg = (typeof t === 'function' && t('js.app.layout_warn_en'))
                    ? t('js.app.layout_warn_en')
                    : 'Включена английская раскладка!<br><span style="font-size:12px;opacity:0.8;">Символы автоматически переводятся в кириллицу.</span>';
                window.showLayoutHint(hintMsg);
            }
        }
    } else {
        if (RU_TO_EN[e.key]) {
            e.preventDefault();
            const enChar = RU_TO_EN[e.key];
            const target = e.target;
            const start = target.selectionStart ?? target.value.length;
            const end = target.selectionEnd ?? target.value.length;
            const val = target.value;

            target.value = val.slice(0, start) + enChar + val.slice(end);
            target.setSelectionRange(start + 1, start + 1);
            target.dispatchEvent(new Event('input', { bubbles: true }));

            if (window.showLayoutHint) {
                const hintMsg = (typeof t === 'function' && t('js.app.layout_warn_ru'))
                    ? t('js.app.layout_warn_ru')
                    : 'Включена русская раскладка!<br><span style="font-size:12px;opacity:0.8;">Переключите язык в системе (возле часов ↘), чтобы избежать проблем с горячими клавишами.</span>';
                window.showLayoutHint(hintMsg);
            }
        }
    }
});

// Интерактивное управление всплывающим тултипом спонсора (особенно для мобильных экранов)
document.addEventListener('click', (e) => {
    const wrap = e.target.closest('.sponsor-badge-wrap');
    if (wrap) {
        const wasActive = wrap.classList.contains('active');
        document.querySelectorAll('.sponsor-badge-wrap.active').forEach(el => {
            clearTimeout(el._hideTimer);
            el.classList.remove('active');
        });
        if (!wasActive) {
            wrap.classList.add('active');
            // Автоматически скрываем через 3 секунды, если пользователь больше не тапает
            wrap._hideTimer = setTimeout(() => {
                wrap.classList.remove('active');
            }, 3000);
        }
    } else {
        // Клик в любое другое место страницы сразу закрывает плашку
        document.querySelectorAll('.sponsor-badge-wrap.active').forEach(el => {
            clearTimeout(el._hideTimer);
            el.classList.remove('active');
        });
    }
});

// =========================================================================
// Шпаргалка и калькулятор соответствия скоростей WPM vs Знаки/мин (система PARIS)
// со стандартами радиоспорта и СРТ
// =========================================================================
let parisModalEl = null;
let parisModalTargetSlider = null;

function syncModalSpeedToPage(w) {
    const updateSlider = (s) => {
        if (!s || s.id === 'paris-modal-wpm-slider') return;
        const min = parseInt(s.min, 10) || 5;
        const max = parseInt(s.max, 10) || 60;
        const clamped = Math.max(min, Math.min(max, w));
        if (parseInt(s.value, 10) !== clamped) {
            s.value = clamped;
            s.dispatchEvent(new Event('input', { bubbles: true }));
            s.dispatchEvent(new Event('change', { bubbles: true }));
        }
    };

    if (parisModalTargetSlider && document.body.contains(parisModalTargetSlider)) {
        updateSlider(parisModalTargetSlider);
    }
    // Синхронизируем также остальные основные слайдеры скорости WPM на странице
    document.querySelectorAll('.speed-control input[type="range"]').forEach(s => {
        const id = (s.id || '').toLowerCase();
        if (id.includes('farnsworth') || id.includes('vol') || id.includes('freq') || id.includes('pitch') || id.includes('gap') || id.includes('jump')) {
            return;
        }
        updateSlider(s);
    });
}

function openParisSpeedModal(initialWpm = 12, initialType = 'nominal', triggerSlider = null) {
    parisModalTargetSlider = triggerSlider || null;
    const wpmVal = Math.max(5, Math.min(60, parseInt(initialWpm, 10) || 12));
    if (!parisModalEl) {
        parisModalEl = document.createElement('div');
        parisModalEl.className = 'paris-modal-overlay';
        parisModalEl.id = 'paris-speed-modal';
        parisModalEl.innerHTML = `
            <div class="paris-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="paris-modal-title">
                <div class="paris-modal-header">
                    <h3 id="paris-modal-title">${t('js.paris.modal_title')}</h3>
                    <button type="button" class="paris-modal-close" id="paris-modal-close-btn" aria-label="Закрыть">&times;</button>
                </div>
                <div class="paris-modal-body">
                    <p style="font-weight:700; font-size:15px; color:var(--accent); margin-bottom:8px;">${t('js.paris.modal_intro')}</p>
                    <p class="muted" style="font-size:13px; line-height:1.5;">${t('js.paris.modal_desc')}</p>
                    <p class="muted" style="font-size:13px; line-height:1.5;">${t('js.paris.modal_diff_desc')}</p>

                    <div class="paris-calc-card">
                        <div class="flex-between flex-wrap gap-2" style="align-items:center;">
                            <div style="font-weight:700; font-size:13px;">${t('js.paris.calc_title')}</div>
                            <div class="speed-control" style="margin:0;">
                                <span class="speed-label">${t('js.paris.speed_label')}</span>
                                <input type="range" id="paris-modal-wpm-slider" min="5" max="60" step="1" value="${wpmVal}">
                                <span class="speed-value" id="paris-modal-wpm-val" style="font-size:16px;">${wpmVal}</span> <span class="speed-unit">wpm</span>
                            </div>
                        </div>

                        <table class="paris-table">
                            <tbody>
                                <tr id="paris-row-letters">
                                    <td>${t('js.paris.type_letters')}</td>
                                    <td class="coef">${t('js.paris.type_letters_coef')}</td>
                                    <td class="val" id="paris-val-letters">0 зн/мин</td>
                                </tr>
                                <tr id="paris-row-mixed">
                                    <td>${t('js.paris.type_mixed')}</td>
                                    <td class="coef">${t('js.paris.type_mixed_coef')}</td>
                                    <td class="val" id="paris-val-mixed">0 зн/мин</td>
                                </tr>
                                <tr id="paris-row-digits-long">
                                    <td>${t('js.paris.type_digits_long')}</td>
                                    <td class="coef">${t('js.paris.type_digits_long_coef')}</td>
                                    <td class="val" id="paris-val-digits-long">0 зн/мин</td>
                                </tr>
                                <tr id="paris-row-digits-short">
                                    <td>${t('js.paris.type_digits_short')}</td>
                                    <td class="coef">${t('js.paris.type_digits_short_coef')}</td>
                                    <td class="val" id="paris-val-digits-short">0 зн/мин</td>
                                </tr>
                                <tr id="paris-row-nominal" style="background:rgba(255,255,255,0.02);">
                                    <td>${t('js.paris.type_nominal')}</td>
                                    <td class="coef">${t('js.paris.type_nominal_coef')}</td>
                                    <td class="val" id="paris-val-nominal">0 зн/мин</td>
                                </tr>
                                <tr>
                                    <td>${t('js.paris.dot_duration')}</td>
                                    <td class="coef">1200 / WPM</td>
                                    <td class="val" id="paris-val-dot">0 ${t('js.paris.dot_unit')}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    <div class="muted mt-2" style="font-size:12px; line-height:1.5; border-left:3px solid var(--accent); padding-left:12px;">
                        ${t('js.paris.sport_note')}
                    </div>
                </div>
                <div class="paris-modal-footer">
                    <button type="button" class="btn btn-primary btn-sm" id="paris-modal-ok-btn">${t('js.paris.close')}</button>
                </div>
            </div>
        `;
        document.body.appendChild(parisModalEl);

        const closeBtn = document.getElementById('paris-modal-close-btn');
        const okBtn = document.getElementById('paris-modal-ok-btn');
        const close = () => {
            parisModalEl.classList.remove('active');
            setTimeout(() => { if (!parisModalEl.classList.contains('active')) parisModalEl.style.display = 'none'; }, 200);
        };
        closeBtn?.addEventListener('click', close);
        okBtn?.addEventListener('click', close);
        parisModalEl.addEventListener('click', (e) => {
            if (e.target === parisModalEl) close();
        });
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && parisModalEl.classList.contains('active')) {
                close();
            }
        });

        const slider = document.getElementById('paris-modal-wpm-slider');
        const valEl = document.getElementById('paris-modal-wpm-val');
        const unit = t('js.common.cpm_unit') || 'зн/мин';
        const updateCalc = (syncToPage = true) => {
            const w = parseInt(slider.value, 10) || 12;
            valEl.textContent = w;
            document.getElementById('paris-val-letters').textContent = `${Math.round(w * 4.22)} ${unit}`;
            document.getElementById('paris-val-mixed').textContent = `${Math.round(w * 3.65)} ${unit}`;
            document.getElementById('paris-val-digits-long').textContent = `${Math.round(w * 2.90)} ${unit}`;
            document.getElementById('paris-val-digits-short').textContent = `${Math.round(w * 3.17)} ${unit}`;
            document.getElementById('paris-val-nominal').textContent = `${Math.round(w * 5.00)} ${unit}`;
            document.getElementById('paris-val-dot').textContent = `${Math.round(1200 / w)} ${t('js.paris.dot_unit')}`;

            if (syncToPage) {
                syncModalSpeedToPage(w);
            }
        };
        slider?.addEventListener('input', () => updateCalc(true));
        parisModalEl._updateCalc = updateCalc;
    }

    const slider = document.getElementById('paris-modal-wpm-slider');
    if (slider) {
        slider.value = wpmVal;
        if (parisModalEl._updateCalc) parisModalEl._updateCalc(false);
    }

    ['letters', 'mixed', 'digits-long', 'digits-short', 'nominal'].forEach(k => {
        const row = document.getElementById('paris-row-' + k);
        if (row) row.style.backgroundColor = '';
    });
    let activeRowId = 'paris-row-nominal';
    if (initialType === 'letters') activeRowId = 'paris-row-letters';
    else if (initialType === 'mixed' || initialType === 'callsigns') activeRowId = 'paris-row-mixed';
    else if (initialType === 'digits') activeRowId = 'paris-row-digits-long';
    else if (initialType === 'digits_short') activeRowId = 'paris-row-digits-short';
    const activeRow = document.getElementById(activeRowId);
    if (activeRow) activeRow.style.backgroundColor = 'rgba(74, 222, 128, 0.12)';

    parisModalEl.style.display = 'flex';
    requestAnimationFrame(() => parisModalEl.classList.add('active'));
}
window.openParisSpeedModal = openParisSpeedModal;

// Глобальное делегирование клика по плашке скорости cpm-hint
document.addEventListener('click', (e) => {
    const hint = e.target.closest('.cpm-hint, [data-open-paris-modal]');
    if (hint) {
        e.preventDefault();
        const wrap = hint.closest('.speed-control') || hint.parentElement;
        const slider = wrap ? wrap.querySelector('input[type="range"]') : null;
        const wpm = slider ? parseInt(slider.value, 10) : 12;
        const type = hint.dataset.cpmType || 'nominal';
        openParisSpeedModal(wpm, type, slider);
    }
});

function initCpmHintTitles() {
    document.querySelectorAll('.cpm-hint').forEach(el => {
        if (!el.getAttribute('title')) {
            el.setAttribute('title', t('js.common.cpm_title'));
        }
    });
}
window.addEventListener('DOMContentLoaded', initCpmHintTitles);

/**
 * SupportChatUI — общий хелпер для чата поддержки (admin.js и account.js):
 * - безопасное экранирование и кликабельные ссылки (http/https)
 * - рендер вложенных фото + лайтбокс по клику
 * - прикрепление фото через кнопку или Ctrl+V (paste) с превью перед отправкой
 */
window.SupportChatUI = (() => {
    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str || '';
        return div.innerHTML;
    }

    function formatMessageHtml(str) {
        const raw = str || '';
        if (!raw) return '';
        const escaped = escapeHtml(raw);
        const linked = escaped.replace(/(https?:\/\/[^\s<>"']+)/g, (match) => {
            let url = match;
            let trail = '';
            const trailMatch = url.match(/[.,!?;:)]+$/);
            if (trailMatch) {
                trail = trailMatch[0];
                url = url.slice(0, -trail.length);
            }
            return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>${trail}`;
        });
        return linked.replace(/\n/g, '<br>');
    }

    function renderBubbleContent(m) {
        const textHtml = m.message ? `<div>${formatMessageHtml(m.message)}</div>` : '';
        const imgHtml = m.attachment_url
            ? `<img class="chat-attachment-img" src="${escapeHtml(m.attachment_url)}" alt="Фото" loading="lazy" />`
            : '';
        return textHtml + imgHtml;
    }

    let lightboxEl = null;
    function openLightbox(src) {
        if (!src) return;
        if (!lightboxEl) {
            lightboxEl = document.createElement('div');
            lightboxEl.className = 'chat-lightbox';
            lightboxEl.style.display = 'none';
            lightboxEl.innerHTML = '<img alt="Просмотр фото" />';
            lightboxEl.addEventListener('click', () => {
                lightboxEl.style.display = 'none';
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && lightboxEl && lightboxEl.style.display !== 'none') {
                    lightboxEl.style.display = 'none';
                }
            });
            document.body.appendChild(lightboxEl);
        }
        lightboxEl.querySelector('img').src = src;
        lightboxEl.style.display = 'flex';
    }

    document.addEventListener('click', (e) => {
        const img = e.target.closest('.chat-attachment-img');
        if (img) {
            e.preventDefault();
            openLightbox(img.src);
        }
    });

    function bindForm({ formEl, inputEl, fileInputEl, attachBtnEl, previewEl, getExtraFields, onSent }) {
        if (!formEl || !inputEl) return;
        let pendingFiles = [];

        function renderPreviews() {
            if (!previewEl) return;
            if (!pendingFiles.length) {
                previewEl.style.display = 'none';
                previewEl.innerHTML = '';
                return;
            }
            previewEl.style.display = 'flex';
            previewEl.innerHTML = '';
            pendingFiles.forEach((file, idx) => {
                const item = document.createElement('div');
                item.className = 'chat-pending-item';

                const img = document.createElement('img');
                img.alt = file.name || 'Фото';
                const url = URL.createObjectURL(file);
                img.src = url;
                img.onload = () => URL.revokeObjectURL(url);

                const rm = document.createElement('button');
                rm.type = 'button';
                rm.className = 'chat-pending-remove';
                rm.title = 'Убрать';
                rm.textContent = '×';
                rm.addEventListener('click', () => {
                    pendingFiles.splice(idx, 1);
                    renderPreviews();
                });

                item.appendChild(img);
                item.appendChild(rm);
                previewEl.appendChild(item);
            });
        }

        function addFiles(fileList) {
            if (!fileList) return;
            const added = Array.from(fileList).filter(f => f && f.type && f.type.startsWith('image/'));
            if (!added.length) return;
            pendingFiles = pendingFiles.concat(added).slice(0, 5);
            renderPreviews();
        }

        if (attachBtnEl && fileInputEl) {
            attachBtnEl.addEventListener('click', () => fileInputEl.click());
            fileInputEl.addEventListener('change', () => {
                addFiles(fileInputEl.files);
                fileInputEl.value = '';
            });
        }

        inputEl.addEventListener('paste', (e) => {
            const items = e.clipboardData && e.clipboardData.items;
            if (!items) return;
            const imgs = [];
            for (const item of items) {
                if (item.kind === 'file' && item.type.startsWith('image/')) {
                    const f = item.getAsFile();
                    if (f) imgs.push(f);
                }
            }
            if (imgs.length) {
                e.preventDefault();
                addFiles(imgs);
            }
        });

        let sending = false;
        formEl.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (sending) return;

            const text = inputEl.value.trim();
            if (!text && !pendingFiles.length) return;

            const extra = (typeof getExtraFields === 'function') ? (getExtraFields() || {}) : {};
            const filesToSend = pendingFiles.slice();
            sending = true;

            try {
                if (filesToSend.length > 0) {
                    for (let i = 0; i < filesToSend.length; i++) {
                        const fd = new FormData();
                        fd.append('image', filesToSend[i]);
                        if (i === 0 && text) fd.append('message', text);
                        Object.entries(extra).forEach(([k, v]) => {
                            if (v !== undefined && v !== null) fd.append(k, String(v));
                        });
                        const res = await fetch('api/support_chat.php', { method: 'POST', body: fd });
                        if (!res.ok) {
                            const err = await res.json().catch(() => ({}));
                            alert(err.error || 'Не удалось отправить фото');
                            return;
                        }
                    }
                } else {
                    const res = await fetch('api/support_chat.php', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ ...extra, message: text }),
                    });
                    if (!res.ok) {
                        const err = await res.json().catch(() => ({}));
                        alert(err.error || 'Не удалось отправить сообщение');
                        return;
                    }
                }

                inputEl.value = '';
                pendingFiles = [];
                renderPreviews();
                if (typeof onSent === 'function') await onSent();
            } catch {
                alert('Ошибка сети при отправке сообщения');
            } finally {
                sending = false;
            }
        });
    }

    return { escapeHtml, formatMessageHtml, renderBubbleContent, openLightbox, bindForm };
})();


