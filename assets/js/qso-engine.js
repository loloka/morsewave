/**
 * QSO-тренажёр «Эфир» — чистый движок (без DOM, без Web Audio).
 *
 * Здесь вся логика, которую можно проверить в Node без браузера:
 *  - разбор и валидация CW-реплики пользователя (позывной, рапорт 5NN/599,
 *    имя, QTH, RIG/ANT/WX, 73/TU/SK);
 *  - сборка сценария связи (режимы guided/contact/ragchew, роли answer/call);
 *  - генерация «переспросов» бота (QRZ?/AGN?/PSE 73);
 *  - вопросы и подсчёт QSL-журнала (проверка того, что реально принято на слух);
 *  - формула XP (порог приёма, множители скорости/подсказок/переспросов);
 *  - подбор корреспондента (сначала те, с кем ещё не работал — для разнообразия).
 *
 * Формула множителя скорости намеренно совпадает с speedXpFactor() из
 * morse-data.js (1.0 на 12 wpm, +4% за wpm, потолок 1.6). Продублирована
 * здесь, чтобы движок оставался автономным для Node-тестов; при изменении
 * одной — менять и вторую.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.QsoEngine = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const MODES = { guided: 'guided', contact: 'contact', ragchew: 'ragchew' };
    const ROLES = { answer: 'answer', call: 'call' };

    // База XP за подтверждённую связь. Учебный режим — меньше: там шаблон
    // всегда перед глазами.
    //
    // Калибровка по продовой аналитике xp_log (30 дней, 21.12.2026):
    //   koch ~450 XP/10 мин, groups ~1080–1500, callsigns ~770–850,
    //   contest ~860–1180, invasion ~800–930, words ~160–280.
    // Один короткий QSO при 12–18 wpm идёт ~2–3.5 мин (включая приём бота,
    // передачу ключом и QSL-журнал), беседа — ~3–5 мин. База 180/240/320
    // с множителями скорости/точности даёт сопоставимые ~450–1000 XP/10 мин
    // у учебного/обмена и ~600–1100 у беседы. DUPE-ограничения нет: каждая
    // подтверждённая связь (приём ≥ 60%) даёт XP, а от фарма защищают время
    // самой связи, проверка журнала, переспросы и подсказки.
    const XP_BASE = { guided: 180, contact: 240, ragchew: 320 };
    const CONFIRM_MIN_PCT = 60;
    const CLEAN_MIN_PCT = 90;
    const CLEAN_HINT_FACTOR = 0.6;
    const SEND_RETRY_STEP = 0.15;
    const SEND_RETRY_FLOOR = 0.5;
    // Слипшиеся/разорванные пробелами слова, но все знаки на месте:
    // не отказ, а замечание с понижающим множителем (пол 0.6).
    const SPACING_STEP = 0.2;
    const SPACING_FLOOR = 0.6;

    function up(value) {
        return String(value == null ? '' : value).toUpperCase().trim();
    }

    function normalize(text) {
        return up(text)
            .replace(/[^A-Z0-9/?.,= ]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function tokens(text) {
        const n = normalize(text);
        return n ? n.split(' ') : [];
    }

    function compact(text) {
        return normalize(text).replace(/\s+/g, '');
    }

    function cleanToken(value) {
        return up(value).replace(/[^A-Z0-9/]/g, '');
    }

    function isValidCallsign(value) {
        const v = up(value);
        if (!/^[A-Z0-9/]{3,10}$/.test(v)) return false;
        return /[A-Z]/.test(v) && /[0-9]/.test(v);
    }

    function isValidField(value) {
        return /^[A-Z0-9]{1,12}$/.test(up(value));
    }

    function isValidName(value) {
        const v = up(value);
        return /^[A-Z0-9]{2,12}$/.test(v);
    }

    function isValidRstInput(value) {
        return /^(RST)?(5NN|599|5N9)$/.test(normalize(value).replace(/\s+/g, ''));
    }

    function canonicalRst(value) {
        const v = normalize(value).replace(/\s+/g, '').replace(/^RST/, '');
        return /^(5NN|599|5N9)$/.test(v) ? '599' : '';
    }

    // Слова реплики для строгой сверки. В CW граница слова — это пробел:
    // «CQ D E R9 OGL K» не должен сходиться за «CQ DE R9OGL K», иначе
    // тренажёр принимает сломанную передачу и не учит правильным паузам.
    // По краям токена допускаем только запятую/точку (знак препинания).
    function wordTokens(text) {
        const n = normalize(text);
        if (!n) return [];
        return n.split(' ')
            .map(t => t.replace(/^[.,]+|[.,]+$/g, ''))
            .filter(Boolean);
    }

    function hasCall(text, call) {
        const c = cleanToken(call);
        if (!c) return false;
        return wordTokens(text).includes(c);
    }

    function hasWord(text, word) {
        const w = normalize(word);
        if (!w) return false;
        return wordTokens(text).includes(w);
    }

    function hasValue(text, value) {
        const v = cleanToken(value);
        if (!v) return false;
        return wordTokens(text).includes(v);
    }

    function hasRst(text) {
        return wordTokens(text).some(w => w === '5NN' || w === '599' || w === '5N9');
    }

    function hasAck(text) {
        return wordTokens(text).some(w => w === '73' || w === 'TU' || w === 'SK');
    }

    function cleanCtx(ctx) {
        const persona = (ctx && ctx.persona) || {};
        const profile = (ctx && ctx.profile) || {};
        return {
            mode: (ctx && MODES[ctx.mode]) ? ctx.mode : 'contact',
            persona: {
                call: cleanToken(persona.call),
                name: cleanToken(persona.name),
                qth: cleanToken(persona.qth),
                rig: cleanToken(persona.rig),
                ant: cleanToken(persona.ant),
                wx: cleanToken(persona.wx),
                freq: Number(persona.freq) || 600
            },
            profile: {
                callsign: cleanToken(profile.callsign),
                name: cleanToken(profile.name),
                qth: cleanToken(profile.qth),
                rig: cleanToken(profile.rig),
                ant: cleanToken(profile.ant),
                wx: cleanToken(profile.wx)
            }
        };
    }

    function checkDefs(kind, ctx) {
        const c = cleanCtx(ctx);
        const B = c.persona.call;
        const U = c.profile.callsign;
        const rag = c.mode === 'ragchew';
        switch (kind) {
            case 'reply_cq':
                return [
                    { code: 'bot_call', value: B, required: true },
                    { code: 'user_call', value: U, required: true },
                    { code: 'de', value: 'DE', required: false },
                    { code: 'k', value: 'K', required: false }
                ];
            case 'user_cq':
                return [
                    { code: 'cq', value: 'CQ', required: true },
                    { code: 'de', value: 'DE', required: true },
                    { code: 'user_call', value: U, required: true },
                    { code: 'k', value: 'K', required: false }
                ];
            case 'exchange': {
                // Короткий обмен (учебный/контакт): только рапорт и имя.
                // QTH — длинное слово (NOVOSIBIRSK), новичку тяжело его
                // передавать ключом; город, аппарат, антенна и погода —
                // в «Беседе» (ragchew).
                const list = [
                    { code: 'rst', value: '5NN', required: true },
                    { code: 'user_name', value: c.profile.name, required: true }
                ];
                if (rag) {
                    list.push(
                        { code: 'user_qth', value: c.profile.qth, required: true },
                        { code: 'user_rig', value: c.profile.rig, required: true },
                        { code: 'user_ant', value: c.profile.ant, required: true },
                        { code: 'user_wx', value: c.profile.wx, required: true }
                    );
                }
                list.push(
                    { code: 'bot_call', value: B, required: false },
                    { code: 'user_call', value: U, required: false },
                    { code: 'k', value: 'K', required: false }
                );
                return list;
            }
            case 'ack':
                return [
                    { code: 'ack', value: '73', required: true },
                    { code: 'bot_call', value: B, required: false },
                    { code: 'user_call', value: U, required: false },
                    { code: 'k', value: 'K', required: false }
                ];
            default:
                return [];
        }
    }

    function checkOk(code, text, ctx) {
        const c = cleanCtx(ctx);
        switch (code) {
            case 'bot_call': return hasCall(text, c.persona.call);
            case 'user_call': return hasCall(text, c.profile.callsign);
            case 'de': return hasWord(text, 'DE');
            case 'k': return hasWord(text, 'K');
            case 'cq': return hasWord(text, 'CQ');
            case 'rst': return hasRst(text);
            case 'user_name': return hasValue(text, c.profile.name);
            case 'user_qth': return hasValue(text, c.profile.qth);
            case 'user_rig': return hasValue(text, c.profile.rig);
            case 'user_ant': return hasValue(text, c.profile.ant);
            case 'user_wx': return hasValue(text, c.profile.wx);
            case 'ack': return hasAck(text);
            default: return false;
        }
    }

    /** Чек-лист реплики для UI (до проверки — без ok). */
    function buildChecks(kind, ctx) {
        return checkDefs(kind, ctx).map(def => ({
            code: def.code, value: def.value, required: def.required
        }));
    }

    // Есть ли в реплике «чужой» позывной-образный токен (например R9OGR
    // вместо R9OGL). Именно такие случаи нельзя прощать за счёт пробелов:
    // «CQ D E R9 OGL R9OGR K» по-прежнему должно отклоняться.
    function hasUnknownCallToken(kind, text, ctx) {
        const c = cleanCtx(ctx);
        const allowed = new Set();
        const add = (v) => {
            const tok = cleanToken(v);
            if (tok) allowed.add(tok);
        };
        checkDefs(kind, ctx).forEach(def => add(def.value));
        ['CQ', 'DE', 'K', 'R', 'RST', 'RIG', 'ANT', 'WX', 'TU', '73', 'SK'].forEach(add);
        [c.persona.call, c.persona.name, c.persona.qth, c.persona.rig, c.persona.ant, c.persona.wx,
            c.profile.callsign, c.profile.name, c.profile.qth, c.profile.rig, c.profile.ant, c.profile.wx
        ].forEach(add);
        const allowedList = [...allowed];
        return wordTokens(text).some(tok => {
            if (allowed.has(tok)) return false;
            if (/^(RST)?(5NN|599|5N9)$/.test(tok)) return false;
            if (!isValidCallsign(tok)) return false;
            // Кусок позывного при лишнем пробеле (RA3 ABC, R9 OGL) — не чужой
            // позывной; «чужой» — только токен, не входящий в ожидаемые.
            if (allowedList.some(a => a.length > tok.length && a.includes(tok))) return false;
            return true;
        });
    }

    /**
     * Проверяет реплику пользователя. Возвращает:
     * { ok, spacingOnly, failed: [коды обязательных провалов],
     *   spacing: [коды, найденные только без учёта пробелов],
     *   checks: [{code,value,required,ok}] }
     * spacingOnly=true: все обязательные данные на месте, но пробелы внутри
     * слов/между словами сбиты (R9 OGL, D E, 5N NALEX). Такой ход не
     * отклоняется целиком (иначе новичок на весле не может провести ни одной
     * связи), а принимается с замечанием и пониженным XP; при этом чужой
     * позывной-образный токен по-прежнему валит проверку.
     */
    function validateUserTurn(kind, text, ctx) {
        const checks = checkDefs(kind, ctx).map(def => ({
            code: def.code,
            value: def.value,
            required: def.required,
            ok: checkOk(def.code, text, ctx)
        }));
        const failed = checks.filter(ch => ch.required && !ch.ok).map(ch => ch.code);
        const compactText = compact(text);
        const spacing = checks
            .filter(ch => ch.required && !ch.ok && ch.value && compactText.includes(compact(ch.value)))
            .map(ch => ch.code);
        const empty = !normalize(text);
        const spacingOnly = !empty
            && !/[?=]/.test(up(text))
            && failed.length > 0
            && failed.every(code => spacing.includes(code))
            && !hasUnknownCallToken(kind, text, ctx);
        if (spacingOnly) {
            return { ok: true, spacingOnly: true, empty: false, failed: [], spacing, checks };
        }
        return { ok: !empty && failed.length === 0, spacingOnly: false, empty, failed, spacing, checks };
    }

    /** Конкретная CW-реплика для учебного шаблона (guided). */
    function templateFor(kind, ctx) {
        const c = cleanCtx(ctx);
        const B = c.persona.call;
        const U = c.profile.callsign;
        const p = c.profile;
        switch (kind) {
            case 'reply_cq':
                return `${B} DE ${U} K`;
            case 'user_cq':
                return `CQ CQ DE ${U} ${U} K`;
            case 'exchange': {
                if (c.mode === 'ragchew') {
                    return `${B} R 5NN ${p.name} ${p.qth} RIG ${p.rig} ANT ${p.ant} WX ${p.wx} K`;
                }
                return `${B} R 5NN ${p.name} K`;
            }
            case 'ack':
                return `TU 73 ${B} DE ${U} SK`;
            default:
                return '';
        }
    }

    /**
     * Сценарий QSO.
     * role=answer: бот даёт CQ -> ты отвечаешь -> бот шлёт обмен -> ты шлёшь
     *              свой обмен -> бот прощается -> ты отвечаешь 73.
     * role=call:   ты даёшь CQ -> бот отвечает -> ты шлёшь обмен -> бот шлёт
     *              свой обмен и 73 -> ты подтверждаешь 73.
     * Короткий обмен (guided/contact) — рапорт 5NN + имя; в ragchew
     * добавляются QTH/RIG/ANT/WX с обеих сторон.
     */
    function buildScenario(opts) {
        const o = opts || {};
        const mode = MODES[o.mode] ? o.mode : 'contact';
        const role = ROLES[o.role] ? o.role : 'answer';
        const rawPersona = o.persona || {};
        const rawProfile = o.profile || {};
        const persona = {
            call: cleanToken(rawPersona.call),
            name: cleanToken(rawPersona.name),
            qth: cleanToken(rawPersona.qth),
            rig: cleanToken(rawPersona.rig),
            ant: cleanToken(rawPersona.ant),
            wx: cleanToken(rawPersona.wx),
            freq: Number(rawPersona.freq) || 600
        };
        const profile = {
            callsign: cleanToken(rawProfile.callsign),
            name: cleanToken(rawProfile.name),
            qth: cleanToken(rawProfile.qth),
            rig: cleanToken(rawProfile.rig),
            ant: cleanToken(rawProfile.ant),
            wx: cleanToken(rawProfile.wx)
        };
        const B = persona.call;
        const U = profile.callsign;
        const rag = mode === 'ragchew';
        // В учебном и коротком обмене бот тоже передаёт только рапорт и имя
        // (без QTH): QTH/RIG/ANT/WX — в «Беседе».
        const ragSuffix = rag
            ? ` ${persona.qth} RIG ${persona.rig} ANT ${persona.ant} WX ${persona.wx}`
            : '';
        const phases = [];

        if (role === 'answer') {
            phases.push({ type: 'bot', id: 'cq', text: `CQ CQ DE ${B} ${B} K` });
            phases.push({ type: 'user', id: 'reply', kind: 'reply_cq' });
            phases.push({
                type: 'bot', id: 'info',
                text: `${U} DE ${B} R 5NN ${persona.name}${ragSuffix} K`
            });
            phases.push({ type: 'user', id: 'exchange', kind: 'exchange' });
            phases.push({ type: 'bot', id: 'close', text: `R TU 73 ${U} DE ${B} K` });
            phases.push({ type: 'user', id: 'ack', kind: 'ack' });
        } else {
            phases.push({ type: 'user', id: 'cq', kind: 'user_cq' });
            phases.push({ type: 'bot', id: 'answer', text: `${U} DE ${B} ${B} K` });
            phases.push({ type: 'user', id: 'exchange', kind: 'exchange' });
            phases.push({
                type: 'bot', id: 'info',
                text: `${U} DE ${B} R 5NN ${persona.name}${ragSuffix} TU 73 K`
            });
            phases.push({ type: 'user', id: 'ack', kind: 'ack' });
        }
        phases.push({ type: 'done', id: 'done' });

        return {
            mode: mode,
            role: role,
            persona: persona,
            profile: profile,
            phases: phases,
            index: 0,
            retries: 0,
            hintsUsed: 0,
            startedAt: 0
        };
    }

    function scenarioCtx(scenario) {
        return {
            mode: scenario.mode,
            persona: scenario.persona,
            profile: scenario.profile
        };
    }

    /** Реалистичный ответ бота на непонятую/неполную реплику. */
    function makeCorrection(kind, ctx) {
        const c = cleanCtx(ctx);
        const B = c.persona.call;
        switch (kind) {
            case 'reply_cq':
                return `QRZ? DE ${B} ${B} K`;
            case 'exchange':
                return `AGN? DE ${B} ${B} K`;
            case 'ack':
                return `PSE 73 DE ${B} K`;
            case 'user_cq':
                // Пользовательский CQ бот ещё не услышал — переспрашивать
                // нечего, UI просто просит повторить вызов.
                return null;
            default:
                return null;
        }
    }

    /** Вопросы для QSL-журнала: что пользователь реально принял от бота. */
    function buildJournalQuestions(personaRaw, mode) {
        const p = cleanCtx({ persona: personaRaw, mode: mode }).persona;
        const list = [
            { key: 'call', kind: 'call', expected: p.call },
            { key: 'rst', kind: 'rst', expected: '599' },
            { key: 'name', kind: 'text', expected: p.name }
        ];
        if (mode === 'ragchew') {
            list.push(
                { key: 'qth', kind: 'text', expected: p.qth },
                { key: 'rig', kind: 'text', expected: p.rig },
                { key: 'ant', kind: 'text', expected: p.ant },
                { key: 'wx', kind: 'text', expected: p.wx }
            );
        }
        return list;
    }

    /** Сверка ответов журнала с данными корреспондента. */
    function scoreJournal(answers, questions) {
        const ans = answers || {};
        const details = (questions || []).map(q => {
            const raw = up(ans[q.key]);
            let ok = false;
            if (q.kind === 'rst') {
                ok = canonicalRst(raw) === '599';
            } else {
                const cleaned = raw.replace(/[^A-Z0-9/]/g, '');
                const expected = up(q.expected).replace(/[^A-Z0-9/]/g, '');
                ok = !!expected && cleaned === expected;
            }
            return {
                key: q.key,
                kind: q.kind,
                expected: q.expected,
                user: raw,
                ok: ok
            };
        });
        const total = details.length;
        const correct = details.filter(d => d.ok).length;
        const pct = total ? Math.round((correct / total) * 100) : 0;
        return { details: details, correct: correct, total: total, pct: pct };
    }

    function isConfirmed(pct) {
        return (Number(pct) || 0) >= CONFIRM_MIN_PCT;
    }

    function isClean(info) {
        const i = info || {};
        return i.mode !== 'guided'
            && (Number(i.hintsUsed) || 0) === 0
            && (Number(i.retries) || 0) === 0
            && (Number(i.spacingErrors) || 0) === 0
            && (Number(i.journalPct) || 0) >= CLEAN_MIN_PCT;
    }

    function speedFactor(wpm) {
        const w = Number(wpm) || 12;
        return Math.min(1.6, Math.max(1.0, 1 + (w - 12) * 0.04));
    }

    /**
     * XP за QSO. Защита от фарма:
     *  - приём ниже 60% -> 0 XP (нельзя «провести связь», не приняв данные);
     *  - переспросы бота снижают множитель (до пола 0.5);
     *  - подсказки/субтитры в не-учебных режимах -> множитель 0.6;
     *  - повторный корреспондент не обнуляет награду (DUPE убран), но
     *    каждая связь требует реального времени и проверки журнала.
     * Возвращает разбивку для показа на экране результата.
     */
    function computeXp(info) {
        const i = info || {};
        const base = XP_BASE[i.mode] || XP_BASE.contact;
        const speed = speedFactor(i.wpm);
        const jp = Math.max(0, Math.min(100, Number(i.journalPct) || 0));
        const accuracy = 0.5 + 0.5 * (jp / 100);
        const retries = Math.max(0, Number(i.retries) || 0);
        const send = Math.max(SEND_RETRY_FLOOR, 1 - SEND_RETRY_STEP * retries);
        const hints = Math.max(0, Number(i.hintsUsed) || 0);
        const hint = hints > 0 ? CLEAN_HINT_FACTOR : 1;
        const spacingErrors = Math.max(0, Number(i.spacingErrors) || 0);
        const spacing = Math.max(SPACING_FLOOR, 1 - SPACING_STEP * spacingErrors);
        const breakdown = {
            base: base,
            speed: speed,
            accuracy: accuracy,
            send: send,
            hint: hint,
            spacing: spacing
        };
        if (jp < CONFIRM_MIN_PCT) {
            return Object.assign({ xp: 0, reason: 'journal_low', raw: 0 }, breakdown);
        }
        const raw = base * speed * accuracy * send * hint * spacing;
        const xp = Math.max(1, Math.round(raw));
        let reason = 'ok';
        if (hints > 0) reason = 'hinted';
        else if (retries > 0) reason = 'retried';
        else if (spacingErrors > 0) reason = 'spacing';
        return Object.assign({ xp: xp, reason: reason, raw: raw }, breakdown);
    }

    /** Подбор корреспондента: сначала неотработанные, без повтора текущего. */
    function pickPersona(personas, workedCalls, rng, avoidCalls) {
        const list = Array.isArray(personas) ? personas.slice() : [];
        if (!list.length) return null;
        const worked = (workedCalls && typeof workedCalls === 'object') ? workedCalls : {};
        const avoid = Array.isArray(avoidCalls) ? avoidCalls.map(cleanToken) : [];
        let pool = list.filter(p => !avoid.includes(cleanToken(p.call)));
        if (!pool.length) pool = list;
        const fresh = pool.filter(p => !worked[cleanToken(p.call)]);
        const from = fresh.length ? fresh : pool;
        const r = (typeof rng === 'function' ? Number(rng()) : Math.random());
        const idx = Math.min(from.length - 1, Math.max(0, Math.floor(r * from.length)));
        return from[idx];
    }

    return {
        MODES: MODES,
        ROLES: ROLES,
        XP_BASE: XP_BASE,
        CONFIRM_MIN_PCT: CONFIRM_MIN_PCT,
        CLEAN_MIN_PCT: CLEAN_MIN_PCT,
        normalize: normalize,
        tokens: tokens,
        compact: compact,
        isValidCallsign: isValidCallsign,
        isValidField: isValidField,
        isValidName: isValidName,
        isValidRstInput: isValidRstInput,
        canonicalRst: canonicalRst,
        hasCall: hasCall,
        hasWord: hasWord,
        hasValue: hasValue,
        buildChecks: buildChecks,
        validateUserTurn: validateUserTurn,
        templateFor: templateFor,
        buildScenario: buildScenario,
        scenarioCtx: scenarioCtx,
        makeCorrection: makeCorrection,
        buildJournalQuestions: buildJournalQuestions,
        scoreJournal: scoreJournal,
        isConfirmed: isConfirmed,
        isClean: isClean,
        speedFactor: speedFactor,
        computeXp: computeXp,
        pickPersona: pickPersona
    };
});
