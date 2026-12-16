/**
 * =====================================================================
 * MorseWave Invaders II: Radio Intercept (Вторжение-2: Радиоперехват)
 * 60 FPS HTML5 Canvas CRT Radar Engine & Real-Time Telegraph Key Decoder
 * =====================================================================
 */

(() => {
    'use strict';

    /* =========================================================
     * 1. АУДИО-ДВИЖОК ЭФФЕКТОВ И САЙДТОНА (Web Audio API)
     * ========================================================= */
    class InvadersAudio {
        constructor() {
            this.ctx = null;
            this.osc = null;
            this.gain = null;
            this.keyFreq = 700;
        }

        _ensureCtx() {
            if (!this.ctx) {
                this.ctx = (typeof getSharedAudioContext === 'function') 
                    ? getSharedAudioContext() 
                    : new (window.AudioContext || window.webkitAudioContext)();
            }
            if (this.ctx.state === 'suspended') {
                try { this.ctx.resume(); } catch (_) {}
            }
            return this.ctx;
        }

        _getBus(ctx) {
            return (typeof getSharedMorseAudioBus === 'function') ? getSharedMorseAudioBus(ctx) : null;
        }

        startKeyTone(freq = null) {
            const ctx = this._ensureCtx();
            if (this.osc) return;

            const now = ctx.currentTime;
            const targetFreq = freq || this.keyFreq;
            const bus = this._getBus(ctx);

            this.osc = ctx.createOscillator();
            this.gain = ctx.createGain();

            this.osc.type = 'sine';
            this.osc.frequency.setValueAtTime(targetFreq, now);

            // Мягкая атака без щелчков (5 мс)
            this.gain.gain.setValueAtTime(0, now);
            this.gain.gain.linearRampToValueAtTime(0.25, now + 0.005);

            if (bus) {
                this.osc.connect(this.gain).connect(bus.input);
            } else {
                this.osc.connect(this.gain).connect(ctx.destination);
            }
            this.osc.start(now);
        }

        stopKeyTone() {
            if (!this.osc || !this.ctx) return;
            const now = this.ctx.currentTime;
            // Мягкий спад (10 мс)
            this.gain.gain.setValueAtTime(this.gain.gain.value, now);
            this.gain.gain.linearRampToValueAtTime(0, now + 0.01);
            this.osc.stop(now + 0.015);
            this.osc = null;
            this.gain = null;
        }

        playBeamShot(isCritical) {
            try {
                const ctx = this._ensureCtx();
                const now = ctx.currentTime;
                const bus = this._getBus(ctx);
                const out = bus ? bus.input : ctx.destination;

                const osc = ctx.createOscillator();
                const gain = ctx.createGain();

                osc.type = isCritical ? 'triangle' : 'sine';
                const startFreq = isCritical ? 1400 : 950;
                const endFreq = isCritical ? 350 : 250;
                const duration = isCritical ? 0.14 : 0.09;

                osc.frequency.setValueAtTime(startFreq, now);
                osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

                gain.gain.setValueAtTime(isCritical ? 0.4 : 0.25, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

                osc.connect(gain).connect(out);
                osc.start(now);
                osc.stop(now + duration + 0.01);
            } catch (_) {}
        }

        playExplosion(isCritical) {
            try {
                const ctx = this._ensureCtx();
                const now = ctx.currentTime;
                const bus = this._getBus(ctx);
                const out = bus ? bus.input : ctx.destination;

                // Синтез шумового взрыва через короткий буфер
                const dur = isCritical ? 0.35 : 0.22;
                const bufferSize = Math.floor(ctx.sampleRate * dur);
                const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
                const data = buffer.getChannelData(0);
                for (let i = 0; i < bufferSize; i++) {
                    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
                }

                const noise = ctx.createBufferSource();
                noise.buffer = buffer;

                const filter = ctx.createBiquadFilter();
                filter.type = 'lowpass';
                filter.frequency.setValueAtTime(isCritical ? 1200 : 800, now);
                filter.frequency.exponentialRampToValueAtTime(80, now + dur);

                const gain = ctx.createGain();
                gain.gain.setValueAtTime(isCritical ? 0.5 : 0.3, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

                noise.connect(filter).connect(gain).connect(out);
                noise.start(now);
            } catch (_) {}
        }

        playErrorGlitch() {
            try {
                const ctx = this._ensureCtx();
                const now = ctx.currentTime;
                const bus = this._getBus(ctx);
                const out = bus ? bus.input : ctx.destination;

                const osc = ctx.createOscillator();
                const gain = ctx.createGain();

                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(95, now);
                osc.frequency.setValueAtTime(65, now + 0.04);

                gain.gain.setValueAtTime(0.2, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

                osc.connect(gain).connect(out);
                osc.start(now);
                osc.stop(now + 0.13);
            } catch (_) {}
        }

        playWaveClear() {
            try {
                const ctx = this._ensureCtx();
                const bus = this._getBus(ctx);
                const out = bus ? bus.input : ctx.destination;
                const freqs = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6

                freqs.forEach((freq, idx) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    const t = ctx.currentTime + idx * 0.08;
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(freq, t);
                    gain.gain.setValueAtTime(0.25, t);
                    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
                    osc.connect(gain).connect(out);
                    osc.start(t);
                    osc.stop(t + 0.19);
                });
            } catch (_) {}
        }
    }


    // Баланс «Вторжения-2»: комбо перестаёт разгоняться после 20 подряд,
    // а XP после 800 растёт по логарифмической кривой без жёсткого потолка:
    // каждый следующий забег даёт больше опыта, но всё медленнее.
    const INVADERS_COMBO_CAP = 20;
    const INVADERS_XP_SOFT_CAP = 800;
    const INVADERS_XP_SOFT_SCORE = INVADERS_XP_SOFT_CAP * 12; // 9600 очков
    const INVADERS_XP_LOG_SCALE = 250;

    function invadersScoreToXp(score) {
        const s = Math.max(0, Number(score) || 0);
        let xp;
        if (s <= INVADERS_XP_SOFT_SCORE) {
            xp = Math.round(s / 12);
        } else {
            xp = Math.round(
                INVADERS_XP_SOFT_CAP +
                INVADERS_XP_LOG_SCALE * Math.log2(s / INVADERS_XP_SOFT_SCORE)
            );
        }
        return Math.max(1, xp);
    }

    // Реальные позывные для боссов: подтягиваются из общей базы MorseWave
    // (api/callsigns.php), а этот список — запасной на случай сети/API.
    let invadersBossCallsigns = [
        'R9OGL', 'R8OA', 'RA9O', 'UA9O', 'RK9O', 'RN9O', 'RU9CD', 'W1AW',
        'K5ZZ', 'G0ABC', 'DL1ABC', 'JA1ABC', 'UA3XYZ', 'R1ABC', 'RA9F'
    ];

    async function loadInvadersBossCallsigns() {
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
            if (unique.length >= 5) invadersBossCallsigns = unique;
        } catch (e) {
            console.warn('Invaders boss callsigns base load failed, using fallback:', e);
        }
    }

    /* =========================================================
     * 2. ШИНА ВВОДА КЛЮЧА И ДЕКОДЕР РИТМА (1:3:1 CRIT CHECK)
     * ========================================================= */
    class MorseInputBus {
        constructor({ wpm = 18, audio, onDitDah, onLetter, onBufferChange }) {
            this.wpm = wpm;
            this.unit = 1200 / wpm;
            this.audio = audio;
            this.onDitDah = onDitDah;
            this.onLetter = onLetter;
            this.onBufferChange = onBufferChange;

            this.isDown = false;
            this.downTime = 0;
            this.lastUpTime = 0;
            this.currentBuffer = '';
            this.durations = [];
            this.pauseDurations = [];
            this.letterTimer = null;

            // Web Serial
            this.port = null;
            this.reader = null;
            this.keepReading = false;
            this.incomingSerialBuffer = '';

            // Телеметрия источника ввода за текущую сессию
            this.usedSerial = false;
            this.usedSpace = false;
            this.usedTouch = false;

            this._bindKeyboard();
        }

        resetInputStats() {
            this.usedSerial = false;
            this.usedSpace = false;
            this.usedTouch = false;
        }

        getInputSource() {
            const used = [];
            if (this.usedSerial) used.push('serial');
            if (this.usedSpace) used.push('space');
            if (this.usedTouch) used.push('touch');
            if (used.length > 1) return 'mixed';
            if (used.length === 1) return used[0];
            return this.port ? 'serial' : 'unknown';
        }

        setWpm(wpm) {
            this.wpm = Math.max(8, Math.min(45, wpm));
            this.unit = 1200 / this.wpm;
        }

        keyPressDown(source = 'touch') {
            if (this.isDown) return;
            if (source === 'space') this.usedSpace = true;
            else if (source === 'touch') this.usedTouch = true;
            this.isDown = true;
            clearTimeout(this.letterTimer);
            this.downTime = performance.now();

            // Пауза внутри текущей буквы. Между буквами currentBuffer уже пуст:
            // межбуквенный интервал не должен ломать проверку ритма 1:3:1.
            if (this.lastUpTime > 0 && this.currentBuffer.length > 0) {
                const pause = this.downTime - this.lastUpTime;
                this.pauseDurations.push(pause);
            }

            // Тактильный виброотклик (Mobile Haptics)
            if (typeof navigator !== 'undefined' && navigator.vibrate) {
                try { navigator.vibrate(16); } catch (_) {}
            }

            this.audio.startKeyTone();
        }

        keyPressUp() {
            if (!this.isDown) return;
            this.isDown = false;
            this.lastUpTime = performance.now();
            const duration = this.lastUpTime - this.downTime;

            this.audio.stopKeyTone();

            // Порог точка/тире: 2.0 T_dit
            const symbol = duration < this.unit * 2 ? '.' : '-';
            this.currentBuffer += symbol;
            this.durations.push({ symbol, duration });

            this.onDitDah?.(symbol, duration);
            this.onBufferChange?.(this.currentBuffer);

            // Таймаут завершения знака (2.5 T_dit)
            clearTimeout(this.letterTimer);
            this.letterTimer = setTimeout(() => {
                this._finalizeLetter();
            }, this.unit * 2.5);
        }

        _finalizeLetter() {
            if (!this.currentBuffer) return;
            const code = this.currentBuffer;
            const char = (typeof MORSE_TO_CHAR !== 'undefined') ? MORSE_TO_CHAR[code] : null;

            // Расчёт идеального ритма (1:3:1)
            const isCritical = this._evaluateRhythm();

            this.onLetter?.(char || '?', code, isCritical);
            this.currentBuffer = '';
            this.durations = [];
            this.pauseDurations = [];
            this.lastUpTime = 0;
            this.onBufferChange?.('');
        }

        _evaluateRhythm() {
            if (this.durations.length === 0) return false;

            // Проверка длительности точек и тире
            const elementsOk = this.durations.every(({ symbol, duration }) => {
                const ratio = duration / this.unit;
                return symbol === '.' 
                    ? (ratio >= 0.72 && ratio <= 1.38) 
                    : (ratio >= 2.25 && ratio <= 3.75);
            });

            // Проверка межэлементных пауз
            const pausesOk = this.pauseDurations.every(pause => {
                const ratio = pause / this.unit;
                return ratio >= 0.55 && ratio <= 1.65;
            });

            return elementsOk && pausesOk;
        }

        _bindKeyboard() {
            this._onKeyDown = (e) => {
                if (e.code !== 'Space' || e.repeat) return;
                const tag = document.activeElement?.tagName;
                if (tag === 'INPUT' || tag === 'TEXTAREA') return;
                e.preventDefault();
                this.keyPressDown('space');
                const pad = document.getElementById('touch-key-paddle');
                if (pad) pad.classList.add('pressed');
            };

            this._onKeyUp = (e) => {
                if (e.code !== 'Space') return;
                const tag = document.activeElement?.tagName;
                if (tag === 'INPUT' || tag === 'TEXTAREA') return;
                e.preventDefault();
                this.keyPressUp();
                const pad = document.getElementById('touch-key-paddle');
                if (pad) pad.classList.remove('pressed');
            };

            window.addEventListener('keydown', this._onKeyDown);
            window.addEventListener('keyup', this._onKeyUp);
        }

        /* --- WebSerial интеграция с MorseWave Pro (115200 бод) --- */
        async connectSerial(onStatusChange) {
            if (!('serial' in navigator)) {
                throw new Error(t('invaders.serial_unsupported'));
            }

            try {
                this.port = await navigator.serial.requestPort();
                await this.port.open({ baudRate: 115200 });
                this.keepReading = true;

                onStatusChange?.(true);

                const textDecoder = new TextDecoderStream();
                this.port.readable.pipeTo(textDecoder.writable);
                this.reader = textDecoder.readable.getReader();

                this._readSerialStream();
                return true;
            } catch (err) {
                console.warn('WebSerial error:', err);
                this.disconnectSerial(onStatusChange);
                throw err;
            }
        }

        async _readSerialStream() {
            try {
                while (this.keepReading) {
                    const { value, done } = await this.reader.read();
                    if (done) break;
                    if (value) this._parseSerialChunk(value);
                }
            } catch (e) {
                console.warn('Serial read loop ended:', e);
            }
        }

        _parseSerialChunk(chunk) {
            this.incomingSerialBuffer += chunk;

            // 1. Посимвольный разбор точек и тире для звукового отклика
            for (let i = 0; i < chunk.length; i++) {
                const ch = chunk[i];
                if (ch === '.') {
                    this.audio.playBeamShot(false);
                } else if (ch === '-') {
                    this.audio.playBeamShot(false);
                }
            }

            // 2. Обработка сервисных меток [SPEED] WPM
            const speedMatch = this.incomingSerialBuffer.match(/\[SPEED\]\s*(\d+)\s*WPM/i);
            if (speedMatch) {
                const hwWpm = parseInt(speedMatch[1], 10);
                if (hwWpm >= 8 && hwWpm <= 45) {
                    this.setWpm(hwWpm);
                    const slider = document.getElementById('invaders-wpm-slider');
                    const valEl = document.getElementById('invaders-wpm-val');
                    if (slider) slider.value = hwWpm;
                    if (valEl) valEl.textContent = hwWpm;
                }
            }

            // 3. Выделение декодированных букв [A], [9], [=], [<SK>] и т.д.
            let openIdx = this.incomingSerialBuffer.indexOf('[');
            let closeIdx = this.incomingSerialBuffer.indexOf(']', openIdx);

            while (openIdx !== -1 && closeIdx !== -1) {
                const token = this.incomingSerialBuffer.substring(openIdx + 1, closeIdx).trim();
                this.incomingSerialBuffer = this.incomingSerialBuffer.substring(closeIdx + 1);

                if (
                    token.length > 0 &&
                    token !== 'CLR' &&
                    !token.includes('>') &&
                    !token.startsWith('SPEED') &&
                    !token.startsWith('TONE')
                ) {
                    // Аппаратный электронный кейер выдаёт эталонный Iambic ритм
                    this.usedSerial = true;
                    this.onLetter?.(token, '', true);
                }

                openIdx = this.incomingSerialBuffer.indexOf('[');
                closeIdx = this.incomingSerialBuffer.indexOf(']', openIdx);
            }

            if (this.incomingSerialBuffer.length > 128) {
                this.incomingSerialBuffer = this.incomingSerialBuffer.substring(this.incomingSerialBuffer.length - 32);
            }
        }

        disconnectSerial(onStatusChange) {
            this.keepReading = false;
            try { this.reader?.cancel(); } catch (_) {}
            try { this.port?.close(); } catch (_) {}
            this.port = null;
            this.reader = null;
            onStatusChange?.(false);
        }

        destroy() {
            window.removeEventListener('keydown', this._onKeyDown);
            window.removeEventListener('keyup', this._onKeyUp);
            clearTimeout(this.letterTimer);
            this.disconnectSerial();
        }
    }


    /* =========================================================
     * 3. 60 FPS HTML5 CANVAS CRT ДВИЖОК
     * ========================================================= */
    class InvadersEngine {
        constructor(canvas, { audio, onScoreChange, onWaveChange, onGameOver, onDamage }) {
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            this.uiScale = 1;
            this.audio = audio;
            this.onScoreChange = onScoreChange;
            this.onWaveChange = onWaveChange;
            this.onGameOver = onGameOver;
            this.onDamage = onDamage;

            this.targets = [];
            this.beams = [];
            this.particles = [];
            this.shockwaves = [];
            this.floatingTexts = [];

            this.radarAngle = 0;
            this.baseHp = 100;
            this.score = 0;
            this.combo = 0;
            this.bestCombo = 0;
            this.critCount = 0;
            this.wave = 1;
            this.totalKills = 0;
            this.waveTransitioning = false;

            this.isRunning = false;
            this.lastTime = performance.now();
            this.glitchTimer = 0;
            this.waveTransitioning = false;

            this._resize();
            window.addEventListener('resize', () => this._resize());
        }

        _resize() {
            const rect = this.canvas.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            this.canvas.width = rect.width * dpr;
            this.canvas.height = rect.height * dpr;
            this.ctx.resetTransform?.();
            this.ctx.scale(dpr, dpr);
            this.width = rect.width;
            this.height = rect.height;
            // Единый масштаб целей/глифов: на маленьком ноутбуке и мобильном
            // буквы не должны сжиматься до нечитаемых 13-14 px.
            const w = this.width || 900;
            const h = this.height || 560;
            this.uiScale = Math.max(0.9, Math.min(1.25, Math.min(w / 900, h / 560)));

            // Если экран повернули/ресайзнули в бою — не даём целям уехать за край.
            const edge = this._edgeMargin();
            for (const t of this.targets) {
                if (!t.alive || t.type === 'boss') continue;
                t.x = Math.max(edge, Math.min(this.width - edge, t.x));
                if (typeof t.initialX === 'number') {
                    t.initialX = Math.max(edge, Math.min(this.width - edge, t.initialX));
                }
            }
        }

        _edgeMargin() {
            const s = this.uiScale || 1;
            return Math.max(24 * s + 10, 34);
        }

        _roundRectPath(x, y, w, h, r) {
            const ctx = this.ctx;
            const radius = Math.max(0, Math.min(r, w / 2, h / 2));
            ctx.beginPath();
            ctx.moveTo(x + radius, y);
            ctx.lineTo(x + w - radius, y);
            ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
            ctx.lineTo(x + w, y + h - radius);
            ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
            ctx.lineTo(x + radius, y + h);
            ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
            ctx.lineTo(x, y + radius);
            ctx.quadraticCurveTo(x, y, x + radius, y);
            ctx.closePath();
        }

        /**
         * Единый рендер символа-глифа во всех целях.
         * 0 и O рисуются векторно (узкий ноль с косой чертой vs широкое O),
         * чтобы различаться независимо от системного monospace-шрифта.
         */
        _drawGlyph(char, x, y, size, opts = {}) {
            const ctx = this.ctx;
            const {
                color = '#f2fff6',
                plate = true,
                plateColor = 'rgba(3, 10, 6, 0.86)',
                plateAccent = null,
                alpha = 1
            } = opts;

            ctx.save();
            ctx.globalAlpha *= alpha;
            ctx.shadowBlur = 0;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            if (plate) {
                ctx.fillStyle = plateColor;
                ctx.beginPath();
                ctx.arc(x, y, size * 0.72, 0, Math.PI * 2);
                ctx.fill();
                if (plateAccent) {
                    ctx.strokeStyle = plateAccent;
                    ctx.lineWidth = 1;
                    ctx.stroke();
                }
            }

            if (char === 'O' || char === '0') {
                const isZero = char === '0';
                const ry = size * 0.36;
                const rx = isZero ? size * 0.22 : size * 0.33;
                const weight = Math.max(2, size * 0.13);
                ctx.strokeStyle = color;
                ctx.lineWidth = weight;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
                ctx.stroke();
                if (isZero) {
                    const dx = rx + size * 0.11;
                    ctx.beginPath();
                    ctx.moveTo(x - dx, y + ry * 0.92);
                    ctx.lineTo(x + dx, y - ry * 0.92);
                    ctx.stroke();
                }
            } else {
                ctx.fillStyle = color;
                ctx.font = `700 ${size}px "JetBrains Mono", ui-monospace, Consolas, monospace`;
                ctx.fillText(char, x, y + size * 0.02);
            }
            ctx.restore();
        }

        start() {
            this.isRunning = true;
            this.lastTime = performance.now();
            this._loop(this.lastTime);
        }

        stop() {
            this.isRunning = false;
        }

        resetGame() {
            this.baseHp = 100;
            this.score = 0;
            this.combo = 0;
            this.bestCombo = 0;
            this.critCount = 0;
            this.wave = 1;
            this.totalKills = 0;
            this.totalHits = 0;
            this.totalMisses = 0;
            this.startTime = Date.now();
            this.targets = [];
            this.beams = [];
            this.particles = [];
            this.shockwaves = [];
            this.floatingTexts = [];
            this.spawnWave(1);
            this.onScoreChange?.({
                score: this.score,
                combo: this.combo,
                hp: this.baseHp,
                critCount: this.critCount
            });
            this.onWaveChange?.(this.wave, false);
        }

        spawnWave(waveNum) {
            this.targets = [];
            this.wave = waveNum;
            this.waveTransitioning = false;

            // Наборы символов по прогрессии
            const POOL_EASY = ['E', 'T', 'A', 'N', 'M', 'I', 'S', 'O', 'R', 'D'];
            const POOL_FULL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
            const POOL_NUMS = '0123456789'.split('');

            const isBossWave = (waveNum % 3 === 0);

            const s = this.uiScale || 1;

            if (isBossWave) {
                // Босс: Тяжёлый разведывательный корабль с реальным позывным
                const callsign = invadersBossCallsigns[Math.floor(Math.random() * invadersBossCallsigns.length)] || 'R9OGL';
                this.targets.push({
                    id: 'boss_' + Date.now(),
                    type: 'boss',
                    chain: callsign.split(''),
                    currentIndex: 0,
                    x: this.width / 2,
                    y: -40 * s,
                    speed: 12 + waveNum * 2,
                    alive: true,
                    size: 34
                });
            } else {
                // Обычная волна дронов и помех
                let pool = POOL_EASY;
                if (waveNum >= 2) pool = POOL_FULL;
                if (waveNum >= 4) pool = POOL_FULL.concat(POOL_NUMS);

                const count = 4 + Math.min(10, waveNum * 2);
                const margin = this._edgeMargin();
                const usableW = Math.max(0, this.width - margin * 2);
                const minSpacing = 74 * s;
                const laneCount = Math.max(1, Math.floor(usableW / minSpacing) + 1);
                const laneStep = laneCount > 1 ? usableW / (laneCount - 1) : 0;
                // Дорожки перетасовываются, чтобы соседние по очереди цели
                // не оказывались в одной колонке и не перекрывали буквы.
                const laneOrder = [];
                for (let l = 0; l < laneCount; l++) laneOrder.push(l);
                for (let l = laneOrder.length - 1; l > 0; l--) {
                    const j = Math.floor(Math.random() * (l + 1));
                    const tmp = laneOrder[l];
                    laneOrder[l] = laneOrder[j];
                    laneOrder[j] = tmp;
                }

                for (let i = 0; i < count; i++) {
                    const char = pool[Math.floor(Math.random() * pool.length)];
                    const isJammer = (waveNum >= 3 && i % 3 === 0);
                    const lane = laneOrder[i % laneCount];
                    const baseX = laneCount > 1 ? margin + lane * laneStep : this.width / 2;
                    const jitter = laneCount > 1
                        ? (Math.random() - 0.5) * Math.min(laneStep * 0.16, 12 * s)
                        : 0;
                    const x = Math.max(margin, Math.min(this.width - margin, baseX + jitter));

                    this.targets.push({
                        id: 'tgt_' + i + '_' + Date.now(),
                        type: isJammer ? 'jammer' : 'drone',
                        char,
                        x,
                        y: -30 * s - (i * 78 * s),
                        initialX: x,
                        freq: 1.5 + Math.random() * 2,
                        speed: 18 + waveNum * 3.5,
                        alive: true,
                        size: 20
                    });
                }
            }
        }

        handleInputChar(char, isCritical) {
            if (!this.isRunning || this.baseHp <= 0) return;

            const baseOrigin = { x: this.width / 2, y: this.height - 30 };
            let hitTarget = null;

            // 1. Проверяем, есть ли босс со связкой
            const boss = this.targets.find(t => t.alive && t.type === 'boss');
            if (boss) {
                const targetChar = boss.chain[boss.currentIndex];
                if (targetChar === char) {
                    hitTarget = boss;
                    boss.currentIndex++;
                    const isDestroyed = (boss.currentIndex >= boss.chain.length);
                    if (isDestroyed) boss.alive = false;

                    this._onTargetHit(boss, char, isCritical, isDestroyed);
                    return;
                }
            }

            // 2. Ищем обычную цель, ближайшую к земле с данным символом
            if (!hitTarget) {
                let lowestY = -Infinity;
                for (const t of this.targets) {
                    if (t.alive && t.type !== 'boss' && t.char === char && t.y > lowestY) {
                        lowestY = t.y;
                        hitTarget = t;
                    }
                }
            }

            if (hitTarget) {
                hitTarget.alive = false;
                this._onTargetHit(hitTarget, char, isCritical, true);
            } else {
                // Ошибка в знаке — срыв комбо и помеха
                this.totalMisses++;
                this.combo = 0;
                this.glitchTimer = 0.22;
                this.audio.playErrorGlitch();
                this._showFloatingText(baseOrigin.x, baseOrigin.y - 40, t('invaders.float_miss'), '#ef4444');
                this.onScoreChange?.({
                    score: this.score,
                    combo: this.combo,
                    hp: this.baseHp,
                    critCount: this.critCount
                });
            }
        }

        _onTargetHit(target, char, isCritical, isFullKill) {
            const baseOrigin = { x: this.width / 2, y: this.height - 30 };
            this.totalHits++;
            this.combo++;
            if (this.combo > this.bestCombo) this.bestCombo = this.combo;
            if (isCritical) this.critCount++;

            const multiplier = isCritical ? 2 : 1;
            const comboForScore = Math.min(this.combo, INVADERS_COMBO_CAP);
            const points = (15 + comboForScore * 5) * multiplier;
            this.score += points;

            // Виброотклик при крите
            if (isCritical && typeof navigator !== 'undefined' && navigator.vibrate) {
                try { navigator.vibrate([25, 20, 25]); } catch (_) {}
            }

            // Трассер выстрела из антенны
            this.beams.push({
                x1: baseOrigin.x,
                y1: baseOrigin.y,
                x2: target.x,
                y2: target.y,
                alpha: 1.0,
                isCritical
            });

            this.audio.playBeamShot(isCritical);

            if (isFullKill) {
                this.totalKills++;
                this.audio.playExplosion(isCritical);
                this._spawnExplosion(target.x, target.y, isCritical);
                this._triggerShockwave(target.x, target.y, isCritical);
            }

            const label = isCritical
                ? t('invaders.float_crit', { '{points}': points })
                : `+${points}`;
            this._showFloatingText(target.x, target.y - 22 * (this.uiScale || 1), label, isCritical ? '#38bdf8' : '#00ff66');

            // Вспышка на экране
            if (isCritical) {
                const flash = document.getElementById('invaders-crit-flash');
                if (flash) {
                    flash.classList.add('active');
                    setTimeout(() => flash.classList.remove('active'), 120);
                }
            }

            this.onScoreChange?.({
                score: this.score,
                combo: this.combo,
                hp: this.baseHp,
                critCount: this.critCount
            });

            // Проверка завершения волны
            this._checkWaveCompletion();
        }

        _checkWaveCompletion() {
            if (this.waveTransitioning || this.baseHp <= 0) return;
            if (this.targets.length > 0 && this.targets.every(t => !t.alive)) {
                this.waveTransitioning = true;
                this.audio.playWaveClear();
                this._showFloatingText(this.width / 2, this.height / 2 - 30, t('invaders.float_sector_cleared'), '#38bdf8');
                setTimeout(() => {
                    if (this.baseHp <= 0) {
                        this.waveTransitioning = false;
                        return;
                    }
                    this.wave++;
                    const isBoss = (this.wave % 3 === 0);
                    this.onWaveChange?.(this.wave, isBoss);
                    this.spawnWave(this.wave);
                    this.waveTransitioning = false;
                }, 1600);
            }
        }

        _spawnExplosion(x, y, isCritical) {
            const count = isCritical ? 28 : 16;
            for (let i = 0; i < count; i++) {
                const angle = Math.random() * Math.PI * 2;
                const spd = 40 + Math.random() * 110;
                this.particles.push({
                    x, y,
                    vx: Math.cos(angle) * spd,
                    vy: Math.sin(angle) * spd,
                    life: 1.0,
                    decay: 1.8 + Math.random() * 1.5,
                    color: isCritical ? '#38bdf8' : '#00ff66',
                    size: 1.5 + Math.random() * 2.5
                });
            }
        }

        _triggerShockwave(x, y, isCritical) {
            this.shockwaves.push({
                x, y,
                r: 10,
                maxR: isCritical ? 70 : 45,
                alpha: 1.0,
                color: isCritical ? 'rgba(56, 189, 248, ' : 'rgba(0, 255, 102, '
            });
        }

        _showFloatingText(x, y, text, color) {
            this.floatingTexts.push({
                x, y, text, color,
                alpha: 1.0,
                vy: -35
            });
        }

        _loop(now) {
            if (!this.isRunning) return;
            const dt = Math.min((now - this.lastTime) / 1000, 0.1);
            this.lastTime = now;

            this._update(dt);
            this._render();

            requestAnimationFrame(t => this._loop(t));
        }

        _update(dt) {
            // Помеха
            if (this.glitchTimer > 0) {
                this.glitchTimer -= dt;
                const overlay = document.getElementById('invaders-glitch-overlay');
                if (overlay) overlay.classList.toggle('active', this.glitchTimer > 0);
            }

            // Движение целей
            for (const t of this.targets) {
                if (!t.alive) continue;

                t.y += t.speed * dt;
                if (t.type === 'jammer') {
                    const swayAmp = 20 * (this.uiScale || 1);
                    const edge = this._edgeMargin();
                    t.x = Math.max(edge, Math.min(this.width - edge,
                        t.initialX + Math.sin(t.y * 0.05 * t.freq) * swayAmp));
                }

                // Достижение базы (прорыв обороны)
                if (t.y >= this.height - 35) {
                    t.alive = false;
                    const dmg = (t.type === 'boss') ? 35 : 15;
                    this.baseHp = Math.max(0, this.baseHp - dmg);
                    this.combo = 0;
                    this.audio.playExplosion(false);
                    this._spawnExplosion(t.x, this.height - 35, false);

                    this.onDamage?.(dmg);
                    this.onScoreChange?.({
                        score: this.score,
                        combo: this.combo,
                        hp: this.baseHp,
                        critCount: this.critCount
                    });

                    if (this.baseHp <= 0) {
                        this.stop();
                        const dur = this.startTime ? Math.round((Date.now() - this.startTime) / 1000) : 0;
                        const totalAttempts = this.totalHits + this.totalMisses;
                        const acc = totalAttempts > 0 ? Math.round((this.totalHits / totalAttempts) * 100) : 100;
                        this.onGameOver?.({
                            score: this.score,
                            wave: this.wave,
                            crits: this.critCount,
                            kills: this.totalKills,
                            bestCombo: this.bestCombo,
                            dur,
                            err: this.totalMisses,
                            acc
                        });
                        return;
                    }
                }
            }

            // Если все цели волны сбиты или упали на базу (но база ещё жива) — переходим к новой волне
            this._checkWaveCompletion();

            // Затухание лучей
            for (let i = this.beams.length - 1; i >= 0; i--) {
                this.beams[i].alpha -= dt * 4.0;
                if (this.beams[i].alpha <= 0) this.beams.splice(i, 1);
            }

            // Частицы
            for (let i = this.particles.length - 1; i >= 0; i--) {
                const p = this.particles[i];
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                p.life -= p.decay * dt;
                if (p.life <= 0) this.particles.splice(i, 1);
            }

            // Ударные кольца
            for (let i = this.shockwaves.length - 1; i >= 0; i--) {
                const sw = this.shockwaves[i];
                sw.r += dt * 90;
                sw.alpha = 1 - (sw.r / sw.maxR);
                if (sw.alpha <= 0) this.shockwaves.splice(i, 1);
            }

            // Всплывающие надписи
            for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
                const ft = this.floatingTexts[i];
                ft.y += ft.vy * dt;
                ft.alpha -= dt * 1.5;
                if (ft.alpha <= 0) this.floatingTexts.splice(i, 1);
            }

            // Вращение радара
            this.radarAngle = (this.radarAngle + dt * 1.2) % (Math.PI * 2);
        }

        _render() {
            const ctx = this.ctx;
            const w = this.width;
            const h = this.height;

            // 1. Фосфорное послесвечение (CRT Persistence)
            // 0.34 вместо 0.22: шлейф движущихся букв не размазывает глифы.
            ctx.fillStyle = 'rgba(7, 11, 9, 0.34)';
            ctx.fillRect(0, 0, w, h);

            // 2. Радарная координатная сетка ПВО
            ctx.strokeStyle = 'rgba(0, 255, 102, 0.12)';
            ctx.lineWidth = 1;
            const cx = w / 2;
            const cy = h - 30;

            // Дальномерные дуги
            [0.25, 0.5, 0.75, 1.0].forEach((ratio, idx) => {
                const r = (h - 60) * ratio;
                ctx.beginPath();
                ctx.arc(cx, cy, r, Math.PI, 0);
                ctx.stroke();

                ctx.fillStyle = 'rgba(0, 255, 102, 0.25)';
                ctx.font = '9px "JetBrains Mono", monospace';
                ctx.fillText(`${(idx + 1) * 25}KM`, cx + r - 28, cy - 4);
            });

            // Азимутальные лучи
            for (let angle = Math.PI; angle <= Math.PI * 2; angle += Math.PI / 4) {
                ctx.beginPath();
                ctx.moveTo(cx, cy);
                ctx.lineTo(cx + Math.cos(angle) * (h - 60), cy + Math.sin(angle) * (h - 60));
                ctx.stroke();
            }

            // Вращающийся луч развертки радара
            const sweepR = h - 60;
            const sweepX = cx + Math.cos(this.radarAngle) * sweepR;
            const sweepY = cy + Math.sin(this.radarAngle) * sweepR;
            if (sweepY <= cy) {
                const grad = ctx.createLinearGradient(cx, cy, sweepX, sweepY);
                grad.addColorStop(0, 'rgba(0, 255, 102, 0.35)');
                grad.addColorStop(1, 'rgba(0, 255, 102, 0)');
                ctx.strokeStyle = grad;
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(cx, cy);
                ctx.lineTo(sweepX, sweepY);
                ctx.stroke();
            }

            // 3. Вражеские цели (Векторные дроны, мины, боссы)
            const s = this.uiScale || 1;
            for (const t of this.targets) {
                if (!t.alive) continue;

                if (t.type === 'boss') {
                    // Босс — тяжелый корабль-носитель позывного.
                    // Цепочка по ячейкам: пройденные / текущий / оставшиеся.
                    const chain = t.chain;
                    const baseGlyph = 24 * s;
                    const maxRowW = Math.max(140 * s, this.width - 28);
                    let cellW = baseGlyph * 1.18;
                    if (cellW * chain.length > maxRowW) {
                        cellW = maxRowW / chain.length;
                    }
                    const glyphSize = Math.max(11, Math.min(baseGlyph, cellW * 0.88));
                    const rowW = cellW * chain.length;
                    const panelPadX = glyphSize * 0.5;
                    const panelW = rowW + panelPadX * 2;
                    const panelH = glyphSize * 1.62;
                    const panelX = Math.max(8, Math.min(this.width - panelW - 8, t.x - panelW / 2));
                    const panelY = t.y - panelH - 20 * s;
                    const hullHalf = Math.max(panelW * 0.46, 30 * s);

                    // Корпус
                    ctx.save();
                    ctx.strokeStyle = '#38bdf8';
                    ctx.shadowColor = '#38bdf8';
                    ctx.shadowBlur = 10;
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(t.x - hullHalf, t.y - 12 * s);
                    ctx.lineTo(t.x + hullHalf, t.y - 12 * s);
                    ctx.lineTo(t.x, t.y + 16 * s);
                    ctx.closePath();
                    ctx.stroke();
                    ctx.restore();

                    // Панель позывного + стойка к корпусу
                    ctx.save();
                    ctx.fillStyle = 'rgba(3, 10, 6, 0.92)';
                    this._roundRectPath(panelX, panelY, panelW, panelH, 7 * s);
                    ctx.fill();
                    ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
                    ctx.lineWidth = 1.4;
                    this._roundRectPath(panelX, panelY, panelW, panelH, 7 * s);
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.moveTo(t.x, panelY + panelH);
                    ctx.lineTo(t.x, t.y - 12 * s);
                    ctx.stroke();
                    ctx.restore();

                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    for (let i = 0; i < chain.length; i++) {
                        const cx = panelX + panelPadX + cellW * (i + 0.5);
                        const cy = panelY + panelH / 2;
                        const ch = chain[i];
                        if (i < t.currentIndex) {
                            this._drawGlyph(ch, cx, cy, glyphSize * 0.86, {
                                color: 'rgba(0, 255, 102, 0.55)',
                                plate: false
                            });
                        } else if (i === t.currentIndex) {
                            ctx.save();
                            ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
                            ctx.strokeStyle = '#7dd3fc';
                            ctx.lineWidth = 1.6;
                            this._roundRectPath(cx - cellW * 0.43, panelY + panelH * 0.11, cellW * 0.86, panelH * 0.78, 4 * s);
                            ctx.fill();
                            ctx.stroke();
                            ctx.restore();
                            this._drawGlyph(ch, cx, cy, glyphSize, { color: '#ffffff', plate: false });
                        } else {
                            this._drawGlyph(ch, cx, cy, glyphSize, { color: '#bfe9ff', plate: false });
                        }
                    }
                } else if (t.type === 'jammer') {
                    // Радиопомеха / ЭМИ-мина (пульсирующая синусоида)
                    const waveW = 21 * s;
                    const glyphSize = 24 * s;
                    const now = performance.now();
                    ctx.save();
                    ctx.strokeStyle = '#ffb000';
                    ctx.shadowColor = '#ffb000';
                    ctx.shadowBlur = 8;
                    ctx.lineWidth = 1.8;

                    ctx.beginPath();
                    for (let xOff = -waveW; xOff <= waveW; xOff += 3 * s) {
                        const yOff = Math.sin((now * 0.01) + xOff * 0.4) * 6 * s;
                        if (xOff === -waveW) ctx.moveTo(t.x + xOff, t.y + yOff);
                        else ctx.lineTo(t.x + xOff, t.y + yOff);
                    }
                    ctx.stroke();
                    ctx.restore();

                    this._drawGlyph(t.char, t.x, t.y - glyphSize * 1.06, glyphSize, {
                        color: '#fff6dc',
                        plate: true,
                        plateAccent: 'rgba(255, 176, 0, 0.55)'
                    });
                } else {
                    // Обычный дрон-разведчик (векторный ромб)
                    const r = 26 * s;
                    const glyphSize = 24 * s;
                    ctx.save();
                    ctx.strokeStyle = '#00ff66';
                    ctx.shadowColor = '#00ff66';
                    ctx.shadowBlur = 8;
                    ctx.lineWidth = 1.8;

                    ctx.beginPath();
                    ctx.moveTo(t.x, t.y - r);
                    ctx.lineTo(t.x + r, t.y);
                    ctx.lineTo(t.x, t.y + r);
                    ctx.lineTo(t.x - r, t.y);
                    ctx.closePath();
                    ctx.stroke();
                    ctx.restore();

                    // Символ внутри ромба на тёмной подложке
                    this._drawGlyph(t.char, t.x, t.y, glyphSize, {
                        color: '#f2fff6',
                        plate: true,
                        plateAccent: 'rgba(0, 255, 102, 0.45)'
                    });
                }
            }

            // 4. Трассеры ПВО
            for (const b of this.beams) {
                ctx.strokeStyle = b.isCritical 
                    ? `rgba(56, 189, 248, ${b.alpha})` 
                    : `rgba(0, 255, 102, ${b.alpha})`;
                ctx.lineWidth = b.isCritical ? 3.5 : 2;
                ctx.shadowColor = b.isCritical ? '#38bdf8' : '#00ff66';
                ctx.shadowBlur = b.isCritical ? 14 : 8;

                ctx.beginPath();
                ctx.moveTo(b.x1, b.y1);
                ctx.lineTo(b.x2, b.y2);
                ctx.stroke();
            }
            ctx.shadowBlur = 0;

            // 5. Ударные кольца
            for (const sw of this.shockwaves) {
                ctx.strokeStyle = `${sw.color}${sw.alpha})`;
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
                ctx.stroke();
            }

            // 6. Частицы взрывов
            for (const p of this.particles) {
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
                ctx.fill();
            }

            // 7. Всплывающие надписи очков
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `700 ${Math.round(13 * s)}px "JetBrains Mono", monospace`;
            for (const ft of this.floatingTexts) {
                ctx.fillStyle = ft.color;
                ctx.globalAlpha = Math.max(0, ft.alpha);
                ctx.fillText(ft.text, ft.x, ft.y);
            }
            ctx.globalAlpha = 1.0;

            // 8. Базовый антенный комплекс на земле
            ctx.strokeStyle = '#00ff66';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(cx - 16, cy + 10);
            ctx.lineTo(cx + 16, cy + 10);
            ctx.moveTo(cx, cy + 10);
            ctx.lineTo(cx, cy);
            ctx.stroke();

            ctx.fillStyle = '#00ff66';
            ctx.shadowColor = '#00ff66';
            ctx.shadowBlur = 10;
            ctx.beginPath();
            ctx.arc(cx, cy, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
        }
    }


    /* =========================================================
     * 4. ИНИЦИАЛИЗАЦИЯ И СВЯЗЫВАНИЕ UI
     * ========================================================= */
    document.addEventListener('DOMContentLoaded', () => {
        const canvas = document.getElementById('invaders-radar-canvas');
        if (!canvas) return;

        loadInvadersBossCallsigns();

        const screenBezel = document.getElementById('invaders-screen-bezel');
        const touchPad = document.getElementById('touch-key-paddle');
        const terminalWrap = document.querySelector('.invaders-terminal-wrap');
        const btnSerial = document.getElementById('btn-serial-connect');
        const proBadge = document.getElementById('invaders-pro-badge');
        const tacticalBanner = document.getElementById('invaders-tactical-banner');
        const tacticalTitle = document.getElementById('tactical-banner-title');
        const tacticalSub = document.getElementById('tactical-banner-sub');

        const btnStart = document.getElementById('btn-start-game');
        const btnRestart = document.getElementById('btn-debrief-restart');
        const overlayStart = document.getElementById('invaders-start-overlay');
        const overlayDebrief = document.getElementById('invaders-debrief-overlay');

        const hudHp = document.getElementById('hud-hp-val');
        const hudHpTile = document.getElementById('hud-hp-tile');
        const hudWave = document.getElementById('hud-wave-val');
        const hudWaveTile = document.getElementById('hud-wave-tile');
        const hudScore = document.getElementById('hud-score-val');
        const hudScoreTile = document.getElementById('hud-score-tile');
        const hudCombo = document.getElementById('hud-combo-val');
        const hudComboTile = document.getElementById('hud-combo-tile');
        const hudCrit = document.getElementById('hud-crit-val');
        const hudCritTile = document.getElementById('hud-crit-tile');

        const debriefScore = document.getElementById('debrief-score-val');
        const debriefWave = document.getElementById('debrief-wave-val');
        const debriefCrits = document.getElementById('debrief-crits-val');
        const debriefXp = document.getElementById('debrief-xp-val');

        const wpmSlider = document.getElementById('invaders-wpm-slider');
        const wpmVal = document.getElementById('invaders-wpm-val');
        const bufferDisplay = document.getElementById('invaders-buffer-display');

        const audio = new InvadersAudio();

        // Защита от выделения текста/контекстного меню по long-press на терминале
        if (terminalWrap) {
            terminalWrap.addEventListener('selectstart', (e) => e.preventDefault());
            terminalWrap.addEventListener('dragstart', (e) => e.preventDefault());
            terminalWrap.addEventListener('contextmenu', (e) => {
                if (e.target.closest('input, textarea')) return;
                e.preventDefault();
            });
        }

        // Функция всплывающего тактического баннера
        let bannerTimer = null;
        function showTacticalBanner(title, sub, duration = 3200) {
            if (!tacticalBanner || !tacticalTitle || !tacticalSub) return;
            tacticalTitle.textContent = title;
            tacticalSub.textContent = sub;
            tacticalBanner.classList.remove('hidden');

            clearTimeout(bannerTimer);
            bannerTimer = setTimeout(() => {
                tacticalBanner.classList.add('hidden');
            }, duration);
        }

        // Анимация числа (Number pop)
        function triggerNumberPop(tile) {
            if (!tile) return;
            tile.classList.remove('hud-pop');
            void tile.offsetWidth; // reflow
            tile.classList.add('hud-pop');
        }

        // Плавный счётчик для окна результатов
        function animateCounter(el, start, end, duration, prefix = '', suffix = '') {
            if (!el) return;
            let startTimestamp = null;
            const step = (timestamp) => {
                if (!startTimestamp) startTimestamp = timestamp;
                const progress = Math.min((timestamp - startTimestamp) / duration, 1);
                const ease = 1 - Math.pow(1 - progress, 3);
                el.textContent = `${prefix}${Math.floor(start + (end - start) * ease)}${suffix}`;
                if (progress < 1) requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        }

        const engine = new InvadersEngine(canvas, {
            audio,
            onDamage: (dmg) => {
                if (screenBezel) {
                    screenBezel.classList.remove('screen-shake');
                    void screenBezel.offsetWidth;
                    screenBezel.classList.add('screen-shake');
                    setTimeout(() => screenBezel.classList.remove('screen-shake'), 320);
                }
            },
            onScoreChange: ({ score, combo, hp, critCount }) => {
                if (hudScore) hudScore.textContent = score;
                if (hudCombo) hudCombo.textContent = `${combo}x`;
                if (hudCrit) hudCrit.textContent = critCount;
                if (hudHp) hudHp.textContent = `${hp}%`;

                if (hudScoreTile) triggerNumberPop(hudScoreTile);
                if (combo > 0 && hudComboTile) {
                    triggerNumberPop(hudComboTile);
                    hudComboTile.classList.toggle('active-combo', combo >= 3);
                }
                if (critCount > 0 && hudCritTile) triggerNumberPop(hudCritTile);
                if (hudHpTile) hudHpTile.classList.toggle('danger', hp <= 30);
            },
            onWaveChange: (wave, isBoss) => {
                if (hudWave) hudWave.textContent = wave;
                if (hudWaveTile) triggerNumberPop(hudWaveTile);

                if (isBoss) {
                    showTacticalBanner(
                        t('invaders.banner_boss_title'),
                        t('invaders.banner_boss_sub')
                    );
                } else if (wave === 1) {
                    showTacticalBanner(
                        t('invaders.banner_wave1_title'),
                        t('invaders.banner_wave1_sub')
                    );
                } else if (wave === 2) {
                    showTacticalBanner(
                        t('invaders.banner_wave2_title'),
                        t('invaders.banner_wave2_sub')
                    );
                } else if (wave === 3) {
                    showTacticalBanner(
                        t('invaders.banner_wave3_title'),
                        t('invaders.banner_wave3_sub')
                    );
                } else {
                    showTacticalBanner(
                        t('invaders.banner_speed_title', { '{wave}': wave }),
                        t('invaders.banner_speed_sub')
                    );
                }
            },
            onGameOver: ({ score, wave, crits, kills, bestCombo, dur, err, acc }) => {
                // Расчёт XP по строгому правилу CLAUDE.md (целое число Math.round, анти-фарм)
                const earnedXp = invadersScoreToXp(score);
                if (typeof Progress !== 'undefined') {
                    const currentWpm = parseInt(wpmSlider ? wpmSlider.value : 18, 10) || 18;
                    Progress.addXp(earnedXp);
                    Progress.logXp(earnedXp, 'invaders2', {
                        wpm: currentWpm,
                        dur,
                        err,
                        acc,
                        wave,
                        score,
                        crits,
                        kills,
                        bestCombo,
                        input: inputBus.getInputSource()
                    });
                }

                if (overlayDebrief) {
                    overlayDebrief.classList.remove('hidden');
                    // Анимированное заполнение итогов
                    animateCounter(debriefScore, 0, score, 800);
                    animateCounter(debriefWave, 0, wave, 600);
                    animateCounter(debriefCrits, 0, crits, 600);
                    animateCounter(debriefXp, 0, earnedXp, 900, '+', ' XP');
                }
            }
        });

        const inputBus = new MorseInputBus({
            wpm: parseInt(wpmSlider ? wpmSlider.value : 18, 10),
            audio,
            onDitDah: (sym, dur) => {
                // Живой отклик при передаче
            },
            onBufferChange: (buf) => {
                if (bufferDisplay) {
                    bufferDisplay.textContent = buf
                        ? t('invaders.buffer_key', { '{buffer}': buf })
                        : t('invaders.buffer_ready');
                }
            },
            onLetter: (char, code, isCritical) => {
                engine.handleInputChar(char, isCritical);
            }
        });

        // WPM ползунок
        if (wpmSlider && wpmVal) {
            wpmSlider.addEventListener('input', () => {
                const w = parseInt(wpmSlider.value, 10);
                wpmVal.textContent = w;
                inputBus.setWpm(w);
            });
        }

        // Экранный манипулятор (Touch Paddle с 3D-механикой)
        if (touchPad) {
            let activePointerId = null;

            const releaseTouchKey = (e) => {
                if (activePointerId === null) return;
                if (e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
                activePointerId = null;
                inputBus.keyPressUp();
                touchPad.classList.remove('pressed');
            };

            const onDown = (e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                e.preventDefault();
                if (activePointerId !== null) return;
                activePointerId = e.pointerId;
                try { touchPad.setPointerCapture(e.pointerId); } catch (_) {}
                inputBus.keyPressDown('touch');
                touchPad.classList.add('pressed');
            };
            const onUp = (e) => {
                e.preventDefault();
                releaseTouchKey(e);
            };

            touchPad.addEventListener('pointerdown', onDown);
            touchPad.addEventListener('pointerup', onUp);
            touchPad.addEventListener('pointercancel', onUp);
            touchPad.addEventListener('lostpointercapture', onUp);
            touchPad.addEventListener('contextmenu', (e) => e.preventDefault());
            window.addEventListener('blur', () => releaseTouchKey());
        }

        // Кнопка подключения аппаратного ключа по USB (115200 бод)
        if (btnSerial) {
            btnSerial.addEventListener('click', async () => {
                if (inputBus.port) {
                    inputBus.disconnectSerial((active) => {
                        btnSerial.textContent = t('invaders.connect_key');
                        btnSerial.classList.remove('connected');
                        if (proBadge) proBadge.classList.add('hidden');
                    });
                } else {
                    try {
                        await inputBus.connectSerial((active) => {
                            btnSerial.textContent = t('invaders.connected_key');
                            btnSerial.classList.add('connected');
                            if (proBadge) proBadge.classList.remove('hidden');

                            showTacticalBanner(
                                t('invaders.banner_serial_title'),
                                t('invaders.banner_serial_sub')
                            );
                        });
                    } catch (err) {
                        alert(err.message || String(err));
                    }
                }
            });
        }

        // Старт игры (с эффектом включения CRT)
        function triggerStart() {
            if (screenBezel) {
                screenBezel.classList.remove('crt-turn-on');
                void screenBezel.offsetWidth;
                screenBezel.classList.add('crt-turn-on');
            }
            inputBus.resetInputStats();
            engine.resetGame();
            engine.start();
        }

        if (btnStart) {
            btnStart.addEventListener('click', () => {
                if (overlayStart) overlayStart.classList.add('hidden');
                triggerStart();
            });
        }

        // Рестарт из окна дебрифинга
        if (btnRestart) {
            btnRestart.addEventListener('click', () => {
                if (overlayDebrief) overlayDebrief.classList.add('hidden');
                triggerStart();
            });
        }

        // Остановка при уходе со вкладки (CLAUDE.md)
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                engine.stop();
                audio.stopKeyTone();
            } else if (engine.baseHp > 0 && overlayStart.classList.contains('hidden') && overlayDebrief.classList.contains('hidden')) {
                engine.start();
            }
        });
    });
})();
