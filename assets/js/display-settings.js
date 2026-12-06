/**
 * DisplaySettings — настройки отображения, общие для всех тренажёров.
 * Пока одна опция: показывать ли сигнальную линию (точки-тире) во время
 * приёма на слух. Многие сознательно хотят её скрыть, чтобы не подглядывать
 * глазами вместо того чтобы слушать — особенно с телефона, где взгляд
 * невольно всё время падает на экран.
 */
const DisplaySettings = (() => {
    const KEY = 'morsewave_display_settings_v1';

    const defaults = () => ({
        showSignalLine: true,
        showLamp: true,
        showDailyTimer: true,
        dailyTimerV2Enabled: true
    });

    function load() {
        try {
            const raw = localStorage.getItem(KEY);
            if (!raw) return defaults();
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return defaults();
            const merged = { ...defaults(), ...parsed };
            // Однократная миграция: включаем «До цели дня» у существующих пользователей,
            // которые ранее сохранили настройки со старым дефолтом showDailyTimer: false.
            if (!parsed.dailyTimerV2Enabled) {
                merged.showDailyTimer = true;
                merged.dailyTimerV2Enabled = true;
                try { save(merged); } catch (_) {}
            }
            return merged;
        } catch {
            return defaults();
        }
    }

    function save(settings) {
        const toSave = { ...defaults(), ...settings, dailyTimerV2Enabled: true };
        localStorage.setItem(KEY, JSON.stringify(toSave));
    }

    return { load, save, defaults };
})();
