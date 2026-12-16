<?php
/**
 * Интернационализация (см. CLAUDE.md, задача #6 бэклога).
 *
 * Выбор языка: ?lang=ru|en (сохраняется в cookie mw_lang на 1 год) →
 * cookie mw_lang → по умолчанию ru. Accept-Language сервером не учитывается,
 * чтобы один URL не отдавал разные языки разным клиентам/краулерам.
 * Языковые словари лежат в lang/ru.php и lang/en.php (PHP-массивы
 * key => строка). t('key') отдаёт строку текущего языка с фолбэком на
 * русский и на сам ключ, если перевода нет вовсе.
 */

function current_lang() {
    return mw_current_lang();
}

function mw_current_lang() {
    static $lang = null;
    if ($lang !== null) {
        return $lang;
    }

    $supported = ['ru', 'en'];

    if (isset($_GET['lang']) && in_array($_GET['lang'], $supported, true)) {
        $lang = $_GET['lang'];
        if (!headers_sent()) {
            setcookie('mw_lang', $lang, time() + 60 * 60 * 24 * 365, '/');
        }
        return $lang;
    }

    if (isset($_COOKIE['mw_lang']) && in_array($_COOKIE['mw_lang'], $supported, true)) {
        $lang = $_COOKIE['mw_lang'];
        return $lang;
    }

    // Без явного ?lang= и без выбранной пользователем cookie язык всегда ru.
    // Раньше здесь было автоопределение по Accept-Language, но оно делало
    // один и тот же URL (без ?lang=) то русским, то английским в зависимости
    // от заголовка запроса: например, Googlebot/краулер с Accept-Language: en
    // получал английский текст на каноническом RU-URL, ломая hreflang и
    // canonical. Локаль должна определяться URL (?lang=en) или осознанным
    // выбором пользователя (cookie после переключения), а не заголовком.
    $lang = 'ru';
    return $lang;
}

function mw_load_dict($lang) {
    static $cache = [];
    if (isset($cache[$lang])) {
        return $cache[$lang];
    }
    $file = __DIR__ . '/../lang/' . $lang . '.php';
    $cache[$lang] = is_file($file) ? require $file : [];
    return $cache[$lang];
}

/**
 * t('some.key') — строка на текущем языке.
 * Фолбэк: текущий язык → ru → сам ключ (чтобы забытый перевод было видно
 * в интерфейсе, а не выбрасывал ошибку).
 */
function t($key, $vars = []) {
    $lang = mw_current_lang();
    $dict = mw_load_dict($lang);
    $value = $dict[$key] ?? mw_load_dict('ru')[$key] ?? $key;
    if ($vars) {
        $value = strtr($value, $vars);
    }
    return $value;
}

/**
 * Словарь текущего языка целиком — для передачи в JS (window.MW_I18N).
 * Отдаём только ru+en merge с приоритетом текущего языка, чтобы в JS
 * тоже был фолбэк на ru при отсутствующем ключе.
 */
/**
 * Ссылка «переключить язык» на текущую страницу: меняет/добавляет ?lang=
 * и сохраняет остальные параметры запроса.
 */
function mw_lang_switch_url() {
    $target = mw_current_lang() === 'ru' ? 'en' : 'ru';
    $query = $_GET;
    $query['lang'] = $target;
    $path = strtok($_SERVER['REQUEST_URI'] ?? '', '?');
    return $path . '?' . http_build_query($query);
}

function mw_i18n_json_for_js() {
    $lang = mw_current_lang();
    $merged = array_merge(mw_load_dict('ru'), mw_load_dict($lang));
    return json_encode($merged, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
