/**
 * Progress — весь прогресс пользователя хранится локально в браузере
 * (localStorage), без аккаунтов и сервера. Список ачивок подтягивается
 * с сервера (api/achievements.php), а разблокировка проверяется здесь.
 */
const Progress = (() => {
    const KEY = 'morsewave_progress_v1';
    // Момент последнего УСПЕШНОГО push'а на сервер. Нужен только для
    // индикатора в профиле — сам по себе на прогресс не влияет, поэтому
    // лежит отдельным ключом и не попадает в бэкап.
    const SYNC_KEY = 'morsewave_last_sync';

    // --- api/dashboard.php: один batch-запрос вместо кучи отдельных ---
    // Раньше achievements.php, stats.php, leaderboard.php, pull_progress.php
    // дёргались отдельными fetch'ами почти одновременно на каждой загрузке
    // страницы (через app.js) — 4-6 отдельных подключений к MySQL разом.
    // Под нагрузкой это ловило "Host is blocked because of many connection
    // errors" (инцидент 2026-08-09, см. CHANGELOG). Теперь всё через один
    // эндпоинт с ?parts=, одно подключение на запрос.
    //
    // achievements/stats/leaderboard почти не меняются между страницами
    // одной вкладки — кэшируем их в sessionStorage на DASH_CACHE_TTL_MS,
    // чтобы переходы по сайту не дёргали БД заново. progress — ВСЕГДА
    // свежий (нужен для merge при каждой загрузке) и в кэш не попадает.
    const DASH_CACHE_TTL_MS = 60 * 1000;
    const DASH_CACHE_KEY = 'morsewave_dash_cache_v4';
    let dashInFlight = null; // {key, promise} — дедуп одновременных вызовов с одинаковым набором частей

    function clearDashCache() {
        try {
            sessionStorage.removeItem(DASH_CACHE_KEY);
            sessionStorage.removeItem('morsewave_dash_cache_v1');
            sessionStorage.removeItem('morsewave_dash_cache_v2');
            sessionStorage.removeItem('morsewave_dash_cache_v3');
        } catch {}
    }

    function readDashCache() {
        try { return JSON.parse(sessionStorage.getItem(DASH_CACHE_KEY)) || {}; }
        catch { return {}; }
    }
    function readDashCacheEntry(part) {
        const entry = readDashCache()[part];
        if (!entry || (Date.now() - entry.at) > DASH_CACHE_TTL_MS) return undefined;
        return entry.value;
    }
    function writeDashCacheEntry(part, value) {
        try {
            const cache = readDashCache();
            cache[part] = { at: Date.now(), value };
            sessionStorage.setItem(DASH_CACHE_KEY, JSON.stringify(cache));
        } catch { /* приватный режим/переполнение квоты — не критично, просто не кэшируем */ }
    }

    async function fetchDashboard(parts) {
        const result = {};
        const need = [];
        for (const part of parts) {
            if (part === 'progress') { need.push(part); continue; }
            const cached = readDashCacheEntry(part);
            if (cached !== undefined) result[part] = cached;
            else need.push(part);
        }
        if (!need.length) return result;

        const key = need.slice().sort().join(',');
        if (!dashInFlight || dashInFlight.key !== key) {
            dashInFlight = {
                key,
                promise: fetch('api/dashboard.php?parts=' + need.join(','))
                    .then((res) => res.json())
                    .finally(() => { dashInFlight = null; }),
            };
        }
        const data = await dashInFlight.promise;
        if (typeof data.loggedIn === 'boolean') {
            window.dispatchEvent(new CustomEvent('auth:updated', {
                detail: { loggedIn: data.loggedIn, userName: data.userName || null },
            }));
        }
        for (const part of need) {
            if (part !== 'progress' && data[part] !== undefined) writeDashCacheEntry(part, data[part]);
        }
        return { ...result, ...data };
    }

    const defaults = () => ({
        xp: 0,
        learnedLetters: [],
        // Уникальные символы, хоть раз ПРАВИЛЬНО опознанные на слух (режим
        // "Приём на слух", любой набор чипов) — отдельно от learnedLetters,
        // который про отправку ключом. Кириллические ключи с тем же
        // префиксом RU_ (см. morse-data.js), латинская A и кириллическая А —
        // разные записи и здесь тоже.
        recognizedUniqueLetters: [],
        // Символы (с тем же префиксом RU_ у кириллицы), для которых ритм
        // отправки ключом отточен — 5 точных повторов подряд в режиме
        // "Ритм ключа". Отдельно от learnedLetters (см. markRhythmMastered).
        rhythmMasteredLetters: [],
        // Личный рекорд точности (%) для КАЖДОЙ буквы отдельно в режиме
        // "Ритм ключа" — раньше было одно общее число на все буквы
        // (stats.rhythmBestAccuracy до v2.53.1), но с одним общим рекордом
        // достаточно было один раз набрать 100% на простом символе (одна
        // точка или тире — попасть в идеал такому проще всего), и дальше эта
        // цифра переставала расти для ЛЮБЫХ других букв — тренировать другие
        // символы становилось неинтересно, рекорд как будто "уже взят".
        // Ключи — как и у learnedLetters/rhythmMasteredLetters (с префиксом
        // RU_ у кириллицы).
        rhythmBestByLetter: {},
        // Личная "успеваемость" по каждой букве в режиме "Вторжение" (0..1,
        // выше = увереннее опознаёшь) — см. recordInvasionAttempt/
        // invasionLetterScore. Используется только для того, КАКИЕ буквы
        // чаще вылетают волной (адаптивная сложность, 2026-08-01), не влияет
        // на XP/ачивки, поэтому упрощённый merge (max) в mergeFromServer —
        // см. комментарий там.
        invasionLetterScores: {},
        // Личная "успеваемость" по каждой букве/цифре в НЕ-экзаменационных
        // сессиях "Групп" (0..1, тот же принцип EMA, что и у
        // invasionLetterScores, но отдельный скоуп — см.
        // groupsLetterScore/recordGroupsAttempt). Экзамен НИКОГДА не читает и
        // не пишет это поле — его набор групп обязан быть честно случайным.
        // Используется только для лёгкого смещения вероятности буквы при
        // генерации следующей группы (по просьбе владельца — "чтобы сильно не
        // влияло, чтобы было незаметно", 2026-08-02), не влияет на XP/ачивки.
        groupsLetterScores: {},
        // Тот же принцип для "Метода Коха" (weightedRandomGroup в koch.js),
        // отдельный скоуп от groupsLetterScores — набор символов там задан
        // уровнем, а не выбором человека, ключи и смысл те же, но мешать в
        // одну статистику режимы с разной механикой не стоит (та же логика,
        // что развела invasionLetterScores и groupsLetterScores).
        kochLetterScores: {},
        // Статистика букв ТОЛЬКО для режима "Позывные" (callsigns.js):
        // { A: { n: попыток, err: EMA ошибок 0..1, slow: EMA медленных ответов 0..1 } }.
        // Отдельный скоуп от kochLetterScores/groupsLetterScores/pairConfusion,
        // чтобы слабые буквы из других режимов не перекашивали пул позывных.
        // Используется только для адаптивного подбора позывных, не для XP.
        callsignLetterStats: {},
        // Отдельные confusion-пары режима "Позывные" (E-I и т.п.), не смешиваются
        // с общим pairConfusion из "Групп"/"Коха".
        callsignConfusion: {},
        // Последние времена реакции (мс) на правильные позывные — медиана нужна,
        // чтобы замечать заметно более медленные ответы относительно обычного темпа.
        callsignResponseTimes: [],
        kochLevel: 2, // сколько символов Koch-порядка уже открыто (можно двигать бегунком)
        // Сколько символов Коха РЕАЛЬНО заработано пройденной сессией (≥90%).
        // Отдельно от kochLevel: бегунок «Перейти к уровню» меняет только
        // kochLevel (набор для тренировки), но НЕ этот счётчик. Ачивки за
        // метод Коха считаются по нему — иначе «открыть все символы» можно
        // было получить, просто дотащив бегунок до конца (было багом).
        kochLevelEarned: 2,
        streak: { count: 0, lastDate: null },
        stats: {
            groupsCompleted: 0,
            callsignsCompleted: 0,
            sessionsCompleted: 0,
            recognizedCount: 0,
            recognizeBestStreak: 0,
            examsPassed: 0,
            abbrCompleted: 0,
            abbrBestStreak: 0,
            wordsCompleted: 0,
            invasionWavesCompleted: 0,
            projectSupporter: 0,
            contestTimeSeconds: 0,
            contestQsos: 0,
            contestMarathonCount: 0,
            // QSO-тренажёр «Эфир» (assets/js/qso.js):
            // подтверждённые связи (приём в журнале ≥ 60%), уникальные
            // позывные, беседы и «чистые» связи без подсказок.
            qsoCompleted: 0,
            qsoUniqueCalls: 0,
            qsoRagchewCount: 0,
            qsoCleanCount: 0,
        },
        unlockedAchievements: [],
        dailyChallengeDate: null,
        invasionDailyWinDate: null,
        pairConfusion: {},
        pairTrainer: {},
        dailyTraining: { date: null, seconds: 0 },
        trainingHistory: {},
        dosaaf: {
            maxStage: 1,
            currentStage: 1,
            examVer: 2,
            listenedLetters: [],
            stageWordsDone: {},
            examPassed: {},
        },
        dailyDit: { lastXpDate: null, lastXpDateByLang: { ru: null, en: null }, streak: 0, lastSolvedDate: null, history: {} },
        dailyPhrase: { lastXpDate: null, lastXpDateByLang: { ru: null, en: null }, history: {} },
        // QSO-тренажёр «Эфир»: последние связи (до 50 записей, чтобы не
        // раздувать sync-JSON) и отработанные позывные (ключ — позывной,
        // значение — когда впервые услышан). XP за повторный позывной не идёт.
        qsoLog: [],
        qsoWorkedCalls: {},
        qsoBest: { journalPct: 0, xp: 0 },
    });

    function load() {
        try {
            const raw = localStorage.getItem(KEY);
            if (!raw) return defaults();
            const parsed = JSON.parse(raw);
            const state = { ...defaults(), ...parsed };
            // Лечим уже испорченные значения от старого бага с плавающей точкой
            // (592.5000000000002 и т.п.) — округляем до целого при каждой загрузке.
            state.xp = Math.round(state.xp) || 0;
            // Бэкфилл для старых профилей без kochLevelEarned: считаем весь
            // уже открытый уровень честно заработанным (не наказываем тех, кто
            // прогрессировал до появления счётчика). Новые начисления пойдут
            // только через пройденные сессии.
            if (parsed.kochLevelEarned === undefined) {
                state.kochLevelEarned = state.kochLevel;
            }
            if (!Array.isArray(state.unlockedAchievements)) {
                state.unlockedAchievements = [];
            }
            if (!Array.isArray(state.learnedLetters)) {
                state.learnedLetters = [];
            }
            if (!state.stats || typeof state.stats !== 'object') {
                state.stats = defaults().stats;
            }
            if (!state.trainingHistory || typeof state.trainingHistory !== 'object') {
                state.trainingHistory = {};
            }
            if (state.dailyTraining && state.dailyTraining.date && state.dailyTraining.seconds) {
                state.trainingHistory[state.dailyTraining.date] = Math.max(
                    Number(state.trainingHistory[state.dailyTraining.date]) || 0,
                    Number(state.dailyTraining.seconds) || 0
                );
            }
            if (!state.dosaaf || typeof state.dosaaf !== 'object') {
                state.dosaaf = defaults().dosaaf;
            }
            if (!state.dailyDit || typeof state.dailyDit !== 'object') {
                state.dailyDit = defaults().dailyDit;
            } else {
                const ditByLang = (state.dailyDit.lastXpDateByLang && typeof state.dailyDit.lastXpDateByLang === 'object')
                    ? state.dailyDit.lastXpDateByLang
                    : {};
                state.dailyDit = {
                    lastXpDate: state.dailyDit.lastXpDate || null,
                    lastXpDateByLang: {
                        ru: ditByLang.ru || null,
                        en: ditByLang.en || null,
                    },
                    streak: Number(state.dailyDit.streak) || 0,
                    lastSolvedDate: state.dailyDit.lastSolvedDate || null,
                    history: (state.dailyDit.history && typeof state.dailyDit.history === 'object') ? state.dailyDit.history : {},
                };
            }
            if (!state.dailyPhrase || typeof state.dailyPhrase !== 'object') {
                state.dailyPhrase = defaults().dailyPhrase;
            } else {
                const phrByLang = (state.dailyPhrase.lastXpDateByLang && typeof state.dailyPhrase.lastXpDateByLang === 'object')
                    ? state.dailyPhrase.lastXpDateByLang
                    : {};
                state.dailyPhrase = {
                    lastXpDate: state.dailyPhrase.lastXpDate || null,
                    lastXpDateByLang: {
                        ru: phrByLang.ru || null,
                        en: phrByLang.en || null,
                    },
                    history: (state.dailyPhrase.history && typeof state.dailyPhrase.history === 'object') ? state.dailyPhrase.history : {},
                };
            }
            // Подтягиваем данные из legacy localStorage ДОСААФ, если они новее
            try {
                const lsMax = parseInt(localStorage.getItem('morse_dosaaf_max_stage'), 10);
                if (lsMax && lsMax > (Number(state.dosaaf.maxStage) || 1)) {
                    state.dosaaf.maxStage = lsMax;
                }
                const lsCurr = parseInt(localStorage.getItem('morse_dosaaf_current_stage'), 10);
                if (lsCurr && (!state.dosaaf.currentStage || lsCurr > state.dosaaf.currentStage)) {
                    state.dosaaf.currentStage = lsCurr;
                }
                const lsListened = localStorage.getItem('morse_dosaaf_listened_letters');
                if (lsListened) {
                    const parsedL = JSON.parse(lsListened);
                    if (Array.isArray(parsedL) && parsedL.length) {
                        state.dosaaf.listenedLetters = [...new Set([
                            ...(Array.isArray(state.dosaaf.listenedLetters) ? state.dosaaf.listenedLetters : []),
                            ...parsedL
                        ])];
                    }
                }
                const lsWords = localStorage.getItem('morse_dosaaf_stage_words_done');
                if (lsWords) {
                    const parsedW = JSON.parse(lsWords);
                    if (parsedW && typeof parsedW === 'object') {
                        state.dosaaf.stageWordsDone = { ...(state.dosaaf.stageWordsDone || {}), ...parsedW };
                    }
                }
                const lsExams = localStorage.getItem('morse_dosaaf_exam_passed');
                if (lsExams) {
                    const parsedE = JSON.parse(lsExams);
                    if (parsedE && typeof parsedE === 'object') {
                        state.dosaaf.examPassed = { ...(state.dosaaf.examPassed || {}), ...parsedE };
                    }
                }
            } catch (_) {}
            // QSO-тренажёр «Эфир»: чиним форму полей из старых профилей.
            if (!Array.isArray(state.qsoLog)) state.qsoLog = [];
            if (!state.qsoWorkedCalls || typeof state.qsoWorkedCalls !== 'object' || Array.isArray(state.qsoWorkedCalls)) {
                state.qsoWorkedCalls = {};
            }
            if (!state.qsoBest || typeof state.qsoBest !== 'object') {
                state.qsoBest = { journalPct: 0, xp: 0 };
            }
            return state;
        } catch {
            return defaults();
        }
    }

    function save(state) {
        localStorage.setItem(KEY, JSON.stringify(state));
    }

    function today() {
        return new Date().toISOString().slice(0, 10);
    }

    function touchStreak(state) {
        const todayStr = today();
        if (state.streak.lastDate === todayStr) return; // уже отмечено сегодня
        const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        if (state.streak.lastDate === yesterday) {
            state.streak.count += 1;
        } else {
            state.streak.count = 1;
        }
        state.streak.lastDate = todayStr;
    }

    function levelFromXp(xp) {
        return Math.floor(1 + Math.sqrt(xp / 80));
    }

    function xpForNextLevel(level) {
        return Math.pow(level, 2) * 80;
    }

    // Публикация в лидерборд ВПЕРВЫЕ — только по явному клику
    // "Опубликовать" на странице профиля (account.js), сознательно НЕ
    // автоматически: кто не хочет светиться в таблице лидеров, тот просто
    // никогда не жмёт кнопку и никогда там не появится.
    // А вот ОБНОВЛЕНИЕ уже опубликованных цифр — наоборот, идёт тихо в
    // фоне (иначе после первой публикации пришлось бы жать кнопку заново
    // на каждое изменение прогресса, что неудобно). Ключевая гарантия —
    // api/refresh_published_stats.php умеет только UPDATE, никогда INSERT:
    // если строки в лидерборде ещё нет, вызов тихо ничего не делает.
    let refreshTimer = null;
    function refreshPublishedStats(state) {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
            fetch('api/refresh_published_stats.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    xp: state.xp,
                    streakCount: state.streak.count,
                    streakLastDate: state.streak.lastDate,
                }),
            }).catch(() => {});
        }, 800);
    }

    // Полная синхронизация (в отличие от лидерборда выше — приватная и
    // автоматическая): весь Progress-объект тихо пушится на сервер при
    // каждом значимом изменении, пока пользователь залогинен. Без логина
    // эндпоинт тихо отвечает not_logged_in — не ошибка. Debounce, чтобы
    // серия быстрых начислений XP не породила очередь запросов.
    let pushTimer = null;
    function pushFullProgress() {
        clearTimeout(pushTimer);
        pushTimer = setTimeout(pushNow, 1500);
    }

    /**
     * Отметка «синхронизировано только что». Ставится ТОЛЬКО когда сервер
     * реально ответил ok — без логина push отвечает not_logged_in, и это
     * не синхронизация, метку ставить нельзя (иначе гость видел бы бодрое
     * «синхронизировано», хотя на сервере ничего нет).
     */
    function markSynced() {
        const at = new Date().toISOString();
        localStorage.setItem(SYNC_KEY, at);
        window.dispatchEvent(new CustomEvent('progress:synced', { detail: { at } }));
    }

    function lastSyncAt() {
        const raw = localStorage.getItem(SYNC_KEY);
        if (!raw) return null;
        const d = new Date(raw);
        return isNaN(d.getTime()) ? null : d;
    }

    /**
     * Один POST-запрос push'а. Вынесен отдельно, чтобы pushNow() мог
     * повторить попытку без дублирования кода.
     */
    async function pushOnce() {
        const res = await fetch('api/push_progress.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(load()),
        });
        return res.json();
    }

    /**
     * Реальный инцидент: во время временных 504 на сервере push тихо
     * проваливался (catch ниже) и просто не повторялся — следующая попытка
     * была только при СЛЕДУЮЩЕМ начислении XP. Если человек как раз в этот
     * момент активно тренировался на телефоне, а потом ушёл в другую
     * вкладку/закрыл её, сервер так и оставался со старыми цифрами, и
     * последующий логин-мёрж с другого устройства подтягивал именно их
     * (mergeFromServer сам по себе всегда берёт максимум и не откатывает —
     * проблема была именно в том, что новые локальные цифры на сервер
     * вообще не доехали). Одна быстрая повторная попытка через 4 секунды
     * заметно снижает шанс, что временный сбой сети/сервера так и останется
     * неотправленным.
     */
    async function pushNow() {
        try {
            const data = await pushOnce();
            if (data && data.ok) markSynced();
            return data;
        } catch {
            try {
                await new Promise((r) => setTimeout(r, 4000));
                const data = await pushOnce();
                if (data && data.ok) markSynced();
                return data;
            } catch {
                return null; // сеть/сервер всё ещё недоступны — метку не двигаем
            }
        }
    }

    /**
     * Слияние серверного прогресса с локальным — вызывается сразу после
     * логина/регистрации. Стратегия: по каждому полю отдельно, НИКОГДА не
     * выбирая меньшее — поэтому прогресс гарантированно не теряется ни с
     * одной стороны и подтверждения у пользователя спрашивать не нужно.
     */
    function mergeFromServer(serverState) {
        const local = load();
        if (!serverState || typeof serverState !== 'object') return local;
        const server = { ...defaults(), ...serverState };
        const merged = { ...local };

        merged.xp = Math.max(Math.round(local.xp) || 0, Math.round(server.xp) || 0);
        merged.kochLevel = Math.max(local.kochLevel || 2, server.kochLevel || 2);
        // Заработанный уровень Коха — тоже «только вверх». Fallback на kochLevel
        // на случай серверного/локального состояния, ещё не знающего о поле.
        merged.kochLevelEarned = Math.max(
            local.kochLevelEarned || local.kochLevel || 2,
            server.kochLevelEarned || server.kochLevel || 2,
        );

        // Множества — объединение
        merged.learnedLetters = [...new Set([
            ...(Array.isArray(local.learnedLetters) ? local.learnedLetters : []),
            ...(Array.isArray(server.learnedLetters) ? server.learnedLetters : []),
        ])];
        merged.unlockedAchievements = [...new Set([
            ...(Array.isArray(local.unlockedAchievements) ? local.unlockedAchievements : []),
            ...(Array.isArray(server.unlockedAchievements) ? server.unlockedAchievements : []),
        ])];
        merged.recognizedUniqueLetters = [...new Set([
            ...(Array.isArray(local.recognizedUniqueLetters) ? local.recognizedUniqueLetters : []),
            ...(Array.isArray(server.recognizedUniqueLetters) ? server.recognizedUniqueLetters : []),
        ])];
        merged.rhythmMasteredLetters = [...new Set([
            ...(Array.isArray(local.rhythmMasteredLetters) ? local.rhythmMasteredLetters : []),
            ...(Array.isArray(server.rhythmMasteredLetters) ? server.rhythmMasteredLetters : []),
        ])];

        // Рекорд точности ритма — отдельное число НА КАЖДУЮ букву, поэтому
        // обычный Math.max по stats тут не подходит (это не один счётчик, а
        // словарь); сливаем по каждому ключу отдельно, тем же принципом
        // "только вверх".
        {
            const localBest = (local.rhythmBestByLetter && typeof local.rhythmBestByLetter === 'object') ? local.rhythmBestByLetter : {};
            const serverBest = (server.rhythmBestByLetter && typeof server.rhythmBestByLetter === 'object') ? server.rhythmBestByLetter : {};
            merged.rhythmBestByLetter = {};
            new Set([...Object.keys(localBest), ...Object.keys(serverBest)]).forEach((k) => {
                merged.rhythmBestByLetter[k] = Math.max(Number(localBest[k]) || 0, Number(serverBest[k]) || 0);
            });
        }

        // Успеваемость по буквам во "Вторжении" — тем же принципом (max по
        // каждому ключу), что и rhythmBestByLetter выше. Строго говоря, это
        // не "рекорд" (число может и падать при неудачах на одном
        // устройстве), но раз оно используется только для частоты спавна, а
        // не для XP/ачивок, берём более ВЫСОКОЕ (= "тебе тут увереннее")
        // число с любого устройства — тот же дух "никогда не откатывать
        // назад", просто применённый к менее строгому полю.
        {
            const localScores = (local.invasionLetterScores && typeof local.invasionLetterScores === 'object') ? local.invasionLetterScores : {};
            const serverScores = (server.invasionLetterScores && typeof server.invasionLetterScores === 'object') ? server.invasionLetterScores : {};
            merged.invasionLetterScores = {};
            new Set([...Object.keys(localScores), ...Object.keys(serverScores)]).forEach((k) => {
                merged.invasionLetterScores[k] = Math.max(Number(localScores[k]) || 0, Number(serverScores[k]) || 0);
            });
        }

        // groupsLetterScores — тот же max-по-ключу принцип и по той же
        // причине (не рекорд, просто "не откатываем назад").
        {
            const localScores = (local.groupsLetterScores && typeof local.groupsLetterScores === 'object') ? local.groupsLetterScores : {};
            const serverScores = (server.groupsLetterScores && typeof server.groupsLetterScores === 'object') ? server.groupsLetterScores : {};
            merged.groupsLetterScores = {};
            new Set([...Object.keys(localScores), ...Object.keys(serverScores)]).forEach((k) => {
                merged.groupsLetterScores[k] = Math.max(Number(localScores[k]) || 0, Number(serverScores[k]) || 0);
            });
        }

        // kochLetterScores — тот же max-по-ключу принцип.
        {
            const localScores = (local.kochLetterScores && typeof local.kochLetterScores === 'object') ? local.kochLetterScores : {};
            const serverScores = (server.kochLetterScores && typeof server.kochLetterScores === 'object') ? server.kochLetterScores : {};
            merged.kochLetterScores = {};
            new Set([...Object.keys(localScores), ...Object.keys(serverScores)]).forEach((k) => {
                merged.kochLetterScores[k] = Math.max(Number(localScores[k]) || 0, Number(serverScores[k]) || 0);
            });
        }

        // callsignLetterStats — отдельная статистика букв для "Позывных".
        // merge "только вверх" (max по полям), т.к. это не рекорд, а лишь
        // мягкий ориентир для адаптивного подбора; XP/ачивки не читают поле.
        {
            const localCsStats = (local.callsignLetterStats && typeof local.callsignLetterStats === 'object') ? local.callsignLetterStats : {};
            const serverCsStats = (server.callsignLetterStats && typeof server.callsignLetterStats === 'object') ? server.callsignLetterStats : {};
            merged.callsignLetterStats = {};
            new Set([...Object.keys(localCsStats), ...Object.keys(serverCsStats)]).forEach((k) => {
                const ls = localCsStats[k] || {};
                const ss = serverCsStats[k] || {};
                merged.callsignLetterStats[k] = {
                    n: Math.max(Number(ls.n) || 0, Number(ss.n) || 0),
                    err: Math.max(Number(ls.err) || 0, Number(ss.err) || 0),
                    slow: Math.max(Number(ls.slow) || 0, Number(ss.slow) || 0),
                };
            });
        }

        // callsignConfusion — отдельные confusion-пары "Позывных"
        {
            const localCsConf = (local.callsignConfusion && typeof local.callsignConfusion === 'object') ? local.callsignConfusion : {};
            const serverCsConf = (server.callsignConfusion && typeof server.callsignConfusion === 'object') ? server.callsignConfusion : {};
            merged.callsignConfusion = {};
            new Set([...Object.keys(localCsConf), ...Object.keys(serverCsConf)]).forEach((k) => {
                merged.callsignConfusion[k] = Math.max(Number(localCsConf[k]) || 0, Number(serverCsConf[k]) || 0);
            });
        }

        // callsignResponseTimes — последние времена реакции, объединяем без дублей
        {
            const localTimes = Array.isArray(local.callsignResponseTimes) ? local.callsignResponseTimes : [];
            const serverTimes = Array.isArray(server.callsignResponseTimes) ? server.callsignResponseTimes : [];
            const seen = new Set();
            const combined = [];
            for (const v of [...localTimes, ...serverTimes]) {
                const num = Number(v);
                if (!Number.isFinite(num) || num <= 0) continue;
                const key = Math.round(num);
                if (seen.has(key)) continue;
                seen.add(key);
                combined.push(key);
            }
            merged.callsignResponseTimes = combined.slice(-31);
        }

        // pairConfusion — статистика ошибок на парах (max по каждому ключу)
        {
            const localConfusion = (local.pairConfusion && typeof local.pairConfusion === 'object') ? local.pairConfusion : {};
            const serverConfusion = (server.pairConfusion && typeof server.pairConfusion === 'object') ? server.pairConfusion : {};
            merged.pairConfusion = {};
            new Set([...Object.keys(localConfusion), ...Object.keys(serverConfusion)]).forEach((k) => {
                merged.pairConfusion[k] = Math.max(Number(localConfusion[k]) || 0, Number(serverConfusion[k]) || 0);
            });
        }

        // pairTrainer — прогресс по этапам лечения пар
        {
            const localTrainer = (local.pairTrainer && typeof local.pairTrainer === 'object') ? local.pairTrainer : {};
            const serverTrainer = (server.pairTrainer && typeof server.pairTrainer === 'object') ? server.pairTrainer : {};
            merged.pairTrainer = {};
            new Set([...Object.keys(localTrainer), ...Object.keys(serverTrainer)]).forEach((k) => {
                const lt = localTrainer[k] || {};
                const st = serverTrainer[k] || {};
                const stage = Math.max(Number(lt.stage) || 1, Number(st.stage) || 1);
                const completed = { ...(lt.completed || {}), ...(st.completed || {}) };
                merged.pairTrainer[k] = { stage, completed };
            });
        }

        // dailyTraining — суммарное время тренировок за день
        {
            const lDt = (local.dailyTraining && typeof local.dailyTraining === 'object') ? local.dailyTraining : {};
            const sDt = (server.dailyTraining && typeof server.dailyTraining === 'object') ? server.dailyTraining : {};
            if (sDt.date && lDt.date) {
                if (sDt.date > lDt.date) {
                    merged.dailyTraining = { date: sDt.date, seconds: Number(sDt.seconds) || 0 };
                } else if (sDt.date === lDt.date) {
                    merged.dailyTraining = {
                        date: sDt.date,
                        seconds: Math.max(Number(lDt.seconds) || 0, Number(sDt.seconds) || 0)
                    };
                } else {
                    merged.dailyTraining = { date: lDt.date, seconds: Number(lDt.seconds) || 0 };
                }
            } else {
                merged.dailyTraining = sDt.date ? { date: sDt.date, seconds: Number(sDt.seconds) || 0 } : (lDt.date ? { date: lDt.date, seconds: Number(lDt.seconds) || 0 } : { date: null, seconds: 0 });
            }
        }

        // trainingHistory — история времени тренировок по дням
        {
            merged.trainingHistory = { ...((local.trainingHistory && typeof local.trainingHistory === 'object') ? local.trainingHistory : {}) };
            const sHist = (server.trainingHistory && typeof server.trainingHistory === 'object') ? server.trainingHistory : {};
            for (const [d, sec] of Object.entries(sHist)) {
                merged.trainingHistory[d] = Math.max(Number(merged.trainingHistory[d]) || 0, Number(sec) || 0);
            }
            if (merged.dailyTraining && merged.dailyTraining.date && merged.dailyTraining.seconds) {
                merged.trainingHistory[merged.dailyTraining.date] = Math.max(
                    Number(merged.trainingHistory[merged.dailyTraining.date]) || 0,
                    Number(merged.dailyTraining.seconds) || 0
                );
            }
        }

        // Числовые счётчики stats — max по каждому полю (включая поля,
        // которых нет в defaults — на случай, если одна из сторон новее)
        const localStats = local.stats || {};
        const serverStats = server.stats || {};
        merged.stats = { ...defaults().stats };
        new Set([
            ...Object.keys(merged.stats),
            ...Object.keys(localStats),
            ...Object.keys(serverStats),
        ]).forEach((k) => {
            merged.stats[k] = Math.max(Number(localStats[k]) || 0, Number(serverStats[k]) || 0);
        });

        // Даты — более поздняя
        merged.streak = {
            count: Math.max(local.streak?.count || 0, server.streak?.count || 0),
            lastDate: laterDate(local.streak?.lastDate, server.streak?.lastDate),
        };
        // Более поздняя дата и тут — чтобы бонус задания дня нельзя было
        // получить второй раз, залогинившись с другого устройства.
        merged.dailyChallengeDate = laterDate(local.dailyChallengeDate, server.dailyChallengeDate);
        merged.invasionDailyWinDate = laterDate(local.invasionDailyWinDate, server.invasionDailyWinDate);

        // dosaaf — прогресс ДОСААФ (maxStage, currentStage, listenedLetters, stageWordsDone, examPassed)
        {
            const lD = (local.dosaaf && typeof local.dosaaf === 'object') ? local.dosaaf : defaults().dosaaf;
            const sD = (server.dosaaf && typeof server.dosaaf === 'object') ? server.dosaaf : defaults().dosaaf;

            // Миграция v2 (непрерывная зачётная радиограмма):
            // Если сохранённые данные (локальные или серверные) ещё со старой версии (examVer < 2),
            // сбрасываем открытые ступени до Ступени 1 и очищаем старые пословные зачёты.
            const lVer = Number(lD.examVer) || 0;
            const sVer = Number(sD.examVer) || 0;

            if (lVer < 2 && sVer < 2) {
                lD.maxStage = 1;
                lD.currentStage = 1;
                lD.examPassed = {};
                lD.stageWordsDone = {};
                lD.examVer = 2;

                sD.maxStage = 1;
                sD.currentStage = 1;
                sD.examPassed = {};
                sD.stageWordsDone = {};
                sD.examVer = 2;

                try {
                    localStorage.setItem('morse_dosaaf_max_stage', '1');
                    localStorage.setItem('morse_dosaaf_current_stage', '1');
                    localStorage.removeItem('morse_dosaaf_exam_passed');
                    localStorage.removeItem('morse_dosaaf_stage_words_done');
                } catch (_) {}
            } else if (lVer >= 2 && sVer < 2) {
                sD.maxStage = 1;
                sD.currentStage = 1;
                sD.examPassed = {};
                sD.stageWordsDone = {};
                sD.examVer = 2;
            } else if (sVer >= 2 && lVer < 2) {
                lD.maxStage = 1;
                lD.currentStage = 1;
                lD.examPassed = {};
                lD.stageWordsDone = {};
                lD.examVer = 2;
            }

            let lsMax = 1;
            let lsCurr = 1;
            let lsListened = [];
            let lsWords = {};
            let lsExams = {};
            try {
                lsMax = parseInt(localStorage.getItem('morse_dosaaf_max_stage'), 10) || 1;
                lsCurr = parseInt(localStorage.getItem('morse_dosaaf_current_stage'), 10) || 1;
                const rL = localStorage.getItem('morse_dosaaf_listened_letters');
                if (rL) lsListened = JSON.parse(rL) || [];
                const rW = localStorage.getItem('morse_dosaaf_stage_words_done');
                if (rW) lsWords = JSON.parse(rW) || {};
                const rE = localStorage.getItem('morse_dosaaf_exam_passed');
                if (rE) lsExams = JSON.parse(rE) || {};
            } catch (_) {}

            const mergedMax = Math.max(Number(lD.maxStage) || 1, Number(sD.maxStage) || 1, lsMax);
            const candidateCurr = Math.max(Number(lD.currentStage) || 1, Number(sD.currentStage) || 1, lsCurr);
            const mergedCurr = Math.min(candidateCurr, mergedMax);

            const mergedListened = [...new Set([
                ...(Array.isArray(lD.listenedLetters) ? lD.listenedLetters : []),
                ...(Array.isArray(sD.listenedLetters) ? sD.listenedLetters : []),
                ...(Array.isArray(lsListened) ? lsListened : []),
            ])];

            const wordsDone = {};
            const allWordsStages = new Set([
                ...Object.keys(lD.stageWordsDone || {}),
                ...Object.keys(sD.stageWordsDone || {}),
                ...Object.keys(lsWords || {})
            ]);
            allWordsStages.forEach(st => {
                wordsDone[st] = Math.max(
                    Number(lD.stageWordsDone?.[st]) || 0,
                    Number(sD.stageWordsDone?.[st]) || 0,
                    Number(lsWords[st]) || 0
                );
            });

            const mergedExams = {
                ...(lsExams || {}),
                ...(sD.examPassed || {}),
                ...(lD.examPassed || {}),
            };

            merged.dosaaf = {
                maxStage: mergedMax,
                currentStage: mergedCurr,
                examVer: 2,
                listenedLetters: mergedListened,
                stageWordsDone: wordsDone,
                examPassed: mergedExams,
            };

            // Зеркалируем в legacy localStorage для полной совместимости
            try {
                localStorage.setItem('morse_dosaaf_max_stage', String(mergedMax));
                localStorage.setItem('morse_dosaaf_current_stage', String(mergedCurr));
                localStorage.setItem('morse_dosaaf_listened_letters', JSON.stringify(mergedListened));
                localStorage.setItem('morse_dosaaf_stage_words_done', JSON.stringify(wordsDone));
                localStorage.setItem('morse_dosaaf_exam_passed', JSON.stringify(mergedExams));
            } catch (_) {}
        }

        // dailyDit — «Слово дня» (строго «только вверх»)
        {
            const lDit = (local.dailyDit && typeof local.dailyDit === 'object') ? local.dailyDit : defaults().dailyDit;
            const sDit = (server.dailyDit && typeof server.dailyDit === 'object') ? server.dailyDit : defaults().dailyDit;
            const lHist = (lDit.history && typeof lDit.history === 'object') ? lDit.history : {};
            const sHist = (sDit.history && typeof sDit.history === 'object') ? sDit.history : {};
            const mergedHist = {};
            new Set([...Object.keys(lHist), ...Object.keys(sHist)]).forEach((k) => {
                mergedHist[k] = mergeDailyDitEntries(lHist[k], sHist[k]);
            });
            const lByLang = (lDit.lastXpDateByLang && typeof lDit.lastXpDateByLang === 'object') ? lDit.lastXpDateByLang : {};
            const sByLang = (sDit.lastXpDateByLang && typeof sDit.lastXpDateByLang === 'object') ? sDit.lastXpDateByLang : {};
            merged.dailyDit = {
                lastXpDate: laterDate(lDit.lastXpDate, sDit.lastXpDate),
                lastXpDateByLang: {
                    ru: laterDate(lByLang.ru, sByLang.ru),
                    en: laterDate(lByLang.en, sByLang.en),
                },
                streak: Math.max(Number(lDit.streak) || 0, Number(sDit.streak) || 0),
                lastSolvedDate: laterDate(lDit.lastSolvedDate, sDit.lastSolvedDate),
                history: pruneDailyHistory(mergedHist, 60),
            };
        }

        // dailyPhrase — «Фраза дня» (строго «только вверх»)
        {
            const lPhr = (local.dailyPhrase && typeof local.dailyPhrase === 'object') ? local.dailyPhrase : defaults().dailyPhrase;
            const sPhr = (server.dailyPhrase && typeof server.dailyPhrase === 'object') ? server.dailyPhrase : defaults().dailyPhrase;
            const lHist = (lPhr.history && typeof lPhr.history === 'object') ? lPhr.history : {};
            const sHist = (sPhr.history && typeof sPhr.history === 'object') ? sPhr.history : {};
            const mergedHist = {};
            new Set([...Object.keys(lHist), ...Object.keys(sHist)]).forEach((k) => {
                mergedHist[k] = mergeDailyPhraseEntries(lHist[k], sHist[k]);
            });
            const lByLang = (lPhr.lastXpDateByLang && typeof lPhr.lastXpDateByLang === 'object') ? lPhr.lastXpDateByLang : {};
            const sByLang = (sPhr.lastXpDateByLang && typeof sPhr.lastXpDateByLang === 'object') ? sPhr.lastXpDateByLang : {};
            merged.dailyPhrase = {
                lastXpDate: laterDate(lPhr.lastXpDate, sPhr.lastXpDate),
                lastXpDateByLang: {
                    ru: laterDate(lByLang.ru, sByLang.ru),
                    en: laterDate(lByLang.en, sByLang.en),
                },
                history: pruneDailyHistory(mergedHist, 60),
            };
        }

        // QSO-тренажёр «Эфир» — только «вверх»: журнал объединяем по id
        // записи (без дублей, свежие первыми, не больше 50), отработанные
        // позывные — union ключей, личный рекорд — max.
        {
            const localLog = Array.isArray(local.qsoLog) ? local.qsoLog : [];
            const serverLog = Array.isArray(server.qsoLog) ? server.qsoLog : [];
            const byId = new Map();
            [...localLog, ...serverLog].forEach((entry) => {
                if (!entry || typeof entry !== 'object') return;
                const call = String(entry.call || '').toUpperCase();
                if (!call) return;
                const id = String(entry.id || `${entry.ts || 0}_${call}_${entry.mode || ''}`);
                const prev = byId.get(id);
                if (!prev || (Number(entry.ts) || 0) > (Number(prev.ts) || 0)) {
                    byId.set(id, { ...entry, call, id });
                }
            });
            merged.qsoLog = [...byId.values()]
                .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0))
                .slice(0, 50);

            const localWorked = (local.qsoWorkedCalls && typeof local.qsoWorkedCalls === 'object' && !Array.isArray(local.qsoWorkedCalls))
                ? local.qsoWorkedCalls : {};
            const serverWorked = (server.qsoWorkedCalls && typeof server.qsoWorkedCalls === 'object' && !Array.isArray(server.qsoWorkedCalls))
                ? server.qsoWorkedCalls : {};
            merged.qsoWorkedCalls = {};
            new Set([...Object.keys(localWorked), ...Object.keys(serverWorked)]).forEach((callRaw) => {
                const call = String(callRaw || '').toUpperCase();
                if (!call) return;
                const lw = localWorked[callRaw] || localWorked[call] || {};
                const sw = serverWorked[callRaw] || serverWorked[call] || {};
                const lAt = Number(lw.at) || 0;
                const sAt = Number(sw.at) || 0;
                merged.qsoWorkedCalls[call] = {
                    at: lAt && sAt ? Math.min(lAt, sAt) : (lAt || sAt),
                    name: lw.name || sw.name || '',
                    qth: lw.qth || sw.qth || ''
                };
            });
            // База позывных «Эфира» теперь не ограничена 36 — держим в
            // qsoWorkedCalls не больше 300 последних, чтобы sync-JSON не
            // раздувался (qsoUniqueCalls — отдельный счётчик, он не режется).
            const workedCalls = Object.keys(merged.qsoWorkedCalls);
            if (workedCalls.length > 300) {
                workedCalls.sort((a, b) => (Number(merged.qsoWorkedCalls[a].at) || 0) - (Number(merged.qsoWorkedCalls[b].at) || 0));
                workedCalls.slice(0, workedCalls.length - 300).forEach((c) => delete merged.qsoWorkedCalls[c]);
            }

            const lBest = (local.qsoBest && typeof local.qsoBest === 'object') ? local.qsoBest : {};
            const sBest = (server.qsoBest && typeof server.qsoBest === 'object') ? server.qsoBest : {};
            merged.qsoBest = {
                journalPct: Math.max(Number(lBest.journalPct) || 0, Number(sBest.journalPct) || 0),
                xp: Math.max(Number(lBest.xp) || 0, Number(sBest.xp) || 0)
            };
        }

        return merged;
    }

    /**
     * Полный цикл синхронизации после логина: pull → merge → save →
     * сразу push результата слияния (иначе следующий логин на первом
     * устройстве откатил бы мерж — на сервере остались бы старые данные).
     */
    async function syncWithServer() {
        try {
            // Раньше — отдельный fetch('api/pull_progress.php') с проверкой
            // res.ok/data.ok. Теперь тот же смысл несёт data.loggedIn из
            // batch-эндпоинта (см. fetchDashboard выше): гость выходит здесь
            // же, ничего не мержа и не пуша — как и раньше.
            const data = await fetchDashboard(['progress']);
            if (!data.loggedIn) return null;
            const merged = mergeFromServer(data.progress);
            save(merged);
            window.dispatchEvent(new CustomEvent('progress:updated', { detail: merged }));
            checkAchievements();
            refreshPublishedStats(merged);
            await pushNow();
            return merged;
        } catch {
            return null;
        }
    }

    function addXp(amount) {
        const state = load();
        state.xp = Math.round(state.xp + amount);
        save(state);
        window.dispatchEvent(new CustomEvent('progress:updated', { detail: state }));
        checkAchievements();
        refreshPublishedStats(state);
        pushFullProgress();
        return state;
    }

    /**
     * Явное логирование сессии в БД (XP Analytics).
     * Отвязано от локального начисления (addXp), чтобы не спамить БД
     * при каждой отгаданной группе/букве, а отправлять один лог за сессию.
     */
    function logXp(amount, source, details = null) {
        if (amount <= 0 || !source) return;
        const payload = { amount, source };
        if (details) payload.details = details;
        
        fetch('api/log_xp.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }).catch(() => {});
    }

    function markLetterLearned(ch) {
        const state = load();
        if (!state.learnedLetters.includes(ch)) {
            state.learnedLetters.push(ch);
            save(state);
            pushFullProgress();
        }
        return state;
    }

    /**
     * Отмечает символ как "ритм отточен" в режиме "Ритм ключа" (learn.js) —
     * отдельный список от learnedLetters (та про отправку ключом вообще, эта
     * конкретно про ровность точка/тире/пауза). Вызывается ОДИН раз, когда
     * человек впервые набирает REQUIRED_RHYTHM_STREAK точных повторов подряд
     * — так же, как markLetterLearned() вызывается один раз на 5-й верный
     * повтор в "Отправке", а не на каждую попытку (иначе XP фармился бы
     * бесконечно повторением одного и того же простого символа).
     */
    function markRhythmMastered(ch) {
        const state = load();
        if (!Array.isArray(state.rhythmMasteredLetters)) state.rhythmMasteredLetters = [];
        if (!state.rhythmMasteredLetters.includes(ch)) {
            state.rhythmMasteredLetters.push(ch);
            save(state);
            pushFullProgress();
        }
        return state;
    }

    /**
     * Обновляет личный рекорд точности ритма ДЛЯ КОНКРЕТНОЙ буквы (см.
     * комментарий у rhythmBestByLetter в defaults() — почему не один общий
     * счётчик на все буквы). Возвращает актуальный рекорд (новый, если он
     * обновился, иначе прежний) — удобно сразу присвоить в переменную UI.
     */
    function updateRhythmBest(ch, pct) {
        const state = load();
        if (!state.rhythmBestByLetter || typeof state.rhythmBestByLetter !== 'object') {
            state.rhythmBestByLetter = {};
        }
        const prev = state.rhythmBestByLetter[ch] || 0;
        if (pct > prev) {
            state.rhythmBestByLetter[ch] = pct;
            save(state);
            pushFullProgress();
            return pct;
        }
        return prev;
    }

    // Нейтральная стартовая "успеваемость" для буквы, которую ещё ни разу
    // не видели во "Вторжении" — не 1 (иначе новая буква спавнилась бы реже
    // всех, хотя её ещё не тренировали ни разу) и не 0 (иначе спавнилась бы
    // подозрительно часто с первой волны). 0.7 — то же самое число, что уже
    // используется как "хороший, но не идеальный" ориентир в других местах
    // прогресса.
    const INVASION_NEUTRAL_SCORE = 0.7;

    /**
     * Читает текущую "успеваемость" по букве во "Вторжении" — 0..1, выше =
     * увереннее опознаёшь. Только чтение, ничего не пишет и не пушит на
     * сервер (см. invasionSpawnWeight в learn.js, который вызывает это на
     * каждый спавн пришельца).
     */
    function invasionLetterScore(ch) {
        const state = load();
        const scores = state.invasionLetterScores;
        return (scores && typeof scores[ch] === 'number') ? scores[ch] : INVASION_NEUTRAL_SCORE;
    }

    /**
     * Обновляет "успеваемость" по букве во "Вторжении" после каждого исхода
     * (убил вовремя = correct true, пришелец прорвался = correct false) —
     * экспоненциальное скользящее среднее (вес 0.2 у нового исхода), а не
     * простое отношение побед/поражений, чтобы недавняя игра значила больше
     * старой (человек мог за неделю подтянуть букву, которую путал раньше).
     * Питает адаптивный спавн (см. invasionSpawnWeight в learn.js): буквы с
     * низким счётом появляются в волне чаще. НЕ участвует в XP/ачивках —
     * зовётся на КАЖДОЕ попадание/промах, не разово, поэтому фармить тут
     * нечего.
     */
    function recordInvasionAttempt(ch, correct) {
        const state = load();
        if (!state.invasionLetterScores || typeof state.invasionLetterScores !== 'object') {
            state.invasionLetterScores = {};
        }
        const prev = (typeof state.invasionLetterScores[ch] === 'number') ? state.invasionLetterScores[ch] : INVASION_NEUTRAL_SCORE;
        const target = correct ? 1 : 0;
        state.invasionLetterScores[ch] = prev * 0.8 + target * 0.2;
        save(state);
        pushFullProgress();
        return state;
    }

    // Тот же нейтральный старт 0.7, что и у "Вторжения" (см. комментарий у
    // INVASION_NEUTRAL_SCORE) — не 1 (иначе непройденная буква никогда не
    // получила бы небольшой прибавки в шансе выпасть) и не 0 (иначе новые
    // буквы сразу доминировали бы в группах).
    const GROUPS_NEUTRAL_SCORE = 0.7;

    /**
     * Читает "успеваемость" по букве/цифре в НЕ-экзаменационных "Группах" —
     * см. комментарий у groupsLetterScores в defaults(). Только чтение.
     */
    function groupsLetterScore(ch) {
        const state = load();
        const scores = state.groupsLetterScores;
        return (scores && typeof scores[ch] === 'number') ? scores[ch] : GROUPS_NEUTRAL_SCORE;
    }

    /**
     * Обновляет "успеваемость" по букве/цифре после каждой отвеченной группы
     * в "Группах" (не в экзамене — вызывающий код обязан не звать это на
     * isExam-сессиях). Та же EMA-схема (вес 0.2), что и у
     * recordInvasionAttempt — недавние ответы значат больше старых.
     */
    function recordGroupsAttempt(ch, correct) {
        const state = load();
        if (!state.groupsLetterScores || typeof state.groupsLetterScores !== 'object') {
            state.groupsLetterScores = {};
        }
        const prev = (typeof state.groupsLetterScores[ch] === 'number') ? state.groupsLetterScores[ch] : GROUPS_NEUTRAL_SCORE;
        const target = correct ? 1 : 0;
        state.groupsLetterScores[ch] = prev * 0.8 + target * 0.2;
        save(state);
        pushFullProgress();
        return state;
    }

    /** То же самое, но для "Метода Коха" — см. kochLetterScores в defaults(). */
    function kochLetterScore(ch) {
        const state = load();
        const scores = state.kochLetterScores;
        return (scores && typeof scores[ch] === 'number') ? scores[ch] : GROUPS_NEUTRAL_SCORE;
    }

    function recordKochAttempt(ch, correct) {
        const state = load();
        if (!state.kochLetterScores || typeof state.kochLetterScores !== 'object') {
            state.kochLetterScores = {};
        }
        const prev = (typeof state.kochLetterScores[ch] === 'number') ? state.kochLetterScores[ch] : GROUPS_NEUTRAL_SCORE;
        const target = correct ? 1 : 0;
        state.kochLetterScores[ch] = prev * 0.8 + target * 0.2;
        save(state);
        pushFullProgress();
        return state;
    }

    // --- Статистика режима "Позывные" (отдельный скоуп) ---
    // Буква не считается "слабой", пока не накоплено достаточно наблюдений:
    // иначе одна случайная ошибка на новой букве сразу перекашивала бы пул.
    const CALLSIGN_MIN_OBS = 3;
    const CALLSIGN_ERR_ALPHA = 0.2;
    const CALLSIGN_SLOW_ALPHA = 0.15;
    const CALLSIGN_WEAK_DISPLAY_MIN = 0.08;

    function normalizeCallsignLetterStat(raw) {
        return {
            n: Math.max(0, Math.floor(Number(raw && raw.n) || 0)),
            err: Math.max(0, Math.min(1, Number(raw && raw.err) || 0)),
            slow: Math.max(0, Math.min(1, Number(raw && raw.slow) || 0)),
        };
    }

    function callsignWeaknessFromStat(stat) {
        if (!stat || stat.n < CALLSIGN_MIN_OBS) return 0;
        return Math.max(0, Math.min(1, stat.err * 0.8 + stat.slow * 0.45));
    }

    /** Только чтение: статистика конкретной буквы в "Позывных". */
    function callsignLetterStat(ch) {
        const key = String(ch || '').toUpperCase();
        const state = load();
        const raw = (state.callsignLetterStats && typeof state.callsignLetterStats === 'object')
            ? state.callsignLetterStats[key]
            : null;
        return normalizeCallsignLetterStat(raw);
    }

    /**
     * "Слабость" буквы 0..1 для адаптивного подбора позывных.
     * До CALLSIGN_MIN_OBS попыток — строго 0 (нейтральный вес).
     */
    function callsignLetterWeakness(ch) {
        return callsignWeaknessFromStat(callsignLetterStat(ch));
    }

    /** Вес буквы для взвешенного выбора позывного: 1.0 (норма) .. 2.5 (слабая). */
    function callsignLetterWeight(ch) {
        return 1 + callsignLetterWeakness(ch) * 1.5;
    }

    /**
     * Детальная статистика слабых букв (A-Z): количество наблюдений,
     * EMA ошибок/медленных ответов и итоговая слабость.
     * minObs по умолчанию 1 — для показа в результате сессии; для подбора
     * пула адаптивный код передаёт CALLSIGN_MIN_OBS (3).
     */
    function getCallsignWeakLetterDetails(limit = 5, minObs = 1, minWeakness = CALLSIGN_WEAK_DISPLAY_MIN) {
        const state = load();
        const rawStats = (state.callsignLetterStats && typeof state.callsignLetterStats === 'object') ? state.callsignLetterStats : {};
        const list = [];
        for (const key of Object.keys(rawStats)) {
            if (!/^[A-Z]$/.test(key)) continue;
            const stat = normalizeCallsignLetterStat(rawStats[key]);
            if (stat.n < Math.max(1, Number(minObs) || 1)) continue;
            const weakness = callsignWeaknessFromStat(stat);
            if (weakness >= minWeakness) list.push({ ch: key, n: stat.n, err: stat.err, slow: stat.slow, weakness });
        }
        list.sort((a, b) => (b.weakness - a.weakness) || a.ch.localeCompare(b.ch));
        return list.slice(0, Math.max(1, Number(limit) || 5));
    }

    /** Список самых слабых букв (A-Z) для передачи в API и показа в результате. */
    function getCallsignWeakLetters(limit = 6, minWeakness = CALLSIGN_WEAK_DISPLAY_MIN, minObs = CALLSIGN_MIN_OBS) {
        return getCallsignWeakLetterDetails(limit, minObs, minWeakness).map(x => x.ch);
    }

    function getCallsignResponseTimes(limit = 31) {
        const state = load();
        const arr = Array.isArray(state.callsignResponseTimes) ? state.callsignResponseTimes : [];
        return arr
            .map(Number)
            .filter(v => Number.isFinite(v) && v > 0)
            .slice(-Math.max(1, limit));
    }

    /**
     * Записывает результат одного позывного в отдельную статистику "Позывных".
     * Сравнивает expected/typed по позициям с учётом разной длины:
     * каждая неверная буква expected повышает EMA ошибок (недавние ошибки
     * важнее старых, правильные ответы мягко снижают вес). Медленный ответ
     * (isSlow) мягко повышает slow-EMA всех букв позывного — позывной вводится
     * целиком, поэтому время не привязывается жёстко к одной букве.
     * Confusion-пары пишутся в отдельный callsignConfusion.
     */
    function recordCallsignResult(expected, typed, opts = {}) {
        const exp = String(expected || '').toUpperCase();
        const typ = String(typed || '').toUpperCase();
        const isSlow = !!opts.isSlow;
        const responseMs = Number(opts.responseMs);
        const state = load();
        if (!state.callsignLetterStats || typeof state.callsignLetterStats !== 'object') {
            state.callsignLetterStats = {};
        }
        if (!state.callsignConfusion || typeof state.callsignConfusion !== 'object') {
            state.callsignConfusion = {};
        }
        if (!Array.isArray(state.callsignResponseTimes)) {
            state.callsignResponseTimes = [];
        }
        const stats = state.callsignLetterStats;
        const confusion = state.callsignConfusion;

        for (let i = 0; i < exp.length; i++) {
            const e = exp[i];
            if (!/^[A-Z0-9]$/.test(e)) continue;
            const t = typ[i] || '';
            const isCorrect = (e === t);
            const prev = normalizeCallsignLetterStat(stats[e]);
            prev.n = Math.min(9999, prev.n + 1);
            prev.err = Math.max(0, Math.min(1,
                prev.err * (1 - CALLSIGN_ERR_ALPHA) + (isCorrect ? 0 : 1) * CALLSIGN_ERR_ALPHA
            ));
            prev.slow = Math.max(0, Math.min(1,
                prev.slow * (1 - CALLSIGN_SLOW_ALPHA) + (isSlow ? 1 : 0) * CALLSIGN_SLOW_ALPHA
            ));
            stats[e] = prev;

            if (!isCorrect && t && /^[A-Z0-9]$/.test(t)) {
                const key = [e, t].sort().join('-');
                confusion[key] = (Number(confusion[key]) || 0) + 1;
            }
        }

        const overallCorrect = (exp === typ);
        if (overallCorrect && Number.isFinite(responseMs) && responseMs >= 250 && responseMs <= 30000) {
            state.callsignResponseTimes.push(Math.round(responseMs));
            if (state.callsignResponseTimes.length > 31) {
                state.callsignResponseTimes = state.callsignResponseTimes.slice(-31);
            }
        }

        save(state);
        pushFullProgress();
        return state;
    }

    const CLASSIC_PAIRS = [
        { a: 'S', b: 'H', key: 'SH' },
        { a: 'B', b: 'D', key: 'BD' },
        { a: 'U', b: 'V', key: 'UV' },
        { a: 'H', b: '5', key: 'H5' },
        { a: '7', b: '8', key: '78' },
        { a: 'B', b: '6', key: 'B6' },
        { a: 'F', b: 'L', key: 'FL' },
        { a: 'P', b: 'J', key: 'PJ' },
        { a: 'Ш', b: 'Щ', key: 'ШЩ' },
        { a: 'Ч', b: 'Ц', key: 'ЧЦ' },
        { a: 'Д', b: 'Б', key: 'ДБ' },
        { a: 'У', b: 'Ж', key: 'УЖ' },
        { a: 'Г', b: 'З', key: 'ГЗ' },
        { a: 'П', b: 'Л', key: 'ПЛ' },
    ];

    /**
     * Запоминает пару символов, на которой оператор ошибся (например, ожидался 'H', введен 'S').
     */
    function recordPairConfusion(ch1, ch2) {
        if (!ch1 || !ch2 || ch1 === ch2) return;
        const a = String(ch1).toUpperCase();
        const b = String(ch2).toUpperCase();
        if (!/^[A-Z0-9А-ЯЁ]$/.test(a) || !/^[A-Z0-9А-ЯЁ]$/.test(b)) return;
        const key = [a, b].sort().join('-');
        const state = load();
        if (!state.pairConfusion || typeof state.pairConfusion !== 'object') {
            state.pairConfusion = {};
        }
        state.pairConfusion[key] = (state.pairConfusion[key] || 0) + 1;
        save(state);
        pushFullProgress();
    }

    /**
     * Сбрасывает счетчик ошибок на паре при её успешном лечении (дуэль 3 этапа ≥ 90%).
     */
    function clearPairConfusion(ch1, ch2) {
        if (!ch1 || !ch2) return;
        const a = String(ch1).toUpperCase();
        const b = String(ch2).toUpperCase();
        const key = [a, b].sort().join('-');
        const state = load();
        if (state.pairConfusion && typeof state.pairConfusion === 'object' && state.pairConfusion[key] !== undefined) {
            delete state.pairConfusion[key];
            save(state);
            pushFullProgress();
        }
    }

    function getDailyGoalMinutes() {
        const saved = parseInt(localStorage.getItem('morsewave_daily_goal_mins'), 10);
        return (!isNaN(saved) && saved >= 1 && saved <= 720) ? saved : 30;
    }

    function setDailyGoalMinutes(mins) {
        const val = parseInt(mins, 10);
        if (!isNaN(val) && val >= 1 && val <= 720) {
            localStorage.setItem('morsewave_daily_goal_mins', val);
        }
    }

    function addTrainingTime(seconds) {
        if (!seconds || seconds <= 0) return getTodayTrainingSeconds();
        const capped = Math.min(seconds, 1800);
        const state = load();
        const todayStr = today();
        if (!state.dailyTraining || typeof state.dailyTraining !== 'object' || state.dailyTraining.date !== todayStr) {
            state.dailyTraining = { date: todayStr, seconds: 0 };
        }
        state.dailyTraining.seconds = (state.dailyTraining.seconds || 0) + capped;

        if (!state.trainingHistory || typeof state.trainingHistory !== 'object') {
            state.trainingHistory = {};
        }
        state.trainingHistory[todayStr] = Math.max(
            (Number(state.trainingHistory[todayStr]) || 0) + capped,
            state.dailyTraining.seconds
        );

        // Ограничиваем историю последними 30 днями
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - 30);
        const cutoffStr = cutoff.toISOString().slice(0, 10);
        for (const k of Object.keys(state.trainingHistory)) {
            if (k < cutoffStr) delete state.trainingHistory[k];
        }

        save(state);
        pushFullProgress();
        return state.dailyTraining.seconds;
    }

    function getTodayTrainingSeconds() {
        const state = load();
        const todayStr = today();
        if (state.dailyTraining && state.dailyTraining.date === todayStr) {
            return Number(state.dailyTraining.seconds) || 0;
        }
        return 0;
    }

    function getWeekTrainingSeconds() {
        const state = load();
        const hist = (state.trainingHistory && typeof state.trainingHistory === 'object') ? state.trainingHistory : {};
        const todayStr = today();
        const todaySecs = getTodayTrainingSeconds();

        // Понедельник текущей недели (в UTC, синхронно с today())
        const now = new Date();
        const utcDay = (now.getUTCDay() + 6) % 7; // 0 = Пн, ..., 6 = Вс
        const mondayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - utcDay));
        const mondayStr = mondayUtc.toISOString().slice(0, 10);

        let total = 0;
        let todayFound = false;
        for (const [dStr, sec] of Object.entries(hist)) {
            if (dStr >= mondayStr && dStr <= todayStr) {
                if (dStr === todayStr) {
                    total += Math.max(Number(sec) || 0, todaySecs);
                    todayFound = true;
                } else {
                    total += Number(sec) || 0;
                }
            }
        }
        if (!todayFound && todaySecs > 0) {
            total += todaySecs;
        }
        return Math.max(total, todaySecs);
    }

    function formatDuration(seconds) {
        const sec = Math.max(0, Math.round(Number(seconds) || 0));
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        const isEn = (typeof currentLang === 'function' && currentLang() === 'en') || (document.documentElement.lang === 'en');
        if (m === 0) {
            return isEn ? `${s} sec` : `${s} сек`;
        }
        if (s === 0) {
            return isEn ? `${m} min` : `${m} мин`;
        }
        return isEn ? `${m} min ${s} sec` : `${m} мин ${s} сек`;
    }

    function renderTrainingSummary(containerOrId, sessionSeconds = 0) {
        const container = (typeof containerOrId === 'string') ? document.getElementById(containerOrId) : containerOrId;
        if (!container) return;

        const todaySecs = getTodayTrainingSeconds();
        const todayMins = Math.floor(todaySecs / 60);
        const goalMins = getDailyGoalMinutes();
        const weekSecs = getWeekTrainingSeconds();
        const weekMins = Math.floor(weekSecs / 60);
        const weeklyGoalMins = 135; // Норматив ДОСААФ / радиоспорта: 3 x 45 мин = 135 мин

        let sessionHtml = '';
        if (sessionSeconds && sessionSeconds >= 3) {
            const timeStr = formatDuration(sessionSeconds);
            const sessionLabel = (typeof t === 'function' && t('groups.session_duration'))
                ? t('groups.session_duration', { '{time}': `<b>${timeStr}</b>` })
                : `Время тренировки: <b>${timeStr}</b>`;
            sessionHtml = `<div style="font-weight:700; color:var(--text); font-size:14px; margin-bottom:4px;">⏱ ${sessionLabel}</div>`;
        }

        let dailyHtml = '';
        if (todayMins >= goalMins) {
            dailyHtml = (typeof t === 'function' && t('groups.daily_time_done'))
                ? t('groups.daily_time_done', { '{done}': todayMins, '{goal}': goalMins })
                : `🎉 Отличная работа! Сегодня вы тренировались ${todayMins} мин — норма дня (${goalMins} мин) выполнена!`;
        } else {
            const leftMins = Math.max(1, goalMins - todayMins);
            dailyHtml = (typeof t === 'function' && t('groups.daily_time_progress'))
                ? t('groups.daily_time_progress', { '{done}': todayMins, '{goal}': goalMins, '{left}': leftMins })
                : `⏱ Сегодня вы тренировались ${todayMins} мин. До нормы дня (${goalMins} мин) — ещё ${leftMins} мин.`;
        }

        let weeklyHtml = '';
        if (weekMins >= weeklyGoalMins) {
            weeklyHtml = (typeof t === 'function' && t('groups.weekly_time_done'))
                ? t('groups.weekly_time_done', { '{done}': weekMins, '{goal}': weeklyGoalMins })
                : `🎉 Недельная норма 3 по 45 мин (${weeklyGoalMins} мин) выполнена: ${weekMins} мин!`;
        } else {
            weeklyHtml = (typeof t === 'function' && t('groups.weekly_time_progress'))
                ? t('groups.weekly_time_progress', { '{done}': weekMins, '{goal}': weeklyGoalMins })
                : `📅 Недельная цель: 3 по 45 мин (на этой неделе ${weekMins} из ${weeklyGoalMins} мин)`;
        }

        const weeklyRec = (typeof t === 'function' && t('groups.weekly_time_rec'))
            ? t('groups.weekly_time_rec')
            : 'Рекомендуемый ритм: 3 тренировки по 45 мин (или 15–20 мин ежедневно)';

        const changeHint = (typeof t === 'function' && t('groups.daily_time_change_hint'))
            ? t('groups.daily_time_change_hint')
            : '(изменить норму можно в <a href="account.php?tab=display" class="link">профиле</a>)';

        container.innerHTML = `
            ${sessionHtml}
            <div style="font-size:13px; color:var(--text); line-height:1.45;">${dailyHtml}</div>
            <div class="muted mt-1" style="font-size:11px; line-height:1.4; opacity:0.88;">
                ${weeklyHtml} · <span>${weeklyRec}</span>
            </div>
            <div class="muted mt-1" style="font-size:11px;">
                ${changeHint}
            </div>
        `;
        container.style.display = 'block';
    }

    function getPairTrainer() {
        const state = load();
        return (state.pairTrainer && typeof state.pairTrainer === 'object') ? state.pairTrainer : {};
    }

    function savePairStage(pairKey, stage, accuracy) {
        const state = load();
        if (!state.pairTrainer || typeof state.pairTrainer !== 'object') {
            state.pairTrainer = {};
        }
        if (!state.pairTrainer[pairKey]) {
            state.pairTrainer[pairKey] = { stage: 1, completed: {} };
        }
        state.pairTrainer[pairKey].completed = state.pairTrainer[pairKey].completed || {};
        state.pairTrainer[pairKey].completed[stage] = { accuracy: Math.round(accuracy), at: Date.now() };
        if (stage < 3) {
            state.pairTrainer[pairKey].stage = Math.max(state.pairTrainer[pairKey].stage || 1, stage + 1);
        }
        save(state);
        pushFullProgress();
    }

    function getRecommendedPair() {
        const state = load();
        const conf = state.pairConfusion || {};
        const scores = state.groupsLetterScores || {};
        let best = null;
        let highestConfusion = 0;

        // 1. Поиск пары с наибольшим числом реальных ошибок (и среди классических, и среди кастомных)
        for (const [key, count] of Object.entries(conf)) {
            const numCount = Number(count) || 0;
            if (numCount > highestConfusion && numCount >= 2) {
                const parts = key.split('-');
                if (parts.length === 2 && parts[0] && parts[1]) {
                    const classic = CLASSIC_PAIRS.find(cp =>
                        (cp.a === parts[0] && cp.b === parts[1]) ||
                        (cp.a === parts[1] && cp.b === parts[0])
                    );
                    highestConfusion = numCount;
                    best = {
                        pair: classic ? classic.key : 'custom',
                        a: classic ? classic.a : parts[0],
                        b: classic ? classic.b : parts[1],
                        count: numCount,
                        reason: 'confusion'
                    };
                }
            }
        }

        // 2. Если явных частых путаниц в истории нет, рекомендуем классическую пару с наименьшим скором букв
        if (!best) {
            let lowestScore = 0.65;
            for (const p of CLASSIC_PAIRS) {
                const scoreA = (typeof scores[p.a] === 'number') ? scores[p.a] : 0.7;
                const scoreB = (typeof scores[p.b] === 'number') ? scores[p.b] : 0.7;
                const minScore = Math.min(scoreA, scoreB);
                if (minScore < lowestScore) {
                    lowestScore = minScore;
                    best = { pair: p.key, a: p.a, b: p.b, score: minScore, reason: 'score' };
                }
            }
        }

        return best;
    }

    function getMostConfusedPair(minMistakes = 10) {
        const rec = getRecommendedPair();
        if (rec && rec.reason === 'confusion' && rec.count >= minMistakes) {
            return rec;
        }
        return null;
    }

    function formatMistakes(n) {
        const count = Math.round(Number(n) || 0);
        const abs = Math.abs(count);
        const mod10 = abs % 10;
        const mod100 = abs % 100;
        const lang = (window.currentLang || document.documentElement.lang || 'ru');
        if (lang === 'en') {
            return `${count} ${count === 1 ? 'mistake' : 'mistakes'}`;
        }
        let word = 'ошибок';
        if (mod100 < 11 || mod100 > 19) {
            if (mod10 === 1) word = 'ошибка';
            else if (mod10 >= 2 && mod10 <= 4) word = 'ошибки';
        }
        return `${count} ${word}`;
    }

    /**
     * Отмечает символ как хоть раз правильно опознанный на слух — отдельный
     * счётчик от markLetterLearned() (тот про отправку ключом). Нужен для
     * ачивок вида "опознайте на слух каждую букву набора хотя бы раз"
     * (например, кириллический алфавит целиком).
     */
    function markRecognizedUnique(ch) {
        const state = load();
        if (!Array.isArray(state.recognizedUniqueLetters)) state.recognizedUniqueLetters = [];
        if (!state.recognizedUniqueLetters.includes(ch)) {
            state.recognizedUniqueLetters.push(ch);
            save(state);
            checkAchievements();
            pushFullProgress();
        }
        return state;
    }

    function setKochLevel(level) {
        const state = load();
        state.kochLevel = level;
        save(state);
        checkAchievements();
        pushFullProgress();
        return state;
    }

    /**
     * Зафиксировать честно заработанный уровень Коха. Вызывается ТОЛЬКО из
     * пройденной сессии (точность ≥ порога) с размером набора, который
     * человек реально принял на слух. Двигаем «водяной знак» вверх и
     * проверяем ачивки. Бегунок «Перейти к уровню» сюда не ходит — поэтому
     * протащить бегунок до конца и получить ачивку больше нельзя.
     */
    function markKochLevelEarned(level) {
        const state = load();
        const base = state.kochLevelEarned || state.kochLevel || 2;
        const v = Math.max(base, level || 0);
        if (v !== state.kochLevelEarned) {
            state.kochLevelEarned = v;
            save(state);
            pushFullProgress();
        }
        checkAchievements();
        return state;
    }

    /**
     * Атомарно засчитать бонус задания дня: +50 XP и пометка сегодняшней
     * даты в одном load→save. Раньше это делалось «руками» в groups.js через
     * Progress.addXp(50) + Progress.save(старый_state) — и второй save,
     * загруженный ДО addXp, откатывал те самые +50 (баг: показывало 74,
     * начисляло 24). Возвращает true, если бонус реально начислен сейчас.
     */
    function completeDailyChallenge() {
        const state = load();
        if (state.dailyChallengeDate === today()) return false; // уже сегодня
        state.xp = Math.round(state.xp + 50);
        state.dailyChallengeDate = today();
        save(state);
        window.dispatchEvent(new CustomEvent('progress:updated', { detail: state }));
        checkAchievements();
        refreshPublishedStats(state);
        pushFullProgress();

        fetch('api/log_xp.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount: 50, source: 'daily_bonus' })
        }).catch(() => {});

        return true;
    }

    /**
     * Атомарно засчитать ежедневный бонус за первую победу во Вторжении: +50 XP
     * и отметка сегодняшней даты invasionDailyWinDate в одном load→save.
     * Возвращает true, если бонус реально начислен сейчас.
     */
    function completeInvasionDailyWin() {
        const state = load();
        if (state.invasionDailyWinDate === today()) return false;
        state.xp = Math.round(state.xp + 50);
        state.invasionDailyWinDate = today();
        save(state);
        window.dispatchEvent(new CustomEvent('progress:updated', { detail: state }));
        checkAchievements();
        refreshPublishedStats(state);
        pushFullProgress();

        fetch('api/log_xp.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount: 50, source: 'invasion_first_win' })
        }).catch(() => {});

        return true;
    }

    function isInvasionDailyWinDone() {
        const state = load();
        return state.invasionDailyWinDate === today();
    }

    /**
     * Обрезает словарь истории «Слова дня» / «Фразы дня» до последних maxEntries записей
     * по числовому номеру пазла (формат ключа: "en_42" / "ru_42").
     */
    function pruneDailyHistory(history, maxEntries = 60) {
        if (!history || typeof history !== 'object') return {};
        const keys = Object.keys(history);
        if (keys.length <= maxEntries) return history;
        const parseNum = (k) => {
            const parts = String(k).split('_');
            const n = parseInt(parts[parts.length - 1], 10);
            return Number.isFinite(n) ? n : 0;
        };
        keys.sort((a, b) => parseNum(b) - parseNum(a));
        const pruned = {};
        for (let i = 0; i < maxEntries; i++) {
            pruned[keys[i]] = history[keys[i]];
        }
        return pruned;
    }

    function normalizeDailyDitEntry(entry) {
        if (!entry || typeof entry !== 'object') return null;
        return {
            wpm: Number(entry.wpm) || 0,
            tries: Number(entry.tries) || 0,
            listens: Number(entry.listens) || 0,
            solved: Boolean(entry.solved),
            usedVisual: Boolean(entry.usedVisual),
        };
    }

    function mergeDailyDitEntries(aRaw, bRaw) {
        const a = normalizeDailyDitEntry(aRaw);
        const b = normalizeDailyDitEntry(bRaw);
        if (!a) return b;
        if (!b) return a;

        if (a.solved && !b.solved) {
            return { ...a, usedVisual: a.usedVisual && b.usedVisual };
        }
        if (!a.solved && b.solved) {
            return { ...b, usedVisual: a.usedVisual && b.usedVisual };
        }
        if (a.solved && b.solved) {
            let winner = a;
            if (b.wpm > a.wpm) {
                winner = b;
            } else if (b.wpm === a.wpm) {
                const triesA = a.tries > 0 ? a.tries : Infinity;
                const triesB = b.tries > 0 ? b.tries : Infinity;
                if (triesB < triesA) winner = b;
            }
            return {
                wpm: winner.wpm,
                tries: winner.tries,
                listens: winner.listens,
                solved: true,
                usedVisual: a.usedVisual && b.usedVisual,
            };
        }
        // Обе стороны ещё не решены — оставляем более продвинутый прогресс
        const pick = (b.tries > a.tries || (b.tries === a.tries && b.listens > a.listens)) ? b : a;
        return {
            wpm: Math.max(a.wpm, b.wpm),
            tries: pick.tries,
            listens: Math.max(a.listens, b.listens),
            solved: false,
            usedVisual: a.usedVisual && b.usedVisual,
        };
    }

    function normalizeDailyPhraseEntry(entry) {
        if (!entry || typeof entry !== 'object') return null;
        return {
            answered: Boolean(entry.answered),
            correct: Boolean(entry.correct),
            choice: entry.choice !== undefined ? entry.choice : null,
        };
    }

    function mergeDailyPhraseEntries(aRaw, bRaw) {
        const a = normalizeDailyPhraseEntry(aRaw);
        const b = normalizeDailyPhraseEntry(bRaw);
        if (!a) return b;
        if (!b) return a;

        if (a.answered && !b.answered) return a;
        if (!a.answered && b.answered) return b;
        if (a.answered && b.answered) {
            const correct = a.correct || b.correct;
            const choice = a.correct ? a.choice : (b.correct ? b.choice : (a.choice !== null ? a.choice : b.choice));
            return { answered: true, correct, choice };
        }
        return { answered: false, correct: false, choice: a.choice !== null ? a.choice : b.choice };
    }

    function laterDate(a, b) {
        if (!a) return b || null;
        if (!b) return a;
        return a > b ? a : b; // строки YYYY-MM-DD сравниваются лексикографически
    }

    function prevDateStr(dateStr) {
        const dt = new Date(String(dateStr) + 'T00:00:00Z');
        if (isNaN(dt.getTime())) return null;
        dt.setUTCDate(dt.getUTCDate() - 1);
        return dt.toISOString().slice(0, 10);
    }

    function getDailyDitEntry(key) {
        if (!key) return null;
        const state = load();
        return (state.dailyDit && state.dailyDit.history && state.dailyDit.history[key]) || null;
    }

    function saveDailyDitProgress(key, entry) {
        if (!key || !entry || typeof entry !== 'object') return null;
        const state = load();
        const existing = state.dailyDit.history[key];
        const next = normalizeDailyDitEntry(entry);
        // Не откатываем уже решённое слово в нерешённое
        state.dailyDit.history[key] = existing ? mergeDailyDitEntries(existing, next) : next;
        state.dailyDit.history = pruneDailyHistory(state.dailyDit.history, 60);
        save(state);
        window.dispatchEvent(new CustomEvent('progress:updated', { detail: state }));
        pushFullProgress();
        return state.dailyDit.history[key];
    }

    /**
     * Завершение «Слова дня» (Daily Dit).
     * Анти-фарм: XP начисляется не более 1 раза в сутки на каждый язык (RU и EN раздельно
     * по dailyDit.lastXpDateByLang[lang] !== date и если ключ ещё не был решён ранее).
     * Архивные дни (isArchive: true) дают 0 XP и не двигают streak.
     */
    function completeDailyDit({ key, date, finalWpm = 0, tries = 1, listens = 1, usedVisual = false, isArchive = false } = {}) {
        if (!key) return { xpAwarded: 0, streak: 0, entry: null, alreadyAwardedToday: false };
        const state = load();
        const targetDate = date || today();
        const lang = String(key).startsWith('en_') ? 'en' : 'ru';
        const existing = state.dailyDit.history[key];
        const alreadySolvedKey = Boolean(existing && existing.solved);
        const alreadyAwardedToday = state.dailyDit.lastXpDateByLang[lang] === targetDate || alreadySolvedKey;

        const solvedEntry = {
            wpm: Number(finalWpm) || 0,
            tries: Math.max(1, Number(tries) || 1),
            listens: Math.max(1, Number(listens) || 1),
            solved: true,
            usedVisual: Boolean(usedVisual),
        };
        state.dailyDit.history[key] = existing ? mergeDailyDitEntries(existing, solvedEntry) : solvedEntry;
        state.dailyDit.history = pruneDailyHistory(state.dailyDit.history, 60);

        let xpAwarded = 0;
        if (!isArchive) {
            // Обновляем серию «Слова дня» не более 1 раза в сутки
            if (state.dailyDit.lastSolvedDate !== targetDate) {
                const yesterday = prevDateStr(targetDate);
                if (state.dailyDit.lastSolvedDate && state.dailyDit.lastSolvedDate === yesterday) {
                    state.dailyDit.streak = (Number(state.dailyDit.streak) || 0) + 1;
                } else {
                    state.dailyDit.streak = 1;
                }
                state.dailyDit.lastSolvedDate = targetDate;
            }

            if (!alreadyAwardedToday) {
                if (usedVisual) {
                    xpAwarded = 15;
                } else {
                    const speedBonus = typeof speedXpFactor === 'function'
                        ? speedXpFactor(finalWpm)
                        : Math.min(1.6, Math.max(1.0, 1 + ((Number(finalWpm) || 12) - 12) * 0.04));
                    xpAwarded = Math.min(40, Math.round(20 * speedBonus));
                }
                xpAwarded = Math.round(xpAwarded);
                state.dailyDit.lastXpDateByLang[lang] = targetDate;
                state.dailyDit.lastXpDate = laterDate(state.dailyDit.lastXpDate, targetDate);
            }
        }

        const currentStreak = state.dailyDit.streak;
        const savedEntry = state.dailyDit.history[key];
        save(state);

        if (xpAwarded > 0) {
            addXp(xpAwarded);
            logXp(xpAwarded, 'daily_dit', { key, wpm: solvedEntry.wpm, tries: solvedEntry.tries, usedVisual: solvedEntry.usedVisual });
        }
        if (!isArchive) {
            markDailyActivity();
        } else {
            window.dispatchEvent(new CustomEvent('progress:updated', { detail: state }));
            checkAchievements();
            pushFullProgress();
        }

        return {
            xpAwarded,
            streak: currentStreak,
            entry: savedEntry,
            alreadyAwardedToday,
        };
    }

    function getDailyPhraseEntry(key) {
        if (!key) return null;
        const state = load();
        return (state.dailyPhrase && state.dailyPhrase.history && state.dailyPhrase.history[key]) || null;
    }

    /**
     * Завершение «Фразы дня» (Daily Phrase).
     * 1 попытка на ключ; если !isArchive && correct && lastXpDateByLang[lang] !== date → +20 XP (1 раз в день на язык) + markDailyActivity().
     */
    function completeDailyPhrase({ key, date, choice = null, correct = false, isArchive = false } = {}) {
        if (!key) return { alreadyAnswered: false, xpAwarded: 0, entry: null };
        const state = load();
        const existing = state.dailyPhrase.history[key];
        if (existing && existing.answered) {
            return { alreadyAnswered: true, xpAwarded: 0, entry: existing };
        }

        const targetDate = date || today();
        const lang = String(key).startsWith('en_') ? 'en' : 'ru';
        const entry = {
            answered: true,
            correct: Boolean(correct),
            choice: choice !== undefined ? choice : null,
        };
        state.dailyPhrase.history[key] = entry;
        state.dailyPhrase.history = pruneDailyHistory(state.dailyPhrase.history, 60);

        let xpAwarded = 0;
        if (!isArchive && entry.correct && state.dailyPhrase.lastXpDateByLang[lang] !== targetDate) {
            xpAwarded = Math.round(20);
            state.dailyPhrase.lastXpDateByLang[lang] = targetDate;
            state.dailyPhrase.lastXpDate = laterDate(state.dailyPhrase.lastXpDate, targetDate);
        }

        save(state);

        if (xpAwarded > 0) {
            addXp(xpAwarded);
            logXp(xpAwarded, 'daily_phrase', { key });
        }
        if (!isArchive && entry.correct) {
            markDailyActivity();
        } else if (xpAwarded === 0) {
            window.dispatchEvent(new CustomEvent('progress:updated', { detail: state }));
            checkAchievements();
            pushFullProgress();
        }

        return {
            alreadyAnswered: false,
            xpAwarded,
            entry,
        };
    }

    /**
     * Быстрый хелпер для главной страницы: статус решения сегодня для «Слова дня» и «Фразы дня».
     */
    function getDailyHubStatus(todayPuzzleNum, lang) {
        const state = load();
        const activeLang = lang || ((typeof window !== 'undefined' && window.MW_LANG === 'en') ? 'en' : 'ru');
        const otherLang = activeLang === 'en' ? 'ru' : 'en';
        const key = `${activeLang}_${todayPuzzleNum}`;
        const otherKey = `${otherLang}_${todayPuzzleNum}`;
        const ditHist = (state.dailyDit && state.dailyDit.history) || {};
        const phraseHist = (state.dailyPhrase && state.dailyPhrase.history) || {};
        const ditEntry = ditHist[key] || null;
        const ditOther = ditHist[otherKey] || null;
        const phraseEntry = phraseHist[key] || null;
        const phraseOther = phraseHist[otherKey] || null;
        const ditRu = ditHist['ru_' + todayPuzzleNum] || null;
        const ditEn = ditHist['en_' + todayPuzzleNum] || null;
        const phraseRu = phraseHist['ru_' + todayPuzzleNum] || null;
        const phraseEn = phraseHist['en_' + todayPuzzleNum] || null;
        const todayStr = today();

        return {
            key,
            lang: activeLang,
            puzzleNum: todayPuzzleNum,
            ditSolved: Boolean(ditEntry && ditEntry.solved),
            ditSolvedAnyLang: Boolean((ditEntry && ditEntry.solved) || (ditOther && ditOther.solved)),
            ditEntry,
            ditRu,
            ditEn,
            ditStreak: Number(state.dailyDit && state.dailyDit.streak) || 0,
            ditXpClaimedToday: Boolean(state.dailyDit && state.dailyDit.lastXpDate === todayStr),
            phraseAnswered: Boolean(phraseEntry && phraseEntry.answered),
            phraseCorrect: Boolean(phraseEntry && phraseEntry.correct),
            phraseAnsweredAnyLang: Boolean((phraseEntry && phraseEntry.answered) || (phraseOther && phraseOther.answered)),
            phraseCorrectAnyLang: Boolean((phraseRu?.correct) || (phraseEn?.correct)),
            phraseEntry,
            phraseRu,
            phraseEn,
            phraseXpClaimedToday: Boolean(state.dailyPhrase && state.dailyPhrase.lastXpDate === todayStr),
        };
    }

    /**
     * Атомарно записать подтверждённую радиосвязь QSO-тренажёра «Эфир»:
     * журнал (до 50 записей), отработанные позывные, счётчики ачивок и XP
     * одним load→save. Вызывается ТОЛЬКО для подтверждённой связи (приём в
     * журнале ≥ 60% — см. QsoEngine.isConfirmed), поэтому «пустые» попытки
     * не портят статистику и не сжигают позывной.
     *
     * Счётчики:
     *  - qsoCompleted растёт за каждую подтверждённую связь;
     *  - qsoUniqueCalls и qsoWorkedCalls — только при первом появлении
     *    позывного (для ачивки «25 разных корреспондентов»);
     *  - qsoRagchewCount / qsoCleanCount растут за каждую подтверждённую
     *    беседу/чистую связь, даже с уже знакомым корреспондентом.
     * XP приходит из QsoEngine.computeXp и начисляется за каждую
     * подтверждённую связь (DUPE-обнуления нет).
     */
    function recordQso(entry, xpAwarded, meta = {}) {
        const state = load();
        if (!Array.isArray(state.qsoLog)) state.qsoLog = [];
        if (!state.qsoWorkedCalls || typeof state.qsoWorkedCalls !== 'object') state.qsoWorkedCalls = {};
        if (!state.qsoBest || typeof state.qsoBest !== 'object') state.qsoBest = { journalPct: 0, xp: 0 };
        if (!state.stats || typeof state.stats !== 'object') state.stats = defaults().stats;

        const call = String(entry && entry.call || '').toUpperCase();
        if (!call) return state;
        const ts = Number(entry.ts) || Date.now();
        const id = String(entry.id || `${ts}_${call}_${entry.mode || 'contact'}`);
        const isNewCall = !state.qsoWorkedCalls[call];

        if (!state.qsoLog.some(e => e && e.id === id)) {
            state.qsoLog.unshift({
                id: id,
                ts: ts,
                call: call,
                name: String(entry.name || ''),
                qth: String(entry.qth || ''),
                mode: String(entry.mode || 'contact'),
                role: String(entry.role || 'answer'),
                wpm: Number(entry.wpm) || 12,
                journalPct: Math.max(0, Math.min(100, Number(entry.journalPct) || 0)),
                hintsUsed: Math.max(0, Number(entry.hintsUsed) || 0),
                retries: Math.max(0, Number(entry.retries) || 0),
                clean: !!entry.clean,
                xp: Math.max(0, Math.round(Number(entry.xp) || 0))
            });
            state.qsoLog = state.qsoLog.slice(0, 50);
        }

        state.stats.qsoCompleted = (Number(state.stats.qsoCompleted) || 0) + 1;
        if (isNewCall) {
            state.stats.qsoUniqueCalls = (Number(state.stats.qsoUniqueCalls) || 0) + 1;
            state.qsoWorkedCalls[call] = { at: ts, name: String(entry.name || ''), qth: String(entry.qth || '') };
            const workedCalls = Object.keys(state.qsoWorkedCalls);
            if (workedCalls.length > 300) {
                workedCalls.sort((a, b) => (Number(state.qsoWorkedCalls[a].at) || 0) - (Number(state.qsoWorkedCalls[b].at) || 0));
                workedCalls.slice(0, workedCalls.length - 300).forEach((c) => delete state.qsoWorkedCalls[c]);
            }
        }
        if (entry.mode === 'ragchew') {
            state.stats.qsoRagchewCount = (Number(state.stats.qsoRagchewCount) || 0) + 1;
        }
        if (meta.clean) {
            state.stats.qsoCleanCount = (Number(state.stats.qsoCleanCount) || 0) + 1;
        }

        const jp = Math.max(0, Math.min(100, Number(entry.journalPct) || 0));
        if (jp > (Number(state.qsoBest.journalPct) || 0)) state.qsoBest.journalPct = jp;
        const xp = Math.max(0, Math.round(Number(xpAwarded) || 0));
        if (xp > 0) {
            state.xp = Math.round((Number(state.xp) || 0) + xp);
            if (xp > (Number(state.qsoBest.xp) || 0)) state.qsoBest.xp = xp;
        }

        save(state);
        window.dispatchEvent(new CustomEvent('progress:updated', { detail: state }));
        checkAchievements();
        refreshPublishedStats(state);
        pushFullProgress();
        return state;
    }

    function incrementStat(field, by = 1) {
        const state = load();
        state.stats[field] = (state.stats[field] || 0) + by;
        save(state);
        checkAchievements();
        pushFullProgress();
        return state;
    }

    async function markProjectSupporter() {
        const state = load();
        state.stats = state.stats || {};
        state.stats.projectSupporter = 1;
        if (!state.unlockedAchievements.includes('project_supporter')) {
            state.unlockedAchievements.push('project_supporter');
        }
        save(state);
        window.dispatchEvent(new CustomEvent('progress:updated', { detail: state }));
        await checkAchievements();
        await pushNow();
        return state;
    }

    // Вызывать явно только за реальную тренировку (завершённая сессия
    // Коха/групп/позывных или задание дня) — просто зайти на сайт
    // или потыкать буквы недостаточно, чтобы засчитать день в серию.
    function markDailyActivity() {
        const state = load();
        touchStreak(state);
        save(state);
        window.dispatchEvent(new CustomEvent('progress:updated', { detail: state }));
        checkAchievements();
        refreshPublishedStats(state);
        pushFullProgress();
        return state;
    }

    let cachedAchievements = null;
    // Отдельный in-flight промис, а не только резолвленное значение выше:
    // renderNavStats()+checkAchievements() и следом syncWithServer() (оба
    // зовутся из app.js на DOMContentLoaded практически синхронно) раньше
    // ловили гонку — на момент второго вызова cachedAchievements ещё null,
    // потому что первый fetch ещё не успел ответить, и улетал ВТОРОЙ такой
    // же запрос. Кэш резолвленного значения не спасал именно от гонки.
    let achievementsPromise = null;

    async function fetchAchievementDefs() {
        if (cachedAchievements && cachedAchievements.length > 0) return cachedAchievements;
        if (!achievementsPromise) {
            achievementsPromise = (async () => {
                try {
                    const data = await fetchDashboard(['achievements']);
                    if (data && Array.isArray(data.achievements) && data.achievements.length > 0) {
                        cachedAchievements = data.achievements;
                        return cachedAchievements;
                    }
                } catch { /* пробуем fallback */ }

                // Запасной fallback на прямой эндпоинт, если batch-ответ не вернул ачивки
                try {
                    const res = await fetch('api/achievements.php');
                    if (res.ok) {
                        const direct = await res.json();
                        if (Array.isArray(direct) && direct.length > 0) {
                            cachedAchievements = direct;
                            return cachedAchievements;
                        }
                    }
                } catch { /* не удалось */ }

                return cachedAchievements || [];
            })().finally(() => { achievementsPromise = null; });
        }
        return achievementsPromise;
    }

    async function checkAchievements() {
        const defs = await fetchAchievementDefs();
        if (!defs.length) return [];
        const state = load();
        const newly = [];

        const statValue = (type) => {
            switch (type) {
                // ВАЖНО: считаем только латиницу+цифры (ALL_LEARNABLE), а не
                // всё learnedLetters целиком. С появлением кириллицы (хранится
                // с префиксом 'RU_', см. morse-data.js) в learnedLetters могут
                // лежать и кириллические буквы — без этого фильтра ачивка
                // "Полный алфавит" (36) могла бы сработать раньше времени от
                // суммы латиницы+кириллицы, не пройдя реально весь латинский
                // алфавит и цифры (см. CLAUDE.md, бэклог п.1, "КРИТИЧНО").
                // С v2.61 этот фильтрованный тип использует ТОЛЬКО
                // full_alphabet — остальные ачивки на learnedLetters смотри
                // ниже, у letters_learned_count_any.
                case 'letters_learned_count':
                    return state.learnedLetters.filter((ch) => ALL_LEARNABLE.includes(ch)).length;
                // Тот же баг и то же лечение, что у rhythm_mastered_count_any
                // ниже (найдено при аудите после фикса "Ровной руки",
                // 2026-08-01): "Первый сигнал"(1) и "Радист-новичок"(10) —
                // произвольные ранние вехи, не "весь алфавит" — делили
                // letters_learned_count с "Полным алфавитом"(36) и потому
                // ТОЖЕ не засчитывались тем, кто учил кириллицу первой.
                // Без фильтра, считает оба скрипта вместе.
                case 'letters_learned_count_any':
                    return state.learnedLetters.length;
                case 'cyrillic_learned_count':
                    return state.learnedLetters.filter((ch) => ch.startsWith(CYRILLIC_PREFIX)).length;
                case 'cyrillic_recognized_count':
                    return (state.recognizedUniqueLetters || []).filter((ch) => ch.startsWith(CYRILLIC_PREFIX)).length;
                case 'xp_total': return state.xp;
                case 'streak_days': return state.streak.count;
                case 'koch_level': return state.kochLevelEarned;
                case 'groups_completed': return state.stats.groupsCompleted;
                case 'callsigns_completed': return state.stats.callsignsCompleted;
                case 'contest_time_seconds': return (state.stats && state.stats.contestTimeSeconds) || 0;
                case 'contest_qsos': return (state.stats && state.stats.contestQsos) || 0;
                // QSO-тренажёр «Эфир» (qso.js): подтверждённые связи, уникальные
                // позывные, беседы и чистые связи (см. recordQso выше).
                case 'qso_completed': return (state.stats && state.stats.qsoCompleted) || 0;
                case 'qso_unique_calls': return (state.stats && state.stats.qsoUniqueCalls) || 0;
                case 'qso_ragchew_count': return (state.stats && state.stats.qsoRagchewCount) || 0;
                case 'qso_clean_count': return (state.stats && state.stats.qsoCleanCount) || 0;
                case 'recognized_count': return state.stats.recognizedCount;
                case 'recognize_best_streak': return state.stats.recognizeBestStreak;
                case 'exam_passed_count': return state.stats.examsPassed;
                // Волны мини-игры засчитываются только за полностью пройденную
                // волну (100 попаданий) — см. finishInvasion() в learn.js, так
                // что фармить ачивку короткими заходами нельзя.
                case 'invasion_waves_count': return state.stats.invasionWavesCompleted || 0;
                // Буквы с отточенным ритмом (5 точных повторов подряд, см.
                // markRhythmMastered) — для "Метронома" (порог 36, буквально
                // "вся латиница и цифры") считаем ТОЛЬКО латиницу+цифры, той
                // же причине, что и letters_learned_count выше: иначе сумма
                // латиницы и кириллицы засчитала бы "весь набор" раньше
                // реального прохождения всей латиницы.
                case 'rhythm_mastered_count':
                    return (state.rhythmMasteredLetters || []).filter((ch) => ALL_LEARNABLE.includes(ch)).length;
                // Реальный баг (2026-08-01): "Ровная рука" (порог 10, НЕ "весь
                // набор" — это просто произвольная веха) была заведена на тот
                // же rhythm_mastered_count, поэтому пользователь, отточивший
                // ритм для 10+ КИРИЛЛИЧЕСКИХ букв, ачивку не получал — фильтр
                // по ALL_LEARNABLE, оправданный для "Метронома" выше, здесь
                // просто ничего не защищал (10 не равно размеру никакого
                // полного набора), а только резал кириллицу без причины.
                // Отдельный condition_type без фильтра — считаем оба скрипта
                // вместе.
                case 'rhythm_mastered_count_any':
                    return (state.rhythmMasteredLetters || []).length;
                case 'project_supporter':
                    return (
                        (state.stats && state.stats.projectSupporter) ||
                        (state.unlockedAchievements && state.unlockedAchievements.includes('project_supporter'))
                    ) ? 1 : 0;
                case 'dosaaf_cadet': {
                    try {
                        const dEx = JSON.parse(localStorage.getItem('morse_dosaaf_exam_passed') || '{}');
                        return Object.keys(dEx).length >= 1 ? 1 : 0;
                    } catch { return 0; }
                }
                case 'dosaaf_class3': {
                    try {
                        const dEx = JSON.parse(localStorage.getItem('morse_dosaaf_exam_passed') || '{}');
                        return (dEx[7] && (dEx[7].wpm || 0) >= 14) ? 1 : 0;
                    } catch { return 0; }
                }
                case 'dosaaf_class2': {
                    try {
                        const dEx = JSON.parse(localStorage.getItem('morse_dosaaf_exam_passed') || '{}');
                        return (dEx[7] && (dEx[7].wpm || 0) >= 19) ? 1 : 0;
                    } catch { return 0; }
                }
                case 'dosaaf_class1': {
                    try {
                        const dEx = JSON.parse(localStorage.getItem('morse_dosaaf_exam_passed') || '{}');
                        return (dEx[7] && (dEx[7].wpm || 0) >= 24) ? 1 : 0;
                    } catch { return 0; }
                }
                case 'dosaaf_master': {
                    try {
                        const dEx = JSON.parse(localStorage.getItem('morse_dosaaf_exam_passed') || '{}');
                        return (dEx[7] && (dEx[7].wpm || 0) >= 28) ? 1 : 0;
                    } catch { return 0; }
                }
                default: return 0;
            }
        };

        for (const a of defs) {
            if (a.code === 'contest_marathon') {
                const totalActiveSeconds = (state.stats && state.stats.contestTimeSeconds) || 0;
                const completedCount = Math.floor(totalActiveSeconds / 3600);
                const currentAwardedCount = (state.stats && state.stats.contestMarathonCount) || 0;
                if (completedCount > currentAwardedCount) {
                    const timesToAward = completedCount - currentAwardedCount;
                    state.stats.contestMarathonCount = completedCount;
                    const bonusXp = 500 * timesToAward;
                    state.xp = (state.xp || 0) + bonusXp;
                    if (!state.unlockedAchievements.includes('contest_marathon')) {
                        state.unlockedAchievements.push('contest_marathon');
                    }
                    newly.push({
                        ...a,
                        title: `${a.title}${completedCount > 1 ? ` (x${completedCount})` : ''}`,
                        description: `Вы провели ${completedCount * 60} мин. в активном эфире контеста! Награда: +${bonusXp} XP!`,
                        repeatCount: completedCount
                    });
                }
                continue;
            }
            if (state.unlockedAchievements.includes(a.code)) continue;
            if (statValue(a.condition_type) >= a.condition_value) {
                state.unlockedAchievements.push(a.code);
                newly.push(a);
            }
        }

        if (newly.length) {
            save(state);
            window.dispatchEvent(new CustomEvent('achievements:unlocked', { detail: newly }));
            pushFullProgress();
        }
        return newly;
    }

    function resetAll() {
        localStorage.removeItem(KEY);
        localStorage.removeItem(SYNC_KEY);
        try {
            localStorage.removeItem('morse_dosaaf_max_stage');
            localStorage.removeItem('morse_dosaaf_current_stage');
            localStorage.removeItem('morse_dosaaf_listened_letters');
            localStorage.removeItem('morse_dosaaf_stage_words_done');
            localStorage.removeItem('morse_dosaaf_exam_passed');
        } catch (_) {}
        window.dispatchEvent(new CustomEvent('progress:updated', { detail: defaults() }));
        window.dispatchEvent(new CustomEvent('progress:synced', { detail: { at: null } }));
    }

    /**
     * Бэкап файлом — страховка для тех, кто тренируется без аккаунта.
     * Служебные поля с подчёркиванием нужны только человеку/проверке при
     * импорте: mergeFromServer их игнорирует (он копирует не все ключи
     * подряд, а перечисленные поля прогресса).
     */
    function exportBackup() {
        return {
            _app: 'MorseWave',
            _backupVersion: 1,
            _exportedAt: new Date().toISOString(),
            ...load(),
        };
    }

    /**
     * Импорт бэкапа — намеренно через тот же mergeFromServer, что и
     * слияние при логине: «только вверх» (max/union). Поэтому загрузка
     * старого файла НЕ может ничего испортить или откатить, и спрашивать
     * подтверждение не нужно. Бросает Error, если файл не похож на бэкап.
     */
    function importBackup(obj) {
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
            throw new Error(t('js.progress.not_a_backup'));
        }
        const looksLikeProgress = typeof obj.xp === 'number'
            || Array.isArray(obj.learnedLetters)
            || (obj.stats && typeof obj.stats === 'object');
        if (!looksLikeProgress) {
            throw new Error(t('js.progress.no_progress_data'));
        }
        const merged = mergeFromServer(obj);
        save(merged);
        window.dispatchEvent(new CustomEvent('progress:updated', { detail: merged }));
        checkAchievements();
        refreshPublishedStats(merged);
        pushFullProgress();
        return merged;
    }

    return {
        load, save, addXp, logXp, markLetterLearned, markRecognizedUnique, markRhythmMastered, updateRhythmBest, setKochLevel, incrementStat, recordQso,
        invasionLetterScore, recordInvasionAttempt,
        groupsLetterScore, recordGroupsAttempt,
        kochLetterScore, recordKochAttempt,
        callsignLetterStat, callsignLetterWeakness, callsignLetterWeight,
        getCallsignWeakLetters, getCallsignWeakLetterDetails, getCallsignResponseTimes, recordCallsignResult,
        recordPairConfusion, clearPairConfusion, getPairTrainer, savePairStage, getRecommendedPair, getMostConfusedPair, formatMistakes, CLASSIC_PAIRS,
        addTrainingTime, getTodayTrainingSeconds, getWeekTrainingSeconds, getDailyGoalMinutes, setDailyGoalMinutes, formatDuration, renderTrainingSummary,
        levelFromXp, xpForNextLevel, fetchAchievementDefs, checkAchievements,
        resetAll, markDailyActivity, markKochLevelEarned, completeDailyChallenge,
        completeInvasionDailyWin, isInvasionDailyWinDone, markProjectSupporter,
        getDailyDitEntry, saveDailyDitProgress, completeDailyDit,
        getDailyPhraseEntry, completeDailyPhrase, getDailyHubStatus,
        mergeFromServer, syncWithServer, pushNow, pushFullProgress,
        lastSyncAt, exportBackup, importBackup,
        fetchDashboard, clearDashCache,
    };
})();
