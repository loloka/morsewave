/**
 * =========================================================
 * MorseWave Pro Keyer (R9OGL Edition) — WebSerial & Telemetry
 * Подключение к физическому кейеру через USB COM-порт (115200 бод)
 * =========================================================
 */

(() => {
    'use strict';

    // Элементы интерфейса
    const btnConnect = document.getElementById('btn-connect-serial');
    const badgeStatus = document.getElementById('serial-status-badge');
    const ledKey = document.getElementById('key-led-indicator');
    const sidetoneToggle = document.getElementById('sidetone-toggle');
    const terminalBox = document.getElementById('terminal-log-stream');
    const btnClearTerminal = document.getElementById('btn-clear-terminal');

    // Элементы виртуального OLED
    const oledWpm = document.getElementById('oled-wpm-text');
    const oledPitch = document.getElementById('oled-pitch-text');
    const oledMorse = document.getElementById('oled-morse-display');
    const oledLastChar = document.getElementById('oled-last-char');
    const oledTextGrid = document.getElementById('oled-text-grid');
    const btnClearOled = document.getElementById('btn-clear-oled');
    const oledBezel = document.getElementById('oled-bezel');
    const oledTuneOverlay = document.getElementById('oled-tune-overlay');
    const oledTuneLabel = document.getElementById('oled-tune-label');
    const oledTuneValue = document.getElementById('oled-tune-value');
    const oledTuneUnit = document.getElementById('oled-tune-unit');
    const oledTuneFill = document.getElementById('oled-tune-fill');
    const oledTuneMin = document.getElementById('oled-tune-min');
    const oledTuneMax = document.getElementById('oled-tune-max');
    let oledTuneTimer = null;

    // Виртуальный OLED v1.9.0: ридер 2 × 10 + live SPEED / TONE overlay
    const OLED_COLS = 10;
    const OLED_ROWS = 2;
    const OLED_MAX_CHARS = OLED_COLS * OLED_ROWS;
    const oledCells = [];
    if (oledTextGrid) {
        for (let i = 0; i < OLED_MAX_CHARS; i++) {
            const cell = document.createElement('span');
            cell.className = 'oled-cell is-space';
            oledTextGrid.appendChild(cell);
            oledCells.push(cell);
        }
    }

    // Накопитель текущего кода морзе (точки и тире текущего знака)
    let currentMorseBuffer = '';

    // Телеметрия
    const gaugeWpmVal = document.getElementById('gauge-wpm-value');
    const gaugeWpmBar = document.getElementById('gauge-wpm-bar');
    const gaugePitchVal = document.getElementById('gauge-pitch-value');
    const gaugePitchBar = document.getElementById('gauge-pitch-bar');

    // Состояние соединения
    let port = null;
    let reader = null;
    let keepReading = false;
    let currentDecodedText = '';

    // Синтезатор звука браузера (Web Audio API)
    let audioCtx = null;
    let osc = null;
    let gainNode = null;
    let currentToneFreq = 700;
    let currentWpm = 20;

    // --- Web Audio Sidetone (единый AudioContext сайта, см. CLAUDE.md) ---
    function initAudio() {
        if (!audioCtx && typeof getSharedAudioContext === 'function') {
            audioCtx = getSharedAudioContext();
        }
        if (audioCtx && audioCtx.state === 'suspended') {
            try { audioCtx.resume(); } catch (_) {}
        }
    }

    function startSidetone() {
        if (!sidetoneToggle || !sidetoneToggle.checked) return;
        initAudio();
        if (!audioCtx || osc) return;

        const now = audioCtx.currentTime;
        const bus = (typeof getSharedMorseAudioBus === 'function')
            ? getSharedMorseAudioBus(audioCtx)
            : null;
        if (bus && typeof bus.configure === 'function') bus.configure();

        osc = audioCtx.createOscillator();
        gainNode = audioCtx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(currentToneFreq, now);

        gainNode.gain.setValueAtTime(0, now);
        gainNode.gain.linearRampToValueAtTime(0.2, now + 0.005);

        if (bus) {
            osc.connect(gainNode).connect(bus.input);
        } else {
            osc.connect(gainNode).connect(audioCtx.destination);
        }
        osc.start(now);
    }

    function stopSidetone() {
        if (!osc) return;
        const now = audioCtx.currentTime;
        gainNode.gain.linearRampToValueAtTime(0, now + 0.01);
        osc.stop(now + 0.015);
        osc = null;
    }

    // --- Индикация физического нажатия (LED и звук) ---
    let ledOffTimer = null;
    function pulseKeyIndicator(isDah) {
        if (ledKey) {
            ledKey.classList.add('active');
            clearTimeout(ledOffTimer);
            const duration = isDah ? (1200 / currentWpm) * 3 : (1200 / currentWpm);
            
            startSidetone();

            ledOffTimer = setTimeout(() => {
                ledKey.classList.remove('active');
                stopSidetone();
            }, duration * 0.85);
        }
    }

    // --- Обновление виртуального OLED 0.96" ---
    function hideOledTuneOverlay() {
        clearTimeout(oledTuneTimer);
        oledTuneTimer = null;
        if (oledTuneOverlay) oledTuneOverlay.hidden = true;
        if (oledBezel) oledBezel.classList.remove('is-tuning');
    }

    function showOledTuneOverlay(mode) {
        if (!oledTuneOverlay) return;
        const isSpeed = mode === 'speed';
        const value = isSpeed ? currentWpm : currentToneFreq;
        const min = isSpeed ? 10 : 400;
        const max = isSpeed ? 60 : 1200;
        const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));

        if (oledTuneLabel) {
            oledTuneLabel.textContent = t(isSpeed ? 'keyer.oled_tune_speed' : 'keyer.oled_tune_tone')
                || (isSpeed ? 'SPEED' : 'TONE');
        }
        if (oledTuneValue) oledTuneValue.textContent = value;
        if (oledTuneUnit) oledTuneUnit.textContent = isSpeed ? 'WPM' : 'Hz';
        if (oledTuneMin) oledTuneMin.textContent = min;
        if (oledTuneMax) oledTuneMax.textContent = max;
        if (oledTuneFill) oledTuneFill.style.width = `${pct}%`;

        oledTuneOverlay.hidden = false;
        if (oledBezel) oledBezel.classList.add('is-tuning');
        clearTimeout(oledTuneTimer);
        oledTuneTimer = setTimeout(hideOledTuneOverlay, 1800);
    }

    function updateOledHeader(wpm, pitch, showTune = true) {
        if (wpm && oledWpm) {
            currentWpm = parseInt(wpm, 10);
            oledWpm.textContent = `${currentWpm} WPM`;
            if (gaugeWpmVal) gaugeWpmVal.textContent = currentWpm;
            if (gaugeWpmBar) {
                const pct = Math.max(0, Math.min(100, ((currentWpm - 10) / (60 - 10)) * 100));
                gaugeWpmBar.style.width = `${pct}%`;
            }

            // Динамический расчёт длительностей по стандарту PARIS (T_dit = 1200 / WPM мс)
            const dMs = Math.round(1200 / currentWpm);
            const elDit = document.getElementById('val-dit-ms');
            const elDah = document.getElementById('val-dah-ms');
            const elChar = document.getElementById('val-char-pause-ms');
            const elWord = document.getElementById('val-word-pause-ms');
            const msUnit = t('js.paris.dot_unit') || 'ms';
            if (elDit) elDit.textContent = `${dMs} ${msUnit}`;
            if (elDah) elDah.textContent = `${dMs * 3} ${msUnit}`;
            if (elChar) elChar.textContent = `${dMs * 3} ${msUnit}`;
            if (elWord) elWord.textContent = `${dMs * 7} ${msUnit}`;

            if (window.TimingLab && window.TimingLab.setWpm) {
                window.TimingLab.setWpm(currentWpm);
            }
            updateEchoStatsUI();
            if (showTune) showOledTuneOverlay('speed');
        }
        if (pitch && oledPitch) {
            currentToneFreq = parseInt(pitch, 10);
            oledPitch.textContent = `${currentToneFreq} Hz`;
            if (gaugePitchVal) gaugePitchVal.textContent = currentToneFreq;
            if (gaugePitchBar) {
                const pct = Math.max(0, Math.min(100, ((currentToneFreq - 400) / (1200 - 400)) * 100));
                gaugePitchBar.style.width = `${pct}%`;
            }
            if (showTune) showOledTuneOverlay('tone');
        }
    }

    function appendOledMorseElement(el) {
        if (!oledMorse) return;
        currentMorseBuffer += el;
        if (currentMorseBuffer.length > 8) {
            currentMorseBuffer = currentMorseBuffer.substring(currentMorseBuffer.length - 8);
        }
        oledMorse.textContent = currentMorseBuffer;
        oledMorse.classList.add('pulse');
        setTimeout(() => oledMorse.classList.remove('pulse'), 80);
    }

    function renderOledText() {
        if (!oledCells.length) return;
        const padded = currentDecodedText.padEnd(OLED_MAX_CHARS, ' ').slice(0, OLED_MAX_CHARS);
        for (let i = 0; i < OLED_MAX_CHARS; i++) {
            const ch = padded[i];
            oledCells[i].textContent = ch === ' ' ? '' : ch;
            oledCells[i].classList.toggle('is-space', ch === ' ');
        }
    }

    function clearDecodedDisplay() {
        currentDecodedText = '';
        currentMorseBuffer = '';
        renderOledText();
        if (oledMorse) oledMorse.textContent = 'READY';
        if (oledLastChar) oledLastChar.textContent = '_';
    }

    function setOledDecodedChar(char) {
        if (oledLastChar) {
            oledLastChar.textContent = char;
            oledLastChar.classList.add('pop');
            setTimeout(() => oledLastChar.classList.remove('pop'), 200);
        }
        // Сбрасываем накопитель точек/тире после распознавания знака
        currentMorseBuffer = '';
    }

    function appendDecodedChar(char) {
        if (char !== ' ') setOledDecodedChar(char);

        currentDecodedText += char;
        // Как в прошивке v1.9.0: при переполнении 20 символов строка сдвигается на 10
        while (currentDecodedText.length > OLED_MAX_CHARS) {
            currentDecodedText = currentDecodedText.substring(OLED_COLS);
        }
        renderOledText();

        // Проверка в эхо-тестере
        checkEchoProgress(char);
    }

    // --- Лог терминала ---
    function appendTerminal(text, type = 'text') {
        if (!terminalBox) return;
        const span = document.createElement('span');
        span.className = `log-${type}`;
        span.textContent = text;
        terminalBox.appendChild(span);
        terminalBox.scrollTop = terminalBox.scrollHeight;
    }

    if (btnClearTerminal) {
        btnClearTerminal.addEventListener('click', () => {
            if (terminalBox) terminalBox.innerHTML = '';
        });
    }

    if (btnClearOled) {
        btnClearOled.addEventListener('click', () => {
            clearDecodedDisplay();
        });
    }

    // --- Парсер входящего потока данных Arduino ---
    let incomingBuffer = '';

    function parseIncomingStream(chunk) {
        // 1. Посимвольный разбор точек и тире для живой индикации
        for (let i = 0; i < chunk.length; i++) {
            const ch = chunk[i];
            if (ch === '.') {
                pulseKeyIndicator(false);
                appendOledMorseElement('.');
                appendTerminal('.', 'ditdah');
                if (window.TimingLab && window.TimingLab.onDit) window.TimingLab.onDit();
            } else if (ch === '-') {
                pulseKeyIndicator(true);
                appendOledMorseElement('-');
                appendTerminal('-', 'ditdah');
                if (window.TimingLab && window.TimingLab.onDah) window.TimingLab.onDah();
            }
        }

        incomingBuffer += chunk;

        // 2. Обработка сервисных сообщений скорости и тона
        let speedMatch;
        while ((speedMatch = incomingBuffer.match(/\[SPEED\]\s*(\d+)\s*WPM/i)) !== null) {
            updateOledHeader(speedMatch[1], null);
            const idx = incomingBuffer.indexOf(speedMatch[0]);
            incomingBuffer = incomingBuffer.substring(idx + speedMatch[0].length);
        }

        let toneMatch;
        while ((toneMatch = incomingBuffer.match(/\[TONE\]\s*(\d+)\s*Hz/i)) !== null) {
            updateOledHeader(null, toneMatch[1]);
            const idx = incomingBuffer.indexOf(toneMatch[0]);
            incomingBuffer = incomingBuffer.substring(idx + toneMatch[0].length);
        }

        // Стартовый баннер прошивки: "Speed : 20 WPM ..." / "Tone  : 700 Hz"
        const bootSpeedMatch = incomingBuffer.match(/Speed\s*:\s*(\d+)\s*WPM/i);
        if (bootSpeedMatch) updateOledHeader(bootSpeedMatch[1], null, false);
        const bootToneMatch = incomingBuffer.match(/Tone\s*:\s*(\d+)\s*Hz/i);
        if (bootToneMatch) updateOledHeader(null, bootToneMatch[1], false);

        // 3. Выделение декодированных букв вида [A], [9], [=], [<SK>] и т.д.
        // Ищем скобки и обязательно СРЕЗАЕМ их из буфера, чтобы они НИКОГДА не парсились повторно!
        let openIdx = incomingBuffer.indexOf('[');
        let closeIdx = incomingBuffer.indexOf(']', openIdx);

        while (openIdx !== -1 && closeIdx !== -1) {
            const token = incomingBuffer.substring(openIdx + 1, closeIdx).trim();
            const isPttService = token.startsWith('CFG') || token.startsWith('ERR');
            // [CFG]/[ERR] приходят через println(). Если ] уже получен, а хвост
            // строки ещё в пути, ждём следующий chunk, не разбирая её по частям.
            if (isPttService && !incomingBuffer.includes('\n')) break;

            // Срезаем всё до позиции после закрывающей скобки
            incomingBuffer = incomingBuffer.substring(closeIdx + 1);

            if (token === 'CLR') {
                // Прошивка v1.9.0: 6+ точек подряд очищают OLED и шлют [CLR]
                clearDecodedDisplay();
                handleHardwareClear();
                appendTerminal(' [CLR] ', 'sys');
            } else if (token.startsWith('CFG') || token.startsWith('ERR')) {
                // Служебные ответы v1.9.0 не являются принятыми буквами Морзе,
                // а их перевод строки не должен добавлять фантомный пробел слова.
                incomingBuffer = incomingBuffer.replace(/^[^\r\n]*(?:\r?\n)?/, '');
                appendTerminal(` [${token}] `, 'sys');
            } else if (!token.includes('>') && !token.startsWith('SPEED') && !token.startsWith('TONE') && !token.startsWith('CW')) {
                // Игнорируем псевдографические шкалы прогресс-бара [======>  ] и сервисные теги
                if (token.length > 0) {
                    appendDecodedChar(token);
                    appendTerminal(` [${token}] `, 'char');
                    if (window.TimingLab && window.TimingLab.onChar) window.TimingLab.onChar(token);
                }
            }

            openIdx = incomingBuffer.indexOf('[');
            closeIdx = incomingBuffer.indexOf(']', openIdx);
        }

        // 4. Межсловный пробел при переходе на новую строку
        if (incomingBuffer.includes('\n')) {
            const lines = incomingBuffer.split('\n');
            if (lines.length > 1) {
                if (currentDecodedText.length > 0 && !currentDecodedText.endsWith(' ')) {
                    appendDecodedChar(' ');
                }
                if (oledMorse) oledMorse.textContent = 'READY';
                appendTerminal('\n', 'sys');
                if (window.TimingLab && window.TimingLab.onSpace) window.TimingLab.onSpace();
                incomingBuffer = lines[lines.length - 1];
            }
        }

        // Защита от переполнения остаточного мусора
        if (incomingBuffer.length > 256) {
            incomingBuffer = incomingBuffer.substring(incomingBuffer.length - 64);
        }
    }

    // --- WebSerial API подключение ---
    async function connectSerial() {
        if (!('serial' in navigator)) {
            const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
            if (window.location.protocol !== 'https:' && !isLocal) {
                alert(t('keyhardware.err_https') || '⚠️ WebSerial API requires HTTPS or localhost!');
                appendTerminal(t('keyhardware.err_https_term') || '\n[ERROR] WebSerial blocked on insecure HTTP.\n', 'sys');
            } else {
                alert(t('keyhardware.err_browser') || '⚠️ Your browser does not support WebSerial API.');
                appendTerminal(t('keyhardware.err_browser_term') || '\n[ERROR] Browser does not support WebSerial API.\n', 'sys');
            }
            return;
        }

        try {
            port = await navigator.serial.requestPort();
            await port.open({ baudRate: 115200 });

            keepReading = true;
            btnConnect.textContent = t('keyhardware.btn_disconnect') || 'Отключить ключ';
            btnConnect.classList.add('connected');
            if (badgeStatus) {
                badgeStatus.textContent = t('keyhardware.status_online') || '● НА СВЯЗИ (115200)';
                badgeStatus.style.color = '#4fd8c4';
                badgeStatus.style.borderColor = '#4fd8c4';
            }

            hideOledTuneOverlay();
            clearDecodedDisplay();

            appendTerminal(t('keyhardware.sys_port_open') || '\n[СИСТЕМА] Порт 115200 бод открыт! Ожидание сигналов с ключа...\n', 'sys');

            const textDecoder = new TextDecoderStream();
            const readableStreamClosed = port.readable.pipeTo(textDecoder.writable);
            reader = textDecoder.readable.getReader();

            while (keepReading) {
                const { value, done } = await reader.read();
                if (done) {
                    break;
                }
                if (value) {
                    parseIncomingStream(value);
                }
            }
        } catch (err) {
            console.warn('WebSerial error / cancelled:', err);
            if (err.name === 'NotFoundError') {
                appendTerminal(t('keyhardware.sys_port_cancelled') || '\n[СИСТЕМА] Выбор COM-порта отменён.\n', 'sys');
            } else {
                const msg = err.message || String(err);
                const errMsg = (t('keyhardware.err_open_port') || '\n[ОШИБКА] Не удалось открыть порт: {msg}\n').replace('{msg}', msg);
                appendTerminal(errMsg, 'sys');
                if (msg.toLowerCase().includes('failed to open') || msg.toLowerCase().includes('access denied') || err.name === 'NetworkError') {
                    alert(t('keyhardware.err_port_busy') || '⚠️ Не удалось открыть COM-порт!');
                }
            }
            disconnectSerial();
        }
    }

    async function disconnectSerial() {
        keepReading = false;
        if (reader) {
            try {
                await reader.cancel();
                reader.releaseLock();
            } catch (e) {}
            reader = null;
        }
        if (port) {
            try {
                await port.close();
            } catch (e) {}
            port = null;
        }

        if (btnConnect) {
            btnConnect.textContent = t('keyhardware.btn_connect') || 'Подключить ключ по USB';
            btnConnect.classList.remove('connected');
        }
        if (badgeStatus) {
            badgeStatus.textContent = t('keyhardware.status_offline') || '● ОТКЛЮЧЕН';
            badgeStatus.style.color = 'var(--text-muted)';
            badgeStatus.style.borderColor = 'var(--border)';
        }
        hideOledTuneOverlay();
        clearDecodedDisplay();
        appendTerminal(t('keyhardware.sys_port_disconnected') || '\n[СИСТЕМА] Устройство отключено.\n', 'sys');
    }

    if (btnConnect) {
        btnConnect.addEventListener('click', () => {
            if (port) {
                disconnectSerial();
            } else {
                connectSerial();
            }
        });
    }

    if (navigator.serial) {
        navigator.serial.addEventListener('disconnect', () => {
            disconnectSerial();
        });
    } else {
        if (badgeStatus) {
            badgeStatus.textContent = t('keyhardware.status_no_serial') || '● НЕТ WEBSERIAL';
            badgeStatus.style.color = '#f87171';
            badgeStatus.style.borderColor = 'rgba(239, 68, 68, 0.4)';
        }
        if (btnConnect) {
            btnConnect.title = t('keyer.browsers_unsupported') || 'WebSerial недоступен в этом браузере.';
        }
    }

    // --- Интерактивный эхо-тренажёр CW Pro ---
    // Позывные подтягиваются из общей базы MorseWave через api/callsigns.php;
    // этот список остаётся запасным, если сеть или API недоступны.
    const ECHO_CALLSIGNS_FALLBACK = [
        'R9OGL', 'R8OA', 'RA9O', 'UA9O', 'UA9OC', 'RK9O', 'RN9O', 'RU9CD', 'RA9F',
        'UA3XYZ', 'R1ABC', 'R7ABC', 'R2XY', 'RA1XYZ', 'RN6AB', 'RV3EF', 'RW4GH',
        'RX2IJ', 'RZ8KL', 'RC5MN', 'RD7OP', 'RO1QR', 'UA9XYZ', 'UB4ABC', 'UI8AB',
        'RK4W', 'RZ6D', 'W1AW', 'K5ZZ', 'N4XYZ', 'AA7BC', 'G0ABC', 'M0XYZ',
        'DL1ABC', 'DK5XYZ', 'DJ9ZB', 'JA1ABC', 'JH3XYZ', 'F5ABC', 'EA1XYZ',
        'SP5ABC', 'SM0XYZ', 'VE3ABC', 'VK2ABC', 'ZL1ABC', 'HB9ABC', 'PY2ABC',
        'LU1ABC', 'OK1ABC', 'OE3XYZ', 'I2ABC'
    ];
    const echoCategories = {
        callsigns: [...ECHO_CALLSIGNS_FALLBACK],
        qcodes: [
            'CQ CQ', '73 DE R9OGL', 'QRZ?', 'QTH', 'RST 599', 'GM OM', 'GE OM', 'GA OM',
            'PSE K', 'TNX 73', 'TU 73', 'FB OM', 'QSL PSE', 'QSO', 'QRP', 'QRO',
            'QRS', 'QRQ', 'QRM', 'QRN', 'HW?', 'SK', 'CL', 'UR 599', 'MY QTH',
            'RIG 100W', 'ANT DIPOLE', 'CFM', 'RPRT 599', 'OP OM', 'CUAGN 73'
        ],
        contest: [
            '5NN 001', '5NN 599', 'TEST R9OGL', 'TU 5NN TU', '599 16', 'CQ TEST',
            'UR 5NN 01', '73 EE', '5NN BK', 'NR 001', 'CFM 5NN'
        ],
        groups: [
            'VVV =', 'PARIS', 'SOS', 'CQ', 'DE', 'BK', 'K', 'KN', 'AS', 'AR',
            'SK', 'BT', 'UR', 'MY', 'TNX', 'TKS', 'PSE', 'FB', 'WX', 'RST',
            'CFM', '73', '88'
        ]
    };

    let activeCategory = 'callsigns';
    let activeMode = 'audio'; // 'audio' | 'visual' | 'both'
    let currentEchoIndex = 0;
    let userEchoBuffer = '';
    let echoStreak = 0;
    let echoScore = 0;
    let isPlayingAudio = false;
    let currentMorsePlayer = null;
    let isEchoRunning = false;

    // Echo Trainer 2.0: адаптивная скорость, реакция, повторы, сессия
    // XP: только за полностью и верно переданную цель, пропорционально числу
    // знаков (как в «Группах»/«Словах»), с потолком на одну цель. За ошибки,
    // частичный ввод, старт сессии или нажатие «Далее» XP не начисляется.
    // Калибровка по xp_log (v2.125.10): при 1 XP/знак эхо-тренировка давала
    // ~64 XP/10 мин против 800–1100 у остальных режимов. Теперь 5 XP/знак:
    // позывной из 5 знаков = 25 XP (как отправка буквы ключом), длинная фраза
    // упирается в 60 XP. По прошлым сессиям это ~350–500 XP/10 мин с учётом
    // реальных ошибок — без уравнивания с чистым приёмом на слух.
    const ECHO_XP_PER_CHAR = 5;
    const ECHO_XP_MAX_PER_TARGET = 60;
    // Все знаки цели верны, но сбиты пробелы (R9 OGL / CQCQ): не гоняем
    // новичка на бесконечный повтор — засчитываем цель с половиной XP
    // и явным замечанием, чтобы он видел прогресс и учился паузам.
    const ECHO_XP_SPACING_FACTOR = 0.5;
    let echoSessionXp = 0;
    let echoDbXpEarned = 0;
    let echoSessionStartTime = 0;
    let echoSessionOpen = false;
    let echoWpm = currentWpm || 20;
    let echoPromptEndTime = 0;
    let echoResponseStartTime = 0;
    let echoAcceptInputAfter = 0;
    let echoFirstKeyTime = 0;
    let echoSessionCorrect = 0;
    let echoSessionErrors = 0;
    let echoSessionPrompts = 0;
    let echoReactionSumMs = 0;
    let echoReactionCount = 0;
    let echoRepeatsLeft = 0;
    let echoInputLocked = false;
    let echoPlaybackId = 0;
    let echoThinkTimer = null;
    let echoAdvanceTimer = null;

    const echoTargetEl = document.getElementById('echo-target-text');
    const echoResultEl = document.getElementById('echo-result-text');
    const btnToggleEcho = document.getElementById('btn-toggle-echo');
    const echoToggleLabel = document.getElementById('echo-toggle-label');
    const btnNextEcho = document.getElementById('btn-next-echo');
    const btnPlayEcho = document.getElementById('btn-play-echo');
    const btnResetEcho = document.getElementById('btn-reset-echo');
    const echoCategorySelect = document.getElementById('echo-category-select');
    const btnModeEcho = document.getElementById('btn-mode-echo');
    const btnModeVisual = document.getElementById('btn-mode-visual');
    const btnModeBoth = document.getElementById('btn-mode-both');
    const echoAdaptiveToggle = document.getElementById('echo-adaptive-enabled');
    const echoThinkSelect = document.getElementById('echo-think-time');
    const echoRepeatSelect = document.getElementById('echo-repeat-when-wrong');
    const echoMaxWordsSelect = document.getElementById('echo-max-words');
    const echoStreakVal = document.getElementById('echo-streak-val');
    const echoScoreVal = document.getElementById('echo-score-val');
    const echoWpmVal = document.getElementById('echo-wpm-val');
    const echoReactionVal = document.getElementById('echo-reaction-val');
    const echoErrorsVal = document.getElementById('echo-errors-val');
    const echoProgressVal = document.getElementById('echo-progress-val');
    const echoInstructions = document.getElementById('echo-instructions-text');

    function getEchoTarget() {
        const list = echoCategories[activeCategory] || echoCategories.callsigns;
        return list[currentEchoIndex] || '';
    }

    function getEchoRepeatsSetting() {
        return Math.max(0, parseInt(echoRepeatSelect?.value || '1', 10) || 0);
    }

    function getEchoThinkMs() {
        return Math.max(0, parseInt(echoThinkSelect?.value || '0', 10) || 0);
    }

    function getEchoMaxWords() {
        return Math.max(0, parseInt(echoMaxWordsSelect?.value || '0', 10) || 0);
    }

    function isEchoAdaptive() {
        return !!(echoAdaptiveToggle && echoAdaptiveToggle.checked);
    }

    function getEchoWpm() {
        return isEchoAdaptive() ? echoWpm : (currentWpm || 20);
    }

    function clearEchoTimers() {
        clearTimeout(echoThinkTimer);
        clearTimeout(echoAdvanceTimer);
        echoThinkTimer = null;
        echoAdvanceTimer = null;
    }

    function updateEchoTargetDisplay() {
        if (!echoTargetEl) return;
        const target = getEchoTarget();
        const masked = activeMode === 'audio' && isEchoRunning;
        echoTargetEl.textContent = masked ? target.replace(/[^\s]/g, '•') : target;
        echoTargetEl.classList.toggle('is-masked', masked);
    }

    function updateEchoStatsUI() {
        if (echoStreakVal) echoStreakVal.textContent = echoStreak;
        if (echoScoreVal) echoScoreVal.textContent = echoScore;
        if (echoWpmVal) echoWpmVal.textContent = Math.round(getEchoWpm());
        if (echoReactionVal) {
            echoReactionVal.textContent = echoReactionCount > 0
                ? `${(echoReactionSumMs / echoReactionCount / 1000).toFixed(1)} ${t('keyer.echo_sec_unit') || 's'}`
                : '—';
        }
        if (echoErrorsVal) echoErrorsVal.textContent = echoSessionErrors;
        if (echoProgressVal) {
            const max = getEchoMaxWords();
            echoProgressVal.textContent = max > 0
                ? `${echoSessionPrompts}/${max}`
                : String(echoSessionPrompts);
        }
    }

    function finalizeEchoSession() {
        if (!echoSessionOpen) return;
        echoSessionOpen = false;
        const dur = echoSessionStartTime > 0
            ? Math.max(0, Math.round((Date.now() - echoSessionStartTime) / 1000))
            : 0;
        if (echoDbXpEarned > 0 && typeof Progress !== 'undefined' && typeof Progress.logXp === 'function') {
            Progress.logXp(echoDbXpEarned, 'keyer_echo', {
                wpm: Math.round(getEchoWpm()),
                dur,
                err: echoSessionErrors,
                ok: echoSessionCorrect,
                mode: activeMode,
                category: activeCategory
            });
        }
        echoDbXpEarned = 0;
        if ((echoSessionCorrect > 0 || echoSessionPrompts > 0) && typeof Progress !== 'undefined') {
            try {
                if (dur >= 3 && typeof Progress.addTrainingTime === 'function') {
                    Progress.addTrainingTime(dur);
                }
            } catch (_) {}
            try {
                if (typeof Progress.markDailyActivity === 'function') {
                    Progress.markDailyActivity();
                }
            } catch (_) {}
        }
    }

    function saveEchoSettings() {
        try {
            localStorage.setItem('morse_keyer_echo_settings', JSON.stringify({
                mode: activeMode,
                adaptive: isEchoAdaptive(),
                think: getEchoThinkMs(),
                repeats: getEchoRepeatsSetting(),
                maxWords: getEchoMaxWords(),
                category: activeCategory
            }));
        } catch (_) {}
    }

    function loadEchoSettings() {
        try {
            const raw = localStorage.getItem('morse_keyer_echo_settings');
            if (!raw) return;
            const s = JSON.parse(raw);
            if (['audio', 'visual', 'both'].includes(s.mode)) activeMode = s.mode;
            if (echoAdaptiveToggle) echoAdaptiveToggle.checked = !!s.adaptive;
            if (echoThinkSelect && s.think != null) echoThinkSelect.value = String(s.think);
            if (echoRepeatSelect && s.repeats != null) echoRepeatSelect.value = String(s.repeats);
            if (echoMaxWordsSelect && s.maxWords != null) echoMaxWordsSelect.value = String(s.maxWords);
            if (echoCategorySelect && s.category && Array.from(echoCategorySelect.options).some(o => o.value === s.category)) {
                activeCategory = s.category;
                echoCategorySelect.value = s.category;
            }
        } catch (_) {}
    }

    function playSuccessChirp() {
        try {
            initAudio();
            if (!audioCtx) return;
            const now = audioCtx.currentTime;
            const oscNode = audioCtx.createOscillator();
            const gNode = audioCtx.createGain();
            oscNode.type = 'triangle';
            oscNode.frequency.setValueAtTime(659.25, now); // E5
            oscNode.frequency.setValueAtTime(880, now + 0.08); // A5
            gNode.gain.setValueAtTime(0.18, now);
            gNode.gain.linearRampToValueAtTime(0, now + 0.28);
            oscNode.connect(gNode).connect(audioCtx.destination);
            oscNode.start(now);
            oscNode.stop(now + 0.28);
        } catch (_) {}
    }

    function playErrorTone() {
        try {
            initAudio();
            if (!audioCtx) return;
            const now = audioCtx.currentTime;
            const oscNode = audioCtx.createOscillator();
            const gNode = audioCtx.createGain();
            oscNode.type = 'sine';
            oscNode.frequency.setValueAtTime(330, now);
            oscNode.frequency.linearRampToValueAtTime(180, now + 0.18);
            gNode.gain.setValueAtTime(0.12, now);
            gNode.gain.linearRampToValueAtTime(0, now + 0.2);
            oscNode.connect(gNode).connect(audioCtx.destination);
            oscNode.start(now);
            oscNode.stop(now + 0.22);
        } catch (_) {}
    }

    function beginEchoResponseWindow() {
        clearTimeout(echoThinkTimer);
        clearTimeout(echoAdvanceTimer);
        echoThinkTimer = null;
        echoAdvanceTimer = null;
        userEchoBuffer = '';
        echoInputLocked = false;
        echoFirstKeyTime = 0;
        echoPromptEndTime = performance.now();
        const thinkMs = getEchoThinkMs();
        echoResponseStartTime = echoPromptEndTime + thinkMs;
        echoAcceptInputAfter = echoResponseStartTime;
        const showWaiting = () => {
            if (!isEchoRunning) return;
            if (echoResultEl) {
                echoResultEl.innerHTML = '<span class="echo-muted">' + (t('keyhardware.echo_waiting_paddle') || 'Ожидание передачи веслом...') + '</span>';
            }
        };
        if (thinkMs > 0) {
            if (echoResultEl) {
                echoResultEl.innerHTML = '<span class="echo-muted">' + (t('keyer.echo_think_prompt') || 'Подумайте…') + '</span>';
            }
            echoThinkTimer = setTimeout(showWaiting, thinkMs);
        } else {
            showWaiting();
        }
    }

    async function playCurrentEchoAudio() {
        const phrase = getEchoTarget();
        if (!phrase || isPlayingAudio) return;
        if (typeof MorseAudio === 'undefined') {
            console.warn('MorseAudio class not loaded');
            return;
        }

        const playbackId = ++echoPlaybackId;
        clearTimeout(echoThinkTimer);
        clearTimeout(echoAdvanceTimer);

        try {
            isPlayingAudio = true;
            if (btnPlayEcho) {
                btnPlayEcho.style.opacity = '0.7';
                btnPlayEcho.innerHTML = '<span>🔊</span> <span>' + (t('keyhardware.echo_playing') || 'Звучит...') + '</span>';
            }

            if (currentMorsePlayer && currentMorsePlayer.stop) {
                currentMorsePlayer.stop();
            }

            const wpm = Math.min(60, Math.max(8, Number(getEchoWpm()) || 20));
            currentMorsePlayer = new MorseAudio({
                freq: currentToneFreq || 700,
                wpm
            });

            await currentMorsePlayer.play(phrase);
        } catch (e) {
            console.warn('Echo audio play error:', e);
        } finally {
            if (playbackId !== echoPlaybackId) return;
            isPlayingAudio = false;
            if (btnPlayEcho) {
                btnPlayEcho.style.opacity = '1';
                btnPlayEcho.innerHTML = '<span>🔊</span> <span>' + (t('keyhardware.echo_repeat') || 'Повторить') + '</span>';
            }
            if (isEchoRunning) beginEchoResponseWindow();
        }
    }

    function finishEchoSession() {
        if (!isEchoRunning) return;
        isEchoRunning = false;
        echoPlaybackId++;
        clearEchoTimers();
        if (currentMorsePlayer && currentMorsePlayer.stop) currentMorsePlayer.stop();
        isPlayingAudio = false;
        if (btnToggleEcho) btnToggleEcho.classList.remove('is-running');
        if (echoToggleLabel) echoToggleLabel.textContent = t('keyhardware.echo_start') || 'Начать тренировку';
        const avgReaction = echoReactionCount > 0
            ? (echoReactionSumMs / echoReactionCount / 1000).toFixed(1)
            : '—';
        const sessionXp = echoSessionXp;
        finalizeEchoSession();
        if (echoResultEl) {
            echoResultEl.innerHTML = '<span class="echo-muted">' + t('keyer.echo_session_done', {
                '{ok}': String(echoSessionCorrect),
                '{err}': String(echoSessionErrors),
                '{reaction}': avgReaction,
                '{xp}': String(sessionXp)
            }) + '</span>';
        }
        updateEchoTargetDisplay();
        updateEchoStatsUI();
    }

    function toggleEchoSession() {
        if (isEchoRunning) {
            isEchoRunning = false;
            echoPlaybackId++;
            clearEchoTimers();
            if (currentMorsePlayer && currentMorsePlayer.stop) currentMorsePlayer.stop();
            isPlayingAudio = false;
            finalizeEchoSession();
            if (btnPlayEcho) {
                btnPlayEcho.style.opacity = '1';
                btnPlayEcho.innerHTML = '<span>🔊</span> <span>' + (t('keyhardware.echo_repeat') || 'Повторить') + '</span>';
            }
            if (btnToggleEcho) btnToggleEcho.classList.remove('is-running');
            if (echoToggleLabel) echoToggleLabel.textContent = t('keyhardware.echo_start') || 'Начать тренировку';
            if (echoResultEl) {
                echoResultEl.innerHTML = '<span class="echo-muted">' + (t('keyhardware.echo_paused_prompt') || 'Тренировка на паузе. Нажмите [▶ Начать тренировку]') + '</span>';
            }
            updateEchoTargetDisplay();
            return;
        }

        isEchoRunning = true;
        echoSessionOpen = true;
        echoSessionStartTime = Date.now();
        echoSessionXp = 0;
        echoDbXpEarned = 0;
        echoSessionCorrect = 0;
        echoSessionErrors = 0;
        echoSessionPrompts = 0;
        echoReactionSumMs = 0;
        echoReactionCount = 0;
        echoRepeatsLeft = getEchoRepeatsSetting();
        if (isEchoAdaptive()) echoWpm = currentWpm || 20;
        if (btnToggleEcho) btnToggleEcho.classList.add('is-running');
        if (echoToggleLabel) echoToggleLabel.textContent = t('keyhardware.echo_pause') || 'Пауза';
        if (echoResultEl) {
            echoResultEl.innerHTML = '<span class="echo-muted">' + (t('keyhardware.echo_listen_prompt') || 'Слушайте позывной и повторяйте на ключе...') + '</span>';
        }
        updateEchoStatsUI();
        startEchoPrompt(true);
    }

    function startEchoPrompt(autoPlay = true) {
        clearEchoTimers();
        echoPlaybackId++;
        if (currentMorsePlayer && currentMorsePlayer.stop) currentMorsePlayer.stop();
        isPlayingAudio = false;
        if (btnPlayEcho) {
            btnPlayEcho.style.opacity = '1';
            btnPlayEcho.innerHTML = '<span>🔊</span> <span>' + (t('keyhardware.echo_repeat') || 'Повторить') + '</span>';
        }
        userEchoBuffer = '';
        echoInputLocked = false;
        echoFirstKeyTime = 0;
        updateEchoTargetDisplay();

        if (!isEchoRunning) {
            if (echoResultEl) {
                echoResultEl.innerHTML = '<span class="echo-muted">' + (t('keyhardware.echo_click_start_prompt') || 'Нажмите [▶ Начать тренировку], чтобы услышать позывной в эфире') + '</span>';
            }
            return;
        }

        if (activeMode === 'visual' || !autoPlay) {
            if (autoPlay) {
                beginEchoResponseWindow();
            } else if (echoResultEl) {
                echoResultEl.innerHTML = '<span class="echo-muted">' + (t('keyhardware.echo_click_start_prompt') || 'Нажмите [▶ Начать тренировку], чтобы услышать позывной в эфире') + '</span>';
            }
            return;
        }

        if (echoResultEl) {
            echoResultEl.innerHTML = '<span class="echo-muted">' + (t('keyhardware.echo_listen_prompt') || 'Слушайте позывной и повторяйте на ключе...') + '</span>';
        }
        echoAdvanceTimer = setTimeout(() => {
            if (isEchoRunning) playCurrentEchoAudio();
        }, 300);
    }

    function setEchoPhrase(index, autoPlay = false) {
        const list = echoCategories[activeCategory] || echoCategories.callsigns;
        if (!list.length) return;
        currentEchoIndex = ((index % list.length) + list.length) % list.length;
        echoRepeatsLeft = getEchoRepeatsSetting();
        startEchoPrompt(autoPlay);
    }

    function handleHardwareClear() {
        if (!isEchoRunning) return;
        userEchoBuffer = '';
        echoFirstKeyTime = 0;
        if (echoResultEl) {
            echoResultEl.innerHTML = '<span class="echo-muted">' + (t('keyhardware.echo_waiting_paddle') || 'Ожидание передачи веслом...') + '</span>';
        }
    }

    function checkEchoProgress(char) {
        if (!echoTargetEl || !echoResultEl) return;
        if (!isEchoRunning || isPlayingAudio) return;
        if (performance.now() < echoAcceptInputAfter) return;
        // После зачёта или ошибки ждём следующую цель/повтор (1.2–1.4 с):
        // хвостовой пробел от паузы после последней буквы не должен
        // дорисовываться красным и повторно начислять XP.
        if (echoInputLocked) return;
        const target = getEchoTarget();
        if (!target) return;

        if (char === ' ' && userEchoBuffer.length === 0) return;
        if (char === ' ' && userEchoBuffer.endsWith(' ')) return;
        // Раньше пробел из аппаратного ключа молча отбрасывался, если в цели
        // нет пробела: «R9 OGL» принималось как «R9OGL». Теперь пробел —
        // полноправный символ: лишний разрыв внутри позывного/слова или
        // пропущенный пробел между словами — ошибка (как в «Эфире»).

        if (userEchoBuffer.length === 0 && char !== ' ' && !echoFirstKeyTime) {
            echoFirstKeyTime = performance.now();
        }
        userEchoBuffer += (char === ' ') ? ' ' : char.trim();

        const userChars = userEchoBuffer.replace(/\s/g, '').length;
        const targetChars = target.replace(/\s/g, '').length;
        const spacingOnly = userChars === targetChars
            && userEchoBuffer !== target
            && userEchoBuffer.replace(/\s/g, '') === target.replace(/\s/g, '');

        let html = '';
        let hasError = false;

        for (let i = 0; i < userEchoBuffer.length; i++) {
            const uChar = userEchoBuffer[i];
            const tChar = target[i];
            // Пробел показываем точкой, иначе ошибка пробела не видна глазу.
            const shown = uChar === ' ' ? '·' : uChar;

            if (spacingOnly) {
                // Буквы/цифры все на месте — не красим хвост красным из-за
                // сдвига; просто помечаем пробелы янтарным.
                html += uChar === ' '
                    ? `<span class="echo-char-spacing">${shown}</span>`
                    : `<span class="echo-char-ok">${shown}</span>`;
                continue;
            }

            if (uChar === tChar) {
                html += `<span class="echo-char-ok">${shown}</span>`;
            } else {
                const cls = (uChar === ' ' || tChar === ' ') ? 'echo-char-spacing' : 'echo-char-bad';
                html += `<span class="${cls}">${shown}</span>`;
                hasError = true;
            }
        }

        echoResultEl.innerHTML = html;

        if (userEchoBuffer === target) {
            echoInputLocked = true;
            echoStreak++;
            echoScore++;
            echoSessionCorrect++;
            echoSessionPrompts++;
            const scorableChars = target.replace(/\s/g, '').length;
            const xpGain = Math.min(
                ECHO_XP_MAX_PER_TARGET,
                Math.max(1, Math.round(scorableChars * ECHO_XP_PER_CHAR))
            );
            echoSessionXp += xpGain;
            echoDbXpEarned += xpGain;
            if (typeof Progress !== 'undefined' && typeof Progress.addXp === 'function') {
                Progress.addXp(xpGain);
            }
            if (echoFirstKeyTime > 0 && echoResponseStartTime > 0) {
                echoReactionSumMs += Math.max(0, echoFirstKeyTime - echoResponseStartTime);
                echoReactionCount++;
            }
            if (isEchoAdaptive()) {
                echoWpm = Math.min(60, Math.max(8, (echoWpm || currentWpm || 20) + 1));
            }
            updateEchoStatsUI();

            echoResultEl.innerHTML += ' <b class="echo-perfect">' + (t('keyhardware.echo_perfect') || '✓ 100% В ЭФИРЕ!') + '</b>'
                + ' <span class="echo-xp-gain">' + t('keyer.echo_xp_gain', { '{xp}': xpGain }) + '</span>';
            playSuccessChirp();

            const maxWords = getEchoMaxWords();
            echoAdvanceTimer = setTimeout(() => {
                if (!isEchoRunning) return;
                if (maxWords > 0 && echoSessionPrompts >= maxWords) {
                    finishEchoSession();
                } else {
                    setEchoPhrase(currentEchoIndex + 1, true);
                }
            }, 1400);
        } else if (spacingOnly) {
            // Буквы/цифры все верные, ошибка только в пробелах: принимаем цель
            // с замечанием и половинным XP, идём дальше (серия рвётся,
            // адаптивная скорость не растёт).
            echoInputLocked = true;
            echoStreak = 0;
            echoSessionErrors++;
            echoSessionPrompts++;
            const scorableChars = target.replace(/\s/g, '').length;
            const fullXp = Math.min(
                ECHO_XP_MAX_PER_TARGET,
                Math.max(1, Math.round(scorableChars * ECHO_XP_PER_CHAR))
            );
            const xpGain = Math.max(1, Math.round(fullXp * ECHO_XP_SPACING_FACTOR));
            echoSessionXp += xpGain;
            echoDbXpEarned += xpGain;
            if (typeof Progress !== 'undefined' && typeof Progress.addXp === 'function') {
                Progress.addXp(xpGain);
            }
            updateEchoStatsUI();
            echoResultEl.innerHTML += ' <b class="echo-spacing-warn">'
                + (t('keyhardware.echo_spacing_partial') || 'Пробелы: знаки в слове — слитно, слова — паузой. XP ×0.5')
                + '</b> <span class="echo-xp-gain">' + t('keyer.echo_xp_gain', { '{xp}': xpGain }) + '</span>';
            playErrorTone();
            echoAdvanceTimer = setTimeout(() => {
                if (!isEchoRunning) return;
                const maxWords = getEchoMaxWords();
                if (maxWords > 0 && echoSessionPrompts >= maxWords) {
                    finishEchoSession();
                } else {
                    setEchoPhrase(currentEchoIndex + 1, true);
                }
            }, 1400);
        } else if (hasError && userChars >= targetChars) {
            echoInputLocked = true;
            echoStreak = 0;
            echoSessionErrors++;
            if (isEchoAdaptive()) {
                echoWpm = Math.max(8, (echoWpm || currentWpm || 20) - 1);
            }
            updateEchoStatsUI();
            echoResultEl.innerHTML += ' <span class="echo-error-reset">' + (t('keyhardware.echo_error_reset') || '[Ошибка передачи, нажмите ⌫ Сброс]') + '</span>';
            playErrorTone();

            const repeatsLeft = echoRepeatsLeft;
            echoAdvanceTimer = setTimeout(() => {
                if (!isEchoRunning) return;
                if (repeatsLeft > 0) {
                    echoRepeatsLeft = repeatsLeft - 1;
                    startEchoPrompt(true);
                } else {
                    echoSessionPrompts++;
                    updateEchoStatsUI();
                    const maxWords = getEchoMaxWords();
                    if (maxWords > 0 && echoSessionPrompts >= maxWords) {
                        finishEchoSession();
                    } else {
                        setEchoPhrase(currentEchoIndex + 1, true);
                    }
                }
            }, 1200);
        }
    }

    if (btnToggleEcho) {
        btnToggleEcho.addEventListener('click', toggleEchoSession);
    }

    if (btnNextEcho) {
        btnNextEcho.addEventListener('click', () => {
            setEchoPhrase(currentEchoIndex + 1, isEchoRunning);
        });
    }

    if (btnResetEcho) {
        btnResetEcho.addEventListener('click', () => {
            userEchoBuffer = '';
            echoFirstKeyTime = 0;
            if (echoResultEl) {
                echoResultEl.innerHTML = '<span class="echo-muted">' + (t('keyhardware.echo_waiting_paddle') || 'Ожидание передачи веслом...') + '</span>';
            }
        });
    }

    if (btnPlayEcho) {
        btnPlayEcho.addEventListener('click', () => {
            if (isEchoRunning) {
                userEchoBuffer = '';
                echoFirstKeyTime = 0;
            }
            playCurrentEchoAudio();
        });
    }

    if (echoCategorySelect) {
        echoCategorySelect.addEventListener('change', (e) => {
            activeCategory = e.target.value;
            saveEchoSettings();
            setEchoPhrase(0, isEchoRunning);
        });
    }

    if (echoAdaptiveToggle) {
        echoAdaptiveToggle.addEventListener('change', () => {
            if (echoAdaptiveToggle.checked) echoWpm = currentWpm || 20;
            updateEchoStatsUI();
            saveEchoSettings();
        });
    }

    if (echoThinkSelect) {
        echoThinkSelect.addEventListener('change', () => {
            saveEchoSettings();
        });
    }

    if (echoRepeatSelect) {
        echoRepeatSelect.addEventListener('change', () => {
            echoRepeatsLeft = getEchoRepeatsSetting();
            saveEchoSettings();
        });
    }

    if (echoMaxWordsSelect) {
        echoMaxWordsSelect.addEventListener('change', () => {
            updateEchoStatsUI();
            saveEchoSettings();
        });
    }

    function updateModeUI() {
        const modes = [
            [btnModeEcho, 'audio', 'keyhardware.echo_instr_echo', 'Сайт воспроизводит позывной в эфире. Внимательно прослушайте его и повторите веслом на ключе!'],
            [btnModeVisual, 'visual', 'keyhardware.echo_instr_visual', 'Читайте текст с экрана и передавайте его вашим манипулятором, отрабатывая ритм и чистоту.'],
            [btnModeBoth, 'both', 'keyhardware.echo_instr_both', 'Сайт воспроизводит фразу и показывает её на экране — повторите её ключом и сверьте ритм.']
        ];
        modes.forEach(([btn, mode]) => {
            if (!btn) return;
            const isActive = activeMode === mode;
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-pressed', String(isActive));
        });
        if (echoInstructions) {
            const current = modes.find(([, mode]) => mode === activeMode) || modes[0];
            echoInstructions.textContent = t(current[2]) || current[3];
        }
        updateEchoTargetDisplay();
    }

    function setEchoMode(mode) {
        if (!['audio', 'visual', 'both'].includes(mode)) return;
        activeMode = mode;
        saveEchoSettings();
        updateModeUI();
        setEchoPhrase(currentEchoIndex, isEchoRunning);
        updateEchoStatsUI();
    }

    if (btnModeEcho) btnModeEcho.addEventListener('click', () => setEchoMode('audio'));
    if (btnModeVisual) btnModeVisual.addEventListener('click', () => setEchoMode('visual'));
    if (btnModeBoth) btnModeBoth.addEventListener('click', () => setEchoMode('both'));

    // Подтягиваем реальные позывные из общей базы MorseWave (world-выборка)
    async function loadEchoCallsignsFromBase() {
        try {
            const res = await fetch('api/callsigns.php?count=100&preset=world', {
                headers: { Accept: 'application/json' },
                cache: 'no-store'
            });
            if (!res.ok) return;
            const data = await res.json();
            const calls = (Array.isArray(data) ? data : [])
                .map(item => (typeof item === 'string') ? item : item?.callsign)
                .map(call => String(call || '').trim().toUpperCase())
                .filter(call => /^[A-Z0-9]{3,8}$/.test(call));
            const unique = [...new Set(calls)];
            if (unique.length < 5) return;
            echoCategories.callsigns = unique;
            if (activeCategory === 'callsigns') {
                if (!isEchoRunning) {
                    currentEchoIndex = 0;
                    setEchoPhrase(0, false);
                } else {
                    currentEchoIndex = currentEchoIndex % unique.length;
                    updateEchoTargetDisplay();
                }
            }
        } catch (e) {
            console.warn('Echo callsigns base load failed, using fallback:', e);
        }
    }

    window.addEventListener('pagehide', finalizeEchoSession);
    window.addEventListener('beforeunload', finalizeEchoSession);

    loadEchoSettings();
    // Инициализация первой фразы (БЕЗ автозапуска звука при загрузке страницы!)
    updateModeUI();
    updateEchoStatsUI();
    setEchoPhrase(0, false);
    loadEchoCallsignsFromBase();

    // --- Переключение ракурса 3D-платы ---
    const pcbPreviewImg = document.getElementById('pcb-preview-img');
    const btnPcbTop = document.getElementById('btn-pcb-top');
    const btnPcbIso = document.getElementById('btn-pcb-iso');

    function setPcbView(view) {
        if (!pcbPreviewImg) return;
        const isIso = view === 'iso';
        const src = isIso
            ? pcbPreviewImg.getAttribute('data-iso')
            : pcbPreviewImg.getAttribute('data-top');
        if (src) pcbPreviewImg.src = src;
        if (btnPcbTop) btnPcbTop.classList.toggle('is-active', !isIso);
        if (btnPcbIso) btnPcbIso.classList.toggle('is-active', isIso);
    }

    if (btnPcbTop) btnPcbTop.addEventListener('click', () => setPcbView('top'));
    if (btnPcbIso) btnPcbIso.addEventListener('click', () => setPcbView('iso'));

    // --- Форма заказа платы / набора MorseWave Pro ---
    const orderForm = document.getElementById('pcb-order-form');
    if (orderForm) {
        const ORDER_PRICES = { board: 1000, kit: 3000 };
        const ORDER_STOCK = { board: 6, kit: 0 };
        const quantityEl = document.getElementById('order-quantity');
        const totalEl = document.getElementById('order-total');
        const callsignInput = document.getElementById('order-callsign');
        const contactInput = document.getElementById('order-contact');
        const cityInput = document.getElementById('order-city');
        const notesInput = document.getElementById('order-notes');
        const websiteInput = document.getElementById('order-website');
        const submitBtn = document.getElementById('order-submit-btn');
        const statusEl = document.getElementById('order-form-status');
        const initialCallsign = callsignInput ? callsignInput.value : '';
        const initialSubmitLabel = submitBtn ? submitBtn.textContent : '';

        const getSelectedKit = () => {
            const checked = orderForm.querySelector('input[name="pcb-kit"]:checked');
            return checked && ORDER_PRICES[checked.value] && (ORDER_STOCK[checked.value] || 0) > 0 ? checked.value : 'board';
        };

        const updateOrderQuantityOptions = () => {
            const kit = getSelectedKit();
            const maxStock = Number(ORDER_STOCK[kit] || 0);
            if (!quantityEl) return;
            Array.from(quantityEl.options).forEach(opt => {
                const n = parseInt(opt.value, 10) || 1;
                opt.disabled = n > maxStock;
                opt.hidden = n > maxStock;
            });
            if (parseInt(quantityEl.value || '1', 10) > maxStock) {
                quantityEl.value = String(maxStock);
            }
        };

        const updateOrderTotal = () => {
            const kit = getSelectedKit();
            const maxStock = Number(ORDER_STOCK[kit] || 0);
            updateOrderQuantityOptions();
            const qty = maxStock > 0 ? Math.max(1, Math.min(maxStock, parseInt(quantityEl?.value || '1', 10) || 1)) : 0;
            if (totalEl) {
                totalEl.textContent = `${(ORDER_PRICES[kit] * qty).toLocaleString('ru-RU')} ₽`;
            }
        };

        orderForm.addEventListener('change', (e) => {
            if (e.target && (e.target.name === 'pcb-kit' || e.target.id === 'order-quantity')) {
                updateOrderTotal();
            }
        });

        orderForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const kit = getSelectedKit();
            const maxStock = Number(ORDER_STOCK[kit] || 0);
            const quantity = maxStock > 0 ? Math.max(1, Math.min(maxStock, parseInt(quantityEl?.value || '1', 10) || 1)) : 0;
            const callsign = (callsignInput?.value || '').trim();
            const contact = (contactInput?.value || '').trim();
            const city = (cityInput?.value || '').trim();
            const notes = (notesInput?.value || '').trim();
            const website = (websiteInput?.value || '').trim();

            if (!callsign || !contact) {
                if (statusEl) {
                    statusEl.className = 'pcb-order-status bad';
                    statusEl.textContent = t('keyer.order_err_fields') || 'Заполните позывной и контакт';
                }
                (callsign ? contactInput : callsignInput)?.focus();
                return;
            }

            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = t('keyer.order_submitting') || 'Отправляем…';
            }
            if (statusEl) {
                statusEl.className = 'pcb-order-status';
                statusEl.textContent = t('keyer.order_submitting') || 'Отправляем…';
            }

            try {
                const res = await fetch('api/hardware_order.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify({ kit, quantity, callsign, contact, city, notes, website })
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.ok) {
                    if (statusEl) {
                        statusEl.className = 'pcb-order-status ok';
                        statusEl.textContent = data.message || t('keyer.order_success', { '{id}': String(data.order_id || '') });
                    }
                    orderForm.reset();
                    if (callsignInput) callsignInput.value = initialCallsign;
                    updateOrderTotal();
                } else {
                    if (statusEl) {
                        statusEl.className = 'pcb-order-status bad';
                        statusEl.textContent = data.error || t('keyer.order_err_generic') || 'Не удалось отправить заявку';
                    }
                }
            } catch (err) {
                if (statusEl) {
                    statusEl.className = 'pcb-order-status bad';
                    statusEl.textContent = t('keyer.order_network_error') || 'Сетевая ошибка. Попробуйте ещё раз.';
                }
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = initialSubmitLabel || t('keyer.order_submit') || 'Отправить заявку';
                }
            }
        });

        updateOrderTotal();
    }
})();
