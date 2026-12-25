/**
 * QSO-тренажёр «Эфир» (qso.php).
 *
 * Двусторонняя CW-связь с ботом:
 *  - бот вызывает CQ / отвечает / передаёт свой обмен настоящей морзянкой
 *    (MorseAudio + общий AudioContext + шум эфира + QSB);
 *  - игрок принимает на слух и отвечает телеграфным ключом (TelegraphKey:
 *    пробел или тап по экранной кнопке);
 *  - движок (qso-engine.js) проверяет реплики, генерирует переспросы бота,
 *    проверяет QSL-журнал и считает XP без фарма;
 *  - после связи — QSL-журнал (что реально принял), разбор и запись в
 *    аппаратный журнал (Progress: localStorage + синк + ачивки).
 *
 * Все ожидания и проигрывания защищены токенами (runToken/playToken) по
 * правилу v2.31: остановка глушит звук, снимает таймеры и делает старые
 * await-цепочки неактуальными.
 */
(function () {
    'use strict';

    const Engine = window.QsoEngine;
    const PERSONAS = Array.isArray(window.QSO_PERSONAS) ? window.QSO_PERSONAS : [];
    if (!Engine || !PERSONAS.length) return;
    const PERSONA_META = (PERSONAS && PERSONAS.meta) ? PERSONAS.meta : null;

    const PROFILE_KEY = 'morsewave_qso_profile_v1';
    const SETTINGS_KEY = 'morsewave_qso_settings_v1';
    const DEFAULT_CALLSIGN = 'RY9OAX';
    const LEGACY_DEFAULT_CALLSIGN = 'UA3ABC';
    const DEFAULT_PROFILE = {
        callsign: DEFAULT_CALLSIGN,
        name: 'ALEX',
        qth: 'MOSCOW',
        rig: 'FT817',
        ant: 'DIPOLE',
        wx: 'SUNNY',
        callsignAuto: true
    };
    const DEFAULT_SETTINGS = {
        mode: 'guided',
        role: 'answer',
        wpm: 12,
        subtitles: false,
        qsb: false
    };
    const WPM_MIN = 8;
    const WPM_MAX = 28;
    const LOG_ROWS_LIMIT = 12;
    const AUTO_SEND_DELAY_MS = 700;
    const NEXT_STEP_DELAY_MS = 360;
    const STOP_AUDIO_DELAY_MS = 320;

    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
    ));

    function isFinePointer() {
        try {
            return typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: fine)').matches : true;
        } catch (_) {
            return true;
        }
    }

    let numberFormatter = null;
    function formatNumber(value) {
        const n = Number(value) || 0;
        try {
            if (!numberFormatter) {
                const locale = (typeof window !== 'undefined' && window.MW_LANG === 'en') ? 'en-GB' : 'ru-RU';
                numberFormatter = new Intl.NumberFormat(locale);
            }
            return numberFormatter.format(n);
        } catch (_) {
            return String(n);
        }
    }

    function focusNoScroll(el) {
        if (!el || typeof el.focus !== 'function') return;
        try {
            el.focus({ preventScroll: true });
        } catch (_) {
            try { el.focus(); } catch (__) {}
        }
    }

    function prefersReducedMotion() {
        try {
            return typeof window.matchMedia === 'function'
                && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        } catch (_) {
            return false;
        }
    }

    // Короткое появление карточки/сессии (только transform/opacity).
    // WAAPI не блокирует фокус и прерывается, если пользователь уже начал
    // действовать; при prefers-reduced-motion не запускается вовсе.
    function animateEnter(el) {
        if (!el || typeof el.animate !== 'function' || prefersReducedMotion()) return;
        try {
            el.animate(
                [
                    { opacity: 0, transform: 'translateY(8px)' },
                    { opacity: 1, transform: 'translateY(0)' }
                ],
                { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
            );
        } catch (_) {}
    }

    // --- DOM ---
    const setupCard = $('qso-setup');
    if (!setupCard) return;
    const sessionCard = $('qso-session');
    const journalCard = $('qso-journal');
    const resultCard = $('qso-result');
    const setupStatsEl = $('qso-setup-stats');
    const modeChips = document.querySelectorAll('#qso-mode-chips .chip');
    const roleChips = document.querySelectorAll('#qso-role-chips .chip');
    const modeDescEl = $('qso-mode-desc');
    const roleDescEl = $('qso-role-desc');
    const wpmSlider = $('qso-wpm');
    const wpmValueEl = $('qso-wpm-value');
    const wpmCpmEl = $('qso-wpm-cpm');
    const noiseChips = document.querySelectorAll('#qso-noise-chips .chip');
    const qsbCheckbox = $('qso-qsb');
    const subtitlesCheckbox = $('qso-subtitles');
    const profileInputs = {
        callsign: $('qso-my-call'),
        name: $('qso-my-name'),
        qth: $('qso-my-qth'),
        rig: $('qso-my-rig'),
        ant: $('qso-my-ant'),
        wx: $('qso-my-wx')
    };
    const profileErrorEl = $('qso-profile-error');
    const startBtn = $('qso-start-btn');

    const sessionMetaEl = $('qso-session-meta');
    const statusEl = $('qso-status');
    const statusTextEl = $('qso-status-text');
    const stopBtn = $('qso-stop-btn');
    const promptEl = $('qso-prompt');
    const promptTitleEl = $('qso-prompt-title');
    const promptTextEl = $('qso-prompt-text');
    const guideBox = $('qso-guide-box');
    const guideTextEl = $('qso-guide-text');
    const hintBtn = $('qso-hint-btn');
    const lampEl = $('qso-lamp');
    const signalToggleBtn = $('qso-signal-toggle');
    const signalEl = $('qso-signal');
    const logEl = $('qso-log');
    const checksEl = $('qso-checks');
    const transmitEl = $('qso-transmit');
    const txStatusEl = $('qso-tx-status');
    const txDisplayEl = $('qso-tx-display');
    const txPlaceholderEl = $('qso-tx-placeholder');
    const txTextEl = $('qso-tx-text');
    const keyPad = $('qso-key');
    const sendBtn = $('qso-send-btn');
    const eraseBtn = $('qso-erase-btn');
    const clearBtn = $('qso-clear-btn');
    const feedbackEl = $('qso-feedback');

    const journalFieldsEl = $('qso-journal-fields');
    const journalSubmitBtn = $('qso-journal-submit');
    const journalFeedbackEl = $('qso-journal-feedback');
    const resultBodyEl = $('qso-result-body');
    const againBtn = $('qso-again-btn');
    const setupBtn = $('qso-setup-btn');
    const logbookStatsEl = $('qso-logbook-stats');
    const logbookBodyEl = $('qso-logbook-body');
    const serialButtons = document.querySelectorAll('.qso-serial-btn');
    const serialStatusEls = document.querySelectorAll('[data-serial-status]');
    const serialFeedbackEl = $('qso-serial-feedback');

    // --- Состояние ---
    let settings = loadSettings();
    let profile = loadProfile();
    // Пул корреспондентов: 36 запасных из qso-data.js + позывные из общей
    // базы MorseWave (api/callsigns.php), подгружаемые по мере надобности.
    let personaPool = PERSONAS.slice();
    let personaFetchPromise = null;
    let session = null;
    let active = false;
    let awaitingUser = false;
    let botBusy = false;
    let journalOpen = false;
    let journalQuestions = [];
    let currentStep = null;
    let txText = '';
    let runToken = 0;
    let playToken = 0;
    let currentAudio = null;
    let nextTimer = null;
    let autoSendTimer = null;
    let lastPersonaCall = null;
    let hintShownForStep = false;

    // Web Serial (MorseWave Pro v2.0, 115200 бод)
    const serialSupported = (typeof navigator !== 'undefined') && ('serial' in navigator);
    let serialPort = null;
    let serialReader = null;
    let serialKeepReading = false;
    let serialConnecting = false;
    let serialBuffer = '';
    let serialHwWpm = null;
    let serialDecoder = (typeof TextDecoder !== 'undefined') ? new TextDecoder('utf-8') : null;

    // --- Настройки и профиль ---
    function clampWpm(v) {
        const n = parseInt(v, 10);
        if (!Number.isFinite(n)) return 12;
        return Math.min(WPM_MAX, Math.max(WPM_MIN, n));
    }

    function cleanProfileValue(value, allowSlash) {
        const re = allowSlash ? /[^A-Z0-9/]/g : /[^A-Z0-9]/g;
        return String(value == null ? '' : value).toUpperCase().replace(re, '').slice(0, allowSlash ? 10 : 12);
    }

    function loadProfile() {
        const out = { ...DEFAULT_PROFILE };
        let callsignAuto = true;
        try {
            const raw = localStorage.getItem(PROFILE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') {
                    ['name', 'qth', 'rig', 'ant', 'wx'].forEach((key) => {
                        if (typeof parsed[key] === 'string') {
                            out[key] = cleanProfileValue(parsed[key], false) || out[key];
                        }
                    });
                    const storedCall = typeof parsed.callsign === 'string'
                        ? cleanProfileValue(parsed.callsign, true) : '';
                    if (parsed.callsignAuto === true) {
                        out.callsign = storedCall || DEFAULT_CALLSIGN;
                        callsignAuto = true;
                    } else if (parsed.callsignAuto === false) {
                        if (storedCall) out.callsign = storedCall;
                        callsignAuto = false;
                    } else if (storedCall && storedCall !== DEFAULT_CALLSIGN && storedCall !== LEGACY_DEFAULT_CALLSIGN) {
                        // Старый профиль без флага: сохранённый вручную позывной
                        // не трогаем, а прежний демо-дефолт UA3ABC мигрируем
                        // на автоподстановку (RY9OAX / ник-позывной).
                        out.callsign = storedCall;
                        callsignAuto = false;
                    }
                }
            }
        } catch (_) {}
        out.callsignAuto = callsignAuto;
        return out;
    }

    function saveProfile(p) {
        try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (_) {}
    }

    function callsignFromAccountName(userName) {
        const raw = String(userName == null ? '' : userName).trim().toUpperCase();
        if (/^[A-Z0-9/]{3,10}$/.test(raw) && Engine.isValidCallsign(raw)) return raw;
        return DEFAULT_CALLSIGN;
    }

    function applyAccountCallsignSuggestion(userName) {
        if (!profile || profile.callsignAuto === false) return;
        const suggestion = callsignFromAccountName(userName);
        let changed = false;
        if (profile.callsign !== suggestion) {
            profile.callsign = suggestion;
            changed = true;
        }
        if (profileInputs.callsign && profileInputs.callsign.value !== suggestion) {
            profileInputs.callsign.value = suggestion;
        }
        if (changed) saveProfile(profile);
    }

    function cachedAccountName() {
        try {
            return sessionStorage.getItem('mw_nav_user');
        } catch (_) {
            return null;
        }
    }

    // --- Корреспонденты из общей базы позывных ---
    function hashString(str) {
        let h = 2166136261;
        const s = String(str || '');
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return h >>> 0;
    }

    function mulberry32(seed) {
        let a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function pickFrom(arr, rng) {
        return arr[Math.floor(rng() * arr.length) % arr.length];
    }

    function guessRegionFromCall(call) {
        if (/^(R|U[A-I])/.test(call)) return 'russia';
        if (/^(W|K|N|A[A-K])/.test(call)) return 'north_america';
        if (/^(JA|JH|JR|JE|7[J-N]|8[J-N])/.test(call)) return 'japan';
        if (/^(UN|UK|EX|EY)/.test(call)) return 'central_asia';
        if (/^(G|M|2E|DL|DK|DJ|DM|DO|F[1-9]?|EA|EB|EC|SP|SQ|SO|OK|OL|SM|SA|LA|PA|PB|PD|PE|PF|PG|PH|PI|ON|OT|OO|OP|OQ|OR|LZ|YO|HB|I[1-9]|IK|IZ|SV|YU|S5|9A|HA|OM)/.test(call)) return 'europe';
        return 'other';
    }

    function makePersonaFromCallsign(item) {
        if (!PERSONA_META) return null;
        const src = (item && typeof item === 'object') ? item : { callsign: item };
        const call = String(src.callsign || '').toUpperCase().trim();
        if (!Engine.isValidCallsign(call)) return null;
        const rng = mulberry32(hashString(call));
        const code = String(src.country_code || '').toUpperCase();
        const regionRaw = String(src.region || '').toLowerCase();
        const russianCall = /^(R|U[A-I])/.test(call);
        const codeMatches = code && PERSONA_META.qthByCode[code] && (code !== 'RU' || russianCall);
        const guessed = russianCall ? 'russia' : guessRegionFromCall(call);
        const region = codeMatches ? null : (PERSONA_META.qthByRegion[regionRaw] && (regionRaw !== 'russia' || russianCall) ? regionRaw : guessed);
        const qthPool = codeMatches
            ? PERSONA_META.qthByCode[code]
            : (PERSONA_META.qthByRegion[region] || PERSONA_META.qthByRegion.other);
        return {
            call: call,
            name: pickFrom(PERSONA_META.names, rng),
            qth: pickFrom(qthPool, rng),
            rig: pickFrom(PERSONA_META.rigs, rng),
            ant: pickFrom(PERSONA_META.ants, rng),
            wx: pickFrom(PERSONA_META.wxs, rng),
            freq: pickFrom(PERSONA_META.freqs, rng)
        };
    }

    function loadPersonasFromDb(count) {
        if (personaFetchPromise) return personaFetchPromise;
        const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 3000) : null;
        personaFetchPromise = (async () => {
            try {
                const url = 'api/callsigns.php?count=' + (Number(count) || 100) + '&preset=world';
                const opts = { headers: { Accept: 'application/json' }, cache: 'no-store' };
                if (controller) opts.signal = controller.signal;
                const res = await fetch(url, opts);
                if (!res.ok) return [];
                const data = await res.json();
                if (!Array.isArray(data)) return [];
                const seen = new Set(personaPool.map((p) => p.call));
                const added = [];
                data.forEach((item) => {
                    const persona = makePersonaFromCallsign(item);
                    if (persona && !seen.has(persona.call)) {
                        seen.add(persona.call);
                        added.push(persona);
                    }
                });
                if (added.length) personaPool = personaPool.concat(added);
                return added;
            } catch (_) {
                return [];
            } finally {
                if (timer) clearTimeout(timer);
                personaFetchPromise = null;
            }
        })();
        return personaFetchPromise;
    }

    function loadSettings() {
        const out = { ...DEFAULT_SETTINGS };
        try {
            const raw = localStorage.getItem(SETTINGS_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') {
                    if (Engine.MODES[parsed.mode]) out.mode = parsed.mode;
                    if (Engine.ROLES[parsed.role]) out.role = parsed.role;
                    out.wpm = clampWpm(parsed.wpm);
                    out.subtitles = !!parsed.subtitles;
                    out.qsb = !!parsed.qsb;
                }
            }
        } catch (_) {}
        return out;
    }

    function saveSettings() {
        try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (_) {}
    }

    function readProfileInputs() {
        return {
            callsign: cleanProfileValue(profileInputs.callsign.value, true),
            name: cleanProfileValue(profileInputs.name.value, false),
            qth: cleanProfileValue(profileInputs.qth.value, false),
            rig: cleanProfileValue(profileInputs.rig.value, false),
            ant: cleanProfileValue(profileInputs.ant.value, false),
            wx: cleanProfileValue(profileInputs.wx.value, false),
            callsignAuto: profile.callsignAuto !== false
        };
    }

    function fillProfileInputs() {
        Object.keys(profileInputs).forEach((key) => {
            const input = profileInputs[key];
            if (!input) return;
            input.value = profile[key] || '';
        });
    }

    function showProfileError(message) {
        if (!profileErrorEl) return;
        profileErrorEl.textContent = message;
        profileErrorEl.className = 'feedback show bad mt-1';
    }

    function clearProfileError() {
        if (!profileErrorEl) return;
        profileErrorEl.textContent = '';
        profileErrorEl.className = 'feedback mt-1';
    }

    // В учебном режиме и «Коротком обмене» передаём только рапорт и имя —
    // QTH/RIG/ANT/WX нужны лишь для «Беседы», поэтому там их можно не заполнять.
    function profileFieldRequired(key, mode) {
        if (key === 'callsign' || key === 'name') return true;
        return mode === 'ragchew';
    }

    function profileFieldValid(key, value, mode) {
        if (key === 'callsign') return Engine.isValidCallsign(value);
        if (key === 'name') return Engine.isValidName(value);
        if (!profileFieldRequired(key, mode)) return value === '' || Engine.isValidField(value);
        return Engine.isValidField(value);
    }

    function validateProfile(p, mode) {
        const errors = [];
        if (!Engine.isValidCallsign(p.callsign)) errors.push(t('js.qso.field_call'));
        if (!Engine.isValidName(p.name)) errors.push(t('js.qso.field_name'));
        if (mode === 'ragchew') {
            if (!Engine.isValidField(p.qth)) errors.push(t('js.qso.field_qth'));
            if (!Engine.isValidField(p.rig)) errors.push(t('js.qso.field_rig'));
            if (!Engine.isValidField(p.ant)) errors.push(t('js.qso.field_ant'));
            if (!Engine.isValidField(p.wx)) errors.push(t('js.qso.field_wx'));
        }
        return errors;
    }

    function markProfileInvalid(mode) {
        Object.keys(profileInputs).forEach((key) => {
            const input = profileInputs[key];
            if (!input) return;
            if (profileFieldValid(key, profile[key], mode)) {
                input.removeAttribute('aria-invalid');
                input.removeAttribute('aria-describedby');
            } else {
                input.setAttribute('aria-invalid', 'true');
                input.setAttribute('aria-describedby', 'qso-profile-error');
            }
        });
    }

    function clearProfileInvalidMarks() {
        Object.keys(profileInputs).forEach((key) => {
            const input = profileInputs[key];
            if (!input) return;
            input.removeAttribute('aria-invalid');
            input.removeAttribute('aria-describedby');
        });
    }

    function updateWpmUi() {
        const wpm = clampWpm(wpmSlider.value);
        settings.wpm = wpm;
        wpmValueEl.textContent = String(wpm);
        if (wpmCpmEl) {
            wpmCpmEl.dataset.cpmType = 'mixed';
            wpmCpmEl.textContent = cpmHintText(wpm, 'mixed');
        }
    }

    function setChipSelected(chip, selected) {
        chip.classList.toggle('active', selected);
        chip.setAttribute('aria-pressed', selected ? 'true' : 'false');
    }

    function syncToggleChips() {
        [qsbCheckbox, subtitlesCheckbox].forEach((cb) => {
            if (!cb) return;
            const label = cb.closest('.qso-toggle-chip');
            if (label) label.classList.toggle('is-on', !!cb.checked);
        });
    }

    function applySettingsUi() {
        modeChips.forEach((chip) => setChipSelected(chip, chip.dataset.mode === settings.mode));
        roleChips.forEach((chip) => setChipSelected(chip, chip.dataset.role === settings.role));
        modeDescEl.textContent = t('js.qso.mode_desc_' + settings.mode);
        roleDescEl.textContent = t('js.qso.role_desc_' + settings.role);
        wpmSlider.value = String(clampWpm(settings.wpm));
        updateWpmUi();
        qsbCheckbox.checked = !!settings.qsb;
        subtitlesCheckbox.checked = !!settings.subtitles;
        syncToggleChips();
    }

    function syncNoiseChips() {
        if (typeof AudioSettings === 'undefined') return;
        const cur = Number(AudioSettings.load().noiseLevel) || 0;
        noiseChips.forEach((chip) => {
            setChipSelected(chip, Math.abs((parseFloat(chip.dataset.noise) || 0) - cur) < 1e-6);
        });
    }

    // --- Аудио/визуал ---
    const lamp = new MorseLamp(lampEl);
    const signalLine = new SignalLine(signalEl);
    wireSignalVisibilityToggle(signalToggleBtn, signalEl);

    function playLine(text) {
        const audio = new MorseAudio({
            wpm: session ? session.wpm : 12,
            freq: (session && session.persona && session.persona.freq) ? session.persona.freq : undefined,
            qsb: !!(session && session.qsb)
        });
        currentAudio = audio;
        return audio.play(text, {
            onSymbol: ({ symbol, durationMs }) => {
                signalLine.pulse(symbol === '.' ? 'dot' : 'dash', durationMs);
                lamp.flash(durationMs);
            }
        }).catch((err) => {
            console.error('QSO audio error:', err);
        }).finally(() => {
            if (currentAudio === audio) currentAudio = null;
        });
    }

    // --- Передатчик / ключ ---
    const key = new TelegraphKey(keyPad, {
        wpm: settings.wpm,
        table: MORSE_TO_CHAR,
        isEnabled: () => active && awaitingUser && !botBusy && !journalOpen,
        onPress: (isDown) => {
            if (!active) return;
            clearTimeout(autoSendTimer);
            autoSendTimer = null;
            if (isDown) {
                lamp.on();
                if (feedbackEl.classList.contains('show')) clearFeedback();
            } else {
                lamp.off();
            }
        },
        onSymbol: (symbol, durationMs) => {
            if (!active || !awaitingUser) return;
            signalLine.pulse(symbol === '.' ? 'dot' : 'dash', durationMs);
        },
        onLetter: (ch, code) => handleTxKeyLetter(ch, code),
        onWord: () => appendTxSpace()
    });

    function handleTxKeyLetter(ch, code) {
        if (!active || !awaitingUser || botBusy || journalOpen) return;
        // Как в прошивке MorseWave Pro: 6+ точек подряд — команда очистки
        // текущей передачи (аналог [CLR] с аппаратного ключа).
        if (code && code.length >= 6 && /^\.+$/.test(code)) {
            clearTxInput(true);
            return;
        }
        appendTxText(ch);
    }

    // Единая точка ввода символов для экранного ключа и MorseWave Pro:
    // проверяет, что сейчас наша передача, и обновляет строку/автоотправку.
    function appendTxText(text) {
        if (!active || !awaitingUser || botBusy || journalOpen) return;
        const clean = String(text || '').toUpperCase();
        if (!clean) return;
        txText += clean;
        if (feedbackEl.classList.contains('show')) clearFeedback();
        renderTx();
        scheduleAutoSend();
    }

    function appendTxSpace() {
        if (!active || !awaitingUser || botBusy || journalOpen) return;
        if (txText && !txText.endsWith(' ')) {
            txText += ' ';
            renderTx();
            scheduleAutoSend();
        }
    }

    function clearTxInput(showNotice) {
        if (!active || !awaitingUser || botBusy || journalOpen) return;
        const hadText = txText.length > 0;
        txText = '';
        key.reset();
        clearTimeout(autoSendTimer);
        autoSendTimer = null;
        updateKeyState();
        clearFeedback();
        if (showNotice && hadText) {
            setFeedback('ok', t('js.qso.tx_cleared'));
        }
    }

    // --- Web Serial: MorseWave Pro v2.0 (тот же протокол, что keyer/keyhardware) ---
    function updateSerialUi() {
        const connected = !!serialPort;
        const connecting = serialConnecting;
        serialButtons.forEach((btn) => {
            const label = btn.querySelector('[data-serial-label]');
            // Пока идёт подключение, подпись кнопки не меняем (иначе она
            // «прыгает» по ширине) — прогресс показывает статус рядом.
            if (label) {
                label.textContent = t(connected ? 'js.qso.serial_disconnect' : 'js.qso.serial_connect');
            }
            btn.classList.toggle('connected', connected);
            btn.disabled = connecting || (!serialSupported && !connected);
            btn.setAttribute('aria-busy', connecting ? 'true' : 'false');
            btn.title = !serialSupported
                ? t('js.qso.serial_unsupported')
                : t(connected ? 'js.qso.serial_btn_connected_title' : 'js.qso.serial_btn_connect_title');
        });
        serialStatusEls.forEach((el) => {
            if (connecting) {
                el.textContent = t('js.qso.serial_connecting_status');
            } else if (connected) {
                el.textContent = serialHwWpm
                    ? t('js.qso.serial_connected_wpm', { '{wpm}': String(serialHwWpm) })
                    : t('js.qso.serial_connected');
            } else if (!serialSupported) {
                el.textContent = t('js.qso.serial_unsupported_short');
            } else {
                el.textContent = t('js.qso.serial_off');
            }
            el.classList.toggle('is-on', connected);
        });
    }

    function setSerialFeedback(kind, message) {
        if (serialFeedbackEl) {
            serialFeedbackEl.textContent = message || '';
            serialFeedbackEl.className = 'feedback mt-1' + (message ? ' show ' + (kind === 'ok' ? 'ok' : 'bad') : '');
        }
        if (message && kind !== 'ok' && active) setFeedback('bad', message);
    }

    function clearSerialFeedback() {
        if (serialFeedbackEl) {
            serialFeedbackEl.textContent = '';
            serialFeedbackEl.className = 'feedback mt-1';
        }
    }

    function parseSerialChunk(chunk) {
        const str = String(chunk || '');
        if (!str) return;

        // Посимвольный отклик точки/тире (как в keyer/keyhardware)
        for (let i = 0; i < str.length; i++) {
            const ch = str[i];
            if ((ch === '.' || ch === '-') && active && awaitingUser && !botBusy && !journalOpen) {
                signalLine.pulse(ch === '.' ? 'dot' : 'dash', 120);
                lamp.flash(120);
            }
        }

        serialBuffer += str;
        let guard = 0;

        // Строгий последовательный разбор: важно не потерять перевод строки
        // (межсловный пробел), если в одном USB-чанке пришло несколько букв
        // и перевод строки — простая «сначала все [X], потом \n» их съедала.
        while (serialBuffer.length && guard++ < 512) {
            const nl = serialBuffer.indexOf('\n');
            const open = serialBuffer.indexOf('[');

            // Строка обычного текста (баннер прошивки или межсловный пробел)
            if (nl !== -1 && (open === -1 || nl < open)) {
                const line = serialBuffer.slice(0, nl).replace(/\r$/, '');
                serialBuffer = serialBuffer.slice(nl + 1);
                let mm;
                if ((mm = line.match(/Speed\s*:\s*(\d+)\s*WPM/i))) {
                    const wpm = parseInt(mm[1], 10);
                    if (wpm >= 8 && wpm <= 60) {
                        serialHwWpm = wpm;
                        updateSerialUi();
                    }
                }
                // Прошивка печатает межсловный пробел как строку из пробела
                // (" \n"); пустые строки баннера и сервисные строки не считаем.
                if (/^\s+$/.test(line)) {
                    appendTxSpace();
                }
                continue;
            }

            if (open === -1) {
                if (serialBuffer.length > 256) serialBuffer = serialBuffer.slice(-64);
                break;
            }
            if (open > 0) {
                // Отбрасываем пробелы/текст перед следующей скобкой.
                serialBuffer = serialBuffer.slice(open);
            }

            const close = serialBuffer.indexOf(']');
            if (close === -1) {
                // Незавершённый токен — ждём следующий чанк.
                if (serialBuffer.length > 256) serialBuffer = serialBuffer.slice(-64);
                break;
            }

            const token = serialBuffer.slice(1, close).trim();
            serialBuffer = serialBuffer.slice(close + 1);

            if (token === 'SPEED' || token === 'TONE' || token.startsWith('CFG') || token.startsWith('ERR')) {
                // Эти сообщения имеют хвост до конца строки — дожидаемся \n.
                const nl2 = serialBuffer.indexOf('\n');
                if (nl2 === -1) {
                    serialBuffer = '[' + token + ']' + serialBuffer;
                    break;
                }
                const rest = serialBuffer.slice(0, nl2).replace(/\r$/, '');
                serialBuffer = serialBuffer.slice(nl2 + 1);
                if (token === 'SPEED') {
                    const mm = rest.match(/(\d+)\s*WPM/i);
                    if (mm) {
                        const wpm = parseInt(mm[1], 10);
                        if (wpm >= 8 && wpm <= 60) {
                            serialHwWpm = wpm;
                            updateSerialUi();
                        }
                    }
                }
                continue;
            }

            if (token === 'CLR') {
                clearTxInput(true);
                // После println(" [CLR]") может идти \n — съедаем без пробела.
                if (serialBuffer.startsWith('\r\n')) serialBuffer = serialBuffer.slice(2);
                else if (serialBuffer.startsWith('\n')) serialBuffer = serialBuffer.slice(1);
                continue;
            }

            if (token.length > 0
                && !token.includes('>')
                && !token.startsWith('CW')) {
                const cleaned = token.replace(/[<>]/g, '').toUpperCase();
                if (/^[A-Z0-9/?.,=]+$/.test(cleaned)) {
                    appendTxText(cleaned);
                }
            }
        }
        if (serialBuffer.length > 256) {
            serialBuffer = serialBuffer.substring(serialBuffer.length - 64);
        }
    }

    async function readSerialLoop(port, reader) {
        try {
            while (serialKeepReading && serialReader === reader) {
                const { value, done } = await reader.read();
                if (done) break;
                if (!value) continue;
                let chunk;
                if (typeof value === 'string') {
                    chunk = value;
                } else if (serialDecoder) {
                    chunk = serialDecoder.decode(value, { stream: true });
                } else {
                    chunk = String.fromCharCode.apply(null, value);
                }
                if (chunk) parseSerialChunk(chunk);
            }
        } catch (_) {
            // Порт закрыт/устройство отключено — ниже синхронизируем UI.
        } finally {
            if (serialPort === port) await disconnectSerial(true);
        }
    }

    async function connectSerial() {
        if (serialConnecting) return;
        if (!serialSupported) {
            setSerialFeedback('bad', t('js.qso.serial_unsupported'));
            updateSerialUi();
            return;
        }
        clearSerialFeedback();
        serialConnecting = true;
        updateSerialUi();
        let port = null;
        try {
            port = await navigator.serial.requestPort();
            await port.open({ baudRate: 115200 });
            serialPort = port;
            serialKeepReading = true;
            serialBuffer = '';
            serialHwWpm = null;
            serialDecoder = (typeof TextDecoder !== 'undefined') ? new TextDecoder('utf-8') : null;
            serialReader = port.readable.getReader();
            serialConnecting = false;
            updateSerialUi();
            setSerialFeedback('ok', t('js.qso.serial_connected_toast'));
            readSerialLoop(port, serialReader);
        } catch (err) {
            serialConnecting = false;
            serialPort = null;
            serialReader = null;
            serialKeepReading = false;
            updateSerialUi();
            if (err && err.name === 'NotFoundError') {
                // Пользователь закрыл выбор порта — не ошибка.
            } else {
                console.warn('QSO serial connect error:', err);
                setSerialFeedback('bad', t('js.qso.serial_error'));
            }
        }
    }

    async function disconnectSerial(silent) {
        serialKeepReading = false;
        const port = serialPort;
        const reader = serialReader;
        serialPort = null;
        serialReader = null;
        serialBuffer = '';
        serialHwWpm = null;
        if (reader) {
            try { await reader.cancel(); } catch (_) {}
            try { reader.releaseLock(); } catch (_) {}
        }
        if (port) {
            try { await port.close(); } catch (_) {}
        }
        updateSerialUi();
        if (!silent) setSerialFeedback('ok', '');
    }

    async function toggleSerial() {
        if (serialPort || serialConnecting) await disconnectSerial();
        else await connectSerial();
    }

    function renderTx() {
        txTextEl.textContent = txText;
        if (txPlaceholderEl) txPlaceholderEl.style.display = txText ? 'none' : '';
        const canType = active && awaitingUser && !botBusy && !journalOpen;
        if (txDisplayEl) txDisplayEl.classList.toggle('is-active', canType);
        if (keyPad) keyPad.classList.toggle('is-idle', !canType);
        if (sendBtn) sendBtn.disabled = !(canType && txText.trim().length > 0);
        if (txStatusEl) {
            if (!active || !session || journalOpen) txStatusEl.textContent = '';
            else if (botBusy) txStatusEl.textContent = t('js.qso.tx_wait_bot');
            else if (awaitingUser) txStatusEl.textContent = t('js.qso.tx_ready');
            else txStatusEl.textContent = t('js.qso.tx_wait');
        }
        refreshMiniButtons();
    }

    function refreshMiniButtons() {
        if (!logEl) return;
        const disabled = !active || botBusy || journalOpen || !session || !awaitingUser;
        logEl.querySelectorAll('.qso-mini-btn').forEach((btn) => { btn.disabled = disabled; });
    }

    function updateKeyState() {
        if (keyPad) {
            const canType = active && awaitingUser && !botBusy && !journalOpen;
            keyPad.classList.toggle('is-idle', !canType);
        }
        renderTx();
    }

    function clearFeedback() {
        feedbackEl.textContent = '';
        feedbackEl.className = 'feedback';
    }

    function setFeedback(kind, message) {
        feedbackEl.textContent = message;
        feedbackEl.className = 'feedback show ' + (kind === 'ok' ? 'ok' : 'bad');
    }

    function scheduleAutoSend() {
        clearTimeout(autoSendTimer);
        autoSendTimer = null;
        if (!active || !awaitingUser || botBusy) return;
        const trimmed = txText.replace(/\s+$/, '');
        // Автоотправка только когда последняя буква K отделена пробелом
        // (реальный конец передачи). Если пробелов нет — Enter/кнопка.
        if (/\sK$/.test(trimmed)) {
            autoSendTimer = setTimeout(() => {
                autoSendTimer = null;
                if (active && awaitingUser && !botBusy) submitUserTurn();
            }, AUTO_SEND_DELAY_MS);
        }
    }

    function setStatus(kind, text) {
        statusEl.className = 'qso-status-pill' + (kind ? ' qso-status-' + kind : '');
        statusTextEl.textContent = text || '';
    }

    function clearLog() {
        logEl.innerHTML = '';
    }

    function scrollLog() {
        logEl.scrollTop = logEl.scrollHeight;
    }

    function appendBotMessage(text, opts = {}) {
        const autoReveal = !!opts.autoReveal;
        const isCorrection = !!opts.isCorrection;
        const wrap = document.createElement('div');
        wrap.className = 'qso-msg qso-msg-bot';

        const head = document.createElement('div');
        head.className = 'qso-msg-head';
        const who = document.createElement('span');
        who.className = 'qso-msg-who';
        who.textContent = t('js.qso.who_bot');
        head.appendChild(who);
        if (isCorrection) {
            const tag = document.createElement('span');
            tag.className = 'qso-msg-tag is-correction';
            tag.textContent = t('js.qso.correction_tag');
            head.appendChild(tag);
        }

        const body = document.createElement('div');
        body.className = 'qso-msg-text';
        body.setAttribute('translate', 'no');

        const wrapEl = document.createElement('div');
        wrapEl.appendChild(head);
        wrapEl.appendChild(body);
        wrap.appendChild(wrapEl);

        const actions = document.createElement('div');
        actions.className = 'qso-msg-actions';

        const obj = {
            text: text,
            el: wrap,
            body: body,
            revealed: false,
            isCorrection: isCorrection
        };

        let revealBtn = null;
        function reveal(countHint) {
            if (obj.revealed) return;
            obj.revealed = true;
            body.classList.remove('is-masked');
            body.textContent = text;
            if (revealBtn) {
                revealBtn.remove();
                revealBtn = null;
            }
            if (countHint && session && session.mode !== 'guided') {
                session.hintsUsed++;
            }
        }
        obj.reveal = reveal;

        if (autoReveal) {
            obj.revealed = true;
            body.textContent = text;
        } else {
            body.classList.add('is-masked');
            body.textContent = t('js.qso.masked_text');
            revealBtn = document.createElement('button');
            revealBtn.type = 'button';
            revealBtn.className = 'btn btn-sm qso-mini-btn qso-reveal-btn';
            revealBtn.textContent = t('js.qso.reveal_btn');
            revealBtn.addEventListener('click', () => reveal(true));
            actions.appendChild(revealBtn);
        }

        const replayBtn = document.createElement('button');
        replayBtn.type = 'button';
        replayBtn.className = 'btn btn-sm qso-mini-btn qso-replay-btn';
        replayBtn.textContent = t('js.qso.replay_btn');
        replayBtn.addEventListener('click', () => replayBotMessage(obj));
        actions.appendChild(replayBtn);
        wrap.appendChild(actions);

        logEl.appendChild(wrap);
        scrollLog();
        refreshMiniButtons();
        return obj;
    }

    function appendUserMessage(text, validation) {
        const spacing = Array.isArray(validation.spacing) ? validation.spacing : [];
        const spacingOnly = !!(validation.ok && validation.spacingOnly);
        const wrap = document.createElement('div');
        wrap.className = 'qso-msg qso-msg-user'
            + (!validation.ok ? ' qso-msg-rejected' : (spacingOnly ? ' qso-msg-spacing' : ''));

        const head = document.createElement('div');
        head.className = 'qso-msg-head';
        const who = document.createElement('span');
        who.className = 'qso-msg-who';
        who.textContent = t('js.qso.who_you');
        head.appendChild(who);
        if (!validation.ok || spacingOnly) {
            const tag = document.createElement('span');
            tag.className = 'qso-msg-tag' + (spacingOnly ? ' is-warning' : '');
            tag.textContent = t(spacingOnly ? 'js.qso.spacing_tag' : 'js.qso.rejected_tag');
            head.appendChild(tag);
        }

        const body = document.createElement('div');
        body.className = 'qso-msg-text';
        body.setAttribute('translate', 'no');
        body.textContent = text;

        wrap.appendChild(head);
        wrap.appendChild(body);

        if (!validation.ok) {
            const missing = document.createElement('div');
            missing.className = 'qso-msg-missing';
            missing.textContent = validation.empty
                ? t('js.qso.turn_empty')
                : (spacing.length
                    ? t('js.qso.turn_spacing', {
                        '{missing}': spacing.map((code) => t('js.qso.check_' + code)).join(', ')
                    })
                    : t('js.qso.turn_missing', {
                        '{missing}': validation.failed.map((code) => t('js.qso.check_' + code)).join(', ')
                    }));
            wrap.appendChild(missing);
        } else if (spacingOnly && spacing.length) {
            const note = document.createElement('div');
            note.className = 'qso-msg-missing';
            note.textContent = t('js.qso.turn_spacing_warn', {
                '{missing}': spacing.map((code) => t('js.qso.check_' + code)).join(', ')
            });
            wrap.appendChild(note);
        }

        logEl.appendChild(wrap);
        scrollLog();
        return wrap;
    }

    function renderChecks(checks, withResult) {
        checksEl.innerHTML = '';
        if (!Array.isArray(checks) || !checks.length) return;
        checks.forEach((check) => {
            const chip = document.createElement('span');
            let cls = 'qso-check';
            if (!check.required) cls += ' optional';
            if (withResult) {
                if (check.ok) cls += ' ok';
                else if (check.required) cls += ' fail';
            }
            chip.className = cls;

            const mark = document.createElement('span');
            mark.className = 'qso-check-mark';
            if (withResult) mark.textContent = check.ok ? '✓' : (check.required ? '✗' : '·');
            else mark.textContent = check.required ? '○' : '·';
            chip.appendChild(mark);

            const label = document.createElement('span');
            label.textContent = t('js.qso.check_' + check.code)
                + (check.required ? '' : ' (' + t('js.qso.optional') + ')');
            chip.appendChild(label);

            if (session && session.mode === 'guided' && check.value) {
                const val = document.createElement('span');
                val.className = 'qso-check-value';
                val.setAttribute('translate', 'no');
                val.textContent = check.value;
                chip.appendChild(val);
            }
            checksEl.appendChild(chip);
        });
    }

    // --- Сценарий ---
    function ctx() {
        return Engine.scenarioCtx(session);
    }

    function updateSessionMeta() {
        if (!session) {
            sessionMetaEl.textContent = '';
            return;
        }
        const total = session.phases.filter((p) => p.type === 'user').length;
        const done = session.phases.slice(0, session.index).filter((p) => p.type === 'user').length;
        const current = Math.min(total, done + 1);
        sessionMetaEl.textContent = t('js.qso.session_meta', {
            '{mode}': t('qso.mode_' + session.mode),
            '{role}': t('qso.role_' + session.role),
            '{wpm}': String(session.wpm),
            '{step}': t('js.qso.step_counter', {
                '{current}': String(current),
                '{total}': String(total)
            })
        });
    }

    function renderBotPrompt() {
        promptEl.className = 'qso-prompt mt-2 phase-bot';
        promptTitleEl.textContent = t('js.qso.prompt_title_bot');
        promptTextEl.textContent = t('js.qso.prompt_bot_listen');
    }

    function renderDonePrompt() {
        promptEl.className = 'qso-prompt mt-2';
        promptTitleEl.textContent = t('js.qso.prompt_title_done');
        promptTextEl.textContent = t('js.qso.prompt_done_text');
    }

    function promptTextForUserStep(step) {
        switch (step.kind) {
            case 'reply_cq': return t('js.qso.prompt_reply_cq');
            case 'user_cq': return t('js.qso.prompt_user_cq');
            case 'exchange':
                return session.mode === 'ragchew'
                    ? t('js.qso.prompt_exchange_rag')
                    : t('js.qso.prompt_exchange');
            case 'ack': return t('js.qso.prompt_ack');
            default: return '';
        }
    }

    function showGuideForStep(step, countHint) {
        if (!session) return;
        const template = Engine.templateFor(step.kind, ctx());
        guideTextEl.textContent = template;
        guideBox.style.display = '';
        if (countHint) session.hintsUsed++;
        hintBtn.style.display = 'none';
        hintShownForStep = true;
    }

    function beginUserStep(step) {
        currentStep = step;
        awaitingUser = true;
        botBusy = false;
        hintShownForStep = false;
        txText = '';
        key.reset();
        clearTimeout(autoSendTimer);
        autoSendTimer = null;
        clearFeedback();
        clearTimeout(nextTimer);
        nextTimer = null;

        promptEl.className = 'qso-prompt mt-2';
        promptTitleEl.textContent = t('js.qso.prompt_title_yours');
        promptTextEl.textContent = promptTextForUserStep(step);
        renderChecks(Engine.buildChecks(step.kind, ctx()), false);

        // Учебный режим: шаблон всегда перед глазами (не считается подсказкой).
        // Остальные: шаблон спрятан, кнопка «Показать шаблон» — подсказка ×0.6.
        if (session.mode === 'guided') {
            showGuideForStep(step, false);
            hintBtn.style.display = 'none';
        } else {
            guideBox.style.display = 'none';
            guideTextEl.textContent = '';
            hintBtn.style.display = '';
            hintBtn.disabled = false;
            hintBtn.textContent = t('qso.hint_btn');
        }

        setStatus('yours', t('js.qso.status_your_turn'));
        updateSessionMeta();
        updateKeyState();
    }

    function scheduleAdvance(delay) {
        clearTimeout(nextTimer);
        nextTimer = setTimeout(() => {
            nextTimer = null;
            if (active && session) advanceScenario();
        }, delay);
    }

    function advanceScenario() {
        if (!active || !session) return;
        const step = session.phases[session.index];
        if (!step) return;
        updateSessionMeta();
        if (step.type === 'done') {
            finishQso();
            return;
        }
        if (step.type === 'bot') {
            runBotStep(step);
        } else if (step.type === 'user') {
            beginUserStep(step);
        }
    }

    async function runBotStep(step) {
        if (!active || !session) return;
        const myRun = runToken;
        awaitingUser = false;
        botBusy = true;
        txText = '';
        key.reset();
        clearChecks();
        clearFeedback();
        hideGuide();
        renderBotPrompt();
        updateKeyState();

        const autoReveal = session.mode === 'guided' || !!session.subtitles;
        if (autoReveal && session.mode !== 'guided') {
            // Субтитры в не-учебном режиме — это подсказка (множитель ×0.6).
            session.hintsUsed++;
        }
        appendBotMessage(step.text, { autoReveal: autoReveal, isCorrection: false });

        setStatus('bot', t('js.qso.status_bot_sending'));
        const myPlay = ++playToken;
        await playLine(step.text);
        if (myRun !== runToken || myPlay !== playToken || !active || !session) return;

        botBusy = false;
        session.index++;
        updateSessionMeta();
        updateKeyState();
        scheduleAdvance(NEXT_STEP_DELAY_MS);
    }

    function hideGuide() {
        guideBox.style.display = 'none';
        guideTextEl.textContent = '';
        hintBtn.style.display = 'none';
    }

    function clearChecks() {
        checksEl.innerHTML = '';
    }

    async function replayBotMessage(entry) {
        if (!active || !session || !entry || botBusy || journalOpen || !awaitingUser) return;
        const myRun = runToken;
        const wasAwaiting = awaitingUser;
        const savedStep = currentStep;
        // На время повтора ключ заблокирован, но набранный текст не теряем.
        awaitingUser = false;
        botBusy = true;
        clearTimeout(autoSendTimer);
        autoSendTimer = null;
        key.reset();
        setStatus('bot', t('js.qso.status_replay'));
        updateKeyState();
        const myPlay = ++playToken;
        await playLine(entry.text);
        if (myRun !== runToken || myPlay !== playToken || !active || !session) return;
        botBusy = false;
        if (wasAwaiting && savedStep && session.phases[session.index] === savedStep) {
            awaitingUser = true;
            setStatus('yours', t('js.qso.status_your_turn'));
        }
        updateKeyState();
    }

    async function submitUserTurn() {
        if (!active || !awaitingUser || botBusy || !session) return;
        const step = session.phases[session.index];
        if (!step || step.type !== 'user') return;
        clearTimeout(autoSendTimer);
        autoSendTimer = null;

        const text = txText.trim();
        if (!text) {
            setFeedback('bad', t('js.qso.turn_empty'));
            return;
        }
        awaitingUser = false;
        const myRun = runToken;
        const validation = Engine.validateUserTurn(step.kind, text, ctx());
        if (validation.ok && validation.spacingOnly) {
            session.spacingErrors = (Number(session.spacingErrors) || 0) + 1;
        }
        appendUserMessage(text, validation);

        if (validation.ok) {
            txText = '';
            key.reset();
            clearFeedback();
            clearChecks();
            session.index++;
            updateSessionMeta();
            updateKeyState();
            scheduleAdvance(STOP_AUDIO_DELAY_MS);
            return;
        }

        session.retries++;
        renderChecks(validation.checks, true);
        const spacing = Array.isArray(validation.spacing) ? validation.spacing : [];
        const missing = validation.empty
            ? ''
            : validation.failed.map((code) => t('js.qso.check_' + code)).join(', ');
        if (missing) {
            setFeedback('bad', spacing.length
                ? t('js.qso.turn_spacing', {
                    '{missing}': spacing.map((code) => t('js.qso.check_' + code)).join(', ')
                })
                : t('js.qso.turn_rejected', { '{missing}': missing }));
        }
        txText = '';
        key.reset();
        updateKeyState();

        const correction = Engine.makeCorrection(step.kind, ctx());
        if (!correction) {
            // Свой CQ бот ещё не услышал — просто пробуем ещё раз.
            awaitingUser = true;
            updateKeyState();
            return;
        }
        const autoReveal = session.mode === 'guided' || !!session.subtitles;
        appendBotMessage(correction, { autoReveal: autoReveal, isCorrection: true });
        botBusy = true;
        setStatus('bot', t('js.qso.status_bot_sending'));
        updateKeyState();
        const myPlay = ++playToken;
        await playLine(correction);
        if (myRun !== runToken || myPlay !== playToken || !active || !session) return;
        botBusy = false;
        awaitingUser = true;
        setStatus('yours', t('js.qso.status_your_turn'));
        updateKeyState();
    }

    // --- Завершение QSO и QSL-журнал ---
    function finishQso() {
        if (!session) return;
        active = false;
        awaitingUser = false;
        botBusy = false;
        journalOpen = true;
        clearTimeout(autoSendTimer);
        clearTimeout(nextTimer);
        autoSendTimer = null;
        nextTimer = null;
        if (typeof stopSessionAudioNoise === 'function') stopSessionAudioNoise();
        key.reset();
        txText = '';
        clearChecks();
        clearFeedback();
        hideGuide();
        transmitEl.style.display = 'none';
        renderDonePrompt();
        setStatus('done', t('js.qso.status_done'));
        updateSessionMeta();
        updateKeyState();
        journalQuestions = Engine.buildJournalQuestions(session.persona, session.mode);
        renderJournalFields();
        journalFeedbackEl.textContent = '';
        journalFeedbackEl.className = 'feedback mt-2';
        journalCard.style.display = '';
        animateEnter(journalCard);
        // Фокус переносим в новую поверхность: клавиатурному пользователю
        // сразу доступны поля журнала, скринридер объявляет шаг.
        if (isFinePointer()) {
            const firstInput = journalFieldsEl.querySelector('input');
            if (firstInput) focusNoScroll(firstInput);
            else focusNoScroll(journalCard);
        } else {
            focusNoScroll(journalCard);
        }
        journalCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function journalLabel(key) {
        return t('js.qso.journal_' + key);
    }

    function renderJournalFields() {
        journalFieldsEl.innerHTML = '';
        journalQuestions.forEach((q) => {
            const label = document.createElement('label');
            label.className = 'qso-journal-field';
            const span = document.createElement('span');
            span.textContent = journalLabel(q.key);
            const input = document.createElement('input');
            input.type = 'text';
            input.className = 'answer-input qso-journal-input';
            input.dataset.key = q.key;
            input.name = 'qso-journal-' + q.key;
            input.autocomplete = 'off';
            input.spellcheck = false;
            input.setAttribute('autocapitalize', 'characters');
            input.setAttribute('translate', 'no');
            input.maxLength = q.kind === 'rst' ? 5 : (q.key === 'call' ? 10 : 12);
            if (q.kind === 'rst') input.placeholder = '5NN';
            label.appendChild(span);
            label.appendChild(input);
            journalFieldsEl.appendChild(label);
        });
    }

    function submitJournal() {
        if (!journalOpen || !session) return;
        const answers = {};
        journalFieldsEl.querySelectorAll('input[data-key]').forEach((input) => {
            answers[input.dataset.key] = input.value;
        });
        // Защита от случайного пустого сабмита: иначе один клик/Enter
        // закрывает QSO с 0% и не даёт исправить журнал.
        const hasAny = Object.keys(answers).some((k) => String(answers[k] || '').trim().length > 0);
        if (!hasAny) {
            journalFeedbackEl.textContent = t('js.qso.journal_empty');
            journalFeedbackEl.className = 'feedback mt-2 show bad';
            const first = journalFieldsEl.querySelector('input');
            if (first) focusNoScroll(first);
            return;
        }
        journalFeedbackEl.textContent = '';
        journalFeedbackEl.className = 'feedback mt-2';
        const score = Engine.scoreJournal(answers, journalQuestions);
        const confirmed = Engine.isConfirmed(score.pct);

        const spacingErrors = Number(session.spacingErrors) || 0;
        const xpInfo = Engine.computeXp({
            mode: session.mode,
            wpm: session.wpm,
            journalPct: score.pct,
            hintsUsed: session.hintsUsed,
            retries: session.retries,
            spacingErrors: spacingErrors
        });
        const clean = Engine.isClean({
            mode: session.mode,
            hintsUsed: session.hintsUsed,
            retries: session.retries,
            spacingErrors: spacingErrors,
            journalPct: score.pct
        });
        const elapsedSec = Math.max(1, Math.round((Date.now() - session.startedAt) / 1000));
        const now = Date.now();
        const entry = {
            id: now + '_' + session.persona.call + '_' + Math.random().toString(36).slice(2, 7),
            ts: now,
            call: session.persona.call,
            name: session.persona.name,
            // QTH звучит в эфире только в «Беседе» — в коротком обмене не
            // записываем то, чего корреспондент не передавал.
            qth: session.mode === 'ragchew' ? session.persona.qth : '',
            mode: session.mode,
            role: session.role,
            wpm: session.wpm,
            journalPct: score.pct,
            hintsUsed: session.hintsUsed,
            retries: session.retries,
            spacingErrors: spacingErrors,
            clean: clean,
            xp: confirmed ? xpInfo.xp : 0
        };

        if (confirmed) {
            Progress.recordQso(entry, xpInfo.xp, { clean: clean });
            if (xpInfo.xp > 0) {
                Progress.logXp(xpInfo.xp, 'qso', {
                    mode: session.mode,
                    role: session.role,
                    wpm: session.wpm,
                    dur: elapsedSec,
                    acc: score.pct,
                    hints: session.hintsUsed,
                    retries: session.retries,
                    spacing: spacingErrors,
                    call: session.persona.call
                });
            }
            Progress.markDailyActivity();
        }

        const snapshot = {
            persona: session.persona,
            mode: session.mode,
            role: session.role,
            wpm: session.wpm,
            hintsUsed: session.hintsUsed,
            retries: session.retries,
            spacingErrors: spacingErrors
        };

        journalOpen = false;
        journalCard.style.display = 'none';
        sessionCard.style.display = 'none';
        session = null;

        renderResult(snapshot, score, xpInfo, confirmed, clean, elapsedSec);
        resultCard.style.display = '';
        resultCard.classList.toggle('is-unconfirmed', !confirmed);
        animateEnter(resultCard);
        renderLogbook();
        renderSetupStats();
        const resultTitle = resultBodyEl.querySelector('.qso-result-title');
        focusNoScroll(resultTitle || resultCard);
        resultCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function factHtml(label, value) {
        return '<div class="qso-qsl-fact"><span>' + esc(label) + '</span><b translate="no">' + esc(value) + '</b></div>';
    }

    function renderResult(snap, score, xpInfo, confirmed, clean, elapsedSec) {
        const p = snap.persona;
        const modeLabel = t('qso.mode_' + snap.mode);
        const title = confirmed ? t('js.qso.result_title_confirmed') : t('js.qso.result_title_unconfirmed');
        const sub = confirmed
            ? t('js.qso.result_sub_confirmed', { '{call}': p.call, '{mode}': modeLabel })
            : t('js.qso.result_sub_unconfirmed');
        const stat = (value, label, cls) => (
            '<div class="qso-result-stat' + (cls ? ' ' + cls : '') + '"><span class="v">' + esc(value) + '</span><span class="l">' + esc(label) + '</span></div>'
        );

        let html = '';
        html += '<div class="qso-result-head"><div>';
        html += '<h2 class="qso-result-title" tabindex="-1">' + (confirmed ? '✓ ' : '! ') + esc(title) + '</h2>';
        html += '<p class="qso-result-sub">' + esc(sub) + '</p>';
        html += '</div></div>';

        // QSL-карточка с правильными данными корреспондента
        let facts = '';
        facts += factHtml(t('js.qso.journal_call'), p.call);
        facts += factHtml(t('js.qso.journal_rst'), '599 (5NN)');
        facts += factHtml(t('js.qso.journal_name'), p.name);
        if (snap.mode === 'ragchew') {
            facts += factHtml(t('js.qso.journal_qth'), p.qth);
            facts += factHtml(t('js.qso.journal_rig'), p.rig);
            facts += factHtml(t('js.qso.journal_ant'), p.ant);
            facts += factHtml(t('js.qso.journal_wx'), p.wx);
        }
        html += '<div class="qso-qsl-card">';
        html += '<div><div class="qso-qsl-role">' + esc(t('js.qso.result_qsl_role')) + '</div>';
        html += '<div class="qso-qsl-call" translate="no">' + esc(p.call) + '</div></div>';
        html += '<div class="qso-qsl-facts">' + facts + '</div>';
        html += '</div>';

        html += '<div class="qso-result-stats">';
        html += stat(score.pct + '%', t('js.qso.result_stat_journal'));
        html += stat(String(snap.retries), t('js.qso.result_stat_retries'));
        html += stat(String(snap.hintsUsed), t('js.qso.result_stat_hints'));
        html += stat((xpInfo.xp > 0 ? '+' : '') + xpInfo.xp, t('js.qso.result_stat_xp'), 'is-xp');
        html += '</div>';

        // Пояснения к XP
        if (!confirmed) {
            html += '<div class="qso-result-note bad">' + esc(t('js.qso.result_note_low', {
                '{pct}': String(Engine.CONFIRM_MIN_PCT)
            })) + '</div>';
        } else if (xpInfo.xp > 0) {
            html += '<div class="qso-result-breakdown">' + esc(t('js.qso.result_breakdown', {
                '{base}': String(xpInfo.base),
                '{speed}': Number(xpInfo.speed).toFixed(2),
                '{accuracy}': Number(xpInfo.accuracy).toFixed(2),
                '{send}': Number(xpInfo.send).toFixed(2),
                '{hint}': Number(xpInfo.hint).toFixed(2),
                '{spacing}': Number(xpInfo.spacing).toFixed(2),
                '{raw}': Number(xpInfo.raw).toFixed(1),
                '{xp}': String(xpInfo.xp)
            })) + '</div>';
            if (clean) {
                html += '<div class="qso-result-note ok">' + esc(t('js.qso.result_clean_note', {
                    '{pct}': String(Engine.CLEAN_MIN_PCT)
                })) + '</div>';
            }
        }

        // Разбор приёма по полям
        html += '<div class="qso-result-details">';
        score.details.forEach((d) => {
            html += '<div class="qso-result-detail ' + (d.ok ? 'ok' : 'bad') + '">';
            html += '<span class="mark">' + (d.ok ? '✓' : '✗') + '</span>';
            html += '<span class="k">' + esc(journalLabel(d.key)) + '</span>';
            html += '<span class="val" translate="no">' + esc(d.user || '—') + '</span>';
            if (!d.ok) html += '<span class="expected" translate="no">&rarr; ' + esc(d.expected) + '</span>';
            html += '</div>';
        });
        html += '</div>';

        html += '<div class="qso-result-breakdown">' + esc(t('js.qso.result_meta', {
            '{wpm}': String(snap.wpm),
            '{time}': formatDuration(elapsedSec)
        })) + '</div>';

        resultBodyEl.innerHTML = html;
    }

    function formatDuration(sec) {
        const s = Math.max(0, Math.round(Number(sec) || 0));
        const m = Math.floor(s / 60);
        const r = s % 60;
        return m > 0
            ? t('js.qso.duration_min_sec', { '{min}': String(m), '{sec}': String(r) })
            : t('js.qso.duration_sec', { '{sec}': String(r) });
    }

    let logDateFormatter = null;
    function formatLogDate(ts) {
        const d = new Date(Number(ts) || 0);
        if (isNaN(d.getTime())) return '—';
        try {
            if (!logDateFormatter) {
                const locale = (typeof window !== 'undefined' && window.MW_LANG === 'en') ? 'en-GB' : 'ru-RU';
                logDateFormatter = new Intl.DateTimeFormat(locale, {
                    day: '2-digit', month: '2-digit', year: '2-digit',
                    hour: '2-digit', minute: '2-digit'
                });
            }
            return logDateFormatter.format(d);
        } catch (_) {
            const p2 = (n) => String(n).padStart(2, '0');
            return p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.' + String(d.getFullYear()).slice(2)
                + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
        }
    }

    // --- Аппаратный журнал ---
    function renderSetupStats() {
        if (!setupStatsEl) return;
        const state = Progress.load();
        const s = state.stats || {};
        const qsos = Number(s.qsoCompleted) || 0;
        const calls = Number(s.qsoUniqueCalls) || 0;
        setupStatsEl.textContent = qsos > 0
            ? t('js.qso.setup_stats', {
                '{qsos}': formatNumber(qsos),
                '{calls}': formatNumber(calls)
            })
            : t('js.qso.setup_stats_empty');
    }

    function renderLogbook() {
        const state = Progress.load();
        const s = state.stats || {};
        const log = Array.isArray(state.qsoLog) ? state.qsoLog : [];

        if (logbookStatsEl) {
            const chip = (label, value) => (
                '<span class="qso-log-chip">' + esc(label) + ' <b>' + esc(formatNumber(value)) + '</b></span>'
            );
            logbookStatsEl.innerHTML = ''
                + chip(t('js.qso.log_stat_qsos'), Number(s.qsoCompleted) || 0)
                + chip(t('js.qso.log_stat_unique'), Number(s.qsoUniqueCalls) || 0)
                + chip(t('js.qso.log_stat_ragchew'), Number(s.qsoRagchewCount) || 0)
                + chip(t('js.qso.log_stat_clean'), Number(s.qsoCleanCount) || 0);
        }

        if (!logbookBodyEl) return;
        if (!log.length) {
            logbookBodyEl.innerHTML = '<div class="qso-log-empty">' + esc(t('js.qso.log_empty')) + '</div>';
            return;
        }

        const rows = log.slice(0, LOG_ROWS_LIMIT).map((entry) => {
            const xp = Number(entry.xp) || 0;
            const mode = t('qso.mode_' + (entry.mode || 'contact'));
            return '<tr>'
                + '<td class="mono muted">' + esc(formatLogDate(entry.ts)) + '</td>'
                + '<td class="mono">' + esc(entry.call || '') + '</td>'
                + '<td>' + esc(entry.name || '') + '</td>'
                + '<td class="muted">' + esc(entry.qth || '') + '</td>'
                + '<td><span class="qso-mode-tag">' + esc(mode) + '</span></td>'
                + '<td class="mono">' + esc(formatNumber(Number(entry.wpm) || 12)) + '</td>'
                + '<td class="mono">' + esc(formatNumber(Number(entry.journalPct) || 0)) + '%</td>'
                + '<td class="qso-log-xp' + (xp > 0 ? '' : ' is-zero') + '">' + (xp > 0 ? '+' : '') + esc(formatNumber(xp)) + '</td>'
                + '</tr>';
        }).join('');

        logbookBodyEl.innerHTML = ''
            + '<div class="qso-log-table-wrap"><table class="qso-log-table"><thead><tr>'
            + '<th>' + esc(t('js.qso.log_col_date')) + '</th>'
            + '<th>' + esc(t('js.qso.log_col_call')) + '</th>'
            + '<th>' + esc(t('js.qso.log_col_name')) + '</th>'
            + '<th>' + esc(t('js.qso.log_col_qth')) + '</th>'
            + '<th>' + esc(t('js.qso.log_col_mode')) + '</th>'
            + '<th>WPM</th>'
            + '<th>' + esc(t('js.qso.log_col_rx')) + '</th>'
            + '<th>XP</th>'
            + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
    }

    // --- Старт / остановка ---
    function startSession() {
        const p = readProfileInputs();
        profile = p;
        saveProfile(p);
        const errors = validateProfile(p, settings.mode);
        if (errors.length) {
            markProfileInvalid(settings.mode);
            showProfileError(t('js.qso.profile_invalid', { '{fields}': errors.join(', ') }));
            const firstBad = Object.keys(profileInputs).find((key) => profileFieldRequired(key, settings.mode) && !profileFieldValid(key, profile[key], settings.mode));
            if (firstBad && profileInputs[firstBad]) focusNoScroll(profileInputs[firstBad]);
            return;
        }
        clearProfileInvalidMarks();
        clearProfileError();
        // Снимаем фокус с кнопки «Выйти в эфир» / мини-кнопок, иначе Enter
        // может повторно «нажать» её вместо отправки реплики.
        try {
            if (document.activeElement && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }
        } catch (_) {}

        const stateBefore = Progress.load();
        const worked = (stateBefore.qsoWorkedCalls && typeof stateBefore.qsoWorkedCalls === 'object')
            ? stateBefore.qsoWorkedCalls : {};
        const avoid = [lastPersonaCall, p.callsign].filter(Boolean);
        const freshInPool = personaPool.filter((x) => !worked[x.call] && !avoid.includes(x.call)).length;
        // Если свежие корреспонденты в пуле почти закончились — догружаем
        // ещё сотню случайных позывных из общей базы (запрос не блокирует старт).
        if (freshInPool < 8 && !personaFetchPromise) loadPersonasFromDb(100);
        const persona = Engine.pickPersona(personaPool, worked, Math.random, avoid);
        if (!persona) return;
        lastPersonaCall = persona.call;

        const wpm = clampWpm(settings.wpm);
        const scenario = Engine.buildScenario({
            mode: settings.mode,
            role: settings.role,
            persona: persona,
            profile: {
                callsign: p.callsign,
                name: p.name,
                qth: p.qth,
                rig: p.rig,
                ant: p.ant,
                wx: p.wx
            }
        });

        runToken++;
        playToken++;
        clearTimeout(nextTimer);
        clearTimeout(autoSendTimer);
        nextTimer = null;
        autoSendTimer = null;
        if (currentAudio) {
            try { currentAudio.stop(); } catch (_) {}
            currentAudio = null;
        }

        session = Object.assign({}, scenario, {
            wpm: wpm,
            qsb: !!settings.qsb,
            subtitles: !!settings.subtitles,
            selectedPersona: persona,
            startedAt: Date.now()
        });
        active = true;
        awaitingUser = false;
        botBusy = false;
        journalOpen = false;
        currentStep = null;
        txText = '';
        hintShownForStep = false;

        clearLog();
        clearChecks();
        clearFeedback();
        hideGuide();
        key.reset();
        key.setWpm(wpm);
        if (keyPad) keyPad.classList.remove('pressed');
        lamp.off();
        signalLine.clear();

        setupCard.style.display = 'none';
        resultCard.style.display = 'none';
        journalCard.style.display = 'none';
        sessionCard.style.display = '';
        animateEnter(sessionCard);
        transmitEl.style.display = '';
        journalFieldsEl.innerHTML = '';
        if (typeof startSessionAudioNoise === 'function') startSessionAudioNoise();

        updateSessionMeta();
        updateKeyState();
        focusNoScroll(sessionCard);
        sessionCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
        advanceScenario();
    }

    function sessionHasProgress() {
        if (journalOpen) return true;
        if (!session) return false;
        return session.phases.slice(0, session.index).some((ph) => ph.type === 'user');
    }

    function requestStop() {
        if ((active || journalOpen) && sessionHasProgress()) {
            let confirmed = true;
            try {
                confirmed = window.confirm(t('js.qso.stop_confirm'));
            } catch (_) {
                confirmed = true;
            }
            if (!confirmed) return;
        }
        stopSession();
    }

    function stopSession(restoreFocus = true) {
        runToken++;
        playToken++;
        active = false;
        awaitingUser = false;
        botBusy = false;
        journalOpen = false;
        currentStep = null;
        clearTimeout(nextTimer);
        clearTimeout(autoSendTimer);
        nextTimer = null;
        autoSendTimer = null;
        if (currentAudio) {
            try { currentAudio.stop(); } catch (_) {}
            currentAudio = null;
        }
        key.reset();
        keyPad.classList.remove('pressed');
        txText = '';
        lamp.off();
        signalLine.clear();
        if (typeof stopSessionAudioNoise === 'function') stopSessionAudioNoise();
        clearFeedback();
        clearChecks();
        hideGuide();
        sessionCard.style.display = 'none';
        journalCard.style.display = 'none';
        resultCard.style.display = 'none';
        setupCard.style.display = '';
        session = null;
        renderSetupStats();
        if (restoreFocus) {
            setupCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
            focusNoScroll(startBtn);
        }
    }

    // --- События UI ---
    modeChips.forEach((chip) => {
        chip.addEventListener('click', () => {
            if (!Engine.MODES[chip.dataset.mode]) return;
            settings.mode = chip.dataset.mode;
            saveSettings();
            applySettingsUi();
            clearProfileError();
            clearProfileInvalidMarks();
        });
    });

    roleChips.forEach((chip) => {
        chip.addEventListener('click', () => {
            if (!Engine.ROLES[chip.dataset.role]) return;
            settings.role = chip.dataset.role;
            saveSettings();
            applySettingsUi();
        });
    });

    wpmSlider.addEventListener('input', () => {
        updateWpmUi();
        saveSettings();
    });

    noiseChips.forEach((chip) => {
        chip.addEventListener('click', () => {
            if (typeof AudioSettings === 'undefined') return;
            const val = parseFloat(chip.dataset.noise) || 0;
            const s = AudioSettings.load();
            s.noiseLevel = val;
            AudioSettings.save(s);
            if (typeof getSharedAudioContext === 'function' && typeof getSharedMorseAudioBus === 'function') {
                try {
                    const audioCtx = getSharedAudioContext();
                    if (audioCtx) {
                        const bus = getSharedMorseAudioBus(audioCtx);
                        bus.configure({ noiseLevel: val });
                        if (bus.isSessionNoiseActive()) bus.setNoiseLevel(val);
                    }
                } catch (_) {}
            }
            syncNoiseChips();
        });
    });

    qsbCheckbox.addEventListener('change', () => {
        settings.qsb = !!qsbCheckbox.checked;
        saveSettings();
        syncToggleChips();
    });
    subtitlesCheckbox.addEventListener('change', () => {
        settings.subtitles = !!subtitlesCheckbox.checked;
        saveSettings();
        syncToggleChips();
    });

    Object.keys(profileInputs).forEach((keyName) => {
        const input = profileInputs[keyName];
        if (!input) return;
        input.addEventListener('input', () => {
            const allowSlash = keyName === 'callsign';
            const clean = cleanProfileValue(input.value, allowSlash);
            if (input.value !== clean) input.value = clean;
            if (keyName === 'callsign') profile.callsignAuto = false;
            profile = readProfileInputs();
            saveProfile(profile);
            input.removeAttribute('aria-invalid');
            input.removeAttribute('aria-describedby');
            clearProfileError();
        });
    });

    startBtn.addEventListener('click', startSession);
    stopBtn.addEventListener('click', requestStop);
    againBtn.addEventListener('click', startSession);
    setupBtn.addEventListener('click', () => {
        resultCard.style.display = 'none';
        setupCard.style.display = '';
        setupCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
        focusNoScroll(startBtn);
    });

    sendBtn.addEventListener('click', submitUserTurn);
    clearBtn.addEventListener('click', () => clearTxInput(false));
    serialButtons.forEach((btn) => btn.addEventListener('click', toggleSerial));
    if (serialSupported) {
        try {
            navigator.serial.addEventListener('disconnect', () => {
                if (serialPort) disconnectSerial();
            });
        } catch (_) {}
    }
    eraseBtn.addEventListener('click', () => {
        if (!active || !awaitingUser || botBusy) return;
        txText = txText.slice(0, -1);
        key.reset();
        clearTimeout(autoSendTimer);
        autoSendTimer = null;
        renderTx();
    });

    hintBtn.addEventListener('click', () => {
        if (!active || !awaitingUser || botBusy || !session || !currentStep || hintShownForStep) return;
        showGuideForStep(currentStep, session.mode !== 'guided');
        hintBtn.disabled = true;
    });

    journalSubmitBtn.addEventListener('click', submitJournal);
    journalFieldsEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            submitJournal();
        }
    });

    window.addEventListener('keydown', (e) => {
        const el = document.activeElement;
        const tag = el && el.tagName ? el.tagName : '';
        if (e.key === 'Escape') {
            if (active || journalOpen) {
                e.preventDefault();
                requestStop();
            }
            return;
        }
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (!active || journalOpen) return;
        if (e.key === 'Enter') {
            // Enter — «передать реплику», даже если фокус остался на
            // какой-нибудь кнопке после клика мышью.
            if (awaitingUser && !botBusy) {
                e.preventDefault();
                try { if (el && typeof el.blur === 'function') el.blur(); } catch (_) {}
                submitUserTurn();
            }
            return;
        }
        if (e.key === 'Backspace') {
            if (awaitingUser && !botBusy) {
                e.preventDefault();
                clearTimeout(autoSendTimer);
                autoSendTimer = null;
                if (txText.length) {
                    txText = txText.slice(0, -1);
                    key.reset();
                    renderTx();
                }
            }
        }
    });

    window.addEventListener('pagehide', () => {
        if (active || journalOpen) stopSession(false);
        if (serialPort) disconnectSerial(true);
    });

    // --- Инициализация ---
    applySettingsUi();
    fillProfileInputs();
    applyAccountCallsignSuggestion(cachedAccountName());
    loadPersonasFromDb(100);
    window.addEventListener('auth:updated', (e) => {
        const detail = (e && e.detail) || {};
        applyAccountCallsignSuggestion(detail.loggedIn ? detail.userName : null);
    });
    syncNoiseChips();
    renderSetupStats();
    renderLogbook();
    updateKeyState();
    updateSerialUi();

    // Раз в 30 секунд подтягивать журнал, если синхронизация с сервера
    // принесла новые записи с другого устройства (страница открыта долго).
    window.addEventListener('progress:updated', () => {
        if (!active && !journalOpen) {
            renderSetupStats();
            renderLogbook();
        }
    });
})();
