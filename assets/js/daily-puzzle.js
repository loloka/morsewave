(() => {
    'use strict';

    // 1. Константы и расчёт единой UTC-даты (Выпуск #1: 6–7 дек UTC, Выпуск #2: 8 дек 00:00 UTC)
    const EPOCH_STR = '2026-12-07';
    const EPOCH_UTC = Date.UTC(2026, 11, 7);
    const DAY_MS = 86400000;
    // Эпоха V2 (расширенные пулы) начинается с выпуска #11 (2026-12-17).
    // Для более старых выпусков используются неизменные V1-массивы и те же
    // формулы выбора, поэтому архив и прошлые результаты не меняются.
    const WORD_V2_START_PUZZLE = 11;
    const PHRASE_V2_START_PUZZLE = 11;

    function parseUtcDate(input) {
        if (input instanceof Date) return input;
        const [y, m, d] = String(input).split('-').map(Number);
        return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    }

    function utcDateStr(date = new Date()) {
        const d = parseUtcDate(date);
        const y = d.getUTCFullYear();
        const m = String(d.getUTCMonth() + 1).padStart(2, '0');
        const day = String(d.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    function getPuzzleNum(date = new Date()) {
        const d = parseUtcDate(date);
        const targetUtc = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
        const diffDays = Math.floor((targetUtc - EPOCH_UTC) / DAY_MS);
        return Math.max(1, diffDays + 1);
    }

    function getDateForPuzzle(num) {
        const n = Math.max(1, Math.floor(Number(num) || 1));
        return utcDateStr(new Date(EPOCH_UTC + (n - 1) * DAY_MS));
    }

    function getTodayInfo() {
        const now = new Date();
        return {
            dateStr: utcDateStr(now),
            puzzleNum: getPuzzleNum(now),
        };
    }

    function msUntilMidnight() {
        const now = new Date();
        const nextReleaseUtc = EPOCH_UTC + getPuzzleNum(now) * DAY_MS;
        return Math.max(0, nextReleaseUtc - now.getTime());
    }

    window.DailyPuzzleDate = { EPOCH_STR, getTodayInfo, getDateForPuzzle, getPuzzleNum };

    // 2. Выбор слова и фразы (coprime stride) с сохранением V1 для архива
    function getWord(lang, puzzleNum) {
        const isRu = lang === 'ru';
        const n = Math.max(1, Number(puzzleNum) || 1);
        const legacyLimit = isRu ? 250 : 280;
        let list;
        if (n >= WORD_V2_START_PUZZLE) {
            list = isRu ? (window.DAILY_WORDS_RU_V2 || []) : (window.DAILY_WORDS_EN_V2 || []);
        }
        if (!Array.isArray(list) || !list.length) {
            const legacy = isRu ? (window.DAILY_WORDS_RU_V1 || []) : (window.DAILY_WORDS_EN_V1 || []);
            const fallback = isRu ? (window.DAILY_WORDS_RU || []) : (window.DAILY_WORDS_EN || []);
            list = (Array.isArray(legacy) && legacy.length ? legacy : fallback).slice(0, legacyLimit);
        }
        if (!list.length) return '';
        const stride = isRu ? 131 : 137;
        const idx = ((n - 1) * stride) % list.length;
        return String(list[idx]).toUpperCase();
    }

    function getPhrase(lang, puzzleNum) {
        const n = Math.max(1, Number(puzzleNum) || 1);
        let list = [];
        const v2 = window.DAILY_PHRASES_V2 || {};
        const v1 = window.DAILY_PHRASES_V1 || {};
        if (n >= PHRASE_V2_START_PUZZLE) {
            list = v2[lang] || v2.en || [];
        }
        if (!Array.isArray(list) || !list.length) {
            list = v1[lang] || v1.en || [];
        }
        if ((!Array.isArray(list) || !list.length) && window.DAILY_PHRASES) {
            const fallback = window.DAILY_PHRASES[lang] || window.DAILY_PHRASES.en || [];
            list = fallback.slice(0, 100);
        }
        if (!list.length) return null;
        const idx = ((n - 1) * 17) % list.length;
        return list[idx];
    }

    // 3. Общее состояние и утилиты
    const $ = (id) => document.getElementById(id);
    const initialMode = new URLSearchParams(window.location.search).get('mode') === 'phrase' ? 'phrase' : 'dit';
    const initialToday = getTodayInfo();

    const state = {
        mode: initialMode,
        lang: window.MW_LANG === 'en' ? 'en' : 'ru',
        activePuzzleNum: initialToday.puzzleNum,
        isArchive: false,
        audioSessionId: 0,
        isPlaying: false,
        currentAudio: null,
        lamp: typeof MorseLamp !== 'undefined' && $('dit-morse-lamp') ? new MorseLamp($('dit-morse-lamp')) : null,
        signalLine: typeof SignalLine !== 'undefined' && $('dit-signal-line') ? new SignalLine($('dit-signal-line')) : null,
    };

    let toastTimer = null;

    function showToast(msg) {
        const el = $('daily-toast');
        if (!el) return;
        el.textContent = msg;
        el.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
    }

    async function copyToClipboard(text) {
        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(text);
            } else {
                throw new Error('Fallback copy');
            }
        } catch (_) {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); } catch (__) {}
            document.body.removeChild(ta);
        }
        showToast(t('daily.dit_share_copied'));
    }

    function setAudioButtonsPlaying(playing) {
        ['dit-play-btn', 'phrase-play-btn'].forEach((id) => { if ($(id)) $(id).disabled = playing; });
        ['dit-stop-btn', 'phrase-stop-btn'].forEach((id) => { if ($(id)) $(id).disabled = !playing; });
    }

    function setDitPlayButtonLabel(label) {
        const btn = $('dit-play-btn');
        if (!btn) return;
        btn.textContent = label;
        const kbd = document.createElement('kbd');
        kbd.className = 'btn-kbd';
        kbd.textContent = 'F7';
        btn.appendChild(kbd);
    }

    function haltAudio() {
        state.audioSessionId += 1;
        state.currentAudio?.stop();
        state.currentAudio = null;
        state.isPlaying = false;
        state.lamp?.off();
        state.signalLine?.clear();
        setAudioButtonsPlaying(false);
    }

    async function playText(text, wpm, { useVisual = false, onStart, onEnd } = {}) {
        haltAudio();
        const sessionId = state.audioSessionId;
        const audio = new MorseAudio({ wpm });
        state.currentAudio = audio;
        state.isPlaying = true;
        setAudioButtonsPlaying(true);
        let isFirstChar = true;
        onStart?.();

        try {
            await audio.play(text, {
                onCharStart() {
                    if (state.audioSessionId !== sessionId || !useVisual) return;
                    if (!isFirstChar) state.signalLine?.gap();
                    isFirstChar = false;
                },
                onSymbol({ symbol, durationMs }) {
                    if (state.audioSessionId !== sessionId || !useVisual) return;
                    state.lamp?.flash(durationMs);
                    state.signalLine?.pulse(symbol === '.' ? 'dot' : 'dash', durationMs);
                },
            });
        } catch (err) {
            console.warn('Morse playback aborted or failed:', err);
        } finally {
            if (state.audioSessionId === sessionId) {
                state.isPlaying = false;
                state.currentAudio = null;
                state.lamp?.off();
                setAudioButtonsPlaying(false);
                onEnd?.();
            }
        }
    }

    /* ==================== DIT-WORDLE (MODE 1) ==================== */
    const DIT_DRAFT_PREFIX = 'morsewave_daily_dit_draft_';
    const KB_LAYOUTS = {
        en: ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'],
        ru: ['ЙЦУКЕНГШЩЗХ', 'ФЫВАПРОЛДЖЭ', 'ЯЧСМИТЬБЮ']
    };
    const VALID_CHAR_RE = { en: /^[A-Z]$/, ru: /^[А-ЩЫ-Я]$/ };
    const VALID_WORD_RE = { en: /^[A-Z]{5}$/, ru: /^[А-ЩЫ-Я]{5}$/ };
    const STATUS_RANK = { absent: 1, present: 2, exact: 3 };

    let ditState = createEmptyDitState();

    function createEmptyDitState() {
        return {
            startWpm: 25, listens: 0, guesses: [], currentInput: '',
            solved: false, gaveUp: false, usedVisual: false, xpAwarded: 0
        };
    }

    function getDitKey() { return `${state.lang}_${state.activePuzzleNum}`; }
    function getDitTarget() { return getWord(state.lang, state.activePuzzleNum); }

    function saveDitDraft() {
        try { localStorage.setItem(DIT_DRAFT_PREFIX + getDitKey(), JSON.stringify(ditState)); } catch (_) {}
    }

    function loadDitDraft(key) {
        try {
            const raw = localStorage.getItem(DIT_DRAFT_PREFIX + key);
            return raw ? Object.assign(createEmptyDitState(), JSON.parse(raw)) : createEmptyDitState();
        } catch (_) { return createEmptyDitState(); }
    }

    function getDitWrongCount() {
        const target = getDitTarget();
        return ditState.guesses.reduce((n, g) => n + (g !== target ? 1 : 0), 0);
    }

    function getDitCurrentWpm() {
        const drops = Math.floor(ditState.listens / 3) + Math.floor(getDitWrongCount() / 3);
        return Math.max(10, ditState.startWpm - drops * 5);
    }

    function evaluateGuess(guess, target) {
        const res = new Array(target.length).fill('absent');
        const counts = {};
        for (let i = 0; i < target.length; i++) {
            if (guess[i] === target[i]) res[i] = 'exact';
            else counts[target[i]] = (counts[target[i]] || 0) + 1;
        }
        for (let i = 0; i < target.length; i++) {
            if (res[i] === 'exact') continue;
            if (counts[guess[i]] > 0) { res[i] = 'present'; counts[guess[i]]--; }
        }
        return res;
    }

    function setDitFeedback(msg, isError) {
        const el = $('dit-feedback');
        if (!el) return;
        el.textContent = msg || '';
        el.classList.toggle('error', !!isError);
        if (isError) {
            const rows = $('dit-grid') ? $('dit-grid').querySelectorAll('.wordle-row') : [];
            const row = rows[ditState.guesses.length];
            if (row) {
                row.classList.remove('shake');
                void row.offsetWidth;
                row.classList.add('shake');
                setTimeout(() => row.classList.remove('shake'), 400);
            }
        }
    }

    function renderDitStats() {
        const wrong = getDitWrongCount();
        const wpm = getDitCurrentWpm();
        const locked = ditState.listens > 0 || ditState.guesses.length > 0 || ditState.solved || ditState.gaveUp;
        const streak = ditState.streak != null ? ditState.streak
            : (typeof Progress.getDailyHubStatus === 'function' ? Progress.getDailyHubStatus(state.activePuzzleNum, state.lang).ditStreak : 0);

        if ($('dit-streak-pill')) $('dit-streak-pill').textContent = t('daily.dit_streak', { '{streak}': streak });
        if ($('dit-tries-pill')) $('dit-tries-pill').textContent = t('daily.dit_tries', { '{tries}': ditState.guesses.length });
        if ($('dit-listens-pill')) $('dit-listens-pill').textContent = t('daily.dit_listens', { '{listens}': ditState.listens });
        setDitPlayButtonLabel(ditState.listens > 0 ? t('daily.dit_replay') : t('daily.dit_play'));
        if ($('dit-giveup-btn')) $('dit-giveup-btn').hidden = ditState.solved || ditState.gaveUp || wrong < 6;
        if ($('dit-wpm-range')) {
            $('dit-wpm-range').disabled = locked;
            $('dit-wpm-range').value = String(locked ? wpm : ditState.startWpm);
        }
        if ($('dit-wpm-value')) $('dit-wpm-value').textContent = `${wpm} WPM`;
        if ($('dit-wpm-hint')) {
            $('dit-wpm-hint').textContent = wpm <= 10
                ? t('daily.dit_wpm_min_hint')
                : t('daily.dit_wpm_drop_hint', { '{listens}': 3 - (ditState.listens % 3), '{tries}': 3 - (wrong % 3) });
        }
        if ($('dit-visual-toggle')) {
            $('dit-visual-toggle').checked = !!ditState.usedVisual;
            $('dit-visual-toggle').disabled = ditState.solved || ditState.gaveUp;
        }
        if ($('dit-visual-warn')) $('dit-visual-warn').hidden = !ditState.usedVisual;
        if ($('dit-signal-wrap')) $('dit-signal-wrap').hidden = !ditState.usedVisual;
    }

    function renderDitGrid() {
        const grid = $('dit-grid');
        if (!grid) return;
        const target = getDitTarget();
        const active = !ditState.solved && !ditState.gaveUp;
        const totalRows = Math.max(6, ditState.guesses.length + (active ? 1 : 0));
        grid.innerHTML = '';

        for (let r = 0; r < totalRows; r++) {
            const row = document.createElement('div');
            row.className = 'wordle-row';
            const isSubmitted = r < ditState.guesses.length;
            const isCurrent = active && r === ditState.guesses.length;
            const evals = isSubmitted ? evaluateGuess(ditState.guesses[r], target) : null;

            for (let c = 0; c < 5; c++) {
                const tile = document.createElement('div');
                tile.className = 'wordle-tile';
                if (isSubmitted) {
                    tile.textContent = ditState.guesses[r][c] || '';
                    tile.classList.add('filled', evals[c]);
                } else if (isCurrent && ditState.currentInput[c]) {
                    tile.textContent = ditState.currentInput[c];
                    tile.classList.add('filled');
                }
                row.appendChild(tile);
            }
            grid.appendChild(row);
        }
    }

    function updateDitSubmitBtn() {
        const kb = $('dit-keyboard');
        if (!kb) return;
        const btn = kb.querySelector('.kb-submit-btn');
        if (!btn) return;
        const isReady = !ditState.solved && !ditState.gaveUp && ditState.currentInput.length === 5;
        btn.classList.toggle('ready', isReady);
        btn.disabled = !isReady;
    }

    function renderDitKeyboard() {
        const kb = $('dit-keyboard');
        if (!kb) return;
        const target = getDitTarget();
        const best = {};
        for (const g of ditState.guesses) {
            const ev = evaluateGuess(g, target);
            for (let i = 0; i < g.length; i++) {
                const ch = g[i];
                if (!best[ch] || STATUS_RANK[ev[i]] > STATUS_RANK[best[ch]]) best[ch] = ev[i];
            }
        }
        const rows = KB_LAYOUTS[state.lang] || KB_LAYOUTS.en;
        kb.innerHTML = '';
        rows.forEach((letters, idx) => {
            const rowEl = document.createElement('div');
            rowEl.className = 'kb-row';
            const makeBtn = (label, key, wide) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'kb-key' + (wide ? ' kb-wide' : '') + (best[key] ? ' ' + best[key] : '');
                btn.textContent = label;
                btn.addEventListener('click', () => {
                    if (key === 'BACKSPACE') ditBackspace();
                    else ditAddChar(key);
                });
                return btn;
            };
            for (const ch of letters) rowEl.appendChild(makeBtn(ch, ch, false));
            if (idx === rows.length - 1) rowEl.appendChild(makeBtn('⌫', 'BACKSPACE', true));
            kb.appendChild(rowEl);
        });

        const actionsRow = document.createElement('div');
        actionsRow.className = 'kb-actions-row';
        const submitBtn = document.createElement('button');
        submitBtn.type = 'button';
        submitBtn.className = 'kb-submit-btn';
        submitBtn.textContent = t('daily.dit_submit_enter');
        submitBtn.addEventListener('click', () => ditSubmitGuess());
        actionsRow.appendChild(submitBtn);
        kb.appendChild(actionsRow);
        updateDitSubmitBtn();
    }

    function renderDitResult() {
        const banner = $('dit-result-banner');
        if (!banner) return;
        if (!ditState.solved && !ditState.gaveUp) {
            banner.hidden = true;
            banner.classList.remove('solved', 'loss');
            return;
        }
        banner.hidden = false;
        banner.classList.toggle('solved', ditState.solved);
        banner.classList.toggle('loss', ditState.gaveUp && !ditState.solved);
        if ($('dit-result-title')) {
            $('dit-result-title').textContent = ditState.solved
                ? t('daily.dit_solved_title')
                : t('daily.dit_gave_up_title', { '{word}': getDitTarget() });
        }
        if ($('dit-result-sub')) {
            $('dit-result-sub').textContent = !ditState.solved ? ''
                : (ditState.xpAwarded > 0 ? t('daily.dit_solved_xp', { '{xp}': ditState.xpAwarded }) : t('daily.dit_solved_no_xp'));
        }
    }

    function ditAddChar(ch) {
        if (ditState.solved || ditState.gaveUp || ditState.currentInput.length >= 5) return;
        const up = String(ch || '').toUpperCase();
        if (!(VALID_CHAR_RE[state.lang] || VALID_CHAR_RE.en).test(up)) {
            setDitFeedback(t('daily.dit_bad_chars'), true);
            return;
        }
        ditState.currentInput += up;
        setDitFeedback('', false);
        saveDitDraft();
        renderDitGrid();
        updateDitSubmitBtn();
    }

    function ditBackspace() {
        if (ditState.solved || ditState.gaveUp || !ditState.currentInput.length) return;
        ditState.currentInput = ditState.currentInput.slice(0, -1);
        setDitFeedback('', false);
        saveDitDraft();
        renderDitGrid();
        updateDitSubmitBtn();
    }

    let guessDictCache = null;
    let guessDictCacheLang = null;

    function getGuessDictionary(lang) {
        if (guessDictCache && guessDictCacheLang === lang) return guessDictCache;
        const isRu = lang === 'ru';
        const answerPools = [
            ...(isRu ? (window.DAILY_WORDS_RU_V1 || []) : (window.DAILY_WORDS_EN_V1 || [])),
            ...(isRu ? (window.DAILY_WORDS_RU_V2 || []) : (window.DAILY_WORDS_EN_V2 || [])),
            ...(isRu ? (window.DAILY_WORDS_RU || []) : (window.DAILY_WORDS_EN || [])),
        ];
        const extra = isRu ? (window.DAILY_GUESSES_RU || []) : (window.DAILY_GUESSES_EN || []);
        const all = answerPools.concat(Array.isArray(extra) ? extra : []);
        guessDictCache = new Set(all.map((word) => String(word || '').toUpperCase().trim()).filter(Boolean));
        guessDictCacheLang = lang;
        return guessDictCache;
    }

    function ditSubmitGuess() {
        if (ditState.solved || ditState.gaveUp) return;
        const guess = ditState.currentInput.toUpperCase();
        if (guess.length !== 5) {
            setDitFeedback(t('daily.dit_wrong_len', { '{len}': 5 }), true);
            return;
        }
        if (!(VALID_WORD_RE[state.lang] || VALID_WORD_RE.en).test(guess)) {
            setDitFeedback(t('daily.dit_bad_chars'), true);
            return;
        }
        const guessDict = getGuessDictionary(state.lang);
        if (guessDict.size && !guessDict.has(guess)) {
            setDitFeedback(t('daily.dit_unknown_word'), true);
            return;
        }
        ditState.guesses.push(guess);
        ditState.currentInput = '';
        setDitFeedback('', false);

        if (guess === getDitTarget()) {
            ditState.solved = true;
            try {
                const res = Progress.completeDailyDit({
                    key: getDitKey(), date: getDateForPuzzle(state.activePuzzleNum),
                    finalWpm: getDitCurrentWpm(), tries: ditState.guesses.length,
                    listens: ditState.listens, usedVisual: ditState.usedVisual, isArchive: state.isArchive
                });
                ditState.xpAwarded = res ? (res.xpAwarded || 0) : 0;
                if (res && res.streak != null) ditState.streak = res.streak;
            } catch (err) {
                console.error('completeDailyDit failed:', err);
            }
            if (typeof renderArchive === 'function') renderArchive();
        }
        saveDitDraft();
        renderDitStats();
        renderDitGrid();
        renderDitKeyboard();
        renderDitResult();
    }

    function ditGiveUp() {
        if (ditState.solved || ditState.gaveUp) return;
        ditState.gaveUp = true;
        ditState.currentInput = '';
        setDitFeedback('', false);
        saveDitDraft();
        renderDitStats();
        renderDitGrid();
        updateDitSubmitBtn();
        renderDitResult();
    }

    function ditPlay() {
        const wpm = getDitCurrentWpm();
        if (!ditState.solved && !ditState.gaveUp) {
            ditState.listens++;
            saveDitDraft();
            renderDitStats();
        }
        playText(getDitTarget(), wpm, {
            useVisual: ditState.usedVisual,
            onStart: () => { if ($('dit-stop-btn')) $('dit-stop-btn').disabled = false; },
            onEnd: () => { if ($('dit-stop-btn')) $('dit-stop-btn').disabled = true; }
        });
    }

    function ditShare() {
        const target = getDitTarget();
        const emoji = { exact: '🟩', present: '🟨', absent: '⬛' };
        const header = `📡 MorseWave · #${state.activePuzzleNum} (${state.lang.toUpperCase()}) · ${getDitCurrentWpm()} WPM${ditState.usedVisual ? ' 👁️' : ''}`;
        const gridLines = ditState.guesses.map(g => evaluateGuess(g, target).map(s => emoji[s]).join(''));
        copyToClipboard([header, ...gridLines, 'https://morsewave.ru/daily.php'].join('\n'));
    }

    function loadDitPuzzle() {
        haltAudio();
        const key = getDitKey();
        ditState = loadDitDraft(key);
        const entry = Progress.getDailyDitEntry(key);
        if (entry && entry.solved) {
            ditState.solved = true;
            ditState.usedVisual = !!entry.usedVisual;
            ditState.listens = Math.max(ditState.listens, entry.listens || 0);
            if (!ditState.guesses.length) ditState.guesses = [getDitTarget()];
        }
        setDitFeedback('', false);
        renderDitStats();
        renderDitGrid();
        renderDitKeyboard();
        renderDitResult();
    }

    /* ==================== PHRASE OF THE DAY (MODE 2) ==================== */
    const phraseState = { wpm: 18, listens: 0, answered: false, correct: false, choice: -1, xpAwarded: 0 };

    function getPhraseCorrectIndex(p) {
        if (!p) return 0;
        if (p.answer != null) return p.answer;
        if (p.correct != null) return p.correct;
        if (p.correctIndex != null) return p.correctIndex;
        return 0;
    }

    function loadPhrasePuzzle() {
        haltAudio();
        const entry = Progress.getDailyPhraseEntry(getDitKey());
        phraseState.listens = (entry && Number(entry.listens)) || 0;
        phraseState.answered = !!(entry && entry.answered);
        phraseState.correct = !!(entry && entry.correct);
        phraseState.choice = entry && entry.choice != null ? entry.choice : -1;
        phraseState.xpAwarded = 0;
        if ($('phrase-feedback')) $('phrase-feedback').textContent = '';
        renderPhrase();
    }

    function renderPhrase() {
        const p = getPhrase(state.lang, state.activePuzzleNum);
        if (!p) return;
        const correctIdx = getPhraseCorrectIndex(p);
        if ($('phrase-lang-pill')) $('phrase-lang-pill').textContent = state.lang.toUpperCase();
        if ($('phrase-listens-pill')) {
            $('phrase-listens-pill').textContent = t('daily.phrase_listens', { '{listens}': phraseState.listens });
        }
        if ($('phrase-wpm-range')) $('phrase-wpm-range').value = String(phraseState.wpm);
        if ($('phrase-wpm-value')) $('phrase-wpm-value').textContent = `${phraseState.wpm} WPM`;
        if ($('phrase-question')) $('phrase-question').textContent = p.q || p.question || '';

        const optsEl = $('phrase-options');
        if (optsEl) {
            optsEl.innerHTML = '';
            const letters = 'ABCD';
            (p.options || []).forEach((optText, idx) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'phrase-option-btn';
                const badge = document.createElement('span');
                badge.className = 'phrase-opt-letter';
                badge.textContent = letters[idx] || String(idx + 1);
                const label = document.createElement('span');
                label.textContent = optText;
                btn.append(badge, label);
                if (phraseState.answered) {
                    btn.disabled = true;
                    if (idx === correctIdx) btn.classList.add('correct');
                    else if (idx === phraseState.choice) btn.classList.add('wrong');
                } else {
                    btn.addEventListener('click', () => handlePhraseAnswer(idx));
                }
                optsEl.appendChild(btn);
            });
        }

        const banner = $('phrase-result-banner');
        if (!banner) return;
        if (!phraseState.answered) {
            banner.hidden = true;
            banner.classList.remove('solved', 'loss');
            return;
        }
        banner.hidden = false;
        banner.classList.toggle('solved', phraseState.correct);
        banner.classList.toggle('loss', !phraseState.correct);
        if ($('phrase-result-title')) {
            const ans = (p.options && p.options[correctIdx]) || '';
            $('phrase-result-title').textContent = phraseState.correct
                ? t('daily.phrase_correct')
                : t('daily.phrase_wrong', { '{answer}': ans });
        }
        if ($('phrase-reveal-text')) $('phrase-reveal-text').textContent = p.text || p.phrase || '';
        if ($('phrase-result-sub')) {
            $('phrase-result-sub').textContent = !phraseState.correct ? ''
                : (phraseState.xpAwarded > 0 ? t('daily.dit_solved_xp', { '{xp}': phraseState.xpAwarded }) : t('daily.dit_solved_no_xp'));
        }
    }

    function handlePhraseAnswer(idx) {
        if (phraseState.answered) return;
        const p = getPhrase(state.lang, state.activePuzzleNum);
        if (!p) return;
        const isCorrect = idx === getPhraseCorrectIndex(p);
        const res = Progress.completeDailyPhrase({
            key: getDitKey(), date: getDateForPuzzle(state.activePuzzleNum),
            choice: idx, correct: isCorrect, isArchive: state.isArchive
        });
        phraseState.answered = true;
        phraseState.correct = isCorrect;
        phraseState.choice = idx;
        phraseState.xpAwarded = res ? (res.xpAwarded || 0) : 0;
        renderPhrase();
        renderArchive();
    }

    function phrasePlay() {
        const p = getPhrase(state.lang, state.activePuzzleNum);
        if (!p) return;
        phraseState.listens += 1;
        if ($('phrase-listens-pill')) {
            $('phrase-listens-pill').textContent = t('daily.phrase_listens', { '{listens}': phraseState.listens });
        }
        playText(p.text || p.phrase || '', phraseState.wpm, {
            useVisual: false,
            onStart: () => { if ($('phrase-stop-btn')) $('phrase-stop-btn').disabled = false; },
            onEnd: () => { if ($('phrase-stop-btn')) $('phrase-stop-btn').disabled = true; }
        });
    }

    function phraseShare() {
        const header = `📡 MorseWave · #${state.activePuzzleNum} (${state.lang.toUpperCase()}) · ${phraseState.wpm} WPM`;
        const status = phraseState.correct ? '✅' : '❌';
        copyToClipboard([header, status, 'https://morsewave.ru/daily.php?mode=phrase'].join('\n'));
    }

    /* ==================== ARCHIVE, META BAR & NAVIGATION ==================== */
    function renderArchive() {
        const grid = $('daily-archive-grid');
        if (!grid) return;
        const todayNum = getTodayInfo().puzzleNum;
        const minNum = Math.max(1, todayNum - 29);
        grid.innerHTML = '';

        for (let num = todayNum; num >= minNum; num--) {
            const key = `${state.lang}_${num}`;
            let solved = false;
            let wrong = false;
            if (state.mode === 'phrase') {
                const e = Progress.getDailyPhraseEntry(key);
                solved = !!(e && e.answered && e.correct);
                wrong = !!(e && e.answered && !e.correct);
            } else {
                const e = Progress.getDailyDitEntry(key);
                solved = !!(e && e.solved);
            }
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'archive-day-btn'
                + (solved ? ' solved' : '')
                + (wrong ? ' wrong' : '')
                + (num === state.activePuzzleNum ? ' active' : '');
            const status = document.createElement('span');
            status.className = 'archive-day-status';
            status.textContent = solved ? '✅' : (wrong ? '❌' : '·');
            btn.append(`#${num} `, status);
            btn.addEventListener('click', () => {
                state.activePuzzleNum = num;
                state.isArchive = num !== todayNum;
                updateMetaBar();
                loadDitPuzzle();
                loadPhrasePuzzle();
                renderArchive();
            });
            grid.appendChild(btn);
        }
    }

    function updateCountdown() {
        const el = $('daily-countdown');
        if (!el) return;
        const sec = Math.max(0, Math.floor(msUntilMidnight() / 1000));
        const pad = n => String(n).padStart(2, '0');
        const hhmmss = `${pad(Math.floor(sec / 3600))}:${pad(Math.floor((sec % 3600) / 60))}:${pad(sec % 60)}`;
        el.textContent = t('daily.next_puzzle_in', { '{time}': hhmmss });
    }

    function updateMetaBar() {
        if ($('daily-puzzle-badge')) $('daily-puzzle-badge').textContent = t('daily.puzzle_num', { '{num}': state.activePuzzleNum });
        if ($('daily-archive-badge')) $('daily-archive-badge').hidden = !state.isArchive;
        if ($('daily-back-today-btn')) $('daily-back-today-btn').hidden = !state.isArchive;
        updateCountdown();
    }

    function switchMode(mode) {
        state.mode = mode === 'phrase' ? 'phrase' : 'dit';
        haltAudio();
        document.querySelectorAll('[data-daily-mode]').forEach(el => {
            const active = el.dataset.dailyMode === state.mode;
            el.classList.toggle('active', active);
            el.setAttribute('aria-selected', String(active));
        });
        if ($('daily-dit-section')) $('daily-dit-section').classList.toggle('hidden', state.mode !== 'dit');
        if ($('daily-phrase-section')) $('daily-phrase-section').classList.toggle('hidden', state.mode !== 'phrase');
        try {
            const url = new URL(window.location.href);
            if (state.mode === 'phrase') url.searchParams.set('mode', 'phrase');
            else url.searchParams.delete('mode');
            history.replaceState(null, '', url.toString());
        } catch (_) {}
        renderArchive();
    }

    function switchLang(lang) {
        state.lang = lang === 'en' ? 'en' : 'ru';
        haltAudio();
        document.querySelectorAll('[data-dict-lang]').forEach(el => {
            el.classList.toggle('active', el.dataset.dictLang === state.lang);
        });
        loadDitPuzzle();
        loadPhrasePuzzle();
        renderArchive();
    }

    /* ==================== EVENTS & INIT ==================== */
    document.addEventListener('keydown', e => {
        if (state.mode !== 'dit' || e.ctrlKey || e.metaKey || e.altKey) return;
        const active = document.activeElement;
        const tag = active ? active.tagName : '';
        if (tag === 'TEXTAREA' || (tag === 'INPUT' && !['checkbox', 'range', 'button'].includes(active.type))) return;
        if (e.key === 'Backspace') { e.preventDefault(); ditBackspace(); }
        else if (e.key === 'Enter') { e.preventDefault(); ditSubmitGuess(); }
        else if (e.key === ' ') { e.preventDefault(); ditPlay(); }
        else if (/^[a-zA-Zа-яА-ЯёЁ]$/.test(e.key)) { e.preventDefault(); ditAddChar(e.key); }
    });

    document.addEventListener('visibilitychange', () => { if (document.hidden) haltAudio(); });
    window.addEventListener('beforeunload', haltAudio);

    document.addEventListener('DOMContentLoaded', () => {
        if ($('dit-play-btn')) $('dit-play-btn').addEventListener('click', e => {
            e.currentTarget.blur();
            ditPlay();
        });
        if ($('dit-stop-btn')) $('dit-stop-btn').addEventListener('click', e => {
            e.currentTarget.blur();
            haltAudio();
        });
        if ($('dit-giveup-btn')) $('dit-giveup-btn').addEventListener('click', ditGiveUp);
        if ($('dit-share-btn')) $('dit-share-btn').addEventListener('click', ditShare);
        if ($('dit-wpm-range')) $('dit-wpm-range').addEventListener('input', e => {
            ditState.startWpm = Number(e.target.value) || 25;
            saveDitDraft();
            renderDitStats();
        });
        if ($('dit-visual-toggle')) {
            $('dit-visual-toggle').addEventListener('click', e => e.currentTarget.blur());
            $('dit-visual-toggle').addEventListener('change', e => {
                ditState.usedVisual = !!e.target.checked;
                saveDitDraft();
                renderDitStats();
                e.target.blur();
            });
        }
        if ($('dit-keyboard')) $('dit-keyboard').addEventListener('click', e => {
            const keyBtn = e.target.closest('.kb-key, .kb-submit-btn');
            if (keyBtn) keyBtn.blur();
        });

        if ($('phrase-play-btn')) $('phrase-play-btn').addEventListener('click', phrasePlay);
        if ($('phrase-stop-btn')) $('phrase-stop-btn').addEventListener('click', haltAudio);
        if ($('phrase-share-btn')) $('phrase-share-btn').addEventListener('click', phraseShare);
        if ($('phrase-wpm-range')) $('phrase-wpm-range').addEventListener('input', e => {
            phraseState.wpm = Number(e.target.value) || 18;
            if ($('phrase-wpm-value')) $('phrase-wpm-value').textContent = `${phraseState.wpm} WPM`;
        });

        if ($('daily-back-today-btn')) $('daily-back-today-btn').addEventListener('click', () => {
            state.activePuzzleNum = getTodayInfo().puzzleNum;
            state.isArchive = false;
            updateMetaBar();
            loadDitPuzzle();
            loadPhrasePuzzle();
            renderArchive();
        });

        document.querySelectorAll('[data-daily-mode]').forEach(el => {
            el.addEventListener('click', () => switchMode(el.dataset.dailyMode));
        });
        document.querySelectorAll('[data-dict-lang]').forEach(el => {
            el.addEventListener('click', () => switchLang(el.dataset.dictLang));
        });

        switchMode(state.mode);
        switchLang(state.lang);
        updateMetaBar();
        setInterval(updateCountdown, 1000);
    });
})();
