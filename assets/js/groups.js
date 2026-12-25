(function () {
    const groupsModeEl = document.getElementById('groups-mode');
    const wordsModeEl = document.getElementById('words-mode');
    const abbrevModeEl = document.getElementById('abbrev-mode');
    let abbrevModeActive = false;

    document.querySelectorAll('.mode-switch .chip').forEach(chip => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('.mode-switch .chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            const mode = chip.dataset.mode;
            groupsModeEl.style.display = mode === 'groups' ? 'block' : 'none';
            wordsModeEl.style.display = mode === 'words' ? 'block' : 'none';
            abbrevModeEl.style.display = mode === 'abbrev' ? 'block' : 'none';
            abbrevModeActive = mode === 'abbrev';
            if (abbrevModeActive) initAbbrevGrid();
            // Уход со вкладки не должен оставлять звук играть в фоне
            if (mode !== 'abbrev') {
                haltAbbrev();
                abbrevStartBtn.style.display = 'inline-flex';
                abbrevStopBtn.style.display = 'none';
            }
            if (mode !== 'words') haltWords();
            if (mode !== 'groups') {
                qrqStopRequested = true;
                if (qrqAudio) { qrqAudio.stop(); qrqAudio = null; }
            } else {
                if (typeof updateBufferDepthOptions === 'function') updateBufferDepthOptions(groupLen);
            }
        });
    });

    const setupPanel = document.getElementById('setup-panel');
    const sessionPanel = document.getElementById('session-panel');
    const resultPanel = document.getElementById('result-panel');
    const groupIndexEl = document.getElementById('group-index');
    const groupTotalEl = document.getElementById('group-total');
    const answerInput = document.getElementById('groups-answer');
    const feedbackEl = document.getElementById('groups-feedback');
    const signalLine = new SignalLine(document.getElementById('groups-signal'));
    wireSignalVisibilityToggle(document.getElementById('groups-signal-toggle'), document.getElementById('groups-signal'));
    const lamp = new MorseLamp(document.getElementById('groups-lamp'));

    const wpmSlider = document.getElementById('groups-wpm');
    const wpmValue = document.getElementById('groups-wpm-value');
    const wpmCpm = document.getElementById('groups-wpm-cpm');
    const wpmControl = document.getElementById('groups-wpm-control');
    const examSpeedNote = document.getElementById('groups-exam-speed-note');
    const fwEnabled = document.getElementById('groups-farnsworth-enabled');
    const fwWrap = document.getElementById('groups-farnsworth-wrap');
    const fwSlider = document.getElementById('groups-farnsworth');
    const fwValue = document.getElementById('groups-farnsworth-value');
    const fwPanel = document.getElementById('groups-farnsworth-panel');

    const dynamicSpeedCheckbox = document.getElementById('groups-dynamic-speed-enabled');
    const dynamicSpeedWrap = document.getElementById('groups-dynamic-speed-wrap');
    const liveWpmBadge = document.getElementById('groups-live-wpm-badge');
    const liveWpmEl = document.getElementById('groups-live-wpm');
    const dynamicSpeedResultBlock = document.getElementById('groups-dynamic-speed-result-block');
    const dynStartWpmEl = document.getElementById('groups-dyn-start-wpm');
    const dynPeakWpmEl = document.getElementById('groups-dyn-peak-wpm');
    const dynFinalWpmEl = document.getElementById('groups-dyn-final-wpm');
    const dynSvg = document.getElementById('groups-dyn-svg');

    if (dynamicSpeedCheckbox) {
        const savedDyn = localStorage.getItem('morse_groups_dynamic_speed');
        if (savedDyn !== null) {
            dynamicSpeedCheckbox.checked = (savedDyn === '1');
        }
        dynamicSpeedCheckbox.addEventListener('change', () => {
            localStorage.setItem('morse_groups_dynamic_speed', dynamicSpeedCheckbox.checked ? '1' : '0');
        });
    }

    function updateFarnsworthVisibility() {
        const on = fwEnabled && fwEnabled.checked;
        if (fwPanel) fwPanel.style.display = on ? 'block' : 'none';
    }

    let groupLen = 3;
    const savedGroupLen = localStorage.getItem('morse_groups_len');
    if (savedGroupLen) {
        const parsedLen = parseInt(savedGroupLen, 10);
        if ([2, 3, 4, 5].includes(parsedLen)) groupLen = parsedLen;
        document.querySelectorAll('#length-chips .chip').forEach(c => {
            c.classList.toggle('active', parseInt(c.dataset.len, 10) === groupLen);
        });
    }

    let charsetKey = 'letters';
    let session = null;
    let isDailyChallenge = false;
    let dailyRequired = null;

    function updateDailyBanner() {
        if (!isDailyChallenge || !dailyRequired) return;
        const banner = document.getElementById('groups-daily-banner');
        if (!banner) return;
        
        const countInput = document.getElementById('groups-count');
        const count = countInput ? parseInt(countInput.value, 10) : 0;
        const wpm = parseInt(wpmSlider.value, 10);
        
        const matchesRequirement = count === dailyRequired.count
            && groupLen === dailyRequired.len
            && wpm === dailyRequired.wpm;
            
        if (matchesRequirement) {
            banner.className = 'feedback show ok mt-2';
            banner.textContent = t('js.groups.daily_banner');
        } else {
            banner.className = 'feedback show bad mt-2';
            banner.textContent = t('js.groups.daily_mismatch', {
                '{count}': dailyRequired.count,
                '{len}': dailyRequired.len,
                '{wpm}': dailyRequired.wpm,
            });
        }
    }

    let currentSubmode = 'training'; // 'training' | 'pairs' | 'qrq' | 'exam'
    let pendingExamMode = false;
    let selectedPairKey = 'SH';
    let selectedPairStage = 1;
    let pairsCharsetKey = localStorage.getItem('morse_pairs_charset') || 'latin';
    let userHasChosenPair = false;
    let qrqStopRequested = false;
    let qrqSessionActive = false;
    let qrqAudio = null;
    let currentAudio = null;

    function getPairsCpmType() {
        const chars = (typeof getSelectedPairChars === 'function') ? getSelectedPairChars() : { a: 'S', b: 'H' };
        const a = chars.a || '';
        const b = chars.b || '';
        const hasDigitsInPair = /[0-9]/.test(a) || /[0-9]/.test(b);
        const hasLettersInPair = /[A-Za-zА-Яа-яЁё]/.test(a) || /[A-Za-zА-Яа-яЁё]/.test(b);

        if (pairsCharsetKey === 'digits') return 'digits';
        if (pairsCharsetKey === 'mixed' || pairsCharsetKey === 'cyrillic_digits') return 'mixed';
        if (pairsCharsetKey === 'latin' || pairsCharsetKey === 'cyrillic' || pairsCharsetKey === 'letters') {
            if (hasDigitsInPair && hasLettersInPair) return 'mixed';
            if (hasDigitsInPair) return 'mixed';
            return 'letters';
        }
        if (hasDigitsInPair && hasLettersInPair) return 'mixed';
        if (hasDigitsInPair) return 'digits';
        return 'letters';
    }

    function getGroupsCpmType() {
        if (currentSubmode === 'pairs') {
            return getPairsCpmType();
        }
        if (currentSubmode === 'abbrev' || currentSubmode === 'words') {
            return 'letters';
        }
        if (currentSubmode === 'exam') {
            return 'letters';
        }
        if (charsetKey === 'digits') return 'digits';
        if (charsetKey === 'mixed' || charsetKey === 'cyrillic_digits') return 'mixed';
        if (charsetKey === 'letters' || charsetKey === 'latin' || charsetKey === 'cyrillic') return 'letters';
        if (typeof getCharset === 'function') {
            try {
                const set = getCharset();
                const hasD = set.some(c => /[0-9]/.test(c));
                const hasL = set.some(c => /[A-Za-zА-Яа-яЁё]/.test(c));
                if (hasD && hasL) return 'mixed';
                if (hasD) return 'digits';
            } catch (_) {}
        }
        return 'letters';
    }

    function updateGroupsCpmHint() {
        const type = getGroupsCpmType();
        if (wpmCpm && typeof cpmHintText === 'function') {
            wpmCpm.textContent = cpmHintText(wpmSlider.value, type);
            wpmCpm.dataset.cpmType = type;
        }
        const fwValCpm = document.getElementById('groups-farnsworth-cpm');
        if (fwValCpm && fwSlider && typeof cpmHintText === 'function') {
            fwValCpm.textContent = cpmHintText(fwSlider.value, type);
            fwValCpm.dataset.cpmType = type;
        }
    }

    const bufferCheckbox = document.getElementById('groups-buffer-enabled');
    const bufferPanel = document.getElementById('groups-buffer-panel');
    let selectedBufferDepth = localStorage.getItem('morse_groups_buffer_depth') || 'all';

    function updateBufferTip(depth) {
        const tipEl = document.getElementById('groups-buffer-tip-text');
        if (!tipEl) return;
        if (depth === 'all') {
            tipEl.textContent = '💡 ' + t('groups.buffer_tip_all');
        } else {
            tipEl.textContent = '💡 ' + t('groups.buffer_tip_lag', { '{n}': depth });
        }
    }

    function updateBufferPanelVisibility() {
        if (bufferPanel) {
            bufferPanel.style.display = (bufferCheckbox && bufferCheckbox.checked) ? 'block' : 'none';
        }
    }

    if (bufferCheckbox) {
        const savedBufferEnabled = localStorage.getItem('morse_groups_buffer_enabled');
        if (savedBufferEnabled !== null) {
            bufferCheckbox.checked = (savedBufferEnabled === 'true');
        }
        updateBufferPanelVisibility();
        bufferCheckbox.addEventListener('change', () => {
            localStorage.setItem('morse_groups_buffer_enabled', bufferCheckbox.checked);
            updateBufferPanelVisibility();
        });
    }

    const paperCheckbox = document.getElementById('groups-paper-enabled');
    const paperPanel = document.getElementById('groups-paper-panel');
    const paperGapSlider = document.getElementById('groups-paper-gap');
    const paperGapValue = document.getElementById('groups-paper-gap-value');
    const bufferLabel = document.getElementById('groups-buffer-label');
    const paperSessionDisplay = document.getElementById('paper-session-display');
    const paperStatusMsg = document.getElementById('paper-status-msg');
    const paperSubMsg = document.getElementById('paper-sub-msg');
    const paperProgressWrap = document.getElementById('paper-progress-wrap');
    const paperProgressBar = document.getElementById('paper-progress-bar');
    const paperControlsRow = document.getElementById('paper-controls-row');
    const paperStopBtn = document.getElementById('paper-stop-btn');
    const paperResultBlock = document.getElementById('paper-result-block');
    const paperRadiogramText = document.getElementById('paper-radiogram-text');
    const paperCopyBtn = document.getElementById('paper-copy-btn');

    let paperSleepResolve = null;
    let paperSleepTimer = null;

    function cancelPaperSleep() {
        if (paperSleepTimer) {
            clearInterval(paperSleepTimer);
            paperSleepTimer = null;
        }
        if (paperSleepResolve) {
            const r = paperSleepResolve;
            paperSleepResolve = null;
            r();
        }
        if (paperProgressWrap) {
            paperProgressWrap.style.display = 'none';
        }
    }

    function updatePaperPanelVisibility() {
        const isPaper = paperCheckbox && paperCheckbox.checked;
        if (paperPanel) {
            paperPanel.style.display = isPaper ? 'block' : 'none';
        }
        if (bufferCheckbox) {
            bufferCheckbox.disabled = isPaper;
            if (bufferLabel) bufferLabel.style.opacity = isPaper ? '0.5' : '1';
        }
        if (isPaper && bufferPanel) {
            bufferPanel.style.display = 'none';
        } else if (!isPaper) {
            updateBufferPanelVisibility();
        }
    }

    if (paperCheckbox) {
        const savedPaperEnabled = localStorage.getItem('morse_groups_paper_enabled');
        if (savedPaperEnabled !== null) {
            paperCheckbox.checked = (savedPaperEnabled === 'true');
        }
        updatePaperPanelVisibility();
        paperCheckbox.addEventListener('change', () => {
            localStorage.setItem('morse_groups_paper_enabled', paperCheckbox.checked);
            updatePaperPanelVisibility();
        });
    }

    if (paperGapSlider) {
        const savedPaperGap = localStorage.getItem('morse_groups_paper_gap');
        if (savedPaperGap) {
            paperGapSlider.value = savedPaperGap;
            if (paperGapValue) paperGapValue.textContent = parseFloat(savedPaperGap).toFixed(1);
        }
        paperGapSlider.addEventListener('input', () => {
            if (paperGapValue) paperGapValue.textContent = parseFloat(paperGapSlider.value).toFixed(1);
        });
        paperGapSlider.addEventListener('change', () => {
            localStorage.setItem('morse_groups_paper_gap', paperGapSlider.value);
        });
    }

    function updateBufferDepthOptions(len) {
        const maxNumericDepth = Math.max(1, len - 1);
        document.querySelectorAll('#buffer-depth-chips .chip').forEach(chip => {
            const d = chip.dataset.depth;
            if (d === 'all') {
                chip.style.display = 'inline-flex';
            } else {
                const num = parseInt(d, 10);
                chip.style.display = (num <= maxNumericDepth) ? 'inline-flex' : 'none';
            }
        });

        if (selectedBufferDepth !== 'all') {
            const currentNum = parseInt(selectedBufferDepth, 10);
            if (isNaN(currentNum) || currentNum > maxNumericDepth) {
                selectedBufferDepth = 'all';
                localStorage.setItem('morse_groups_buffer_depth', 'all');
            }
        }
        document.querySelectorAll('#buffer-depth-chips .chip').forEach(c => {
            c.classList.toggle('active', c.dataset.depth === selectedBufferDepth);
        });
        updateBufferTip(selectedBufferDepth);
    }

    document.querySelectorAll('#buffer-depth-chips .chip').forEach(chip => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('#buffer-depth-chips .chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            selectedBufferDepth = chip.dataset.depth;
            localStorage.setItem('morse_groups_buffer_depth', selectedBufferDepth);
            updateBufferTip(selectedBufferDepth);
        });
    });

    updateBufferDepthOptions(groupLen);
    
    const vkbEl = document.getElementById('groups-vkb');
    let vkb = null;
    if (window.matchMedia('(pointer: coarse)').matches) {
        document.body.classList.add('groups-touch');
    }
    const groupsStopBtnMobile = document.getElementById('groups-stop-btn-mobile');
    function isCyrillicSession(overrideKey, overrideCharset) {
        // 1. Explicit override (e.g. from startSession or explicit caller):
        // Always determine layout strictly from the requested charset
        if (overrideKey !== undefined || overrideCharset !== undefined) {
            const key = overrideKey || charsetKey;
            if (key === 'cyrillic' || key === 'cyrillic_digits') return true;
            if (key === 'learned') {
                const la = localStorage.getItem('morse_groups_learned_alphabet') || 'latin';
                return la === 'cyrillic';
            }
            if (key === 'custom') {
                if (overrideCharset && Array.isArray(overrideCharset)) {
                    return overrideCharset.some(ch => /[А-ЯЁ]/.test(ch));
                }
                const ci = document.getElementById('custom-charset-input');
                if (ci) {
                    const raw = ci.value.toUpperCase();
                    return /[А-ЯЁ]/.test(raw);
                }
            }
            return false;
        }

        // 2. Active running session: only consult session.isCyrillic if session is currently active
        const sessionActive = session && !session.finished && !session.examStopped && !session.paperStopped
            && sessionPanel && sessionPanel.style.display !== 'none';
        if (sessionActive && typeof session.isCyrillic === 'boolean') {
            return session.isCyrillic;
        }

        // 3. Exam submode in groups is always Latin mixed 5-char groups
        if (currentSubmode === 'exam') {
            return false;
        }

        // 4. Pairs submode
        if (currentSubmode === 'pairs') {
            if (pairsCharsetKey === 'cyrillic' || pairsCharsetKey === 'cyrillic_digits') return true;
            if (pairsCharsetKey === 'latin' || pairsCharsetKey === 'mixed' || pairsCharsetKey === 'digits') return false;
            const pairChars = (typeof getSelectedPairChars === 'function') ? getSelectedPairChars() : null;
            if (pairChars && (/[А-ЯЁ]/.test(pairChars.a || '') || /[А-ЯЁ]/.test(pairChars.b || ''))) return true;
            return false;
        }

        // 5. Training / QRQ / setup mode: dynamically determine from selected charsetKey
        const key = charsetKey;
        if (key === 'cyrillic' || key === 'cyrillic_digits') return true;
        if (key === 'learned') {
            const la = localStorage.getItem('morse_groups_learned_alphabet') || 'latin';
            return la === 'cyrillic';
        }
        if (key === 'custom') {
            const ci = document.getElementById('custom-charset-input');
            if (ci) {
                const raw = ci.value.toUpperCase();
                return /[А-ЯЁ]/.test(raw);
            }
        }
        return false;
    }

    window.isGroupsCyrillic = function() {
        return isCyrillicSession();
    };

    function updateInputLayoutState() {
        const isCyr = isCyrillicSession();
        const aInput = document.getElementById('groups-answer');
        const eInput = document.getElementById('exam-answer');
        const wInput = document.getElementById('words-answer');
        if (aInput) aInput.dataset.layout = isCyr ? 'cyrillic' : 'latin';
        if (eInput) eInput.dataset.layout = 'latin';
        if (wInput) wInput.dataset.layout = 'latin';
    }
    updateInputLayoutState();

    function renderVkb(inputEl, isExam) {
        if (typeof VirtualKeyboard !== 'undefined' && vkbEl) {
            const hasPunctuation = (charsetKey === 'koch') || (charsetKey === 'custom' && customInput && /[.?]/.test(customInput.value));
            const isCyr = isCyrillicSession();
            let layout = isCyr ? 'cyrillic' : 'qwerty';
            if (currentSubmode === 'pairs') {
                if (pairsCharsetKey === 'digits') {
                    layout = 'numeric';
                }
            } else if (charsetKey === 'digits') {
                layout = 'numeric';
            }
            vkb = new VirtualKeyboard(vkbEl, inputEl, {
                showSpace: isExam,
                showPunctuation: hasPunctuation,
                layout: layout,
                hideBackspace: !isExam
            });
        }
    }
    let isPlaying = false;
    const replayBtn = document.getElementById('replay-btn');

    // Восстанавливаем сохраненную скорость и группы
    const savedWpm = localStorage.getItem('morse_groups_wpm');
    if (savedWpm) {
        wpmSlider.value = savedWpm;
        wpmValue.textContent = savedWpm;
        updateGroupsCpmHint();
    }

    const groupsCountEl = document.getElementById('groups-count');
    const savedCount = localStorage.getItem('morse_groups_count');
    if (savedCount && groupsCountEl) {
        groupsCountEl.value = savedCount;
    }
    if (groupsCountEl) {
        groupsCountEl.addEventListener('change', () => {
            localStorage.setItem('morse_groups_count', groupsCountEl.value);
            updateDailyBanner();
        });
    }

    const savedFwEnabled = localStorage.getItem('morse_groups_fw_enabled');
    if (savedFwEnabled !== null && fwEnabled) {
        fwEnabled.checked = savedFwEnabled === 'true';
    }
    updateFarnsworthVisibility();

    const savedFwWpm = localStorage.getItem('morse_groups_fw_wpm');
    if (savedFwWpm) {
        fwSlider.value = savedFwWpm;
        fwValue.textContent = savedFwWpm;
        updateGroupsCpmHint();
    }

    wpmSlider.addEventListener('input', () => { 
        wpmValue.textContent = wpmSlider.value; 
        updateGroupsCpmHint(); 
        localStorage.setItem('morse_groups_wpm', wpmSlider.value);
        updateDailyBanner();
        updateQrqUI();
    });
    fwSlider.addEventListener('input', () => { 
        fwValue.textContent = fwSlider.value; 
        updateGroupsCpmHint();
        localStorage.setItem('morse_groups_fw_wpm', fwSlider.value);
    });
    if (fwEnabled) {
        fwEnabled.addEventListener('change', () => {
            updateFarnsworthVisibility();
            updateGroupsCpmHint();
            localStorage.setItem('morse_groups_fw_enabled', fwEnabled.checked);
        });
    }

    document.querySelectorAll('#length-chips .chip').forEach(chip => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('#length-chips .chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            groupLen = parseInt(chip.dataset.len, 10);
            localStorage.setItem('morse_groups_len', groupLen);
            updateDailyBanner();
            updateBufferDepthOptions(groupLen);
        });
    });
    const customInput = document.getElementById('custom-charset-input');
    const customHint = document.getElementById('custom-charset-hint');
    const customConflict = document.getElementById('custom-charset-conflict');
    const kochHint = document.getElementById('koch-charset-hint');
    const learnedPanel = document.getElementById('learned-charset-panel');
    const learnedNoneWarning = document.getElementById('learned-none-warning');
    const learnedNoneTitle = document.getElementById('learned-none-title');
    const learnedNoneText = document.getElementById('learned-none-text');
    const learnedNoneLink = document.getElementById('learned-none-link');
    const learnedCharsPreview = document.getElementById('learned-chars-preview');
    const learnedCharsText = document.getElementById('learned-chars-text');
    const learnedLatinCount = document.getElementById('learned-latin-count');
    const learnedCyrillicCount = document.getElementById('learned-cyrillic-count');
    const chipLearnedLatin = document.getElementById('chip-learned-latin');
    const chipLearnedCyrillic = document.getElementById('chip-learned-cyrillic');

    let learnedAlphabet = localStorage.getItem('morse_groups_learned_alphabet') || 'latin';

    function updateKochHint() {
        const kochHintText = document.getElementById('koch-charset-text');
        if (!kochHintText) return;
        const state = Progress.load();
        const level = Math.min(Math.max(2, state.kochLevel || 2), KOCH_ORDER.length);
        const chars = KOCH_ORDER.slice(0, level).join(' ');
        kochHintText.textContent = t('groups.koch_hint', { '{level}': level, '{chars}': chars });
    }

    const kochChip = document.querySelector('#charset-chips .chip[data-set="koch"]');
    if (kochChip) {
        const state = Progress.load();
        const level = Math.min(Math.max(2, state.kochLevel || 2), KOCH_ORDER.length);
        kochChip.textContent = `${t('groups.set_koch')} (${level})`;
    }

    function updateLearnedPanel() {
        if (!learnedPanel) return;
        const state = Progress.load();
        const latinChars = (state.learnedLetters || []).filter(ch => !ch.startsWith(CYRILLIC_PREFIX) && /^[A-Z]$/.test(ch));
        const cyrillicChars = (state.learnedLetters || []).filter(ch => ch.startsWith(CYRILLIC_PREFIX)).map(ch => ch.replace(CYRILLIC_PREFIX, ''));

        if (learnedLatinCount) learnedLatinCount.textContent = latinChars.length;
        if (learnedCyrillicCount) learnedCyrillicCount.textContent = cyrillicChars.length;

        if (chipLearnedLatin) chipLearnedLatin.classList.toggle('active', learnedAlphabet === 'latin');
        if (chipLearnedCyrillic) chipLearnedCyrillic.classList.toggle('active', learnedAlphabet === 'cyrillic');

        const isCyr = (learnedAlphabet === 'cyrillic');
        const count = isCyr ? cyrillicChars.length : latinChars.length;
        const chars = isCyr ? cyrillicChars : latinChars;
        const startBtn = document.getElementById('start-session');

        if (count === 0) {
            if (learnedNoneWarning) {
                learnedNoneWarning.style.display = 'block';
                if (learnedNoneTitle) learnedNoneTitle.textContent = t('groups.learned_none_title');
                if (learnedNoneText) learnedNoneText.textContent = isCyr ? t('groups.learned_none_cyrillic') : t('groups.learned_none_latin');
                if (learnedNoneLink) learnedNoneLink.href = isCyr ? 'learn.php?tab=cyrillic' : 'learn.php';
            }
            if (learnedCharsPreview) learnedCharsPreview.style.display = 'none';
            if (startBtn && charsetKey === 'learned' && currentSubmode === 'training') startBtn.disabled = true;
        } else {
            if (learnedNoneWarning) learnedNoneWarning.style.display = 'none';
            if (learnedCharsPreview) {
                learnedCharsPreview.style.display = 'block';
                if (learnedCharsText) learnedCharsText.textContent = chars.join(' ') + ` (${count})`;
            }
            if (startBtn && charsetKey === 'learned') startBtn.disabled = false;
        }
        if (typeof updateCharsetSummary === 'function') updateCharsetSummary();
    }

    document.querySelectorAll('#learned-alphabet-chips .chip').forEach(chip => {
        chip.addEventListener('click', () => {
            learnedAlphabet = chip.dataset.alphabet;
            localStorage.setItem('morse_groups_learned_alphabet', learnedAlphabet);
            updateLearnedPanel();
            updateInputLayoutState();
        });
    });

    function hasAlphabetConflict(text) {
        const raw = text.toUpperCase();
        const hasLatin = /[A-Z]/.test(raw);
        const hasCyrillic = /[А-ЯЁ]/.test(raw);
        return hasLatin && hasCyrillic;
    }

    function parseCustomCharset() {
        if (!customInput) return [];
        const raw = customInput.value.toUpperCase();
        const chars = [...new Set(raw.replace(/[^A-ZА-ЯЁ0-9.?/]/g, ' ').split(/\s+/).filter(Boolean).flatMap(s => s.split('')))];
        return chars.filter(ch => (MORSE_CODE && MORSE_CODE[ch]) || (typeof CYRILLIC_CODE !== 'undefined' && CYRILLIC_CODE[ch]));
    }

    function validateCustomCharset() {
        if (!customInput) return true;
        const conflict = hasAlphabetConflict(customInput.value);
        const startBtn = document.getElementById('start-session');

        if (customConflict) {
            customConflict.style.display = conflict ? 'block' : 'none';
        }

        if (conflict) {
            if (startBtn && charsetKey === 'custom' && currentSubmode === 'training') startBtn.disabled = true;
            return false;
        }

        const parsed = parseCustomCharset();
        const isValid = parsed.length >= 2;
        if (startBtn && charsetKey === 'custom' && currentSubmode === 'training') {
            startBtn.disabled = !isValid;
        }
        if (typeof updateCharsetSummary === 'function') updateCharsetSummary();
        return isValid;
    }

    if (customInput) {
        customInput.addEventListener('input', () => {
            const cleaned = customInput.value.replace(/[^A-Za-zА-Яа-яЁё0-9 .?/-]/g, '');
            if (cleaned !== customInput.value) customInput.value = cleaned;
            validateCustomCharset();
            updateCharsetSummary();
            updateInputLayoutState();
        });
    }

    const charsetCard = document.getElementById('groups-charset-card');
    const charsetHeader = document.getElementById('groups-charset-header');
    const charsetBody = document.getElementById('groups-charset-body');
    const charsetChevron = document.getElementById('groups-charset-chevron');
    const charsetToggleText = document.getElementById('groups-charset-toggle-text');
    const charsetCurrentName = document.getElementById('groups-charset-current-name');
    const charsetCurrentBadge = document.getElementById('groups-charset-current-badge');

    function updateCharsetSummary() {
        if (!charsetCurrentName || !charsetCurrentBadge) return;
        let name = t('groups.set_letters');
        let badge = '26 букв';

        switch (charsetKey) {
            case 'letters':
                name = t('groups.set_letters');
                badge = '26 букв';
                break;
            case 'cyrillic':
                name = t('groups.set_cyrillic');
                badge = '32 буквы';
                break;
            case 'digits':
                name = t('groups.set_digits');
                badge = '10 цифр';
                break;
            case 'mixed':
                name = t('groups.set_mixed');
                badge = '36 знаков';
                break;
            case 'cyrillic_digits':
                name = t('groups.set_cyrillic_digits');
                badge = '42 знака';
                break;
            case 'learned': {
                name = t('groups.set_learned');
                const isCyr = (learnedAlphabet === 'cyrillic');
                const state = Progress.load();
                const total = isCyr
                    ? ((state.learnedLetters || []).filter(ch => ch.startsWith(CYRILLIC_PREFIX)).length)
                    : ((state.learnedLetters || []).filter(ch => !ch.startsWith(CYRILLIC_PREFIX) && /^[A-Z]$/.test(ch)).length);
                badge = (isCyr ? t('groups.learned_cyrillic') : t('groups.learned_latin')) + ' • ' + total;
                break;
            }
            case 'koch': {
                name = t('groups.set_koch');
                const state = Progress.load();
                const lvl = Math.min(Math.max(2, state.kochLevel || 2), KOCH_ORDER.length);
                badge = lvl + ' знаков';
                break;
            }
            case 'custom': {
                name = t('groups.set_custom');
                if (customInput) {
                    const unique = new Set(customInput.value.replace(/[^A-Za-zА-Яа-яЁё0-9 .?/-]/g, '').toUpperCase().split('').filter(c => c && c !== ' '));
                    badge = unique.size > 0 ? (unique.size + ' знаков') : 'настроить';
                } else {
                    badge = 'свой набор';
                }
                break;
            }
        }
        charsetCurrentName.textContent = name;
        charsetCurrentBadge.textContent = badge;
    }

    function toggleCharsetDropdown(forceState) {
        if (!charsetBody) return;
        const willOpen = (typeof forceState === 'boolean') ? forceState : (charsetBody.style.display === 'none');
        charsetBody.style.display = willOpen ? 'block' : 'none';
        if (charsetCard) charsetCard.classList.toggle('is-open', willOpen);
        if (charsetHeader) charsetHeader.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        if (charsetChevron) charsetChevron.textContent = willOpen ? '▴' : '▾';
        if (charsetToggleText) charsetToggleText.textContent = willOpen ? t('groups.collapse_charset') : t('groups.change_charset');
    }

    if (charsetHeader) {
        charsetHeader.addEventListener('click', (e) => {
            if (e.target.closest('#custom-charset-input') || e.target.closest('#learned-alphabet-chips')) return;
            toggleCharsetDropdown();
        });
        charsetHeader.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            if (e.target.closest('#custom-charset-input') || e.target.closest('#learned-alphabet-chips')) return;
            e.preventDefault();
            toggleCharsetDropdown();
        });
    }

    // Дополнительные параметры: аккордеон и индикатор
    const extraToggleBtn = document.getElementById('groups-extra-toggle-btn');
    const extraContent = document.getElementById('groups-extra-content');
    const extraChevron = document.getElementById('groups-extra-chevron');
    const extraActiveDot = document.getElementById('groups-extra-active-dot');

    function updateExtraActiveDot() {
        const fw = document.getElementById('groups-farnsworth-enabled');
        const buf = document.getElementById('groups-buffer-enabled');
        const paper = document.getElementById('groups-paper-enabled');
        const readyEl = document.getElementById('groups-ready-signal-enabled');
        const audioSettings = (typeof AudioSettings !== 'undefined') ? AudioSettings.load() : null;
        const isNoise = !!(audioSettings && audioSettings.noiseLevel > 0);
        const isReady = !!(readyEl && readyEl.checked);
        const isActive = !!((fw && fw.checked) || (buf && buf.checked) || (paper && paper.checked) || isNoise || isReady);
        if (extraActiveDot) extraActiveDot.style.display = isActive ? 'inline-block' : 'none';
        return isActive;
    }

    if (extraToggleBtn && extraContent) {
        extraToggleBtn.addEventListener('click', () => {
            const isOpen = (extraContent.style.display !== 'none');
            extraContent.style.display = isOpen ? 'none' : 'block';
            if (extraChevron) extraChevron.textContent = isOpen ? '▾' : '▴';
            extraToggleBtn.classList.toggle('is-open', !isOpen);
            extraToggleBtn.setAttribute('aria-expanded', isOpen ? 'false' : 'true');
        });
    }

    const readySignalEl = document.getElementById('groups-ready-signal-enabled');
    const groupsToneFreq = document.getElementById('groups-tone-freq');
    const groupsToneFreqVal = document.getElementById('groups-tone-freq-value');
    const groupsExamToneFreq = document.getElementById('groups-exam-tone-freq');
    const groupsExamToneFreqVal = document.getElementById('groups-exam-tone-freq-value');
    const groupsVolume = document.getElementById('groups-volume');
    const groupsVolumeVal = document.getElementById('groups-volume-value');
    const groupsCwNoiseChips = document.querySelectorAll('#groups-cw-noise-chips .chip');

    function syncToneFreqSliders(freq) {
        const f = Math.max(300, Math.min(1000, parseInt(freq, 10) || 600));
        if (groupsToneFreq && groupsToneFreqVal) {
            groupsToneFreq.value = f;
            groupsToneFreqVal.textContent = f;
        }
        if (groupsExamToneFreq && groupsExamToneFreqVal) {
            groupsExamToneFreq.value = f;
            groupsExamToneFreqVal.textContent = f;
        }
    }

    if (typeof AudioSettings !== 'undefined') {
        const audioSettings = AudioSettings.load();
        if (readySignalEl) {
            readySignalEl.checked = !!audioSettings.readySignal;
            readySignalEl.addEventListener('change', () => {
                const s = AudioSettings.load();
                s.readySignal = readySignalEl.checked;
                AudioSettings.save(s);
                localStorage.setItem('morsewave_ready_signal_user_set', '1');
                updateExtraActiveDot();
            });
        }
        if (groupsToneFreq && groupsToneFreqVal) {
            groupsToneFreq.value = audioSettings.freq || 600;
            groupsToneFreqVal.textContent = audioSettings.freq || 600;
            groupsToneFreq.addEventListener('input', () => {
                const s = AudioSettings.load();
                s.freq = parseInt(groupsToneFreq.value, 10);
                AudioSettings.save(s);
                syncToneFreqSliders(s.freq);
            });
        }
        if (groupsExamToneFreq && groupsExamToneFreqVal) {
            const initialExamFreq = audioSettings.freq || 600;
            syncToneFreqSliders(initialExamFreq);
            groupsExamToneFreq.addEventListener('input', () => {
                const s = AudioSettings.load();
                s.freq = parseInt(groupsExamToneFreq.value, 10);
                AudioSettings.save(s);
                syncToneFreqSliders(s.freq);
            });
        }
        if (groupsVolume && groupsVolumeVal) {
            groupsVolume.value = audioSettings.volume ?? 80;
            groupsVolumeVal.textContent = groupsVolume.value;
            groupsVolume.addEventListener('input', () => {
                const val = parseInt(groupsVolume.value, 10);
                groupsVolumeVal.textContent = val;
                if (typeof setGlobalVolume === 'function') {
                    setGlobalVolume(val);
                } else {
                    const s = AudioSettings.load();
                    s.volume = val;
                    AudioSettings.save(s);
                }
            });
            window.addEventListener('morse:volume-change', (e) => {
                if (e.detail && typeof e.detail.volume === 'number') {
                    groupsVolume.value = e.detail.volume;
                    groupsVolumeVal.textContent = e.detail.volume;
                }
            });
        }
        if (groupsCwNoiseChips.length) {
            const currentNoise = audioSettings.noiseLevel || 0;
            groupsCwNoiseChips.forEach(c => c.classList.toggle('active', parseFloat(c.dataset.noise) === currentNoise));
            groupsCwNoiseChips.forEach(chip => {
                chip.addEventListener('click', () => {
                    groupsCwNoiseChips.forEach(c => c.classList.remove('active'));
                    chip.classList.add('active');
                    const s = AudioSettings.load();
                    s.noiseLevel = parseFloat(chip.dataset.noise) || 0;
                    AudioSettings.save(s);
                    if (window.__morseSharedAudioCtx && typeof getSharedMorseAudioBus === 'function') {
                        const bus = getSharedMorseAudioBus(window.__morseSharedAudioCtx);
                        bus.configure({ noiseLevel: s.noiseLevel });
                        if (bus.isSessionNoiseActive()) {
                            bus.setNoiseLevel(s.noiseLevel);
                        }
                    }
                    updateExtraActiveDot();
                });
            });
        }
        updateExtraActiveDot();
    }

    [document.getElementById('groups-farnsworth-enabled'),
     document.getElementById('groups-buffer-enabled'),
     document.getElementById('groups-paper-enabled'),
     document.getElementById('groups-ready-signal-enabled')].forEach(el => {
        if (el) el.addEventListener('change', updateExtraActiveDot);
    });

    document.querySelectorAll('#charset-chips .chip').forEach(chip => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('#charset-chips .chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            charsetKey = chip.dataset.set;
            localStorage.setItem('morse_groups_charset', charsetKey);
            updateInputLayoutState();
            const isCustom = charsetKey === 'custom';
            const isKoch = charsetKey === 'koch';
            const isLearned = charsetKey === 'learned';

            if (customInput) customInput.style.display = isCustom ? 'block' : 'none';
            if (customHint) customHint.style.display = isCustom ? 'block' : 'none';
            if (customConflict && !isCustom) customConflict.style.display = 'none';

            if (learnedPanel) learnedPanel.style.display = isLearned ? 'block' : 'none';
            if (isLearned) updateLearnedPanel();

            if (kochHint) {
                kochHint.style.display = isKoch ? 'block' : 'none';
                if (isKoch) updateKochHint();
            }

            const startBtn = document.getElementById('start-session');
            if (!isLearned && !isCustom && startBtn) {
                startBtn.disabled = false;
            }
            if (isCustom) {
                validateCustomCharset();
            }
            updateCharsetSummary();
            updateGroupsCpmHint();
        });
    });

    const savedCharset = localStorage.getItem('morse_groups_charset');
    if (savedCharset) {
        const chip = document.querySelector(`#charset-chips .chip[data-set="${savedCharset}"]`);
        if (chip) chip.click();
    } else {
        updateCharsetSummary();
        updateGroupsCpmHint();
    }

    // Обновляем точку-индикатор доп. параметров, но держим блок свернутым по умолчанию
    updateExtraActiveDot();

    const MIN_LEARNED_FOR_FILTER = 2;

    function getCharset(key = charsetKey) {
        const state = Progress.load();
        switch (key) {
            case 'digits': return '0123456789'.split('');
            case 'mixed': return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('');
            case 'cyrillic': {
                const cyr = (typeof CYRILLIC_LEARNABLE !== 'undefined')
                    ? CYRILLIC_LEARNABLE
                    : ['А','Б','В','Г','Д','Е','Ж','З','И','Й','К','Л','М','Н','О','П','Р','С','Т','У','Ф','Х','Ц','Ч','Ш','Щ','Ы','Ь','Э','Ю','Я'];
                return cyr.slice();
            }
            case 'cyrillic_digits': {
                const cyr = (typeof CYRILLIC_LEARNABLE !== 'undefined')
                    ? CYRILLIC_LEARNABLE
                    : ['А','Б','В','Г','Д','Е','Ж','З','И','Й','К','Л','М','Н','О','П','Р','С','Т','У','Ф','Х','Ц','Ч','Ш','Щ','Ы','Ь','Э','Ю','Я'];
                return cyr.concat('0123456789'.split(''));
            }
            case 'learned': {
                const isCyr = (learnedAlphabet === 'cyrillic');
                const learned = isCyr
                    ? (state.learnedLetters || []).filter(ch => ch.startsWith(CYRILLIC_PREFIX)).map(ch => ch.replace(CYRILLIC_PREFIX, ''))
                    : (state.learnedLetters || []).filter(ch => !ch.startsWith(CYRILLIC_PREFIX) && /^[A-Z]$/.test(ch));
                if (learned.length >= 1) return learned;
                return isCyr
                    ? ((typeof CYRILLIC_LEARNABLE !== 'undefined') ? CYRILLIC_LEARNABLE.slice() : ['А','Б','В'])
                    : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
            }
            case 'koch': {
                const level = Math.min(Math.max(2, state.kochLevel || 2), KOCH_ORDER.length);
                const chars = KOCH_ORDER.slice(0, level);
                return chars.length >= 2 ? chars : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
            }
            case 'custom': {
                const custom = parseCustomCharset();
                return custom.length >= MIN_LEARNED_FOR_FILTER ? custom : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
            }
            case 'letters':
            case 'latin':
            default: return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
        }
    }

    function randomGroup(charset, len) {
        let g = '';
        for (let i = 0; i < len; i++) g += charset[Math.floor(Math.random() * charset.length)];
        return g;
    }

    /**
     * Тот же randomGroup, но с лёгким перекосом вероятности в пользу букв, на
     * которых пользователь чаще ошибается (Progress.groupsLetterScore, 0..1,
     * ниже = слабее). По просьбе владельца (2026-08-02) эффект нарочно
     * мягкий и незаметный — коэффициент 0.5 даёт разброс веса всего 1.0..1.5
     * (самая слабая буква выпадает максимум в полтора раза чаще самой
     * уверенной), никакого доминирования одной буквы в группе. НИКОГДА не
     * зови на экзаменационной сессии — экзамен должен оставаться честно
     * случайным (см. randomGroup выше, которым startSession пользуется для
     * isExam).
     */
    function weightedRandomGroup(charset, len) {
        const weights = charset.map(ch => {
            const key = (typeof progressKeyForChar === 'function') ? progressKeyForChar(ch) : ch;
            return 1 + (1 - Progress.groupsLetterScore(key)) * 0.5;
        });
        const total = weights.reduce((sum, w) => sum + w, 0);
        let g = '';
        for (let i = 0; i < len; i++) {
            let r = Math.random() * total;
            let idx = 0;
            while (idx < charset.length - 1 && r > weights[idx]) {
                r -= weights[idx];
                idx++;
            }
            g += charset[idx];
        }
        return g;
    }

    /**
     * Генератор групп для режима «Лечение пар» (по методике R8OA):
     * - Этап 1: знак pairA частый (40-50%), знак pairB СТРОГО ИСКЛЮЧЕН.
     * - Этап 2: знак pairB частый, знак pairA СТРОГО ИСКЛЮЧЕН.
     * - Этап 3: знаки pairA и pairB оба присутствуют с повышенной частотой (дуэль).
     */
    function generatePairGroups(pairA, pairB, stage, count, len, cKey = pairsCharsetKey) {
        let baseAlphabet = getCharset(cKey).filter(c => c !== pairA && c !== pairB);
        if (!baseAlphabet || baseAlphabet.length === 0) {
            baseAlphabet = getCharset(cKey);
        }

        const groups = [];
        for (let g = 0; g < count; g++) {
            const chars = [];
            const pairTargetCount = Math.min(len - 1, Math.random() < 0.65 ? 2 : 1);

            for (let i = 0; i < len; i++) {
                chars.push(baseAlphabet[Math.floor(Math.random() * baseAlphabet.length)]);
            }

            const positions = [];
            while (positions.length < pairTargetCount) {
                const p = Math.floor(Math.random() * len);
                if (!positions.includes(p)) positions.push(p);
            }

            for (const p of positions) {
                if (stage === 1) {
                    chars[p] = pairA; // B нет вообще
                } else if (stage === 2) {
                    chars[p] = pairB; // A нет вообще
                } else {
                    chars[p] = Math.random() < 0.5 ? pairA : pairB;
                }
            }
            groups.push(chars.join(''));
        }
        return groups;
    }

    function getSelectedPairChars() {
        if (selectedPairKey === 'custom') {
            const inputA = document.getElementById('custom-pair-a');
            const inputB = document.getElementById('custom-pair-b');
            const valA = inputA?.value.toUpperCase().replace(/[^A-Z0-9А-ЯЁ]/g, '') || '';
            const valB = inputB?.value.toUpperCase().replace(/[^A-Z0-9А-ЯЁ]/g, '') || '';
            if (valA && valB) {
                return { a: valA[0], b: valB[0] };
            }
            return { a: valA[0] || 'S', b: valB[0] || 'H' };
        }
        const mapping = {
            'SH': { a: 'S', b: 'H' },
            'BD': { a: 'B', b: 'D' },
            'UV': { a: 'U', b: 'V' },
            'H5': { a: 'H', b: '5' },
            '78': { a: '7', b: '8' },
            'B6': { a: 'B', b: '6' },
            'FL': { a: 'F', b: 'L' },
            'PJ': { a: 'P', b: 'J' },
            'ШЩ': { a: 'Ш', b: 'Щ' },
            'ЧЦ': { a: 'Ч', b: 'Ц' },
            'ДБ': { a: 'Д', b: 'Б' },
            'УЖ': { a: 'У', b: 'Ж' },
            'ГЗ': { a: 'Г', b: 'З' },
            'ПЛ': { a: 'П', b: 'Л' },
        };
        if (mapping[selectedPairKey]) return mapping[selectedPairKey];
        if (typeof selectedPairKey === 'string' && selectedPairKey.length === 2) {
            return { a: selectedPairKey[0], b: selectedPairKey[1] };
        }
        return { a: 'S', b: 'H' };
    }

    function autoAdaptPairsCharset(a, b) {
        const isCyrA = /[А-ЯЁ]/.test(a);
        const isCyrB = /[А-ЯЁ]/.test(b);
        const isLatA = /[A-Z]/.test(a);
        const isLatB = /[A-Z]/.test(b);
        const isDigA = /[0-9]/.test(a);
        const isDigB = /[0-9]/.test(b);

        if (isCyrA || isCyrB) {
            if (isDigA || isDigB) {
                setPairsCharset('cyrillic_digits', false);
            } else if (pairsCharsetKey !== 'cyrillic_digits') {
                setPairsCharset('cyrillic', false);
            }
        } else if (isDigA && isDigB) {
            setPairsCharset('digits', false);
        } else if (isLatA || isLatB) {
            if (isDigA || isDigB) {
                setPairsCharset('mixed', false);
            } else if (pairsCharsetKey === 'cyrillic' || pairsCharsetKey === 'cyrillic_digits' || pairsCharsetKey === 'digits') {
                setPairsCharset('latin', false);
            }
        }
    }

    function setPairsCharset(newKey, userExplicit = true) {
        pairsCharsetKey = newKey;
        if (userExplicit) {
            localStorage.setItem('morse_pairs_charset', newKey);
        }
        document.querySelectorAll('#pairs-charset-chips .chip').forEach(c => {
            c.classList.toggle('active', c.dataset.set === newKey);
        });
        updatePairsCpmHint();
        updateInputLayoutState();
    }

    function updatePairStageUI() {
        const chars = getSelectedPairChars();
        const stage1 = document.getElementById('pairs-stage-1-chip');
        const stage2 = document.getElementById('pairs-stage-2-chip');
        const stage3 = document.getElementById('pairs-stage-3-chip');
        const desc = document.getElementById('pairs-stage-desc');

        if (stage1) stage1.textContent = t('groups.pairs_stage_1', { '{A}': chars.a });
        if (stage2) stage2.textContent = t('groups.pairs_stage_2', { '{B}': chars.b });
        if (stage3) stage3.textContent = t('groups.pairs_stage_3', { '{A}': chars.a, '{B}': chars.b });

        document.querySelectorAll('#pairs-stage-chips .chip').forEach(c => {
            c.classList.toggle('active', parseInt(c.dataset.stage, 10) === selectedPairStage);
        });

        if (desc) {
            if (selectedPairStage === 1) {
                desc.textContent = t('groups.pairs_stage_1_desc', { '{A}': chars.a, '{B}': chars.b });
            } else if (selectedPairStage === 2) {
                desc.textContent = t('groups.pairs_stage_2_desc', { '{A}': chars.a, '{B}': chars.b });
            } else {
                desc.textContent = t('groups.pairs_stage_3_desc', { '{A}': chars.a, '{B}': chars.b });
            }
        }
    }

    function setPairStage(stage) {
        selectedPairStage = stage;
        updatePairStageUI();
    }

    function selectPair(pairKey, a, b) {
        selectedPairKey = pairKey;
        document.querySelectorAll('#pairs-chips .chip').forEach(c => {
            c.classList.toggle('active', c.dataset.pair === pairKey);
        });
        const customWrap = document.getElementById('custom-pair-wrap');
        const customA = document.getElementById('custom-pair-a');
        const customB = document.getElementById('custom-pair-b');
        if (customWrap) {
            customWrap.style.display = (pairKey === 'custom') ? 'block' : 'none';
            if (pairKey === 'custom') {
                if (a && customA) customA.value = a.toUpperCase();
                if (b && customB) customB.value = b.toUpperCase();
                if (!a && customA && !customA.value) customA.focus();
            }
        }
        const chars = getSelectedPairChars();
        autoAdaptPairsCharset(chars.a, chars.b);
        const pt = (typeof Progress.getPairTrainer === 'function') ? Progress.getPairTrainer() : {};
        const ptKey = (pairKey === 'custom')
            ? `custom_${[(a || customA?.value || 'A'), (b || customB?.value || 'B')].map(s => s.toUpperCase()).sort().join('-')}`
            : pairKey;
        selectedPairStage = pt[ptKey]?.stage || pt[pairKey]?.stage || 1;
        updatePairStageUI();
        updatePairsCpmHint();
        updateInputLayoutState();
    }

    function checkPairRecommendation() {
        const recBox = document.getElementById('pairs-smart-recommendation');
        const infoBox = document.getElementById('pairs-smart-info');
        if (infoBox) infoBox.style.display = 'block';
        if (typeof Progress.getRecommendedPair !== 'function') return;
        const rec = Progress.getRecommendedPair();
        if (rec) {
            if (recBox) {
                document.getElementById('pairs-rec-name').textContent = `${rec.a} / ${rec.b}`;
                const reasonEl = document.getElementById('pairs-rec-reason');
                if (reasonEl) {
                    const formattedMistakes = (typeof Progress.formatMistakes === 'function')
                        ? Progress.formatMistakes(rec.count)
                        : `${rec.count} ${rec.count === 1 ? 'ошибка' : 'ошибок'}`;
                    reasonEl.textContent = rec.reason === 'confusion'
                        ? `(${t('groups.pairs_recommendation_reason')}: ${formattedMistakes})`
                        : `(${t('groups.pairs_recommendation_reason')})`;
                }
                recBox.style.display = 'block';

                const applyBtn = document.getElementById('pairs-apply-rec-btn');
                if (applyBtn) {
                    applyBtn.onclick = () => {
                        userHasChosenPair = true;
                        selectPair(rec.pair, rec.a, rec.b);
                    };
                }
            }
        } else {
            if (recBox) recBox.style.display = 'none';
        }
    }

    function updateQrqUI() {
        const baseWpm = parseInt(wpmSlider.value, 10);
        const boostWpm = Math.min(60, baseWpm + 6);
        const baseVal = document.getElementById('qrq-base-wpm-val');
        const boostVal = document.getElementById('qrq-boost-wpm-val');
        const diffText = document.getElementById('qrq-speed-diff-text');

        if (baseVal) baseVal.textContent = baseWpm;
        if (boostVal) boostVal.textContent = boostWpm;
        if (diffText) diffText.textContent = t('groups.qrq_speed_diff', { '{base}': baseWpm });
    }

    /**
     * Ставка XP за один верный символ. Маленький кастомный набор (например,
     * 5 лёгких букв) — это существенно проще полного алфавита, поэтому
     * даёт меньше опыта: иначе можно было бы фармить XP почти бесплатно.
     * Длинные группы (5 символов) держать в памяти сложнее коротких (3) —
     * поэтому дают чуть больше опыта за символ.
     *
     * Про нормировку на 26 (v2.33). Раньше здесь было `charsetSize / 15`, и
     * множитель упирался в потолок уже на 15 символах — свой набор из 15
     * самых простых знаков давал РОВНО ту же ставку, что полный алфавит,
     * хотя угадывать среди 15 несопоставимо легче. Это был обход правила
     * «XP не должен фармиться». Делитель 26 (полный латинский алфавит)
     * закрывает лазейку, а корень вместо линейной пропорции нужен, чтобы
     * честные промежуточные наборы («Цифры» — 10 знаков) не штрафовались
     * жёстко. Ключевое свойство подобранных чисел: оба основных пресета,
     * «Буквы» (26) и «Буквы + цифры» (36), дают ровно те же 2.0, что и до
     * правки — баланс существующих режимов не поехал.
     *
     * В koch.js формула СОЗНАТЕЛЬНО оставлена старой: там набор символов
     * не выбирается человеком, а жёстко задан уровнем, так что фармить
     * маленьким набором нельзя — для этого пришлось бы сидеть на низком
     * уровне, а он и так даёт мало.
     */
    function xpRateForSession(charsetKey, charsetSize, len, opts = {}) {
        let charsetFactor = Math.max(0.15, Math.sqrt(charsetSize / 26));
        if (charsetKey === 'digits') {
            charsetFactor = 1.0;
        } else if (charsetKey === 'mixed' || charsetKey === 'cyrillic_digits') {
            charsetFactor = 1.25;
        } else if (charsetKey === 'cyrillic') {
            charsetFactor = 1.0;
        }
        const lengthFactor = len / 3;
        // Надбавка за скорость (speedXpFactor из morse-data.js) — ТОЛЬКО для
        // задания дня. В обычных сессиях баланс не трогаем: полный алфавит на
        // любой скорости даёт прежние 2.0/символ. Смысл — задание дня иногда
        // выпадает на неподъёмных для новичка 24 wpm, и без доплаты за скорость
        // высокий wpm там просто наказание. В остальных режимах человек сам
        // выбирает скорость, доплачивать не за что.
        const speed = opts.daily ? speedXpFactor(opts.wpm) : 1;
        return Math.max(1.0, 2 * charsetFactor * lengthFactor * speed);
    }

    async function playCurrentGroup() {
        if (isPlaying) return; // защита от спама кнопкой "Повторить"
        isPlaying = true;
        replayBtn.disabled = true;
        signalLine.clear();

        if (currentAudio) {
            currentAudio.stop();
            currentAudio = null;
        }

        const isBuffer = !!session?.isBufferMode;
        const bufferDepth = session?.bufferDepth || 'all';
        const targetDepth = parseInt(bufferDepth, 10);

        const updateBufferAllowed = (maxAllowed) => {
            if (!answerInput) return;
            if (maxAllowed === 0) {
                answerInput.disabled = true;
                if (bufferDepth === 'all') {
                    answerInput.placeholder = t('groups.buffer_listening_all');
                } else {
                    answerInput.placeholder = t('groups.buffer_listening_lag', { '{n}': targetDepth });
                }
                answerInput.bufferMaxAllowed = 0;
                answerInput.maxLength = 0;
                if (vkbEl) { vkbEl.style.opacity = '0.5'; vkbEl.style.pointerEvents = 'none'; }
            } else {
                answerInput.disabled = false;
                answerInput.placeholder = t('groups.answer_placeholder');
                answerInput.bufferMaxAllowed = maxAllowed;
                answerInput.maxLength = maxAllowed;
                if (vkbEl) { vkbEl.style.opacity = '1'; vkbEl.style.pointerEvents = 'auto'; }
                if (document.activeElement !== answerInput && !session?.isExam) {
                    answerInput.focus();
                }
            }
        };

        if (isBuffer) {
            updateBufferAllowed(0);
        } else {
            if (answerInput) {
                answerInput.disabled = false;
                answerInput.placeholder = t('groups.answer_placeholder');
                answerInput.bufferMaxAllowed = null;
                answerInput.removeAttribute('maxlength');
                if (vkbEl) { vkbEl.style.opacity = '1'; vkbEl.style.pointerEvents = 'auto'; }
            }
            if (session && session.isExam) examAnswerEl.focus();
            else if (answerInput) answerInput.focus();
        }

        try {
            // В экзамене — фиксированный тайминг эталонной записи, а не
            // wpm-слайдер (см. EXAM_CHAR_WPM выше).
            const examAudioWpm = session.wpm || EXAM_CHAR_WPM;
            currentAudio = session.isExam
                ? new MorseAudio({
                    wpm: examAudioWpm,
                    letterGapUnits: session.farnsworth ? 3 : EXAM_LETTER_GAP_UNITS,
                    farnsworthWpm: session.farnsworth || null
                })
                : new MorseAudio({ wpm: session.wpm, farnsworthWpm: session.farnsworth || null });
            await currentAudio.play(session.groups[session.index], {
                onCharStart: ({ index }) => {
                    if (isBuffer && answerInput) {
                        if (!isNaN(targetDepth)) {
                            const maxAllowed = Math.max(0, index + 1 - targetDepth);
                            updateBufferAllowed(maxAllowed);
                        }
                    }
                },
                onSymbol: ({ symbol, durationMs }) => {
                    signalLine.pulse(symbol === '.' ? 'dot' : 'dash', durationMs);
                    lamp.flash(durationMs);
                },
            });
        } catch (e) {
            console.error('Ошибка воспроизведения группы:', e);
        } finally {
            currentAudio = null;
            isPlaying = false;
            replayBtn.disabled = false;
            if (isBuffer && answerInput) {
                answerInput.disabled = false;
                answerInput.placeholder = t('groups.answer_placeholder');
                answerInput.bufferMaxAllowed = null;
                answerInput.removeAttribute('maxlength');
                if (vkbEl) { vkbEl.style.opacity = '1'; vkbEl.style.pointerEvents = 'auto'; }
                answerInput.focus();
            } else if (session && session.isExam) {
                examAnswerEl.focus();
            } else if (answerInput) {
                answerInput.focus();
            }
        }
    }

    const examAnswerEl = document.getElementById('exam-answer');
    const examSubmitRow = document.getElementById('exam-submit-row');
    const examSubmitBtn = document.getElementById('exam-submit-btn');
    const groupsSubmitRow = document.getElementById('groups-submit-row');

    /**
     * Тайминг «Режима экзамена» — НЕ линейно от wpm-слайдера (как в обычных
     * «Группах»/«Словах»), а фиксированная схема, снятая по огибающей
     * сигнала с эталонной записи настоящего экзамена (файл от R8OA, мастера
     * спорта по скоростной телеграфии, 2026-08-09): dot/dash 60/180 мс —
     * то есть буквы звучат чётко и БЫСТРО, на скорости элемента 20 wpm, а
     * не 12. Межбуквенный интервал внутри группы — 240 мс = 4 единицы
     * (шире стандартных 3, см. letterGapUnits в audio.js — сделан
     * настраиваемым специально ради этого случая, по умолчанию везде
     * остаётся 3). Пауза между группами — везде ровно 960 мс = 16 единиц,
     * та же самая и сразу после сигнала ЖЖЖ= перед первой группой.
     *
     * Из-за такой растянутой паузы реальный ТЕМП приёма (сколько знаков в
     * минуту фактически звучит) получается ~60 зн/мин — гораздо медленнее,
     * чем ощущение от самих букв. Слайдер wpm на панели поэтому для
     * экзамена больше не используется для звука (только косметически
     * показывает «12» — оставлено, чтобы cpm-подсказка рядом продолжала
     * показывать верные «≈60 зн/мин»).
     */
    const EXAM_CHAR_WPM = 20;
    const EXAM_LETTER_GAP_UNITS = 4;
    const EXAM_GROUP_GAP_MS = (1200 / EXAM_CHAR_WPM) * 16;

    function abortCurrentSession() {
        document.body.classList.remove('morse-session-active');
        if (liveWpmBadge) liveWpmBadge.style.display = 'none';
        if (currentAudio) {
            currentAudio.stop();
            currentAudio = null;
            isPlaying = false;
        }
        if (typeof stopSessionAudioNoise === 'function') {
            stopSessionAudioNoise();
        } else if (window.__morseSharedAudioCtx && typeof getSharedMorseAudioBus === 'function') {
            getSharedMorseAudioBus(window.__morseSharedAudioCtx).stopSessionNoise();
        }
        cancelPaperSleep();
        if (session) {
            session.examStopped = true;
            session.paperStopped = true;
            if (session.isPaperMode && !session.finished) {
                session.dbXpEarned = 0;
            }
        }
        if (qrqSessionActive) {
            qrqStopRequested = true;
            if (qrqAudio) {
                qrqAudio.stop();
                qrqAudio = null;
            }
            qrqSessionActive = false;
        }
        if (session && !session.finished) {
            const dur = session.startTime ? Math.round((Date.now() - session.startTime) / 1000) : 0;
            if (dur >= 3 && typeof Progress.addTrainingTime === 'function' && !session.timeLogged) {
                Progress.addTrainingTime(dur);
                session.timeLogged = true;
                session.durationSec = dur;
            } else if (dur > 0 && !session.durationSec) {
                session.durationSec = dur;
            }
            if (session.dbXpEarned > 0) {
                const isAbbrev = !!session.abbrevActive;
                const isWords = !!session.wordsActive;
                const isExam = !!session.isExam;
                const isExamAbort = isExam && session.examErrors === undefined; // if not finished fully
                
                let source = 'groups';
                if (isExam) source = isExamAbort ? 'groups_exam_abort' : 'groups_exam';
                else if (isAbbrev) source = 'groups_abbrev';
                else if (isWords) source = 'groups_words';
                
                const err = isExam ? (session.examErrors || (session.totalChars - session.correctChars)) : (session.totalChars - session.correctChars);

                Progress.logXp(session.dbXpEarned, source, {
                    wpm: session.wpm,
                    fw: session.farnsworth,
                    dur,
                    err,
                    acc: session.totalChars > 0 ? Math.round((session.correctChars / session.totalChars) * 100) : 0,
                    history: session.history || []
                });
                session.dbXpEarned = 0;
            }
            session.finished = true;
        }
    }

    // При уходе со страницы или закрытии вкладки
    window.addEventListener('beforeunload', abortCurrentSession);
    window.addEventListener('pagehide', abortCurrentSession);

    function startSession() {
        abortCurrentSession();
        const startBtn = document.getElementById('start-session');
        if (startBtn && (currentSubmode === 'exam' || currentSubmode === 'pairs' || currentSubmode === 'qrq')) {
            startBtn.disabled = false;
        }

        if (currentSubmode === 'qrq') {
            const activeWpm = parseInt(wpmSlider.value, 10);
            startQrqSession(activeWpm);
            return;
        }

        if (currentSubmode === 'training') {
            if (charsetKey === 'learned') {
                const state = Progress.load();
                const isCyr = (learnedAlphabet === 'cyrillic');
                const count = isCyr
                    ? (state.learnedLetters || []).filter(ch => ch.startsWith(CYRILLIC_PREFIX)).length
                    : (state.learnedLetters || []).filter(ch => !ch.startsWith(CYRILLIC_PREFIX) && /^[A-Z]$/.test(ch)).length;
                if (count === 0) {
                    if (learnedNoneWarning) {
                        learnedNoneWarning.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        learnedNoneWarning.classList.remove('pairs-shake');
                        void learnedNoneWarning.offsetWidth;
                        learnedNoneWarning.classList.add('pairs-shake');
                    }
                    return;
                }
            } else if (charsetKey === 'custom') {
                if (!validateCustomCharset()) {
                    if (customConflict && customConflict.style.display !== 'none') {
                        customConflict.classList.remove('pairs-shake');
                        void customConflict.offsetWidth;
                        customConflict.classList.add('pairs-shake');
                    } else if (customInput) {
                        customInput.classList.remove('pairs-shake');
                        void customInput.offsetWidth;
                        customInput.classList.add('pairs-shake');
                    }
                    if (customInput) customInput.focus();
                    return;
                }
            }
        }

        const isExam = (currentSubmode === 'exam');
        const isPairs = (currentSubmode === 'pairs');
        const isPaperMode = (currentSubmode === 'training' && paperCheckbox && paperCheckbox.checked);

        if (isPairs && selectedPairKey === 'custom') {
            const chars = getSelectedPairChars();
            const isCyrA = /[А-ЯЁ]/.test(chars.a);
            const isCyrB = /[А-ЯЁ]/.test(chars.b);
            const isLatA = /[A-Z]/.test(chars.a);
            const isLatB = /[A-Z]/.test(chars.b);
            if ((isCyrA && isLatB) || (isLatA && isCyrB)) {
                const conflictEl = document.getElementById('custom-pair-conflict');
                if (conflictEl) {
                    conflictEl.style.display = 'block';
                    conflictEl.classList.remove('pairs-shake');
                    void conflictEl.offsetWidth;
                    conflictEl.classList.add('pairs-shake');
                }
                const customA = document.getElementById('custom-pair-a');
                if (customA) customA.focus();
                return;
            }
        }

        let activeWpm = parseInt(wpmSlider.value, 10);
        let activeFarnsworth = (fwEnabled && fwEnabled.checked) ? parseInt(fwSlider.value, 10) : 0;
        let activeCount = parseInt(document.getElementById('groups-count').value, 10);
        let activeGroupLen = groupLen;
        let activeCharsetKey = charsetKey;
        let isBufferMode = (currentSubmode === 'training') && bufferCheckbox && bufferCheckbox.checked;
        let bufferDepth = selectedBufferDepth || 'all';

        if (isExam) {
            const isExamTraining = (selectedExamPace === 'training');
            const customExamInput = document.getElementById('groups-exam-custom-wpm');
            const examWpm = isExamTraining ? (parseInt(customExamInput ? customExamInput.value : '12', 10) || 12) : 20;
            activeWpm = examWpm;
            const examFwEl = document.getElementById('groups-exam-farnsworth-enabled');
            const examFwSliderEl = document.getElementById('groups-exam-farnsworth');
            if (isExamTraining && examFwEl && examFwEl.checked && examFwSliderEl) {
                activeFarnsworth = parseInt(examFwSliderEl.value, 10) || 0;
            } else {
                activeFarnsworth = 0;
            }
            activeGroupLen = 5;
            activeCharsetKey = 'mixed';
            activeCount = 50;
            isBufferMode = false;
        } else if (isPairs) {
            const pairsWpmEl = document.getElementById('pairs-wpm');
            if (pairsWpmEl) activeWpm = parseInt(pairsWpmEl.value, 10);
            const pairsCountEl = document.getElementById('pairs-count');
            if (pairsCountEl) activeCount = parseInt(pairsCountEl.value, 10);
            activeGroupLen = pairsGroupLen;
            if (typeof pairsFwEnabled !== 'undefined' && pairsFwEnabled && pairsFwEnabled.checked && pairsFwSlider) {
                activeFarnsworth = parseInt(pairsFwSlider.value, 10);
            } else {
                activeFarnsworth = 0;
            }
            isBufferMode = (typeof pairsBufferCheckbox !== 'undefined' && pairsBufferCheckbox && pairsBufferCheckbox.checked);
            bufferDepth = typeof selectedPairsBufferDepth !== 'undefined' ? selectedPairsBufferDepth : 'all';
        }

        let pairData = null;
        let generatedGroups = null;
        let activeCharset = null;

        if (isPairs) {
            const pairChars = getSelectedPairChars();
            const pairA = pairChars.a;
            const pairB = pairChars.b;
            const stage = selectedPairStage;
            const isStage1 = (stage === 1);
            const isStage2 = (stage === 2);
            const activeChar = isStage1 ? pairA : (isStage2 ? pairB : null);
            const disabledChar = isStage1 ? pairB : (isStage2 ? pairA : null);

            generatedGroups = generatePairGroups(pairA, pairB, stage, activeCount, activeGroupLen, pairsCharsetKey);
            pairData = {
                pairKey: (selectedPairKey === 'custom') ? `custom_${[pairA, pairB].sort().join('-')}` : selectedPairKey,
                rawPairKey: selectedPairKey,
                pairA,
                pairB,
                pairStage: stage,
                activeChar,
                disabledChar,
                pairStats: { aTotal: 0, aCorrect: 0, bTotal: 0, bCorrect: 0 }
            };
        } else {
            const state = Progress.load();
            activeCharset = getCharset(activeCharsetKey);
            generatedGroups = Array.from({ length: activeCount }, () => (isExam ? randomGroup : weightedRandomGroup)(activeCharset, activeGroupLen));
        }

        const isCyrillic = isCyrillicSession(isPairs ? pairsCharsetKey : activeCharsetKey, activeCharset);
        const isDynamicSpeed = (currentSubmode === 'training') && !isExam && !isPairs && !isPaperMode && !!dynamicSpeedCheckbox && dynamicSpeedCheckbox.checked;

        session = {
            groups: generatedGroups,
            index: 0, wpm: activeWpm, farnsworth: activeFarnsworth,
            initialWpm: activeWpm,
            groupLen: activeGroupLen,
            correctChars: 0, totalChars: 0, xpEarned: 0, dbXpEarned: 0,
            xpRate: xpRateForSession(isPairs ? pairsCharsetKey : activeCharsetKey, isPairs ? 2 : (activeCharset ? activeCharset.length : 26), activeGroupLen, { daily: isDailyChallenge, wpm: activeWpm }),
            isExam, examStopped: false, playedCount: 0, finished: false,
            wrongGroups: [], startTime: Date.now(), history: [],
            isBufferMode,
            bufferDepth,
            isPairs,
            isCyrillic,
            isPaperMode,
            paperGap: paperGapSlider ? parseFloat(paperGapSlider.value) || 3.0 : 3.0,
            paperStopped: false,
            isDynamicSpeed,
            dynamicSpeed: isDynamicSpeed ? {
                startWpm: activeWpm,
                peakWpm: activeWpm,
                wpmHistory: [activeWpm]
            } : null,
            replayedCurrent: false,
            ...(pairData || {})
        };
        updateInputLayoutState();

        setupPanel.style.display = 'none';
        resultPanel.style.display = 'none';
        sessionPanel.style.display = 'block';
        if (groupsStopBtnMobile) groupsStopBtnMobile.style.display = '';
        const groupsDailyBlock = document.getElementById('groups-daily-time-block');
        if (groupsDailyBlock) groupsDailyBlock.style.display = 'none';
        document.body.classList.add('morse-session-active');
        window.scrollTo({ top: 0, behavior: 'auto' });
        groupTotalEl.textContent = activeCount;
        groupIndexEl.textContent = 1;
        if (liveWpmBadge) {
            liveWpmBadge.style.display = isDynamicSpeed ? 'inline-flex' : 'none';
        }
        if (liveWpmEl) {
            liveWpmEl.textContent = activeWpm;
        }

        const pairsBanner = document.getElementById('pairs-disabled-banner');
        if (isPairs && pairData.disabledChar && pairsBanner) {
            pairsBanner.textContent = t('groups.pairs_banner_disabled', {
                '{DISABLED}': pairData.disabledChar,
                '{ACTIVE}': pairData.activeChar
            });
            pairsBanner.style.display = 'block';
        } else if (pairsBanner) {
            pairsBanner.style.display = 'none';
        }

        const qrqDisplay = document.getElementById('qrq-session-display');
        if (qrqDisplay) qrqDisplay.style.display = 'none';
        const qrqStopBtn = document.getElementById('qrq-stop-btn');
        if (qrqStopBtn) qrqStopBtn.style.display = 'none';

        if (paperSessionDisplay) paperSessionDisplay.style.display = 'none';
        if (paperControlsRow) paperControlsRow.style.display = 'none';

        if (typeof startSessionAudioNoise === 'function') {
            startSessionAudioNoise();
        }

        const isReadySignal = readySignalEl ? readySignalEl.checked : ((typeof AudioSettings !== 'undefined') ? !!AudioSettings.load().readySignal : false);

        if (isExam) {
            answerInput.style.display = 'none';
            groupsSubmitRow.style.display = 'none';
            examAnswerEl.style.display = 'block';
            examSubmitRow.style.display = 'flex';
            examAnswerEl.value = '';
            examAnswerEl.disabled = true;
            examSubmitBtn.disabled = true;
            examSubmitBtn.textContent = t('js.groups.exam_stop_check');
            replayBtn.style.display = 'none';
            if (typeof renderVkb !== 'undefined') renderVkb(examAnswerEl, true);
            runExamAttentionSequence();
        } else if (isPaperMode) {
            answerInput.style.display = 'none';
            groupsSubmitRow.style.display = 'none';
            examAnswerEl.style.display = 'none';
            examSubmitRow.style.display = 'none';
            replayBtn.style.display = 'none';
            if (vkbEl) vkbEl.style.display = 'none';
            if (paperSessionDisplay) paperSessionDisplay.style.display = 'block';
            if (paperControlsRow) paperControlsRow.style.display = 'flex';
            if (isReadySignal) {
                runReadyAttentionSequence(() => runPaperPlayback());
            } else {
                runPaperPlayback();
            }
        } else {
            answerInput.style.display = 'block';
            groupsSubmitRow.style.display = 'flex';
            examAnswerEl.style.display = 'none';
            examSubmitRow.style.display = 'none';
            replayBtn.style.display = 'inline-flex';
            answerInput.value = '';
            if (typeof renderVkb !== 'undefined') renderVkb(answerInput, false);
            answerInput.focus();
            if (isReadySignal) {
                runReadyAttentionSequence(() => playCurrentGroup());
            } else {
                playCurrentGroup();
            }
        }
    }

    const QRQ_VOCABULARY = [
        'RADIO', 'MORSE', 'SPEED', 'WAVE', 'POWER', 'SOLAR', 'SPACE',
        'BEAT', 'SOUND', 'LIGHT', 'WORLD', 'FLASH', 'AUDIO', 'MUSIC',
        'TEMPO', 'FOCUS', 'NIGHT', 'STARS', 'EARTH', 'WATER', 'RHYTHM',
        'SIGNAL', 'ANTENNA', 'KEYER', 'PULSE', 'HEART', 'DREAM', 'FLIGHT',
        'OCEAN', 'STORM', 'BRAIN', 'ENERGY', 'ECHO', 'FORCE', 'HERTZ',
        'TOWER', 'VOICE', 'POINT', 'SHARP', 'MAGIC', 'LEVEL', 'TRAIN',
        'QSO', 'QTH', '73', '599', 'RST', 'TEST', 'CQ', 'DX',
        'FB', 'TNX', 'SK', 'GM', 'GA', 'RIG', 'CW'
    ];

    async function startQrqSession(baseWpm) {
        abortCurrentSession();
        const boostWpm = Math.min(60, baseWpm + 6);
        const count = 10;
        const shuffled = [...QRQ_VOCABULARY].sort(() => Math.random() - 0.5);
        const qrqGroups = shuffled.slice(0, count);

        qrqStopRequested = false;
        qrqSessionActive = true;
        if (typeof startSessionAudioNoise === 'function') {
            startSessionAudioNoise();
        }

        setupPanel.style.display = 'none';
        resultPanel.style.display = 'none';
        sessionPanel.style.display = 'block';
        if (groupsStopBtnMobile) groupsStopBtnMobile.style.display = 'none';

        answerInput.style.display = 'none';
        groupsSubmitRow.style.display = 'none';
        examAnswerEl.style.display = 'none';
        examSubmitRow.style.display = 'none';
        replayBtn.style.display = 'none';

        const pairsBanner = document.getElementById('pairs-disabled-banner');
        if (pairsBanner) pairsBanner.style.display = 'none';

        const qrqStopBtn = document.getElementById('qrq-stop-btn');
        const qrqDisplay = document.getElementById('qrq-session-display');
        const qrqStatus = document.getElementById('qrq-status-msg');
        const qrqTip = document.getElementById('qrq-tip-msg');
        const qrqRevealed = document.getElementById('qrq-revealed-group');

        if (qrqStopBtn) qrqStopBtn.style.display = 'inline-flex';
        if (qrqDisplay) qrqDisplay.style.display = 'block';

        groupTotalEl.textContent = count;
        const hints = [
            t('groups.qrq_hint_1'),
            t('groups.qrq_hint_2'),
            t('groups.qrq_hint_3'),
        ];

        session = {
            isQrq: true,
            wpm: boostWpm,
            baseWpm: baseWpm,
            groups: qrqGroups,
            index: 0,
            startTime: Date.now(),
            totalChars: qrqGroups.join('').length,
            correctChars: 0,
            xpEarned: 0,
            dbXpEarned: 0,
        };

        qrqAudio = new MorseAudio({ wpm: boostWpm });
        const audio = qrqAudio;

        for (let i = 0; i < count; i++) {
            if (qrqStopRequested) break;
            session.index = i;
            groupIndexEl.textContent = i + 1;
            if (qrqStatus) qrqStatus.textContent = `🎧 ${t('js.groups.qrq_active_listening')} (${i + 1}/${count})`;
            if (qrqTip) qrqTip.textContent = hints[i % hints.length];
            if (qrqRevealed) qrqRevealed.textContent = '· · ·';

            signalLine.clear();
            try {
                await audio.play(qrqGroups[i], {
                    onSymbol: ({ symbol, durationMs }) => {
                        signalLine.pulse(symbol === '.' ? 'dot' : 'dash', durationMs);
                        lamp.flash(durationMs);
                    },
                });
            } catch (e) {
                console.error(e);
            }

            if (qrqStopRequested) break;

            if (qrqRevealed) {
                qrqRevealed.textContent = qrqGroups[i].split('').join(' ');
            }

            await new Promise(r => setTimeout(r, 1400));
        }

        if (qrqStopBtn) qrqStopBtn.style.display = 'none';
        if (qrqDisplay) qrqDisplay.style.display = 'none';
        qrqSessionActive = false;
        qrqAudio = null;

        finishQrqSession();
    }

    function finishQrqSession() {
        if (typeof stopSessionAudioNoise === 'function') {
            stopSessionAudioNoise();
        }
        if (qrqAudio) {
            qrqAudio.stop();
            qrqAudio = null;
        }
        signalLine.clear();
        lamp.off();

        sessionPanel.style.display = 'none';
        resultPanel.style.display = 'block';

        const stdGrid = document.getElementById('standard-stat-grid');
        if (stdGrid) stdGrid.style.display = 'none';
        const mistakesBlock = document.getElementById('mistakes-block');
        if (mistakesBlock) mistakesBlock.style.display = 'none';
        const pairsRes = document.getElementById('pairs-result-block');
        if (pairsRes) pairsRes.style.display = 'none';
        const diffBlock = document.getElementById('exam-diff-block');
        if (diffBlock) diffBlock.style.display = 'none';
        const oldBr = document.getElementById('groups-xp-breakdown');
        if (oldBr) oldBr.style.display = 'none';
        const restartBtn = document.getElementById('restart-btn');
        if (restartBtn) restartBtn.style.display = 'none';

        document.querySelectorAll('#result-panel .js-result-note').forEach(n => n.remove());

        const qrqRes = document.getElementById('qrq-result-block');
        if (qrqRes) qrqRes.style.display = 'block';

        const completedCount = session ? session.index + 1 : 1;
        Progress.incrementStat('groupsCompleted', completedCount);
        postStat('total_groups', completedCount);
        Progress.markDailyActivity();
        flushStats();
    }

    async function runPaperPlayback() {
        if (!session || !session.isPaperMode) return;
        const total = session.groups.length;

        for (let i = 0; i < total; i++) {
            if (session.paperStopped || session.finished) break;

            session.index = i;
            if (groupIndexEl) groupIndexEl.textContent = i + 1;

            if (paperStatusMsg) {
                paperStatusMsg.textContent = '🎧 ' + t('groups.paper_listening');
            }
            if (paperSubMsg) {
                paperSubMsg.textContent = t('js.groups.paper_status_playing', {
                    '{current}': i + 1,
                    '{total}': total
                });
            }
            if (paperProgressWrap) paperProgressWrap.style.display = 'none';
            signalLine.clear();

            try {
                if (currentAudio) {
                    currentAudio.stop();
                    currentAudio = null;
                }
                currentAudio = new MorseAudio({
                    wpm: session.wpm,
                    farnsworthWpm: session.farnsworth || null
                });
                await currentAudio.play(session.groups[i], {
                    onSymbol: ({ symbol, durationMs }) => {
                        signalLine.pulse(symbol === '.' ? 'dot' : 'dash', durationMs);
                        lamp.flash(durationMs);
                    }
                });
            } catch (err) {
                console.error('Ошибка воспроизведения в режиме бумаги:', err);
            } finally {
                currentAudio = null;
            }

            if (session.paperStopped || session.finished) break;

            session.playedCount = i + 1;

            // Пауза перед следующей группой
            if (i < total - 1) {
                const gapMs = Math.round(session.paperGap * 1000);
                if (paperProgressWrap) paperProgressWrap.style.display = 'block';
                if (paperProgressBar) paperProgressBar.style.width = '100%';

                const startTime = Date.now();
                const intervalMs = 50;

                await new Promise(resolve => {
                    paperSleepResolve = resolve;
                    const updateCountdown = () => {
                        if (session.paperStopped || session.finished) {
                            cleanup();
                            resolve();
                            return;
                        }
                        const elapsed = Date.now() - startTime;
                        const remaining = Math.max(0, gapMs - elapsed);
                        const secText = (remaining / 1000).toFixed(1);
                        if (paperStatusMsg) {
                            paperStatusMsg.textContent = '⏸ ' + t('groups.paper_pause', { '{sec}': secText });
                        }
                        if (paperProgressBar) {
                            const pct = Math.max(0, (remaining / gapMs) * 100);
                            paperProgressBar.style.width = pct + '%';
                        }
                        if (remaining <= 0) {
                            cleanup();
                            resolve();
                        }
                    };

                    const timerId = setInterval(updateCountdown, intervalMs);
                    paperSleepTimer = timerId;

                    function cleanup() {
                        if (paperSleepTimer === timerId) {
                            clearInterval(timerId);
                            paperSleepTimer = null;
                        }
                        if (paperSleepResolve === resolve) {
                            paperSleepResolve = null;
                        }
                        if (paperProgressWrap) paperProgressWrap.style.display = 'none';
                    }
                });

                if (session.paperStopped || session.finished) break;
            }
        }

        if (session.paperStopped) {
            if (session.playedCount > 0) {
                finishPaperSession();
            } else {
                abortCurrentSession();
                sessionPanel.style.display = 'none';
                setupPanel.style.display = 'block';
            }
        } else {
            finishPaperSession();
        }
    }

    function finishPaperSession() {
        if (!session || session.finished) return;
        session.finished = true;
        cancelPaperSleep();
        if (currentAudio) {
            currentAudio.stop();
            currentAudio = null;
        }
        signalLine.clear();
        lamp.off();
        if (typeof stopSessionAudioNoise === 'function') {
            stopSessionAudioNoise();
        }

        sessionPanel.style.display = 'none';
        resultPanel.style.display = 'block';

        resultPanel.querySelectorAll('.js-result-note').forEach(n => n.remove());

        const playedGroups = session.groups.slice(0, session.playedCount);
        const totalGroups = session.groups.length;
        const fullyCompleted = (session.playedCount >= totalGroups);

        // Форматируем радиограмму: ровно по 5 групп в строке, без номеров строк (01:)
        const lines = [];
        for (let i = 0; i < playedGroups.length; i += 5) {
            const rowGroups = playedGroups.slice(i, i + 5).join('   ');
            lines.push(rowGroups);
        }
        const radiogramText = lines.join('\n');

        const radiogramEl = document.getElementById('paper-radiogram-text');
        if (radiogramEl) radiogramEl.textContent = radiogramText;

        const paperResBlock = document.getElementById('paper-result-block');
        if (paperResBlock) paperResBlock.style.display = 'block';

        // Скрываем блоки других режимов
        const examDiffBlock = document.getElementById('exam-diff-block');
        if (examDiffBlock) examDiffBlock.style.display = 'none';
        const pairsBlock = document.getElementById('pairs-result-block');
        if (pairsBlock) pairsBlock.style.display = 'none';
        const qrqBlock = document.getElementById('qrq-result-block');
        if (qrqBlock) qrqBlock.style.display = 'none';
        const mistakesBlock = document.getElementById('mistakes-block');
        if (mistakesBlock) mistakesBlock.style.display = 'none';
        const pairPromptBlock = document.getElementById('pair-prompt-block');
        if (pairPromptBlock) pairPromptBlock.style.display = 'none';

        const stdGrid = document.getElementById('standard-stat-grid');
        if (stdGrid) stdGrid.style.display = 'grid';
        const restartBtn = document.getElementById('restart-btn');
        if (restartBtn) restartBtn.style.display = 'inline-flex';

        let earnedXp = 0;
        if (fullyCompleted) {
            // Начисляем строго по 1 XP за символ только за полностью завершённую сессию (5 знаков в группе = 5 XP)
            const totalChars = playedGroups.reduce((acc, g) => acc + g.length, 0);
            earnedXp = totalChars;
            session.xpEarned = earnedXp;
            session.dbXpEarned = earnedXp;
            session.correctChars = totalChars;
            session.totalChars = totalChars;
            Progress.addXp(earnedXp);
            Progress.incrementStat('groupsCompleted', totalGroups);
            postStat('total_groups', totalGroups);
            Progress.markDailyActivity();
            flushStats();
        } else {
            // При досрочном завершении опыт не начисляем для защиты от абуза
            session.xpEarned = 0;
            session.dbXpEarned = 0;
            session.correctChars = 0;
            session.totalChars = 0;
        }

        document.getElementById('result-accuracy').textContent = fullyCompleted ? '100%' : '—';
        document.getElementById('result-correct').textContent = `${session.playedCount}/${totalGroups}`;
        const correctLabel = document.getElementById('result-correct-label');
        if (correctLabel) correctLabel.textContent = t('groups.paper_groups_received');
        document.getElementById('result-xp').textContent = earnedXp;

        if (!fullyCompleted) {
            const stopNote = document.createElement('div');
            stopNote.className = 'feedback show bad mt-2 js-result-note';
            stopNote.textContent = t('js.groups.paper_stopped_early', {
                '{played}': session.playedCount,
                '{total}': totalGroups
            });
            if (stdGrid) stdGrid.insertAdjacentElement('beforebegin', stopNote);
        }

        const paperDur = session.durationSec || (session.startTime ? Math.round((Date.now() - session.startTime) / 1000) : 0);
        if (paperDur >= 3 && typeof Progress.addTrainingTime === 'function' && !session.timeLogged) {
            Progress.addTrainingTime(paperDur);
            session.timeLogged = true;
            session.durationSec = paperDur;
        }
        if (typeof Progress.renderTrainingSummary === 'function') {
            Progress.renderTrainingSummary('groups-daily-time-block', session.durationSec || paperDur);
        }

        abortCurrentSession();
    }

    // «ЖЖЖ=» — русский вариант общепринятого настроечного сигнала (у Ж и
    // латинской V один и тот же код Морзе «...-», см. CYRILLIC_CODE в
    // morse-data.js), «=» на конце — стандартный знак раздела, означающий
    // «начинаю передачу». Отсчёт синхронизирован с самими буквами (не идёт
    // ПОСЛЕ сигнала отдельным шагом), см. onCharStart ниже.
    const EXAM_ATTENTION_TEXT = 'ЖЖЖ=';
    const EXAM_ATTENTION_COUNTDOWN = { 0: '3', 1: '2', 2: '1' };

    function delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Настроечный ЖЖЖ= + видимый обратный отсчёт «Приготовьтесь: 3…2…1…»
     * перед самой передачей экзамена, чтобы человек успел взять карандаш.
     * Цифра переключается ровно в момент начала каждой из трёх букв Ж
     * (audio.play() зовёт onCharStart в начале каждого символа) — отсчёт
     * идёт СИНХРОННО с сигналом, а не отдельным шагом после него. Поле
     * ответа и кнопка «Остановить и проверить» на это время заблокированы
     * (см. startSession): без этого можно было случайно начать печатать
     * ещё до начала передачи. Просьба R8OA, мастера спорта по скоростной
     * телеграфии, 2026-08-09.
     *
     * mySession — снимок session на момент запуска: если пользователь как-то
     * успеет перезапустить сессию, пока эта асинхронная цепочка ещё идёт,
     * дальнейшие шаги (разблокировка поля, запуск playback) должны молча
     * прерваться, а не вмешаться в уже новую сессию.
     */
    async function runExamAttentionSequence() {
        const mySession = session;
        feedbackEl.textContent = t('js.groups.exam_attention');
        feedbackEl.className = 'feedback show ok';

        const examWpm = session.wpm || EXAM_CHAR_WPM;
        const examPaceWpm = session.farnsworth || examWpm;
        const examGapMs = (1200 / examPaceWpm) * 16;
        const audio = new MorseAudio({
            wpm: examWpm,
            letterGapUnits: session.farnsworth ? 3 : EXAM_LETTER_GAP_UNITS,
            farnsworthWpm: session.farnsworth || null
        });
        currentAudio = audio;

        try {
            await audio.play(EXAM_ATTENTION_TEXT, {
                onCharStart: ({ index }) => {
                    if (session !== mySession || mySession.examStopped || mySession.finished) {
                        audio.stop();
                        return;
                    }
                    const n = EXAM_ATTENTION_COUNTDOWN[index];
                    feedbackEl.textContent = n !== undefined
                        ? t('js.groups.exam_get_ready', { '{n}': n })
                        : t('js.groups.exam_go');
                    feedbackEl.className = 'feedback show ok';
                },
                onSymbol: ({ symbol, durationMs }) => {
                    if (session !== mySession || mySession.examStopped || mySession.finished) {
                        audio.stop();
                        return;
                    }
                    signalLine.pulse(symbol === '.' ? 'dot' : 'dash', durationMs);
                    lamp.flash(durationMs);
                },
            });
        } catch (e) {
            console.error('Ошибка воспроизведения сигнала ЖЖЖ=:', e);
        } finally {
            if (currentAudio === audio) currentAudio = null;
        }
        if (session !== mySession || mySession.examStopped || mySession.finished) return;

        feedbackEl.className = 'feedback';
        examAnswerEl.disabled = false;
        examSubmitBtn.disabled = false;
        examAnswerEl.focus();

        await delay(examGapMs);
        if (session !== mySession || mySession.examStopped || mySession.finished) return;

        runExamPlayback();
    }

    /**
     * Сигнал готовности ЖЖЖ= (VVV =) перед началом обычной тренировочной сессии
     * (по канону радиоспорта и экзаменов) + обратный отсчёт «3… 2… 1… Приём!»,
     * чтобы радиооператор успел взять ручку или приготовиться к приёму.
     */
    async function runReadyAttentionSequence(onStart) {
        const mySession = session;
        const msg3 = (typeof t === 'function' && t('groups.ready_countdown_ready', { '{n}': '3' })) || 'Приготовьтесь: 3…';
        feedbackEl.textContent = msg3;
        feedbackEl.className = 'feedback show ok';
        if (answerInput) answerInput.disabled = true;

        const currentWpm = Math.max(12, session.wpm || 15);
        const audio = new MorseAudio({ wpm: currentWpm });
        currentAudio = audio;

        try {
            await audio.play(EXAM_ATTENTION_TEXT, {
                onCharStart: ({ index }) => {
                    if (session !== mySession || mySession.finished || mySession.paperStopped) {
                        audio.stop();
                        return;
                    }
                    const n = EXAM_ATTENTION_COUNTDOWN[index];
                    feedbackEl.textContent = n !== undefined
                        ? ((typeof t === 'function' && t('groups.ready_countdown_ready', { '{n}': n })) || `Приготовьтесь: ${n}…`)
                        : ((typeof t === 'function' && t('groups.ready_countdown_go')) || 'Приём!');
                    feedbackEl.className = 'feedback show ok';
                },
                onSymbol: ({ symbol, durationMs }) => {
                    if (session !== mySession || mySession.finished || mySession.paperStopped) {
                        audio.stop();
                        return;
                    }
                    signalLine.pulse(symbol === '.' ? 'dot' : 'dash', durationMs);
                    lamp.flash(durationMs);
                },
            });
        } catch (e) {
            console.error('Ошибка сигнала готовности:', e);
        } finally {
            if (currentAudio === audio) currentAudio = null;
        }

        if (session !== mySession || mySession.finished || mySession.paperStopped) return;
        feedbackEl.textContent = (typeof t === 'function' && t('groups.ready_countdown_go')) || 'Приём!';
        feedbackEl.className = 'feedback show ok';
        if (answerInput) {
            answerInput.disabled = false;
            answerInput.focus();
        }

        await delay(1400);
        if (session !== mySession || mySession.finished || mySession.paperStopped) return;
        feedbackEl.className = 'feedback';
        feedbackEl.textContent = '';

        if (typeof onStart === 'function') onStart();
    }

    async function runExamPlayback() {
        const examWpm = session.wpm || EXAM_CHAR_WPM;
        const examPaceWpm = session.farnsworth || examWpm;
        const examGapMs = (1200 / examPaceWpm) * 16;
        for (session.index = 0; session.index < session.groups.length; session.index++) {
            if (session.examStopped) return;
            groupIndexEl.textContent = session.index + 1;
            await playCurrentGroup();
            session.playedCount = session.index + 1;
            if (session.examStopped) return;
            if (session.index < session.groups.length - 1) {
                await delay(examGapMs);
                if (session.examStopped) return;
            }
        }
        examSubmitBtn.textContent = t('groups.check');
    }

    function finishExamSession() {
        if (session.finished) return;
        session.finished = true;
        session.examStopped = true; // на случай досрочной остановки — обрываем цикл проигрывания
        if (currentAudio) {
            currentAudio.stop();
            currentAudio = null;
        }
        signalLine.clear();
        lamp.off();
        if (typeof stopSessionAudioNoise === 'function') {
            stopSessionAudioNoise();
        }

        // ВАЖНО: без fallback на session.groups.length — иначе остановка
        // экзамена ДО того, как отыграла хоть одна группа (playedCount === 0),
        // засчитывалась как полный экзамен из-за приведения 0 к "ложному" в ||.
        const playedGroups = session.groups.slice(0, session.playedCount);
        const fullyCompleted = session.playedCount >= session.groups.length;

        const expectedStr = playedGroups.join(' ');
        const rawTyped = examAnswerEl.value.trim();
        session.isPaperMode = (rawTyped === '');
        session.totalChars = playedGroups.reduce((acc, g) => acc + g.length, 0); // Без пробелов, как и было

        session.examFullyCompleted = fullyCompleted;
        
        if (session.isPaperMode) {
            session.correctChars = 0;
            session.examErrors = 0;
            session.examWrongGroupCount = 0;
            session.xpEarned = 0;
            session.wrongPairs = [];
        } else {
            const typedStr = rawTyped.toUpperCase().replace(/\s+/g, ' ');
            const n = expectedStr.length;
            const m = typedStr.length;
            const dp = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
            
            for (let i = 0; i <= n; i++) dp[i][0] = i;
            for (let j = 0; j <= m; j++) dp[0][j] = j;
            
            for (let i = 1; i <= n; i++) {
                for (let j = 1; j <= m; j++) {
                    if (expectedStr[i - 1] === typedStr[j - 1]) {
                        dp[i][j] = dp[i - 1][j - 1];
                    } else {
                        dp[i][j] = 1 + Math.min(
                            dp[i - 1][j],    // пропуск
                            dp[i][j - 1],    // лишний
                            dp[i - 1][j - 1] // замена
                        );
                    }
                }
            }
            
            let i = n, j = m;
            const alignExp = [];
            const alignTyp = [];
            
            while (i > 0 || j > 0) {
                if (i > 0 && j > 0 && expectedStr[i - 1] === typedStr[j - 1]) {
                    alignExp.unshift(expectedStr[i - 1]);
                    alignTyp.unshift(typedStr[j - 1]);
                    i--; j--;
                } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
                    alignExp.unshift(expectedStr[i - 1]);
                    alignTyp.unshift(typedStr[j - 1]);
                    i--; j--;
                } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
                    alignExp.unshift(expectedStr[i - 1]);
                    alignTyp.unshift('_');
                    i--;
                } else {
                    alignExp.unshift('_');
                    alignTyp.unshift(typedStr[j - 1]);
                    j--;
                }
            }

            session.examErrors = dp[n][m];
            session.correctChars = Math.max(0, session.totalChars - session.examErrors);
            session.alignment = { alignExp, alignTyp };
            session.examWrongGroupCount = session.examErrors; // Используем ошибки вместо "неправильных групп" для экзамена
            
            if (!session.wrongPairs) session.wrongPairs = [];
            for (let k = 0; k < alignExp.length; k++) {
                const e = alignExp[k];
                const t = alignTyp[k];
                if (e !== t && e !== ' ' && e !== '_') {
                    const typedChar = (t === '_' || t === ' ') ? '' : t;
                    session.wrongPairs.push({ expected: e, typed: typedChar });
                    if (typedChar && typeof Progress.recordPairConfusion === 'function') {
                        Progress.recordPairConfusion(e, typedChar);
                    }
                }
            }

            if (fullyCompleted) {
                session.xpEarned = Math.round(session.correctChars * session.xpRate);
                session.dbXpEarned = session.xpEarned;
                Progress.addXp(session.xpEarned);
                if (session.examErrors <= 3) {
                    Progress.incrementStat('examsPassed', 1);
                }
            } else {
                // Если прервали — даём базовый 1 XP за каждый верный символ (но без учета множителей и бонусов)
                session.xpEarned = session.correctChars;
                session.dbXpEarned = session.xpEarned;
                Progress.addXp(session.xpEarned);
            }
        }

        // Частично отыгранные группы всё равно реально прозвучали и были
        // отвечены — они честно идут в общий счётчик "групп_50/500",
        // просто без специальной экзаменационной награды.
        if (playedGroups.length > 0) {
            Progress.incrementStat('groupsCompleted', playedGroups.length);
            postStat('total_groups', playedGroups.length);
        }
        finishSession();
    }

    function scoreAnswer(expected, typed) {
        let correct = 0;
        const typedUpper = typed.toUpperCase();
        for (let i = 0; i < expected.length; i++) {
            const exp = expected[i];
            const typ = typedUpper[i];
            if (typ && (typ === exp || (exp === 'Ё' && typ === 'Е') || (exp === 'Е' && typ === 'Ё'))) correct++;
        }
        return correct;
    }

    function submitAnswer() {
        if (!session) return;
        if (currentAudio) {
            currentAudio.stop();
            currentAudio = null;
            isPlaying = false;
        }
        const expected = session.groups[session.index];
        const typed = answerInput.value.trim();
        const correct = scoreAnswer(expected, typed);

        if (!session.wrongPairs) session.wrongPairs = [];
        const typedUpper = typed.toUpperCase();
        for (let i = 0; i < expected.length; i++) {
            const e = expected[i] || '';
            const tChar = typedUpper[i] || '';
            const isMatch = (e === tChar) || (e === 'Ё' && tChar === 'Е') || (e === 'Е' && tChar === 'Ё');
            if (!isMatch && e) {
                session.wrongPairs.push({ expected: e, typed: tChar });
                if (tChar && typeof Progress.recordPairConfusion === 'function') {
                    const eKey = (typeof progressKeyForChar === 'function') ? progressKeyForChar(e) : e;
                    const tKey = (typeof progressKeyForChar === 'function') ? progressKeyForChar(tChar) : tChar;
                    Progress.recordPairConfusion(eKey, tKey);
                }
            }
        }

        if (session.isPairs && session.pairStats) {
            for (let i = 0; i < expected.length; i++) {
                const expChar = expected[i];
                const typChar = typedUpper[i];
                if (expChar === session.pairA) {
                    session.pairStats.aTotal++;
                    if (typChar === expChar) session.pairStats.aCorrect++;
                } else if (expChar === session.pairB) {
                    session.pairStats.bTotal++;
                    if (typChar === expChar) session.pairStats.bCorrect++;
                }
            }
        }

        session.correctChars += correct;
        session.totalChars += expected.length;

        // Питает лёгкое взвешивание будущих групп (weightedRandomGroup) —
        // только не-экзаменационные сессии сюда и попадают, submitAnswer не
        // вызывается на isExam (см. finishExamSession/examSubmitBtn).
        if (!session.wrongPairs) session.wrongPairs = [];
        if (!session.isExam) {
            for (let i = 0; i < expected.length; i++) {
                const e = expected[i];
                const t = typedUpper[i];
                const isCorrect = (e === t) || (e === 'Ё' && t === 'Е') || (e === 'Е' && t === 'Ё');
                const eKey = (typeof progressKeyForChar === 'function') ? progressKeyForChar(e) : e;
                Progress.recordGroupsAttempt(eKey, isCorrect);
                if (!isCorrect) {
                    const isValidChar = (window.MORSE_CODE && window.MORSE_CODE[t]) || (typeof CYRILLIC_CODE !== 'undefined' && CYRILLIC_CODE[t]);
                    if (t && isValidChar) {
                        const tKey = (typeof progressKeyForChar === 'function') ? progressKeyForChar(t) : t;
                        Progress.recordGroupsAttempt(tKey, false);
                        if (typeof Progress.recordPairConfusion === 'function') {
                            Progress.recordPairConfusion(eKey, tKey);
                        }
                    }
                }
            }
        }

        // Начисляем сразу за эту группу — так прогресс не теряется,
        // даже если сессия не будет пройдена до конца.
        const xpGain = Math.round(correct * session.xpRate);
        let bonusGain = 0;
        if (session.isRetrain && !session.isAbuse && correct === expected.length) {
            bonusGain = 5; // Бонус за полностью правильную группу при перетренировке
        }
        
        session.xpEarned += (xpGain + bonusGain);
        if (xpGain + bonusGain > 0) {
            session.dbXpEarned += (xpGain + bonusGain);
            Progress.addXp(xpGain + bonusGain);
        }
        
        session.history.push({
            e: expected,
            t: typedUpper,
            xp: xpGain + bonusGain
        });
        
        Progress.incrementStat('groupsCompleted', 1);
        postStat('total_groups', 1);

        if (correct === expected.length) {
            feedbackEl.textContent = t('js.groups.correct', { '{expected}': expected });
            feedbackEl.className = 'feedback show ok';
        } else {
            session.wrongGroups.push(expected);
            
            const len = Math.max(expected.length, typed.length);
            let expectedHTML = '';
            let typedHTML = '';
            
            for (let i = 0; i < len; i++) {
                const e = expected[i] || '_';
                const tChar = typed[i] || '_';
                if (e === tChar.toUpperCase()) {
                    expectedHTML += `<span style="color: var(--success);">${e}</span>`;
                    typedHTML += `<span style="color: var(--success);">${tChar.toUpperCase()}</span>`;
                } else {
                    expectedHTML += `<span style="color: var(--text); font-weight: bold; text-decoration: underline;">${e}</span>`;
                    typedHTML += `<span style="color: var(--danger); font-weight: bold; text-decoration: underline;">${tChar.toUpperCase()}</span>`;
                }
            }
            
            const rawText = t('js.groups.wrong', { '{expected}': expectedHTML, '{typed}': typedHTML || t('js.groups.empty_placeholder') });
            feedbackEl.innerHTML = `<span style="font-family: var(--font-mono); font-size: 15px; letter-spacing: 1px; color: var(--text);">${rawText}</span>`;
            feedbackEl.className = 'feedback show bad';
        }

        if (session.isDynamicSpeed && session.dynamicSpeed) {
            const isRepeat = !!session.replayedCurrent;
            if (correct === expected.length) {
                // Если группа была прослушана повторно вручную — не разгоняем скорость,
                // чтобы зафиксировать уверенный приём именно с первого раза
                if (!isRepeat) {
                    session.wpm = Math.min(60, session.wpm + 1);
                }
            } else {
                session.wpm = Math.max(5, session.wpm - 1);
            }
            session.dynamicSpeed.peakWpm = Math.max(session.dynamicSpeed.peakWpm, session.wpm);
            session.dynamicSpeed.wpmHistory.push(session.wpm);
            session.replayedCurrent = false;

            if (liveWpmEl) {
                liveWpmEl.textContent = session.wpm;
            }
        }

        session.index++;
        answerInput.value = '';
        answerInput.bufferMaxAllowed = null;
        answerInput.removeAttribute('maxlength');
        if (session.index >= session.groups.length) {
            setTimeout(finishSession, 600);
        } else {
            groupIndexEl.textContent = session.index + 1;
            answerInput.focus();
            setTimeout(playCurrentGroup, 800);
        }
    }

    function today() {
        return new Date().toISOString().slice(0, 10);
    }

    function renderGroupsDynamicSpeedChart(wpmHistory) {
        if (!dynSvg || !wpmHistory || wpmHistory.length === 0) return;
        const w = 500, h = 120, padX = 30, padY = 22;
        if (wpmHistory.length === 1) {
            const y = h / 2;
            dynSvg.innerHTML = `
                <line x1="${padX}" y1="${y}" x2="${w - padX}" y2="${y}" stroke="var(--accent)" stroke-width="2.5"/>
                <circle cx="${w / 2}" cy="${y}" r="4" fill="var(--accent)"/>
            `;
            return;
        }
        const minWpm = Math.max(5, Math.min(...wpmHistory) - 2);
        const maxWpm = Math.max(...wpmHistory) + 2;
        const rangeWpm = maxWpm - minWpm || 1;
        const points = wpmHistory.map((val, idx) => {
            const x = padX + (idx / (wpmHistory.length - 1)) * (w - 2 * padX);
            const y = h - padY - ((val - minWpm) / rangeWpm) * (h - 2 * padY);
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        });
        const lineD = 'M ' + points.join(' L ');
        const fillD = `M ${padX},${h - padY} L ` + points.join(' L ') + ` L ${w - padX},${h - padY} Z`;

        const startPt = points[0].split(',');
        const peakVal = Math.max(...wpmHistory);
        const peakIdx = wpmHistory.indexOf(peakVal);
        const peakPt = points[peakIdx].split(',');
        const finalPt = points[points.length - 1].split(',');

        dynSvg.innerHTML = `
            <defs>
                <linearGradient id="dynSpeedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.35"/>
                    <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.0"/>
                </linearGradient>
            </defs>
            <line x1="${padX}" y1="${padY}" x2="${w - padX}" y2="${padY}" stroke="rgba(255,255,255,0.07)" stroke-width="1" stroke-dasharray="3 3"/>
            <line x1="${padX}" y1="${h - padY}" x2="${w - padX}" y2="${h - padY}" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
            <path d="${fillD}" fill="url(#dynSpeedGrad)"/>
            <path d="${lineD}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="${startPt[0]}" cy="${startPt[1]}" r="3.5" fill="var(--text)" opacity="0.8"/>
            <circle cx="${peakPt[0]}" cy="${peakPt[1]}" r="4.5" fill="var(--accent)"/>
            <circle cx="${finalPt[0]}" cy="${finalPt[1]}" r="4" fill="var(--text)"/>
        `;
    }

    async function finishSession() {
        if (window.hideLayoutHint) window.hideLayoutHint();
        if (liveWpmBadge) liveWpmBadge.style.display = 'none';
        sessionPanel.style.display = 'none';
        resultPanel.style.display = 'block';

        // Убираем заметки, дописанные прошлой сессией (задание дня / экзамен) —
        // иначе они копятся в панели результатов от сессии к сессии.
        resultPanel.querySelectorAll('.js-result-note').forEach(n => n.remove());

        const accuracy = session.totalChars ? session.correctChars / session.totalChars : 0;
        session.finalAccuracy = accuracy; // сохраняем для анти-абуза
        let xpEarned = session.xpEarned;
        
        abortCurrentSession();

        let dailyBonusMsg = '';
        let dailyBonusFail = false;
        if (isDailyChallenge && !session.skipDailyCheck) {
            const checkWpm = (session.isDynamicSpeed && session.initialWpm) ? session.initialWpm : session.wpm;
            const matchesRequirement = dailyRequired
                && session.index >= dailyRequired.count
                && groupLen === dailyRequired.len
                && checkWpm === dailyRequired.wpm;

            // Защита от "прокликивания": раньше можно было жать "Ответить"
            // с пустым полем и в конце всё равно получить бонус — проверялись
            // только параметры сессии, но не результат. Теперь для бонуса
            // нужно реально принять минимум половину символов.
            const DAILY_MIN_ACCURACY = 0.5;
            const accuracyOk = accuracy >= DAILY_MIN_ACCURACY;

            if (!matchesRequirement) {
                dailyBonusFail = true;
                dailyBonusMsg = t('js.groups.daily_mismatch', {
                    '{count}': dailyRequired ? dailyRequired.count : '?',
                    '{len}': dailyRequired ? dailyRequired.len : '?',
                    '{wpm}': dailyRequired ? dailyRequired.wpm : '?',
                });
            } else if (!accuracyOk) {
                dailyBonusFail = true;
                dailyBonusMsg = t('js.groups.daily_low_accuracy', {
                    '{min}': Math.round(DAILY_MIN_ACCURACY * 100),
                    '{acc}': Math.round(accuracy * 100),
                });
            } else {
                // Атомарно: +50 XP и метка даты в одном load→save. Никакого
                // ручного Progress.save(state) после addXp — именно он раньше
                // откатывал бонус (показывало 74, начисляло 24).
                if (Progress.completeDailyChallenge()) {
                    xpEarned += 50;
                    dailyBonusMsg = t('js.groups.daily_bonus');
                } else {
                    dailyBonusMsg = t('js.groups.daily_already');
                }
            }
        }

        document.getElementById('result-accuracy').textContent = `${Math.round(accuracy * 100)}%`;
        document.getElementById('result-correct').textContent = `${session.correctChars}/${session.totalChars}`;
        document.getElementById('result-xp').textContent = xpEarned;

        if (session.index < session.groups.length && !session.isExam && !session.isQrq) {
            const stopNote = document.createElement('div');
            stopNote.className = 'feedback show ok mt-2 js-result-note';
            stopNote.textContent = t('js.groups.stopped_early', {
                '{played}': session.index,
                '{total}': session.groups.length
            });
            const grid = document.querySelector('#result-panel .grid') || document.getElementById('standard-stat-grid');
            if (grid) grid.insertAdjacentElement('beforebegin', stopNote);
        }

        const stdGrid = document.getElementById('standard-stat-grid');
        const mistakesBlockEl = document.getElementById('mistakes-block');
        const pairsBlock = document.getElementById('pairs-result-block');
        const qrqBlock = document.getElementById('qrq-result-block');

        if (session.isPairs && pairsBlock) {
            if (stdGrid) stdGrid.style.display = 'none';
            if (mistakesBlockEl) mistakesBlockEl.style.display = 'none';
            if (qrqBlock) qrqBlock.style.display = 'none';
            pairsBlock.style.display = 'block';

            const pStats = session.pairStats || { aTotal: 0, aCorrect: 0, bTotal: 0, bCorrect: 0 };
            const aAcc = pStats.aTotal ? Math.round((pStats.aCorrect / pStats.aTotal) * 100) : 100;
            const bAcc = pStats.bTotal ? Math.round((pStats.bCorrect / pStats.bTotal) * 100) : 100;
            const pTotal = pStats.aTotal + pStats.bTotal;
            const pCorrect = pStats.aCorrect + pStats.bCorrect;
            const pairAcc = pTotal ? Math.round((pCorrect / pTotal) * 100) : Math.round(accuracy * 100);

            const resPairAcc = document.getElementById('pairs-res-pair-acc');
            if (resPairAcc) resPairAcc.textContent = `${pairAcc}%`;
            const resPairLabel = document.getElementById('pairs-res-pair-label');
            if (resPairLabel) resPairLabel.textContent = t('groups.pairs_accuracy_pair', { '{PAIR}': `${session.pairA} / ${session.pairB}` });

            const resAAcc = document.getElementById('pairs-res-a-acc');
            if (resAAcc) resAAcc.textContent = `${aAcc}% (${pStats.aCorrect}/${pStats.aTotal})`;
            const resALabel = document.getElementById('pairs-res-a-label');
            if (resALabel) resALabel.textContent = `Символ ${session.pairA}`;

            const resBAcc = document.getElementById('pairs-res-b-acc');
            if (resBAcc) resBAcc.textContent = `${bAcc}% (${pStats.bCorrect}/${pStats.bTotal})`;
            const resBLabel = document.getElementById('pairs-res-b-label');
            if (resBLabel) resBLabel.textContent = `Символ ${session.pairB}`;

            if (typeof Progress.savePairStage === 'function') {
                Progress.savePairStage(session.pairKey, session.pairStage, pairAcc);
            }
            if (session.pairStage === 3 && pairAcc >= 90) {
                if (typeof Progress.clearPairConfusion === 'function') {
                    Progress.clearPairConfusion(session.pairA, session.pairB);
                }
            }

            const nextBtn = document.getElementById('pairs-next-stage-btn');
            if (nextBtn) {
                if (session.pairStage < 3) {
                    nextBtn.style.display = 'inline-flex';
                    nextBtn.textContent = t('groups.pairs_next_stage', { '{next}': session.pairStage + 1 });
                    nextBtn.onclick = () => {
                        setPairStage(session.pairStage + 1);
                        startSession();
                    };
                } else {
                    nextBtn.style.display = 'inline-flex';
                    nextBtn.textContent = t('groups.pairs_finish_course');
                    nextBtn.onclick = () => {
                        resultPanel.style.display = 'none';
                        setupPanel.style.display = 'block';
                    };
                }
            }

            const repBtn = document.getElementById('pairs-repeat-stage-btn');
            if (repBtn) {
                repBtn.onclick = () => {
                    startSession();
                };
            }
        } else {
            if (stdGrid) stdGrid.style.display = 'grid';
            if (pairsBlock) pairsBlock.style.display = 'none';
            if (qrqBlock) qrqBlock.style.display = 'none';
        }

        if (session.isDynamicSpeed && session.dynamicSpeed && dynamicSpeedResultBlock) {
            dynamicSpeedResultBlock.style.display = 'block';
            if (dynStartWpmEl) dynStartWpmEl.textContent = session.dynamicSpeed.startWpm;
            if (dynPeakWpmEl) dynPeakWpmEl.textContent = session.dynamicSpeed.peakWpm;
            if (dynFinalWpmEl) dynFinalWpmEl.textContent = session.wpm;
            renderGroupsDynamicSpeedChart(session.dynamicSpeed.wpmHistory);
        } else if (dynamicSpeedResultBlock) {
            dynamicSpeedResultBlock.style.display = 'none';
        }

        const restartBtn = document.getElementById('restart-btn');
        if (restartBtn) restartBtn.style.display = session.isPairs ? 'none' : 'inline-block';

        // XP Breakdown
        const grid = document.querySelector('#result-panel .grid');
        let oldBr = document.getElementById('groups-xp-breakdown');
        if (oldBr) oldBr.remove();
        let brBox = document.createElement('div');
        brBox.id = 'groups-xp-breakdown';
        brBox.className = 'mt-2 muted mono text-center';
        brBox.style.fontSize = '14px';
        let parts = [];
        let baseXP = Math.round(session.xpEarned);
        const checkSpeed = (session.isDynamicSpeed && session.initialWpm) ? session.initialWpm : session.wpm;
        let speedMult = isDailyChallenge ? speedXpFactor(checkSpeed) : 1;
        if (speedMult > 1) {
            parts.push(`${Math.round(baseXP / speedMult)} &times; ${speedMult.toFixed(1)} (скорость)`);
        } else {
            parts.push(`${baseXP} (база)`);
        }
        if (xpEarned > baseXP) {
            parts.push(`50 (бонус)`);
        }
        brBox.innerHTML = parts.join(' + ') + ` = <b>${Math.round(xpEarned)} XP</b>`;
        grid.insertAdjacentElement('afterend', brBox);

        Progress.incrementStat('sessionsCompleted', 1);
        Progress.markDailyActivity();
        postStat('total_sessions', 1);
        flushStats();

        const sessionDur = session.durationSec || (session.startTime ? Math.round((Date.now() - session.startTime) / 1000) : 0);
        if (sessionDur >= 3 && typeof Progress.addTrainingTime === 'function' && !session.timeLogged) {
            Progress.addTrainingTime(sessionDur);
            session.timeLogged = true;
            session.durationSec = sessionDur;
        }
        if (typeof Progress.renderTrainingSummary === 'function') {
            Progress.renderTrainingSummary('groups-daily-time-block', session.durationSec || sessionDur);
        }

        if (dailyBonusMsg) {
            const note = document.createElement('div');
            note.className = (dailyBonusFail ? 'feedback show bad mt-2' : 'feedback show ok mt-2') + ' js-result-note';
            note.textContent = (dailyBonusFail ? t('js.groups.daily_note_fail_prefix') : t('js.groups.daily_note_ok_prefix')) + dailyBonusMsg;
            document.getElementById('result-panel').appendChild(note);
        }

        if (session.isExam) {
            const note = document.createElement('div');
            if (!session.examFullyCompleted) {
                note.className = 'feedback show bad mt-2';
                note.textContent = t('js.groups.exam_stopped_early', { '{played}': session.playedCount, '{total}': session.groups.length });
            } else if (session.isPaperMode) {
                note.className = 'feedback show ok mt-2';
                note.textContent = t('js.groups.exam_paper_mode');
            } else if (session.examWrongGroupCount <= 3) {
                note.className = 'feedback show ok mt-2';
                note.textContent = t('js.groups.exam_passed_category', { '{wrong}': session.examWrongGroupCount, '{total}': session.groups.length });
            } else {
                note.className = 'feedback show bad mt-2';
                note.textContent = t('js.groups.exam_passed_toomany', { '{wrong}': session.examWrongGroupCount, '{total}': session.groups.length });
            }
            note.classList.add('js-result-note');
            document.getElementById('result-panel').appendChild(note);
        }

        const diffBlock = document.getElementById('exam-diff-block');
        if (session.isExam) {
            diffBlock.style.display = 'block';
            if (session.isPaperMode) {
                diffBlock.innerHTML = `<div style="margin-bottom: 10px; font-weight: bold; font-family: var(--font-ui);">${t('js.groups.exam_diff_paper')}</div>` + session.groups.slice(0, session.playedCount).join(' ');
            } else if (session.alignment) {
                const { alignExp, alignTyp } = session.alignment;
                let html = `<div style="margin-bottom: 10px; font-weight: bold; font-family: var(--font-ui);">${t('js.groups.exam_diff_report')}</div>`;
                html += '<div style="display: flex; flex-wrap: wrap; gap: 15px;">';
                
                let curExp = '';
                let curTyp = '';
                for (let i = 0; i < alignExp.length; i++) {
                    const e = alignExp[i];
                    const t = alignTyp[i];
                    
                    if (e === ' ' && t === ' ') {
                        html += `<div style="display: flex; flex-direction: column; text-align: center;"><div>${curExp}</div><div>${curTyp}</div></div>`;
                        curExp = '';
                        curTyp = '';
                    } else {
                        const displayE = e === ' ' ? '_' : e;
                        const displayT = t === ' ' ? '_' : t;

                        if (e === t) {
                            curExp += `<span style="color: var(--success);">${displayE}</span>`;
                            curTyp += `<span style="color: var(--success);">${displayT}</span>`;
                        } else {
                            curExp += `<span style="color: var(--text); font-weight: bold; text-decoration: underline;">${displayE}</span>`;
                            curTyp += `<span style="color: var(--danger); font-weight: bold; text-decoration: underline;">${displayT}</span>`;
                        }
                    }
                }
                if (curExp || curTyp) {
                    html += `<div style="display: flex; flex-direction: column; text-align: center;"><div>${curExp}</div><div>${curTyp}</div></div>`;
                }
                html += '</div>';
                diffBlock.innerHTML = html;
            }
        } else {
            diffBlock.style.display = 'none';
        }

        const mistakesBlock = document.getElementById('mistakes-block');
        // Показываем кнопку ошибок либо для обычных групп (wrongGroups), либо для экзамена (если есть wrongPairs)
        const hasExamMistakes = session.isExam && !session.isPaperMode && session.wrongPairs && session.wrongPairs.length > 0;
        const hasGroupMistakes = !session.isExam && session.wrongGroups && session.wrongGroups.length > 0;
        
        if (hasGroupMistakes || hasExamMistakes) {
            const count = hasGroupMistakes ? session.wrongGroups.length : session.examErrors;
            document.getElementById('mistake-count').textContent = count;
            mistakesBlock.style.display = 'block';
        } else {
            mistakesBlock.style.display = 'none';
        }

        const pairPromptBlock = document.getElementById('pair-prompt-block');
        if (pairPromptBlock) {
            if (session.isPairs) {
                pairPromptBlock.style.display = 'none';
            } else {
                let promptCount = parseInt(localStorage.getItem('morse_pair_prompt_count') || '0', 10) + 1;
                localStorage.setItem('morse_pair_prompt_count', promptCount);
                const recPair = typeof Progress.getMostConfusedPair === 'function' ? Progress.getMostConfusedPair(10) : null;
                if (recPair && promptCount >= 3) {
                    const textEl = document.getElementById('pair-prompt-text');
                    const btnEl = document.getElementById('pair-prompt-btn');
                    const formattedMistakes = (typeof Progress.formatMistakes === 'function')
                        ? Progress.formatMistakes(recPair.count)
                        : `${recPair.count} ${recPair.count === 1 ? 'ошибка' : 'ошибок'}`;
                    if (textEl) {
                        textEl.textContent = t('groups.pair_prompt_msg', {
                            '{A}': recPair.a,
                            '{B}': recPair.b,
                            '{count}': formattedMistakes,
                            '{mistakes}': formattedMistakes
                        });
                    }
                    if (btnEl) {
                        btnEl.textContent = t('groups.pair_prompt_btn', {
                            '{A}': recPair.a,
                            '{B}': recPair.b
                        });
                        btnEl.onclick = () => {
                            resultPanel.style.display = 'none';
                            setupPanel.style.display = 'block';
                            const pairTab = document.querySelector('#groups-exam-toggle [data-type="pairs"]');
                            if (pairTab) pairTab.click();
                            userHasChosenPair = true;
                            selectPair(recPair.pair, recPair.a, recPair.b);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                        };
                    }
                    pairPromptBlock.style.display = 'block';
                    localStorage.setItem('morse_pair_prompt_count', '0');
                } else {
                    pairPromptBlock.style.display = 'none';
                }
            }
        }
    }

    function retrainMistakes() {
        if (!session || !session.wrongPairs || !session.wrongPairs.length) return;
        
        // Уникальные пары ошибок (чтобы не было 100 групп, если путали одну и ту же букву)
        const uniquePairs = [];
        const seenPairs = new Set();
        for (const p of session.wrongPairs) {
            const sig = p.expected + '_' + p.typed;
            if (!seenPairs.has(sig)) {
                seenPairs.add(sig);
                uniquePairs.push(p);
            }
        }
        
        const pairsToTrain = uniquePairs.slice(0, 20);
        const charset = getCharset();
        const newGroups = [];
        
        for (const p of pairsToTrain) {
            const charsToInsert = [p.expected];
            // Если вместо буквы ввели другой существующий символ, добавляем его в ту же группу,
            // чтобы натренировать отличие между ними на слух!
            if (p.typed && ((window.MORSE_CODE && window.MORSE_CODE[p.typed]) || (typeof CYRILLIC_CODE !== 'undefined' && CYRILLIC_CODE[p.typed])) && p.typed !== p.expected) {
                charsToInsert.push(p.typed);
            }
            
            const g = [];
            const curLen = session?.groupLen || groupLen || 5;
            const targetLen = Math.max(curLen, charsToInsert.length);
            const randomCount = targetLen - charsToInsert.length;
            
            // Заполняем остаток группы случайными символами
            for (let i = 0; i < randomCount; i++) {
                g.push(charset[Math.floor(Math.random() * charset.length)]);
            }
            
            // Вставляем ошибочные символы в случайные позиции
            for (const ch of charsToInsert) {
                const insertPos = Math.floor(Math.random() * (g.length + 1));
                g.splice(insertPos, 0, ch);
            }
            newGroups.push(g.join(''));
        }

        // Анти-абуз: если точность оригинальной сессии была < 60%, то вместо 3x опыта 
        // за перетренировку начисляется стандартный 1x опыт за верный символ
        const isAbuse = session.finalAccuracy < 0.6;
        const retryXpRate = isAbuse ? 1 : 3;

        const retrySession = {
            groups: newGroups,
            index: 0, wpm: session.wpm,
            farnsworth: session.farnsworth || (fwEnabled && fwEnabled.checked ? parseInt(fwSlider.value, 10) : 0),
            groupLen: session?.groupLen || groupLen || 5,
            correctChars: 0, totalChars: 0, xpEarned: 0, dbXpEarned: 0,
            xpRate: retryXpRate,
            isExam: false, examStopped: false, playedCount: 0, finished: false,
            wrongGroups: [], wrongChars: [], wrongPairs: [], skipDailyCheck: true,
            isRetrain: true, isAbuse: isAbuse,
            isBufferMode: session.isBufferMode !== undefined ? session.isBufferMode : (bufferCheckbox ? bufferCheckbox.checked : false),
            bufferDepth: session.bufferDepth || selectedBufferDepth || 'all',
            isCyrillic: !!session?.isCyrillic || isCyrillicSession(),
            startTime: Date.now(), history: []
        };
        session = retrySession;
        updateInputLayoutState();

        resultPanel.style.display = 'none';
        sessionPanel.style.display = 'block';
        if (groupsStopBtnMobile) groupsStopBtnMobile.style.display = '';
        document.body.classList.add('morse-session-active');
        window.scrollTo({ top: 0, behavior: 'auto' });
        answerInput.style.display = 'block';
        groupsSubmitRow.style.display = 'flex';
        examAnswerEl.style.display = 'none';
        examSubmitRow.style.display = 'none';
        replayBtn.style.display = 'inline-flex';
        groupTotalEl.textContent = session.groups.length;
        groupIndexEl.textContent = 1;
        answerInput.value = '';
        
        let introText = t('js.groups.retrain_intro', { '{count}': session.groups.length });
        if (!isAbuse) introText += ' (Опыт x3 + бонус за группу!)';
        
        feedbackEl.textContent = introText;
        feedbackEl.className = 'feedback show ok';
        if (typeof renderVkb !== 'undefined') renderVkb(answerInput, false);
        answerInput.focus();
        playCurrentGroup();
    }
    document.getElementById('retrain-mistakes-btn').addEventListener('click', retrainMistakes);

    let pendingStats = {};
    let postStatTimer = null;

    function flushStats() {
        if (postStatTimer) {
            clearTimeout(postStatTimer);
            postStatTimer = null;
        }
        const statsToSend = { ...pendingStats };
        pendingStats = {};
        const keys = Object.keys(statsToSend);
        if (!keys.length) return;

        try {
            fetch('api/stats.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ stats: statsToSend }),
                keepalive: true,
            }).catch(() => {});
        } catch { /* игнорируем офлайн */ }
    }

    function postStat(field, amount = 1) {
        if (!amount || amount <= 0) return;
        pendingStats[field] = (pendingStats[field] || 0) + amount;
        if (!postStatTimer) {
            postStatTimer = setTimeout(flushStats, 10000);
        }
    }

    window.addEventListener('beforeunload', flushStats);
    window.addEventListener('pagehide', flushStats);

    document.querySelectorAll('#groups-exam-toggle .segmented-tab, #groups-exam-toggle .chip').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const target = e.currentTarget;
            if (target.classList.contains('active')) return;

            document.querySelectorAll('#groups-exam-toggle .segmented-tab, #groups-exam-toggle .chip').forEach(c => c.classList.remove('active'));
            target.classList.add('active');
            
            const type = target.dataset.type; // 'training' | 'pairs' | 'qrq' | 'exam'
            currentSubmode = type;
            pendingExamMode = (type === 'exam');
            updateInputLayoutState();
            
            const trainingConfig = document.getElementById('groups-training-config');
            const pairsConfig = document.getElementById('groups-pairs-config');
            const qrqConfig = document.getElementById('groups-qrq-config');
            const examConfig = document.getElementById('groups-exam-config');
            const startBtn = document.getElementById('start-session');
            
            if (trainingConfig) trainingConfig.style.display = (type === 'training') ? 'block' : 'none';
            if (pairsConfig) pairsConfig.style.display = (type === 'pairs') ? 'block' : 'none';
            if (qrqConfig) qrqConfig.style.display = (type === 'qrq') ? 'block' : 'none';
            if (examConfig) examConfig.style.display = (type === 'exam') ? 'block' : 'none';

            if (type === 'exam') {
                if (startBtn) {
                    startBtn.disabled = false;
                    startBtn.innerHTML = '▶ ' + t('groups.mode_exam') + ' <kbd class="btn-kbd">Enter</kbd>';
                }
                if (typeof AudioSettings !== 'undefined') {
                    const audioSettings = AudioSettings.load();
                    syncToneFreqSliders(audioSettings.freq || 600);
                }
            } else if (type === 'pairs') {
                if (startBtn) {
                    startBtn.disabled = false;
                    startBtn.innerHTML = t('groups.start_session') + ' <kbd class="btn-kbd">Enter</kbd>';
                }
                checkPairRecommendation();
                if (!userHasChosenPair && typeof Progress.getRecommendedPair === 'function') {
                    const rec = Progress.getRecommendedPair();
                    if (rec && rec.reason === 'confusion') {
                        selectPair(rec.pair, rec.a, rec.b);
                    }
                }
                updatePairStageUI();
                updatePairsCpmHint();
                updateInputLayoutState();
            } else if (type === 'qrq') {
                if (startBtn) {
                    startBtn.disabled = false;
                    startBtn.innerHTML = t('groups.qrq_start') + ' <kbd class="btn-kbd">Enter</kbd>';
                }
                updateQrqUI();
            } else { // training
                if (startBtn) {
                    startBtn.innerHTML = t('groups.start_session') + ' <kbd class="btn-kbd">Enter</kbd>';
                    if (charsetKey === 'learned') {
                        updateLearnedPreview();
                    } else if (charsetKey === 'custom') {
                        validateCustomCharset();
                    } else {
                        startBtn.disabled = false;
                    }
                }
                updateBufferDepthOptions(groupLen);
            }
            updateGroupsCpmHint();
        });
    });

    let selectedExamPace = 'official';
    const examPaceChips = document.querySelectorAll('#groups-exam-pace-chips .chip');
    const examCustomWrap = document.getElementById('groups-exam-custom-speed-wrap');
    const examPaceDesc = document.getElementById('groups-exam-pace-desc');
    const examCustomWpmSlider = document.getElementById('groups-exam-custom-wpm');
    const examCustomWpmVal = document.getElementById('groups-exam-custom-wpm-val');
    const examCustomWpmCpm = document.getElementById('groups-exam-wpm-cpm');
    const examFwEnabled = document.getElementById('groups-exam-farnsworth-enabled');
    const examFwWrap = document.getElementById('groups-exam-farnsworth-wrap');
    const examFwDesc = document.getElementById('groups-exam-farnsworth-desc');
    const examFwSlider = document.getElementById('groups-exam-farnsworth');
    const examFwVal = document.getElementById('groups-exam-farnsworth-val');
    const examFwValCpm = document.getElementById('groups-exam-farnsworth-cpm');

    function updateExamCpmHints() {
        const mainWpm = examCustomWpmSlider ? examCustomWpmSlider.value : 12;
        if (examCustomWpmCpm && examCustomWpmSlider && typeof cpmHintText === 'function') {
            examCustomWpmCpm.textContent = cpmHintText(mainWpm, 'letters');
            examCustomWpmCpm.dataset.cpmType = 'letters';
        }
        if (examFwValCpm && examFwSlider && typeof cpmHintText === 'function') {
            examFwValCpm.textContent = cpmHintText(examFwSlider.value, 'letters');
            examFwValCpm.dataset.cpmType = 'letters';
        }
    }

    if (examPaceChips.length) {
        examPaceChips.forEach(chip => {
            chip.addEventListener('click', () => {
                examPaceChips.forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                selectedExamPace = chip.dataset.pace; // 'official' | 'training'
                const isCustom = (selectedExamPace === 'training');
                if (examCustomWrap) examCustomWrap.style.display = isCustom ? 'block' : 'none';
                if (examPaceDesc) {
                    examPaceDesc.textContent = isCustom
                        ? t('groups.exam_pace_training_desc')
                        : t('groups.exam_pace_official_desc');
                }
            });
        });
    }

    if (examCustomWpmSlider && examCustomWpmVal) {
        const savedExamWpm = localStorage.getItem('morse_exam_custom_wpm');
        if (savedExamWpm) {
            examCustomWpmSlider.value = savedExamWpm;
            examCustomWpmVal.textContent = savedExamWpm;
        }
        updateExamCpmHints();

        examCustomWpmSlider.addEventListener('input', () => {
            const val = examCustomWpmSlider.value;
            examCustomWpmVal.textContent = val;
            updateExamCpmHints();
            if (examFwSlider) examFwSlider.max = Math.max(val, 25);
            localStorage.setItem('morse_exam_custom_wpm', val);
        });
    }

    if (examFwEnabled) {
        const savedExamFwEnabled = localStorage.getItem('morse_exam_fw_enabled') === 'true';
        examFwEnabled.checked = savedExamFwEnabled;
        if (examFwWrap) examFwWrap.style.display = savedExamFwEnabled ? 'inline-flex' : 'none';
        if (examFwDesc) examFwDesc.style.display = savedExamFwEnabled ? 'block' : 'none';

        examFwEnabled.addEventListener('change', () => {
            const on = examFwEnabled.checked;
            if (examFwWrap) examFwWrap.style.display = on ? 'inline-flex' : 'none';
            if (examFwDesc) examFwDesc.style.display = on ? 'block' : 'none';
            updateExamCpmHints();
            localStorage.setItem('morse_exam_fw_enabled', on);
        });
    }

    if (examFwSlider && examFwVal) {
        const savedExamFwWpm = localStorage.getItem('morse_exam_fw_wpm');
        if (savedExamFwWpm) {
            examFwSlider.value = savedExamFwWpm;
            examFwVal.textContent = savedExamFwWpm;
        }
        updateExamCpmHints();

        examFwSlider.addEventListener('input', () => {
            const val = examFwSlider.value;
            examFwVal.textContent = val;
            updateExamCpmHints();
            localStorage.setItem('morse_exam_fw_wpm', val);
        });
    }

    document.querySelectorAll('#pairs-chips .chip').forEach(chip => {
        chip.addEventListener('click', () => {
            userHasChosenPair = true;
            selectPair(chip.dataset.pair);
        });
    });

    const customPairA = document.getElementById('custom-pair-a');
    const customPairB = document.getElementById('custom-pair-b');
    if (customPairA && customPairB) {
        customPairA.addEventListener('input', () => {
            userHasChosenPair = true;
            const cleaned = customPairA.value.toUpperCase().replace(/[^A-Z0-9А-ЯЁ]/g, '');
            customPairA.value = cleaned.slice(0, 1);
            if (customPairA.value.length === 1) {
                customPairB.focus();
                customPairB.select();
            }
            const chars = getSelectedPairChars();
            const isCyrA = /[А-ЯЁ]/.test(chars.a);
            const isCyrB = /[А-ЯЁ]/.test(chars.b);
            const isLatA = /[A-Z]/.test(chars.a);
            const isLatB = /[A-Z]/.test(chars.b);
            const hasConflict = (isCyrA && isLatB) || (isLatA && isCyrB);
            const conflictEl = document.getElementById('custom-pair-conflict');
            if (conflictEl) conflictEl.style.display = hasConflict ? 'block' : 'none';
            if (!hasConflict) {
                autoAdaptPairsCharset(chars.a, chars.b);
            }
            const pt = (typeof Progress.getPairTrainer === 'function') ? Progress.getPairTrainer() : {};
            const ptKey = `custom_${[chars.a, chars.b].sort().join('-')}`;
            selectedPairStage = pt[ptKey]?.stage || 1;
            updatePairStageUI();
            updatePairsCpmHint();
            updateInputLayoutState();
        });
        customPairB.addEventListener('input', () => {
            userHasChosenPair = true;
            const cleaned = customPairB.value.toUpperCase().replace(/[^A-Z0-9А-ЯЁ]/g, '');
            customPairB.value = cleaned.slice(0, 1);
            const chars = getSelectedPairChars();
            const isCyrA = /[А-ЯЁ]/.test(chars.a);
            const isCyrB = /[А-ЯЁ]/.test(chars.b);
            const isLatA = /[A-Z]/.test(chars.a);
            const isLatB = /[A-Z]/.test(chars.b);
            const hasConflict = (isCyrA && isLatB) || (isLatA && isCyrB);
            const conflictEl = document.getElementById('custom-pair-conflict');
            if (conflictEl) conflictEl.style.display = hasConflict ? 'block' : 'none';
            if (!hasConflict) {
                autoAdaptPairsCharset(chars.a, chars.b);
            }
            const pt = (typeof Progress.getPairTrainer === 'function') ? Progress.getPairTrainer() : {};
            const ptKey = `custom_${[chars.a, chars.b].sort().join('-')}`;
            selectedPairStage = pt[ptKey]?.stage || 1;
            updatePairStageUI();
            updatePairsCpmHint();
            updateInputLayoutState();
        });
        customPairA.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowRight' || e.key === 'Enter') {
                customPairB.focus();
            }
        });
        customPairB.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace' && !customPairB.value) {
                customPairA.focus();
            } else if (e.key === 'ArrowLeft') {
                customPairA.focus();
            }
        });
    }

    document.querySelectorAll('#pairs-stage-chips .chip').forEach(chip => {
        chip.addEventListener('click', () => {
            const stage = parseInt(chip.dataset.stage, 10);
            if (stage) setPairStage(stage);
        });
    });

    let pairsGroupLen = parseInt(localStorage.getItem('morse_pairs_len'), 10) || 5;
    const pairsLenChips = document.querySelectorAll('#pairs-length-chips .chip');
    if (pairsLenChips.length) {
        pairsLenChips.forEach(chip => {
            const l = parseInt(chip.dataset.len, 10);
            chip.classList.toggle('active', l === pairsGroupLen);
            chip.addEventListener('click', () => {
                pairsLenChips.forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                pairsGroupLen = parseInt(chip.dataset.len, 10);
                localStorage.setItem('morse_pairs_len', pairsGroupLen);
                updatePairsBufferDepthOptions(pairsGroupLen);
            });
        });
    }

    // Чипы набора символов (фон) для режима пар
    document.querySelectorAll('#pairs-charset-chips .chip').forEach(c => {
        c.classList.toggle('active', c.dataset.set === pairsCharsetKey);
        c.addEventListener('click', () => {
            const set = c.dataset.set;
            if (!set) return;
            setPairsCharset(set, true);
            const chars = getSelectedPairChars();
            const isCyr = /[А-ЯЁ]/.test(chars.a) || /[А-ЯЁ]/.test(chars.b);
            const isLat = /[A-Z]/.test(chars.a) || /[A-Z]/.test(chars.b);
            if ((set === 'cyrillic' || set === 'cyrillic_digits') && isLat && selectedPairKey !== 'custom') {
                selectPair('ШЩ');
            } else if ((set === 'latin' || set === 'mixed') && isCyr && selectedPairKey !== 'custom') {
                selectPair('SH');
            } else if (set === 'digits' && (isLat || isCyr) && selectedPairKey !== 'custom') {
                selectPair('78');
            }
        });
    });

    const pairsWpmSlider = document.getElementById('pairs-wpm');
    const pairsWpmValue = document.getElementById('pairs-wpm-value');
    const pairsWpmCpm = document.getElementById('pairs-wpm-cpm');
    const pairsFwEnabled = document.getElementById('pairs-farnsworth-enabled');
    const pairsFwPanel = document.getElementById('pairs-farnsworth-panel');
    const pairsFwSlider = document.getElementById('pairs-farnsworth');
    const pairsFwValue = document.getElementById('pairs-farnsworth-value');
    const pairsFwCpm = document.getElementById('pairs-farnsworth-cpm');

    function updatePairsCpmHint() {
        const mainWpm = pairsWpmSlider ? pairsWpmSlider.value : 12;
        const cpmType = getPairsCpmType();
        if (pairsWpmCpm && typeof cpmHintText === 'function') {
            pairsWpmCpm.textContent = cpmHintText(mainWpm, cpmType);
            pairsWpmCpm.dataset.cpmType = cpmType;
        }
        if (pairsFwCpm && pairsFwSlider && typeof cpmHintText === 'function') {
            pairsFwCpm.textContent = cpmHintText(pairsFwSlider.value, cpmType);
            pairsFwCpm.dataset.cpmType = cpmType;
        }
    }

    if (pairsWpmSlider) {
        const savedPairsWpm = localStorage.getItem('morse_pairs_wpm') || wpmSlider.value;
        pairsWpmSlider.value = savedPairsWpm;
        if (pairsWpmValue) pairsWpmValue.textContent = savedPairsWpm;

        pairsWpmSlider.addEventListener('input', () => {
            if (pairsWpmValue) pairsWpmValue.textContent = pairsWpmSlider.value;
            updatePairsCpmHint();
            localStorage.setItem('morse_pairs_wpm', pairsWpmSlider.value);
        });
    }

    function updatePairsFwVisibility() {
        const on = pairsFwEnabled && pairsFwEnabled.checked;
        if (pairsFwPanel) pairsFwPanel.style.display = on ? 'block' : 'none';
    }

    if (pairsFwEnabled) {
        const savedPairsFwEnabled = localStorage.getItem('morse_pairs_fw_enabled');
        if (savedPairsFwEnabled !== null) {
            pairsFwEnabled.checked = (savedPairsFwEnabled === 'true');
        }
        updatePairsFwVisibility();
        pairsFwEnabled.addEventListener('change', () => {
            updatePairsFwVisibility();
            updatePairsCpmHint();
            localStorage.setItem('morse_pairs_fw_enabled', pairsFwEnabled.checked);
        });
    }

    if (pairsFwSlider) {
        const savedPairsFwWpm = localStorage.getItem('morse_pairs_fw_wpm');
        if (savedPairsFwWpm) {
            pairsFwSlider.value = savedPairsFwWpm;
            if (pairsFwValue) pairsFwValue.textContent = savedPairsFwWpm;
        }
        pairsFwSlider.addEventListener('input', () => {
            if (pairsFwValue) pairsFwValue.textContent = pairsFwSlider.value;
            updatePairsCpmHint();
            localStorage.setItem('morse_pairs_fw_wpm', pairsFwSlider.value);
        });
    }
    updatePairsCpmHint();

    const pairsBufferCheckbox = document.getElementById('pairs-buffer-enabled');
    const pairsBufferPanel = document.getElementById('pairs-buffer-panel');
    let selectedPairsBufferDepth = localStorage.getItem('morse_pairs_buffer_depth') || 'all';

    function updatePairsBufferTip(depth) {
        const tipEl = document.getElementById('pairs-buffer-tip-text');
        if (!tipEl) return;
        if (depth === 'all') {
            tipEl.textContent = '💡 ' + t('groups.buffer_tip_all');
        } else {
            tipEl.textContent = '💡 ' + t('groups.buffer_tip_lag', { '{n}': depth });
        }
    }

    function updatePairsBufferPanelVisibility() {
        if (pairsBufferPanel) {
            pairsBufferPanel.style.display = (pairsBufferCheckbox && pairsBufferCheckbox.checked) ? 'block' : 'none';
        }
    }

    if (pairsBufferCheckbox) {
        const savedPairsBufferEnabled = localStorage.getItem('morse_pairs_buffer_enabled');
        if (savedPairsBufferEnabled !== null) {
            pairsBufferCheckbox.checked = (savedPairsBufferEnabled === 'true');
        }
        updatePairsBufferPanelVisibility();
        pairsBufferCheckbox.addEventListener('change', () => {
            localStorage.setItem('morse_pairs_buffer_enabled', pairsBufferCheckbox.checked);
            updatePairsBufferPanelVisibility();
        });
    }

    function updatePairsBufferDepthOptions(len) {
        const maxNumericDepth = Math.max(1, len - 1);
        document.querySelectorAll('#pairs-buffer-depth-chips .chip').forEach(chip => {
            const d = chip.dataset.depth;
            if (d === 'all') {
                chip.style.display = 'inline-flex';
            } else {
                const num = parseInt(d, 10);
                chip.style.display = (num <= maxNumericDepth) ? 'inline-flex' : 'none';
            }
        });

        if (selectedPairsBufferDepth !== 'all') {
            const currentNum = parseInt(selectedPairsBufferDepth, 10);
            if (isNaN(currentNum) || currentNum > maxNumericDepth) {
                selectedPairsBufferDepth = 'all';
                localStorage.setItem('morse_pairs_buffer_depth', 'all');
            }
        }
        document.querySelectorAll('#pairs-buffer-depth-chips .chip').forEach(c => {
            c.classList.toggle('active', c.dataset.depth === selectedPairsBufferDepth);
        });
        updatePairsBufferTip(selectedPairsBufferDepth);
    }

    document.querySelectorAll('#pairs-buffer-depth-chips .chip').forEach(chip => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('#pairs-buffer-depth-chips .chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            selectedPairsBufferDepth = chip.dataset.depth;
            localStorage.setItem('morse_pairs_buffer_depth', selectedPairsBufferDepth);
            updatePairsBufferTip(selectedPairsBufferDepth);
        });
    });

    updatePairsBufferDepthOptions(pairsGroupLen);

    const KEY_RU_TO_EN = {
        'Й':'Q','Ц':'W','У':'E','К':'R','Е':'T','Н':'Y','Г':'U','Ш':'I','Щ':'O','З':'P',
        'Ф':'A','Ы':'S','В':'D','А':'F','П':'G','Р':'H','О':'J','Л':'K','Д':'L',
        'Я':'Z','Ч':'X','С':'C','М':'V','И':'B','Т':'N','Ь':'M'
    };

    function getForbiddenChars(disChar) {
        const forbidden = new Set();
        if (!disChar) return forbidden;
        const up = disChar.toUpperCase();
        forbidden.add(up);
        // Cyrillic Morse sound equivalent
        if (typeof MORSE_CODE !== 'undefined' && MORSE_CODE[up] && typeof CYRILLIC_TO_CHAR !== 'undefined') {
            const cyr = CYRILLIC_TO_CHAR[MORSE_CODE[up]];
            if (cyr) forbidden.add(cyr.toUpperCase());
        }
        // Keyboard mapping (RU key for this Latin char)
        Object.entries(KEY_RU_TO_EN).forEach(([ru, en]) => {
            if (en === up) forbidden.add(ru);
        });
        return forbidden;
    }

    answerInput.addEventListener('input', () => {
        if (typeof answerInput.bufferMaxAllowed === 'number') {
            if (answerInput.value.length > answerInput.bufferMaxAllowed) {
                answerInput.value = answerInput.value.slice(0, answerInput.bufferMaxAllowed);
                answerInput.classList.remove('pairs-shake');
                void answerInput.offsetWidth;
                answerInput.classList.add('pairs-shake');
            }
        }
        if (session && session.isPairs && session.disabledChar) {
            const forbidden = getForbiddenChars(session.disabledChar);
            let hasForbidden = false;
            const currentVal = answerInput.value;
            for (let i = 0; i < currentVal.length; i++) {
                if (forbidden.has(currentVal[i].toUpperCase())) {
                    hasForbidden = true;
                    break;
                }
            }
            if (hasForbidden) {
                // Strip all forbidden characters
                answerInput.value = currentVal.split('').filter(c => !forbidden.has(c.toUpperCase())).join('');
                
                // Trigger shake animation
                answerInput.classList.remove('pairs-shake');
                void answerInput.offsetWidth; // force reflow
                answerInput.classList.add('pairs-shake');

                // Visual feedback
                if (feedbackEl) {
                    feedbackEl.textContent = t('groups.pairs_banner_disabled', {
                        '{DISABLED}': session.disabledChar,
                        '{ACTIVE}': session.activeChar || ''
                    });
                    feedbackEl.className = 'feedback show bad';
                }
            }
        }
    });

    const qrqStopBtn = document.getElementById('qrq-stop-btn');
    if (qrqStopBtn) {
        qrqStopBtn.addEventListener('click', () => {
            qrqStopRequested = true;
            if (qrqAudio) {
                qrqAudio.stop();
                qrqAudio = null;
            }
            signalLine.clear();
            lamp.off();
            qrqStopBtn.style.display = 'none';
            const qrqDisplay = document.getElementById('qrq-session-display');
            if (qrqDisplay) qrqDisplay.style.display = 'none';
            qrqSessionActive = false;
            finishQrqSession();
        });
    }

    const qrqReturnBtn = document.getElementById('qrq-return-btn');
    if (qrqReturnBtn) {
        qrqReturnBtn.addEventListener('click', () => {
            resultPanel.style.display = 'none';
            setupPanel.style.display = 'block';
            const trainingChip = document.querySelector('#groups-exam-toggle [data-type="training"]');
            if (trainingChip) trainingChip.click();
        });
    }

    const tipsToggle = document.getElementById('method-tips-toggle');
    const tipsBox = document.getElementById('method-tips-box');
    if (tipsToggle && tipsBox) {
        tipsToggle.addEventListener('click', () => {
            tipsBox.style.display = tipsBox.style.display === 'none' ? 'block' : 'none';
        });
    }

    document.getElementById('start-session').addEventListener('click', startSession);
    document.getElementById('submit-answer').addEventListener('click', submitAnswer);
    function stopGroupsSession() {
        if (window.hideLayoutHint) window.hideLayoutHint();
        if (session) {
            session.examStopped = true;
            session.paperStopped = true;
        }
        if (currentAudio) {
            currentAudio.stop();
            currentAudio = null;
            isPlaying = false;
        }
        if (answerInput) {
            answerInput.bufferMaxAllowed = null;
            answerInput.removeAttribute('maxlength');
        }
        if (!session) {
            abortCurrentSession();
            sessionPanel.style.display = 'none';
            setupPanel.style.display = 'block';
            updateInputLayoutState();
            return;
        }
        if (session.isPaperMode) {
            cancelPaperSleep();
            if (session.playedCount > 0) {
                finishPaperSession();
            } else {
                abortCurrentSession();
                session = null;
                sessionPanel.style.display = 'none';
                setupPanel.style.display = 'block';
                updateInputLayoutState();
            }
            return;
        }
        if (session.isExam) {
            finishExamSession();
            return;
        }
        if (session.totalChars > 0) {
            finishSession();
        } else {
            abortCurrentSession();
            session = null;
            sessionPanel.style.display = 'none';
            setupPanel.style.display = 'block';
            updateInputLayoutState();
        }
    }
    const groupsStopBtn = document.getElementById('groups-stop-btn');
    if (groupsStopBtn) groupsStopBtn.addEventListener('click', stopGroupsSession);
    if (groupsStopBtnMobile) groupsStopBtnMobile.addEventListener('click', stopGroupsSession);
    if (paperStopBtn) paperStopBtn.addEventListener('click', stopGroupsSession);
    const groupsVkbBackspace = document.getElementById('groups-vkb-backspace');
    if (groupsVkbBackspace) {
        groupsVkbBackspace.addEventListener('click', () => {
            if (vkb && vkb.input === answerInput) vkb.backspace();
        });
    }
    if (paperCopyBtn) {
        paperCopyBtn.addEventListener('click', async () => {
            const radiogramEl = document.getElementById('paper-radiogram-text');
            if (!radiogramEl) return;
            try {
                await navigator.clipboard.writeText(radiogramEl.textContent);
                const originalText = paperCopyBtn.textContent;
                paperCopyBtn.textContent = t('groups.paper_copied');
                setTimeout(() => {
                    paperCopyBtn.textContent = originalText;
                }, 2000);
            } catch (err) {
                console.error('Clipboard copy error:', err);
            }
        });
    }
    examSubmitBtn.addEventListener('click', () => finishExamSession());
    replayBtn.addEventListener('click', () => {
        if (session && session.isDynamicSpeed) session.replayedCurrent = true;
        playCurrentGroup();
    });
    document.getElementById('restart-btn').addEventListener('click', () => {
        resultPanel.style.display = 'none';
        setupPanel.style.display = 'block';
        session = null;
        updateInputLayoutState();
        if (dynamicSpeedResultBlock) dynamicSpeedResultBlock.style.display = 'none';
        if (liveWpmBadge) liveWpmBadge.style.display = 'none';
        const startBtn = document.getElementById('start-session');
        if (startBtn) {
            if (currentSubmode === 'exam' || currentSubmode === 'pairs' || currentSubmode === 'qrq') {
                startBtn.disabled = false;
            } else if (charsetKey === 'learned') {
                updateLearnedPreview();
            } else if (charsetKey === 'custom') {
                validateCustomCharset();
            } else {
                startBtn.disabled = false;
            }
        }
        const diffBlock = document.getElementById('exam-diff-block');
        if (diffBlock) diffBlock.style.display = 'none';
        document.querySelectorAll('#result-panel .js-result-note').forEach(n => n.remove());
        const pairsBlock = document.getElementById('pairs-result-block');
        if (pairsBlock) pairsBlock.style.display = 'none';
        const qrqBlock = document.getElementById('qrq-result-block');
        if (qrqBlock) qrqBlock.style.display = 'none';
        const paperBlock = document.getElementById('paper-result-block');
        if (paperBlock) paperBlock.style.display = 'none';
        const stdGrid = document.getElementById('standard-stat-grid');
        if (stdGrid) stdGrid.style.display = 'grid';
        const correctLabel = document.getElementById('result-correct-label');
        if (correctLabel) correctLabel.textContent = t('groups.result_correct');
        const oldBr = document.getElementById('groups-xp-breakdown');
        if (oldBr) oldBr.style.display = 'block';
    });
    answerInput.addEventListener('keydown', (e) => {
        if (typeof answerInput.bufferMaxAllowed === 'number' && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
            const start = answerInput.selectionStart ?? answerInput.value.length;
            const end = answerInput.selectionEnd ?? answerInput.value.length;
            const selectedLen = end - start;
            if (answerInput.value.length - selectedLen + 1 > answerInput.bufferMaxAllowed) {
                e.preventDefault();
                answerInput.classList.remove('pairs-shake');
                void answerInput.offsetWidth;
                answerInput.classList.add('pairs-shake');
                return;
            }
        }
        if (e.key === 'Enter') submitAnswer();
    });

    /* ---------- Задание дня (пришли по ссылке с главной) ---------- */

    (function applyDailyParams() {
        const params = new URLSearchParams(location.search);
        if (params.get('daily') !== '1') return;
        if (dynamicSpeedCheckbox) {
            dynamicSpeedCheckbox.checked = false;
        }
        // Бонус за задание дня начисляется только если СЕГОДНЯШНЕЕ задание для
        // этого игрока — действительно приём групп (на другом этапе оно другого
        // типа и выполняется в другом режиме). Иначе параметры из URL применим,
        // но как к обычной тренировке, без бонуса.
        isDailyChallenge = DailyChallenge.forToday().type === 'groups';

        const len = parseInt(params.get('len'), 10);
        const count = parseInt(params.get('count'), 10);
        const wpm = parseInt(params.get('wpm'), 10);
        dailyRequired = { len, count, wpm };

        if (len) {
            document.querySelectorAll('#length-chips .chip').forEach(c => {
                const match = parseInt(c.dataset.len, 10) === len;
                c.classList.toggle('active', match);
                if (match) groupLen = len;
            });
            updateBufferDepthOptions(groupLen);
        }
        if (count) {
            const countSelect = document.getElementById('groups-count');
            const hasOption = [...countSelect.options].some(o => parseInt(o.value, 10) === count);
            if (!hasOption) {
                // На случай будущего рассинхрона между генератором на главной
                // и вариантами в select — добавляем недостающий вариант сами,
                // а не молча оставляем старое значение (это и было причиной
                // бага: задание требовало 15, а выбор оставался на 10).
                const opt = document.createElement('option');
                opt.value = String(count);
                opt.textContent = String(count);
                countSelect.appendChild(opt);
            }
            countSelect.value = String(count);
        }
        if (wpm) {
            wpmSlider.value = String(wpm);
            wpmValue.textContent = String(wpm);
            wpmCpm.textContent = cpmHintText(wpm);
        }

        if (isDailyChallenge) {
            const banner = document.createElement('div');
            banner.id = 'groups-daily-banner';
            banner.className = 'feedback show ok mt-2';
            banner.textContent = t('js.groups.daily_banner');
            setupPanel.appendChild(banner);
        }
    })();

    /* ---------- Поддержка перехода в режим пар по ссылке (?mode=pairs&pair=...) ---------- */
    (function checkUrlParams() {
        const params = new URLSearchParams(location.search);
        if (params.get('mode') === 'pairs') {
            const pairTab = document.querySelector('#groups-exam-toggle [data-type="pairs"]');
            if (pairTab) pairTab.click();
            const pairKey = params.get('pair');
            if (pairKey) {
                const a = params.get('a');
                const b = params.get('b');
                selectPair(pairKey, a, b);
            }
        }
    })();

    /* ======================= РЕЖИМ: СОКРАЩЕНИЯ ======================= */
    const abbrevGrid = document.getElementById('abbrev-grid');
    const abbrevWpmSlider = document.getElementById('abbrev-wpm');
    const abbrevWpmValue = document.getElementById('abbrev-wpm-value');
    const abbrevWpmCpm = document.getElementById('abbrev-wpm-cpm');
    const abbrevStartBtn = document.getElementById('abbrev-start-btn');
    const abbrevStopBtn = document.getElementById('abbrev-stop-btn');
    const abbrevLamp = new MorseLamp(document.getElementById('abbrev-lamp'));
    const abbrevSignalLine = new SignalLine(document.getElementById('abbrev-signal'));
    wireSignalVisibilityToggle(document.getElementById('abbrev-signal-toggle'), document.getElementById('abbrev-signal'));
    const abbrevFeedback = document.getElementById('abbrev-feedback');
    const abbrevHistory = document.getElementById('abbrev-history');
    const abbrevModeChips = document.getElementById('abbrev-mode-chips');
    const abbrevMeaningGrid = document.getElementById('abbrev-meaning-grid');
    const ABBREV_MODES = ['codes', 'meanings'];
    let abbrevQuizMode = localStorage.getItem('morse_abbrev_mode') || 'codes';
    if (!ABBREV_MODES.includes(abbrevQuizMode)) abbrevQuizMode = 'codes';
    const ABBREV_HISTORY_MAX = 6; // больше — уже скорее простыня, чем подсказка
    const abbrevStreakEl = document.getElementById('abbrev-streak');
    const abbrevCorrectEl = document.getElementById('abbrev-correct');
    const abbrevTotalEl = document.getElementById('abbrev-total');
    const referenceToggle = document.getElementById('abbrev-reference-toggle');
    const referenceBox = document.getElementById('abbrev-reference');

    let abbrevGridBuilt = false;
    let abbrevTarget = null;
    let abbrevBusy = false;
    let abbrevRoundLocked = false;
    let abbrevRunning = false;
    let abbrevStreak = 0;
    let abbrevCorrect = 0;
    let abbrevTotal = 0;
    let abbrevAudio = null;      // проигрыватель текущей группы — чтобы его можно было оборвать
    let abbrevNextTimer = null;  // отложенный запуск следующей группы
    let abbrevSessionId = 0;     // токен запуска: старая await-цепочка узнаёт, что она уже не актуальна

    function initAbbrevGrid() {
        if (abbrevGridBuilt) return;
        abbrevGridBuilt = true;
        abbrevGrid.innerHTML = '';
        ABBREVIATIONS.forEach((item) => {
            const tile = document.createElement('div');
            tile.className = 'letter-tile';
            tile.dataset.code = item.code;
            tile.innerHTML = `<div class="ch abbrev-code">${item.code}</div>`;
            tile.addEventListener('click', () => handleAbbrevAnswer(item, tile));
            abbrevGrid.appendChild(tile);
        });
    }

    function setAbbrevQuizMode(mode) {
        if (!ABBREV_MODES.includes(mode)) return;
        abbrevQuizMode = mode;
        try { localStorage.setItem('morse_abbrev_mode', mode); } catch (_) {}
        if (abbrevModeChips) {
            abbrevModeChips.querySelectorAll('.chip').forEach((chip) => {
                chip.classList.toggle('active', chip.dataset.abbrevMode === mode);
            });
        }
        if (!abbrevRunning) {
            if (abbrevGrid) abbrevGrid.style.display = mode === 'codes' ? '' : 'none';
            if (abbrevMeaningGrid) abbrevMeaningGrid.style.display = mode === 'meanings' ? '' : 'none';
            if (abbrevMeaningGrid) abbrevMeaningGrid.innerHTML = '';
        }
    }

    function renderAbbrevMeaningOptions(target, mySession) {
        if (!abbrevMeaningGrid) return;
        const seen = new Set([target.meaning]);
        const options = [target];
        const shuffled = ABBREVIATIONS.slice().sort(() => Math.random() - 0.5);
        for (const item of shuffled) {
            if (seen.has(item.meaning)) continue;
            seen.add(item.meaning);
            options.push(item);
            if (options.length >= 4) break;
        }
        options.sort(() => Math.random() - 0.5);
        abbrevMeaningGrid.innerHTML = '';
        options.forEach((item) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn';
            btn.style.cssText = 'text-align:left; white-space:normal; padding:10px 12px; font-size:13px;';
            btn.textContent = item.meaning;
            btn.dataset.code = item.code;
            btn.addEventListener('click', () => {
                if (mySession !== abbrevSessionId) return;
                handleAbbrevAnswer(item, btn);
            });
            abbrevMeaningGrid.appendChild(btn);
        });
    }

    let abbrevDbXpEarned = 0;
    let abbrevStartTime = 0;
    let abbrevHistoryArr = [];

    /**
     * Полная остановка потока: гасит звук, снимает отложенный запуск и
     * инвалидирует уже идущую await-цепочку через abbrevSessionId. Иначе
     * спам «Остановить»/«Начать» плодил параллельные playAbbrevTarget()
     * и звук накладывался сам на себя.
     */
    function haltAbbrev() {
        abbrevSessionId++;
        abbrevRunning = false;
        abbrevBusy = false;
        abbrevRoundLocked = false;
        abbrevTarget = null;
        clearTimeout(abbrevNextTimer);
        
        if (abbrevDbXpEarned > 0) {
            const dur = Math.round((Date.now() - abbrevStartTime) / 1000);
            const acc = abbrevTotal ? Math.round((abbrevCorrect / abbrevTotal) * 100) : 0;
            Progress.logXp(abbrevDbXpEarned, 'groups_abbrev', {
                wpm: abbrevWpmSlider.value, 
                dur, 
                err: abbrevTotal - abbrevCorrect, 
                acc,
                history: abbrevHistoryArr
            });
            abbrevDbXpEarned = 0;
            abbrevHistoryArr = [];
        }
        
        abbrevNextTimer = null;
        if (abbrevAudio) { abbrevAudio.stop(); abbrevAudio = null; }
        abbrevSignalLine.clear();
        abbrevLamp.off();
        if (abbrevMeaningGrid) abbrevMeaningGrid.innerHTML = '';
    }
    
    window.addEventListener('beforeunload', haltAbbrev);
    window.addEventListener('pagehide', haltAbbrev);

    async function playAbbrevTarget() {
        if (!abbrevRunning) return;
        const mySession = abbrevSessionId;
        abbrevTarget = ABBREVIATIONS[Math.floor(Math.random() * ABBREVIATIONS.length)];
        abbrevBusy = true;
        abbrevRoundLocked = false;
        abbrevFeedback.className = 'feedback';
        abbrevSignalLine.clear();
        if (abbrevQuizMode === 'meanings') {
            renderAbbrevMeaningOptions(abbrevTarget, mySession);
        }
        try {
            abbrevAudio = new MorseAudio({ wpm: parseInt(abbrevWpmSlider.value, 10) });
            await abbrevAudio.play(abbrevTarget.code, {
                onSymbol: ({ symbol, durationMs }) => {
                    if (mySession !== abbrevSessionId) return;
                    abbrevSignalLine.pulse(symbol === '.' ? 'dot' : 'dash', durationMs);
                    abbrevLamp.flash(durationMs);
                },
            });
        } catch (e) {
            console.error('Ошибка воспроизведения, пропускаем группу:', e);
        } finally {
            if (mySession === abbrevSessionId) abbrevBusy = false;
        }
    }

    /**
     * Добавляет запись в историю ответов (последняя — сверху). Раньше был
     * один div с расшифровкой, который playAbbrevTarget() гасил через
     * ~0.9с при старте следующего сокращения — на телефоне прочитать
     * разбор ошибки часто не успевал никто. Теперь ответы копятся списком
     * и остаются на экране, пока их не вытеснят более новые (лимит —
     * ABBREV_HISTORY_MAX, старые просто уходят из DOM).
     */
    function pushAbbrevHistory(isCorrect, text) {
        const entry = document.createElement('div');
        entry.className = 'feedback show ' + (isCorrect ? 'ok' : 'bad') + ' abbrev-history-item';
        entry.textContent = text;
        abbrevHistory.insertBefore(entry, abbrevHistory.firstChild);
        while (abbrevHistory.children.length > ABBREV_HISTORY_MAX) {
            abbrevHistory.removeChild(abbrevHistory.lastChild);
        }
    }

    function handleAbbrevAnswer(item, tile) {
        if (abbrevBusy || abbrevRoundLocked || !abbrevTarget || !abbrevRunning) return;
        abbrevRoundLocked = true;
        const isCorrect = item.code === abbrevTarget.code;
        tile.classList.add(isCorrect ? 'correct' : 'wrong');
        setTimeout(() => tile.classList.remove('correct', 'wrong'), 600);

        abbrevTotal++;
        if (isCorrect) {
            abbrevStreak++;
            abbrevCorrect++;
            abbrevDbXpEarned += 5;
            Progress.addXp(5);
            Progress.incrementStat('groupsCompleted', 1);
            postStat('total_groups', 1);
            pushAbbrevHistory(true, t('js.groups.abbrev_correct', { '{code}': abbrevTarget.code, '{meaning}': abbrevTarget.meaning }));
            abbrevHistoryArr.push({ e: abbrevTarget.code, t: item.code, xp: 5 });
        } else {
            abbrevStreak = 0;
            const gotText = abbrevQuizMode === 'meanings' ? item.meaning : item.code;
            pushAbbrevHistory(false, t('js.groups.abbrev_wrong', { '{code}': abbrevTarget.code, '{meaning}': abbrevTarget.meaning, '{got}': gotText }));
            abbrevHistoryArr.push({ e: abbrevTarget.code, t: item.code, xp: 0 });
        }

        abbrevStreakEl.textContent = abbrevStreak;
        abbrevCorrectEl.textContent = abbrevCorrect;
        abbrevTotalEl.textContent = abbrevTotal;

        if (abbrevRunning) {
            clearTimeout(abbrevNextTimer);
            abbrevNextTimer = setTimeout(playAbbrevTarget, 900);
        }
    }

    function updateAbbrevCpmHint() {
        if (abbrevWpmCpm && abbrevWpmSlider) {
            abbrevWpmCpm.textContent = cpmHintText(abbrevWpmSlider.value, 'letters');
            abbrevWpmCpm.dataset.cpmType = 'letters';
        }
    }
    abbrevWpmSlider.addEventListener('input', () => {
        abbrevWpmValue.textContent = abbrevWpmSlider.value;
        updateAbbrevCpmHint();
    });
    updateAbbrevCpmHint();
    if (abbrevModeChips) {
        abbrevModeChips.querySelectorAll('.chip').forEach((chip) => {
            chip.addEventListener('click', () => {
                if (abbrevRunning) return;
                setAbbrevQuizMode(chip.dataset.abbrevMode);
            });
        });
    }
    setAbbrevQuizMode(abbrevQuizMode);

    abbrevStartBtn.addEventListener('click', () => {
        if (abbrevRunning) return;
        haltAbbrev(); // добить хвосты предыдущего запуска, если они ещё живы
        abbrevRunning = true;
        abbrevFeedback.className = 'feedback';
        abbrevHistory.innerHTML = '';
        abbrevStreak = 0;
        abbrevCorrect = 0;
        abbrevTotal = 0;
        abbrevStreakEl.textContent = '0';
        abbrevCorrectEl.textContent = '0';
        abbrevTotalEl.textContent = '0';
        abbrevStartBtn.style.display = 'none';
        abbrevStopBtn.style.display = 'inline-flex';
        if (abbrevGrid) abbrevGrid.style.display = abbrevQuizMode === 'codes' ? '' : 'none';
        if (abbrevMeaningGrid) abbrevMeaningGrid.style.display = abbrevQuizMode === 'meanings' ? '' : 'none';
        // На телефоне кнопка "Начать тренировку" стоит ниже настроек — без
        // скролла счётчик серии/точности оставался за кадром, и первый
        // ответ было не с чем сверить на глаз. scroll-margin-top на
        // #abbrev-stats (см. CSS) учитывает высоту фиксированной шапки.
        document.getElementById('abbrev-stats').scrollIntoView({ behavior: 'smooth', block: 'start' });
        playAbbrevTarget();
    });
    abbrevStopBtn.addEventListener('click', () => {
        haltAbbrev();
        abbrevFeedback.textContent = t('js.groups.stopped');
        abbrevFeedback.className = 'feedback show';
        abbrevStartBtn.style.display = 'inline-flex';
        abbrevStopBtn.style.display = 'none';
        if (abbrevMeaningGrid) abbrevMeaningGrid.innerHTML = '';
    });

    referenceToggle.addEventListener('click', () => {
        const show = referenceBox.style.display === 'none';
        referenceBox.style.display = show ? 'block' : 'none';
        if (show && !referenceBox.dataset.built) {
            referenceBox.dataset.built = '1';
            const cards = ABBREVIATIONS.map(function (item) {
                const code = item && item.code ? item.code : '?';
                const meaning = item && item.meaning ? item.meaning : t('js.groups.no_description');
                return '<div class="card" style="padding:12px;"><b class="mono">' + code +
                    '</b> — <span class="muted">' + meaning + '</span></div>';
            }).join('');
            referenceBox.innerHTML = '<div class="grid grid-2">' + cards + '</div>';
        }
    });

    /* ======================= РЕЖИМ: РЕАЛЬНЫЕ СЛОВА =======================
       Приём слов и радиообменных фраз (банк — assets/js/words.js). Отличия
       от «Групп символов» намеренные:
       - текст берётся из фиксированного банка, а не генерируется случайно;
       - в фразах есть пробелы, поэтому сверка идёт по нормализованной
         строке (схлопнутые пробелы, верхний регистр);
       - XP не начисляется, если слово принято хуже чем на 60 % — иначе
         режим фармился бы вслепую: банк невелик и предсказуем, можно было
         бы вбивать одно и то же частое слово и собирать частичные
         совпадения. В «Группах» такой защиты нет и не нужно — там текст
         случайный, угадывать нечего. */
    const wordsSetup = document.getElementById('words-setup');
    const wordsSessionPanel = document.getElementById('words-session');
    const wordsResultPanel = document.getElementById('words-result');
    const wordsIndexEl = document.getElementById('words-index');
    const wordsTotalEl = document.getElementById('words-total');
    const wordsAnswerInput = document.getElementById('words-answer');
    const wordsFeedback = document.getElementById('words-feedback');
    const wordsWpmSlider = document.getElementById('words-wpm');
    const wordsWpmValue = document.getElementById('words-wpm-value');
    const wordsWpmCpm = document.getElementById('words-wpm-cpm');
    const wordsFwEnabled = document.getElementById('words-farnsworth-enabled');
    const wordsFwWrap = document.getElementById('words-farnsworth-wrap');
    const wordsFwSlider = document.getElementById('words-farnsworth');
    const wordsFwValue = document.getElementById('words-farnsworth-value');
    const wordsReplayBtn = document.getElementById('words-replay-btn');
    const wordsSetHint = document.getElementById('words-set-hint');
    const wordsLamp = new MorseLamp(document.getElementById('words-lamp'));
    const wordsSignalLine = new SignalLine(document.getElementById('words-signal'));
    wireSignalVisibilityToggle(document.getElementById('words-signal-toggle'), document.getElementById('words-signal'));

    const WORDS_SET_HINTS = {
        words: t('groups.wset_hint_words'),
        phrases: t('js.groups.words_hint_phrases'),
        mixed: t('js.groups.words_hint_mixed'),
        custom: t('groups.wset_hint_custom'),
    };
    const WORDS_SETS = ['words', 'phrases', 'mixed', 'custom'];
    const wordsCustomBox = document.getElementById('words-custom-box');
    const wordsCustomCallsignInput = document.getElementById('words-custom-callsign');
    const wordsCustomNameInput = document.getElementById('words-custom-name');
    const wordsCustomListInput = document.getElementById('words-custom-list');
    const wordsCustomStatus = document.getElementById('words-custom-status');
    const CUSTOM_WORDS_CALLSIGN_KEY = 'morse_words_custom_callsign';
    const CUSTOM_WORDS_NAME_KEY = 'morse_words_custom_name';
    const CUSTOM_WORDS_LIST_KEY = 'morse_words_custom_list';
    const RADIO_CALLSIGNS_RE = /\b(?:R9OGL|W6NYC|UA3ABC|DL5XYZ|W1AW|JA1QRP|EA5TT)\b/g;
    const RADIO_NAMES_RE = /\b(?:ALEX|HANS|JOHN)\b/g;

    try {
        if (wordsCustomCallsignInput) wordsCustomCallsignInput.value = localStorage.getItem(CUSTOM_WORDS_CALLSIGN_KEY) || '';
        if (wordsCustomNameInput) wordsCustomNameInput.value = localStorage.getItem(CUSTOM_WORDS_NAME_KEY) || '';
        if (wordsCustomListInput) wordsCustomListInput.value = localStorage.getItem(CUSTOM_WORDS_LIST_KEY) || '';
    } catch (_) {}

    function saveCustomWordsFields() {
        try {
            if (wordsCustomCallsignInput) localStorage.setItem(CUSTOM_WORDS_CALLSIGN_KEY, wordsCustomCallsignInput.value || '');
            if (wordsCustomNameInput) localStorage.setItem(CUSTOM_WORDS_NAME_KEY, wordsCustomNameInput.value || '');
            if (wordsCustomListInput) localStorage.setItem(CUSTOM_WORDS_LIST_KEY, wordsCustomListInput.value || '');
        } catch (_) {}
    }

    function isMorseSupportedChar(ch) {
        if (ch === ' ') return true;
        if (typeof MORSE_CODE !== 'undefined' && ch in MORSE_CODE) return true;
        return typeof CYRILLIC_CODE !== 'undefined' && ch in CYRILLIC_CODE;
    }

    function isSupportedMorseText(text) {
        const normalized = normalizeText(text);
        if (!normalized) return false;
        for (const ch of normalized) {
            if (!isMorseSupportedChar(ch)) return false;
        }
        return true;
    }

    function parseCustomWords() {
        const raw = wordsCustomListInput ? wordsCustomListInput.value : '';
        const lines = raw.split(/\r?\n|;/).map((line) => normalizeText(line)).filter(Boolean);
        const items = [];
        const seen = new Set();
        let invalid = 0;
        lines.forEach((line) => {
            if (!isSupportedMorseText(line)) {
                invalid++;
                return;
            }
            if (seen.has(line)) return;
            seen.add(line);
            items.push(line);
        });
        return { items, invalid };
    }

    function updateCustomWordsStatus() {
        if (!wordsCustomStatus) return;
        const { items, invalid } = parseCustomWords();
        let text = items.length
            ? t('groups.words_custom_count', { '{n}': items.length })
            : t('groups.words_custom_hint');
        if (invalid > 0) {
            text += ' ' + t('groups.words_custom_invalid', { '{n}': invalid });
        }
        wordsCustomStatus.textContent = text;
    }

    function getCustomCallsign() {
        const value = wordsCustomCallsignInput ? wordsCustomCallsignInput.value : '';
        return normalizeText(value).replace(/\s+/g, '');
    }

    function getCustomName() {
        return normalizeText(wordsCustomNameInput ? wordsCustomNameInput.value : '');
    }

    function personalizeRadioText(text, callsign, name) {
        let result = String(text || '');
        if (callsign) result = result.replace(RADIO_CALLSIGNS_RE, callsign);
        if (name) result = result.replace(RADIO_NAMES_RE, name);
        return result;
    }

    function getPersonalizedRadioPhrases() {
        const callsign = getCustomCallsign();
        const name = getCustomName();
        if (!callsign && !name) return RADIO_PHRASES;
        return RADIO_PHRASES.map((phrase) => personalizeRadioText(phrase, callsign, name));
    }

    // Ставка XP за верно принятый символ. Ниже, чем в «Группах» (там 2.0
    // при полном наборе): осмысленный текст предсказуем — недослышанную
    // букву часто можно восстановить по смыслу, значит и стоит он меньше.
    // Фразы дороже слов: длиннее, вперемешку с цифрами и позывными.
    const WORDS_XP_RATE = 1.2;
    const PHRASES_XP_RATE = 1.5;
    const WORDS_MIN_ACCURACY = 0.6;

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    let wordsSet = localStorage.getItem('morse_words_set') || 'words';
    if (!WORDS_SETS.includes(wordsSet)) wordsSet = 'words';

    let wordsSession = null;
    let wordsAudio = null;
    let wordsPlaying = false;
    let wordsSessionId = 0;
    
    const vkbWordsEl = document.getElementById('words-vkb');
    let vkbWords = null;
    function renderWordsVkb() {
        if (!vkbWords && typeof VirtualKeyboard !== 'undefined' && vkbWordsEl) {
            vkbWords = new VirtualKeyboard(vkbWordsEl, wordsAnswerInput, { showSpace: true });
        }
    }

    const wordsResultSetHint = document.getElementById('words-result-set-hint');

    function setWordsMode(newSet) {
        if (!WORDS_SETS.includes(newSet)) return;
        wordsSet = newSet;
        try { localStorage.setItem('morse_words_set', wordsSet); } catch (e) {}
        document.querySelectorAll('#words-set-chips .chip, #words-result-set-chips .chip').forEach(c => {
            c.classList.toggle('active', c.dataset.wset === wordsSet);
        });
        if (wordsSetHint) wordsSetHint.textContent = WORDS_SET_HINTS[wordsSet] || '';
        if (wordsResultSetHint) wordsResultSetHint.textContent = WORDS_SET_HINTS[wordsSet] || '';
        if (wordsCustomBox) wordsCustomBox.style.display = wordsSet === 'custom' ? 'block' : 'none';
        updateCustomWordsStatus();
        updateWordsCpmHint();
    }

    const wordsFwCpm = document.getElementById('words-farnsworth-cpm');

    function updateWordsCpmHint() {
        const type = wordsSet === 'phrases' || wordsSet === 'mixed' || wordsSet === 'custom' ? 'mixed' : 'letters';
        const mainWpm = wordsWpmSlider ? wordsWpmSlider.value : 12;
        if (wordsWpmCpm && wordsWpmSlider && typeof cpmHintText === 'function') {
            wordsWpmCpm.textContent = cpmHintText(mainWpm, type);
            wordsWpmCpm.dataset.cpmType = type;
        }
        if (wordsFwCpm && wordsFwSlider && typeof cpmHintText === 'function') {
            wordsFwCpm.textContent = cpmHintText(wordsFwSlider.value, type);
            wordsFwCpm.dataset.cpmType = type;
        }
    }

    setWordsMode(wordsSet);

    document.querySelectorAll('#words-set-chips .chip, #words-result-set-chips .chip').forEach(chip => {
        chip.addEventListener('click', () => {
            setWordsMode(chip.dataset.wset);
        });
    });

    [wordsCustomCallsignInput, wordsCustomNameInput, wordsCustomListInput].forEach((input) => {
        if (!input) return;
        input.addEventListener('input', () => {
            saveCustomWordsFields();
            updateCustomWordsStatus();
        });
    });
    updateCustomWordsStatus();

    wordsWpmSlider.addEventListener('input', () => {
        wordsWpmValue.textContent = wordsWpmSlider.value;
        updateWordsCpmHint();
    });
    wordsFwSlider.addEventListener('input', () => {
        wordsFwValue.textContent = wordsFwSlider.value;
        updateWordsCpmHint();
    });
    wordsFwEnabled.addEventListener('change', () => {
        wordsFwWrap.style.display = wordsFwEnabled.checked ? 'inline-flex' : 'none';
        updateWordsCpmHint();
    });
    updateWordsCpmHint();

    function wordsPool() {
        if (wordsSet === 'custom') return parseCustomWords().items;
        const phrases = getPersonalizedRadioPhrases();
        if (wordsSet === 'phrases') return phrases;
        if (wordsSet === 'mixed') return COMMON_WORDS.concat(phrases);
        return COMMON_WORDS;
    }

    // Пробелы схлопываем: на слух пауза между словами одна, и требовать
    // от человека угадать точное число пробелов бессмысленно.
    function normalizeText(s) {
        return String(s || '').toUpperCase().replace(/\s+/g, ' ').trim();
    }

    function isPhrase(text) {
        return text.includes(' ');
    }

    /** Полная остановка режима — тот же шаблон, что в haltAbbrev(). */
    function haltWords() {
        wordsSessionId++;
        wordsPlaying = false;
        if (wordsAudio) { wordsAudio.stop(); wordsAudio = null; }
        wordsSignalLine.clear();
        wordsLamp.off();
        if (typeof stopSessionAudioNoise === 'function') {
            stopSessionAudioNoise();
        }
    }

    async function playCurrentWord() {
        if (!wordsSession || wordsPlaying) return; // защита от спама «Повторить»
        const mySession = wordsSessionId;
        wordsPlaying = true;
        wordsReplayBtn.disabled = true;
        wordsSignalLine.clear();
        wordsAnswerInput.focus();
        try {
            wordsAudio = new MorseAudio({
                wpm: wordsSession.wpm,
                farnsworthWpm: wordsSession.farnsworth || null,
            });
            await wordsAudio.play(wordsSession.items[wordsSession.index], {
                onSymbol: ({ symbol, durationMs }) => {
                    if (mySession !== wordsSessionId) return;
                    wordsSignalLine.pulse(symbol === '.' ? 'dot' : 'dash', durationMs);
                    wordsLamp.flash(durationMs);
                },
            });
        } catch (e) {
            console.error('Ошибка воспроизведения слова:', e);
        } finally {
            if (mySession === wordsSessionId) {
                wordsPlaying = false;
                wordsReplayBtn.disabled = false;
            }
        }
    }

    function abortWordsSession() {
        if (wordsSession && !wordsSession.finished && wordsSession.dbXpEarned > 0) {
            const dur = Math.round((Date.now() - wordsSession.startTime) / 1000);
            Progress.logXp(wordsSession.dbXpEarned, 'words', {
                wpm: wordsSession.wpm,
                fw: wordsSession.farnsworth,
                dur,
                err: wordsSession.totalChars - wordsSession.correctChars,
                acc: wordsSession.totalChars > 0 ? Math.round((wordsSession.correctChars / wordsSession.totalChars) * 100) : 0,
                history: wordsSession.history || []
            });
            wordsSession.dbXpEarned = 0;
            wordsSession.finished = true;
        }
    }

    window.addEventListener('beforeunload', abortWordsSession);
    window.addEventListener('pagehide', abortWordsSession);

    function startWordsSession() {
        abortWordsSession();
        const pool = wordsPool();
        if (!pool.length) {
            updateCustomWordsStatus();
            if (wordsCustomStatus) wordsCustomStatus.textContent = t('groups.words_custom_empty');
            return;
        }
        const count = parseInt(document.getElementById('words-count').value, 10);
        const wpm = parseInt(wordsWpmSlider.value, 10);
        const farnsworth = wordsFwEnabled.checked ? parseInt(wordsFwSlider.value, 10) : null;

        haltWords();
        if (typeof startSessionAudioNoise === 'function') {
            startSessionAudioNoise();
        }
        wordsSession = {
            items: Array.from({ length: count }, () => pool[Math.floor(Math.random() * pool.length)]),
            index: 0, wpm, farnsworth,
            correctChars: 0, totalChars: 0, fullyCorrect: 0, xpEarned: 0, dbXpEarned: 0,
            missed: [], startTime: Date.now(), history: []
        };

        wordsSetup.style.display = 'none';
        wordsResultPanel.style.display = 'none';
        wordsSessionPanel.style.display = 'block';
        wordsTotalEl.textContent = count;
        wordsIndexEl.textContent = '1';
        wordsAnswerInput.value = '';
        wordsFeedback.className = 'feedback';
        wordsFeedback.innerHTML = '';
        if (typeof renderWordsVkb !== 'undefined') renderWordsVkb();
        wordsAnswerInput.focus();
        playCurrentWord();
    }

    function submitWordAnswer() {
        if (!wordsSession) return;
        const expected = normalizeText(wordsSession.items[wordsSession.index]);
        const typed = normalizeText(wordsAnswerInput.value);

        // Пробелы в счёт не идут: они не звучат отдельным знаком, и давать
        // за них XP — это дарить опыт за длину фразы. Позиции при этом
        // сохраняем (сравниваем по индексу), поэтому пропуск пробела
        // сдвигает остаток и честно ломает совпадение.
        let correct = 0;
        let scorable = 0;
        for (let i = 0; i < expected.length; i++) {
            if (expected[i] === ' ') continue;
            scorable++;
            if (typed[i] === expected[i]) correct++;
        }
        const accuracy = scorable ? correct / scorable : 0;

        wordsSession.correctChars += correct;
        wordsSession.totalChars += scorable;

        // XP — сразу за каждое слово, чтобы не терялось при досрочном
        // выходе, но только если слово принято не хуже порога.
        // Свой список — тренировочный: XP и счётчик слов не начисляются,
        // иначе пользовательский банк можно было бы фармить бесконечно.
        const isCustomWords = wordsSet === 'custom';
        const rate = isPhrase(expected) ? PHRASES_XP_RATE : WORDS_XP_RATE;
        const xpGain = (!isCustomWords && accuracy >= WORDS_MIN_ACCURACY) ? Math.round(correct * rate) : 0;
        wordsSession.xpEarned += xpGain;
        if (xpGain > 0) {
            wordsSession.dbXpEarned += xpGain;
            Progress.addXp(xpGain);
        }
        
        wordsSession.history.push({
            e: expected,
            t: typed,
            xp: xpGain
        });
        
        if (!isCustomWords) Progress.incrementStat('wordsCompleted', 1);

        if (correct === scorable && typed.length === expected.length) {
            wordsSession.fullyCorrect++;
            const xpText = xpGain ? t('js.groups.words_xp_suffix', { '{xp}': xpGain }) : '';
            wordsFeedback.textContent = t('js.groups.correct', { '{expected}': expected }) + xpText;
            wordsFeedback.className = 'feedback show ok';
        } else {
            const placeholder = t('js.groups.empty_placeholder');
            wordsSession.missed.push({ expected, typed: typed || placeholder });
            const xpText = xpGain ? t('js.groups.words_xp_suffix', { '{xp}': xpGain }) : t('js.groups.words_xp_none');

            const len = Math.max(expected.length, typed.length);
            let expectedHTML = '';
            let typedHTML = '';
            for (let i = 0; i < len; i++) {
                const e = expected[i] || '';
                const tChar = typed[i] || '';
                if (e && e === tChar) {
                    expectedHTML += e === ' ' ? '&nbsp;' : `<span style="color: var(--success);">${escapeHtml(e)}</span>`;
                    typedHTML += tChar === ' ' ? '&nbsp;' : `<span style="color: var(--success);">${escapeHtml(tChar)}</span>`;
                } else {
                    const eDisplay = e || '_';
                    const tDisplay = tChar || '_';
                    expectedHTML += `<span style="color: var(--text); font-weight: bold; text-decoration: underline;">${eDisplay === ' ' ? '&nbsp;' : escapeHtml(eDisplay)}</span>`;
                    typedHTML += `<span style="color: var(--danger); font-weight: bold; text-decoration: underline;">${tDisplay === ' ' ? '&nbsp;' : escapeHtml(tDisplay)}</span>`;
                }
            }

            const rawText = t('js.groups.wrong', {
                '{expected}': expectedHTML,
                '{typed}': (typed ? typedHTML : escapeHtml(placeholder))
            });
            wordsFeedback.innerHTML = `<span style="font-family: var(--font-mono); font-size: 15px; letter-spacing: 1px; color: var(--text);">${rawText}</span><span style="font-size: 13px; margin-left: 6px;" class="muted">${escapeHtml(xpText)}</span>`;
            wordsFeedback.className = 'feedback show bad';
        }

        wordsSession.index++;
        wordsAnswerInput.value = '';
        if (wordsSession.index >= wordsSession.items.length) {
            setTimeout(finishWordsSession, 700);
        } else {
            wordsIndexEl.textContent = wordsSession.index + 1;
            setTimeout(playCurrentWord, 700);
        }
    }

    function finishWordsSession() {
        haltWords();
        if (!wordsSession) return;

        const accuracy = wordsSession.totalChars
            ? Math.round((wordsSession.correctChars / wordsSession.totalChars) * 100)
            : 0;
        document.getElementById('words-result-accuracy').textContent = `${accuracy}%`;
        document.getElementById('words-result-correct').textContent =
            `${wordsSession.fullyCorrect} / ${wordsSession.index}`;
        document.getElementById('words-result-xp').textContent = wordsSession.xpEarned;

        abortWordsSession();

        const mistakesBox = document.getElementById('words-mistakes');
        if (wordsSession.missed.length) {
            mistakesBox.style.display = 'block';
            mistakesBox.innerHTML = '<div class="muted" style="font-size:13px;margin-bottom:6px;">' + t('js.groups.words_missed_label') + '</div>'
                + wordsSession.missed.map(function (m) {
                    return '<div class="mono" style="font-size:13px;">' + m.expected +
                        ' <span class="muted">← ' + m.typed + '</span></div>';
                }).join('');
        } else {
            mistakesBox.style.display = 'none';
        }

        // Серия дней — только за реально доигранную сессию, как в группах.
        if (wordsSession.index >= wordsSession.items.length) {
            Progress.markDailyActivity();
            Progress.incrementStat('sessionsCompleted', 1);
        }

        if (typeof Progress.addTrainingTime === 'function' && wordsSession.startTime) {
            const dur = Math.round((Date.now() - wordsSession.startTime) / 1000);
            if (dur >= 3) Progress.addTrainingTime(dur);
            if (typeof Progress.renderTrainingSummary === 'function') {
                Progress.renderTrainingSummary('words-daily-time-block', dur);
            }
        }

        setWordsMode(wordsSet);
        wordsSessionPanel.style.display = 'none';
        wordsResultPanel.style.display = 'block';
        wordsSession = null;
    }

    document.getElementById('words-start-btn').addEventListener('click', startWordsSession);
    document.getElementById('words-submit-btn').addEventListener('click', submitWordAnswer);
    wordsReplayBtn.addEventListener('click', playCurrentWord);
    document.getElementById('words-stop-btn').addEventListener('click', finishWordsSession);
    document.getElementById('words-restart-btn').addEventListener('click', startWordsSession);
    const wordsSettingsBtn = document.getElementById('words-settings-btn');
    if (wordsSettingsBtn) {
        wordsSettingsBtn.addEventListener('click', () => {
            wordsResultPanel.style.display = 'none';
            wordsSetup.style.display = 'block';
        });
    }
    wordsAnswerInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); submitWordAnswer(); }
    });

    // Запуск и перезапуск сессии клавишей Enter с экрана настроек/результатов,
    // а также завершение активной сессии по Escape
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (groupsModeEl && groupsModeEl.style.display !== 'none') {
                if (sessionPanel && sessionPanel.style.display !== 'none') {
                    e.preventDefault();
                    if (typeof qrqSessionActive !== 'undefined' && qrqSessionActive && typeof qrqStopBtn !== 'undefined' && qrqStopBtn) {
                        qrqStopBtn.click();
                    } else {
                        stopGroupsSession();
                    }
                    return;
                }
            }
            if (wordsModeEl && wordsModeEl.style.display !== 'none') {
                if (wordsSessionPanel && wordsSessionPanel.style.display !== 'none') {
                    e.preventDefault();
                    finishWordsSession();
                    return;
                }
            }
        }

        if (e.key !== 'Enter') return;
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;

        // Режим «Группы символов»
        if (groupsModeEl && groupsModeEl.style.display !== 'none') {
            if (setupPanel && setupPanel.style.display !== 'none') {
                const startBtn = document.getElementById('start-session');
                if (startBtn && startBtn.offsetParent !== null) {
                    e.preventDefault();
                    startBtn.click();
                    return;
                }
            } else if (resultPanel && resultPanel.style.display !== 'none') {
                const restartBtn = document.getElementById('restart-btn');
                if (restartBtn && restartBtn.offsetParent !== null) {
                    e.preventDefault();
                    restartBtn.click();
                    return;
                }
            }
        }

        // Режим «Реальные слова»
        if (wordsModeEl && wordsModeEl.style.display !== 'none') {
            if (wordsSetup && wordsSetup.style.display !== 'none') {
                const wordsStartBtn = document.getElementById('words-start-btn');
                if (wordsStartBtn && wordsStartBtn.offsetParent !== null) {
                    e.preventDefault();
                    wordsStartBtn.click();
                    return;
                }
            } else if (wordsResultPanel && wordsResultPanel.style.display !== 'none') {
                const wordsRestartBtn = document.getElementById('words-restart-btn');
                if (wordsRestartBtn && wordsRestartBtn.offsetParent !== null) {
                    e.preventDefault();
                    wordsRestartBtn.click();
                    return;
                }
            }
        }

        // Режим «Радиолюбительские сокращения»
        if (abbrevModeEl && abbrevModeEl.style.display !== 'none' && !abbrevRunning) {
            if (abbrevStartBtn && abbrevStartBtn.offsetParent !== null) {
                e.preventDefault();
                abbrevStartBtn.click();
                return;
            }
        }
    });
})();
