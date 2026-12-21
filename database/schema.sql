-- Явно задаём кодировку клиента ДО импорта — без этого при автозагрузке
-- через docker-entrypoint-initdb.d кириллица может прочитаться неверно
-- и записаться в базу как "кракозябры" (двойная перекодировка).
SET NAMES utf8mb4;

-- =========================================================
-- MorseWave — схема базы данных
-- Прогресс/XP/ачивки пользователя хранятся в localStorage браузера.
-- MySQL используется для справочных данных (ачивки, позывные)
-- и анонимной общей статистики сообщества.
-- =========================================================

CREATE DATABASE IF NOT EXISTS morse_trainer
    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE morse_trainer;

-- ---------------------------------------------------------
-- Справочник достижений. condition_type сверяется на клиенте
-- со статистикой из localStorage (см. assets/js/progress.js)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS achievements (
    id              INT PRIMARY KEY AUTO_INCREMENT,
    code            VARCHAR(50) UNIQUE NOT NULL,
    title           VARCHAR(120) NOT NULL,
    description     VARCHAR(255) NOT NULL,
    icon            VARCHAR(10)  NOT NULL DEFAULT '🏆',
    condition_type  ENUM(
        'letters_learned_count',
        -- Аналогично rhythm_mastered_count_any ниже (v2.60/v2.61, тот же
        -- класс бага): letters_learned_count фильтруется по ALL_LEARNABLE
        -- (нужно ТОЛЬКО для full_alphabet, порог которого буквально "весь
        -- латинский набор"), но тот же тип по ошибке достался и
        -- first_signal(1)/ten_signals(10) — произвольным вехам, где
        -- фильтр только резал кириллицу без причины. Этот тип — без
        -- фильтра, для НЕ-"полный набор" ачивок по learnedLetters.
        'letters_learned_count_any',
        'xp_total',
        'streak_days',
        'koch_level',
        'groups_completed',
        'callsigns_completed',
        'recognized_count',
        'recognize_best_streak',
        'exam_passed_count',
        'cyrillic_learned_count',
        'cyrillic_recognized_count',
        'invasion_waves_count',
        'rhythm_mastered_count',
        -- Отдельно от rhythm_mastered_count (см. progress.js): считает
        -- ритм-мастерство БЕЗ фильтра по латинице — для ачивок, чей порог не
        -- равен размеру полного латинского набора, так что кириллицу
        -- смешивать с латиницей безопасно (v2.60, реальный баг: "Ровная
        -- рука" не засчитывала кириллицу).
        'rhythm_mastered_count_any',
        'project_supporter',
        'dosaaf_cadet',
        'dosaaf_class3',
        'dosaaf_class2',
        'dosaaf_class1',
        'dosaaf_master',
        'contest_time_seconds',
        'contest_qsos',
        -- QSO-тренажёр «Эфир» (qso.php / assets/js/qso.js)
        'qso_completed',
        'qso_unique_calls',
        'qso_ragchew_count',
        'qso_clean_count'
    ) NOT NULL,
    condition_value INT NOT NULL,
    sort_order      INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

-- ---------------------------------------------------------
-- Банк позывных для тренажёра "Позывные"
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS callsigns (
    id           INT PRIMARY KEY AUTO_INCREMENT,
    callsign     VARCHAR(20) NOT NULL UNIQUE,
    country      VARCHAR(60) DEFAULT NULL,
    country_code VARCHAR(4)  NOT NULL DEFAULT 'RU',
    region       VARCHAR(20) NOT NULL DEFAULT 'russia',
    is_short     TINYINT(1)  NOT NULL DEFAULT 0,
    INDEX idx_region (region),
    INDEX idx_region_short (region, is_short)
) ENGINE=InnoDB;

-- ---------------------------------------------------------
-- Анонимная общая статистика (одна строка-счётчик)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS global_stats (
    id                    INT PRIMARY KEY,
    total_sessions        BIGINT UNSIGNED NOT NULL DEFAULT 0,
    total_groups          BIGINT UNSIGNED NOT NULL DEFAULT 0,
    total_letters_events  BIGINT UNSIGNED NOT NULL DEFAULT 0,
    total_callsigns       BIGINT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB;

INSERT IGNORE INTO global_stats (id) VALUES (1);

-- ---------------------------------------------------------
-- Сид: достижения
-- ---------------------------------------------------------
INSERT IGNORE INTO achievements (code, title, description, icon, condition_type, condition_value, sort_order) VALUES
('first_signal',  'Первый сигнал',        'Изучите свой первый символ',                    '📡', 'letters_learned_count_any', 1,  1),
('ten_signals',   'Радист-новичок',       'Изучите 10 символов',                           '📻', 'letters_learned_count_any', 10, 2),
('full_alphabet', 'Полный алфавит',       'Изучите все буквы и цифры',                     '🎓', 'letters_learned_count', 36, 3),
('xp_100',        'Первая сотня',         'Наберите 100 очков опыта',                      '⭐', 'xp_total', 100, 4),
('xp_1000',       'Опытный связист',      'Наберите 1000 очков опыта',                     '🌟', 'xp_total', 1000, 5),
('xp_5000',       'Мастер эфира',         'Наберите 5000 очков опыта',                     '🏵️', 'xp_total', 5000, 6),
('streak_3',      'Три дня подряд',       'Занимайтесь 3 дня подряд',                      '🔥', 'streak_days', 3, 7),
('streak_7',      'Неделя дисциплины',    'Занимайтесь 7 дней подряд',                     '🔥', 'streak_days', 7, 8),
('streak_30',     'Железная воля',        'Занимайтесь 30 дней подряд',                    '🏆', 'streak_days', 30, 9),
('koch_10',       'Метод Коха: старт',    'Откройте 10 символов в методе Коха',            '🧩', 'koch_level', 10, 10),
('koch_full',     'Мастер Коха',          'Откройте все символы метода Коха',              '👑', 'koch_level', 38, 11),
('groups_50',     'Групповая тренировка', 'Расшифруйте 50 групп символов',                 '🔢', 'groups_completed', 50, 12),
('groups_500',    'Марафонец',            'Расшифруйте 500 групп символов',                '🏃', 'groups_completed', 500, 13),
('callsign_10',   'Охотник за позывными', 'Расшифруйте 10 позывных',                       '📞', 'callsigns_completed', 10, 14),
('callsign_100',  'DX-чемпион',           'Расшифруйте 100 позывных',                      '🌍', 'callsigns_completed', 100, 15),
('recognize_10',  'Приём на слух: старт', 'Правильно опознайте 10 символов на слух',       '👂', 'recognized_count', 10, 16),
('recognize_100', 'Чуткий эфир',          'Правильно опознайте 100 символов на слух',      '🦻', 'recognized_count', 100, 17),
('streak50',      'Начинающий телеграфист', 'Наберите серию из 50 верных подряд в приёме на слух', '📗', 'recognize_best_streak', 50, 18),
('streak500',     'Телеграфист со стажем',  'Наберите серию из 500 верных подряд в приёме на слух', '📘', 'recognize_best_streak', 500, 19),
('exam_category1','Первая категория радиолюбителя', 'Пройдите экзамен (250 знаков) целиком не более чем с 3 ошибочными группами', '🎖️', 'exam_passed_count', 1, 20),
('cyrillic_alphabet', 'Кириллический алфавит', 'Изучите все буквы кириллической азбуки Морзе', '🇷🇺', 'cyrillic_learned_count', 31, 21),
('cyrillic_recognized', 'Кириллица на слух', 'Опознайте на слух каждую букву кириллической азбуки Морзе хотя бы раз', '🎧', 'cyrillic_recognized_count', 31, 22),
('invasion_first',  'База под защитой',  'Отбейте первую волну вторжения в мини-игре',  '👾', 'invasion_waves_count', 1,  23),
('invasion_10',     'Защитник эфира',    'Отбейте 10 волн вторжения в мини-игре',       '🛸', 'invasion_waves_count', 10, 24),
('rhythm_10',       'Ровная рука',       'Отточите ритм ключа для 10 символов',         '🎵', 'rhythm_mastered_count_any', 10, 25),
('rhythm_full',     'Метроном',          'Отточите ритм ключа для всех букв и цифр',    '🎼', 'rhythm_mastered_count', 36, 26),
('project_supporter','Друг MorseWave',    'Поддержал развитие проекта словом или делом! 73!', '💖', 'project_supporter', 1, 27),
('dosaaf_cadet',    'Курсант радиошколы ДОСААФ', 'Сдайте зачёт 1-й ступени «МЕТОНА» по программе ДОСААФ', '🎖️', 'dosaaf_cadet', 1, 28),
('dosaaf_class3',   'Радиотелеграфист 3-го класса', 'Освойте полный курс ДОСААФ (все 7 ступеней) и сдайте зачёт со скоростью ≥ 60 зн/мин (14 WPM)', '🥉', 'dosaaf_class3', 1, 29),
('dosaaf_class2',   'Радиотелеграфист 2-го класса', 'Освойте полный курс ДОСААФ и подтвердите норматив скорости ≥ 80 зн/мин (19 WPM)', '🥈', 'dosaaf_class2', 1, 30),
('dosaaf_class1',   'Радиотелеграфист 1-го класса', 'Освойте полный курс ДОСААФ и сдайте зачёт со скоростью ≥ 100 зн/мин (24 WPM)', '🥇', 'dosaaf_class1', 1, 31),
('dosaaf_master',   'Мастер радиосвязи ДОСААФ', 'Высшая квалификация: приём радиограмм полного курса со скоростью ≥ 120 зн/мин (28 WPM)', '🏆', 'dosaaf_master', 1, 32),
('contest_first_qso','Первое QSO',               'Проведите первую радиосвязь в контест-тренажёре',                                   '📻', 'contest_qsos', 1, 33),
('contest_marathon', 'Контест-марафон',          'Проведите суммарно 60 минут в режиме соревнований',                                 '⏱️', 'contest_time_seconds', 3600, 34),
('qso_first',        'В эфире!',                 'Проведите первую радиосвязь в QSO-тренажёре «Эфир»',                                '📡', 'qso_completed', 1, 35),
('qso_10',           'Короткая волна',           'Проведите 10 радиосвязей в QSO-тренажёре «Эфир»',                                   '🌊', 'qso_completed', 10, 36),
('qso_unique_25',    'Охотник за DX',            'Проведите связи с 25 разными корреспондентами в «Эфире»',                           '🌍', 'qso_unique_calls', 25, 37),
('qso_ragchew',      'Беседчик',                 'Проведите 5 бесед (Ragchew) с разными корреспондентами',                            '💬', 'qso_ragchew_count', 5, 38),
('qso_clean',        'Чистый почерк',            'Проведите 5 связей без подсказок с точным приёмом ≥ 90%',                           '🎯', 'qso_clean_count', 5, 39);

-- ---------------------------------------------------------
-- Сид: примеры позывных (можно и нужно расширять)
-- ---------------------------------------------------------
INSERT IGNORE INTO callsigns (callsign, country) VALUES
('R1ABC','Россия'), ('UA3XYZ','Россия'), ('RA9F','Россия'), ('RZ6D','Россия'), ('RK4W','Россия'),
('R7ABC','Россия'), ('R2XY','Россия'), ('RA1XYZ','Россия'), ('RN6AB','Россия'), ('RU9CD','Россия'),
('RV3EF','Россия'), ('RW4GH','Россия'), ('RX2IJ','Россия'), ('RZ8KL','Россия'), ('RC5MN','Россия'),
('RD7OP','Россия'), ('RO1QR','Россия'), ('UA9XYZ','Россия'), ('UB4ABC','Россия'), ('UI8AB','Россия'),
('W1AW','США'), ('K5ZZ','США'), ('N4XYZ','США'), ('AA7BC','США'),
('G0ABC','Великобритания'), ('M0XYZ','Великобритания'),
('DL1ABC','Германия'), ('DK5XYZ','Германия'), ('DJ9ZB','Германия'),
('JA1ABC','Япония'), ('JH3XYZ','Япония'),
('F5ABC','Франция'), ('F4XYZ','Франция'),
('EA1XYZ','Испания'), ('SP5ABC','Польша'), ('SM0XYZ','Швеция'),
('VE3ABC','Канада'), ('VK2ABC','Австралия'), ('ZL1ABC','Новая Зеландия'),
('HB9ABC','Швейцария'), ('PY2ABC','Бразилия'), ('LU1ABC','Аргентина'),
('OK1ABC','Чехия'), ('OE3XYZ','Австрия'), ('I2ABC','Италия');

-- Для более крупного банка позывных (сотни штук) запусти один раз
-- database/seed_callsigns.php?count=200 в браузере — он сгенерирует
-- реалистичные российские позывные и добавит их без дублей.

-- ---------------------------------------------------------
-- Простые аккаунты (опционально). Основной прогресс по-прежнему
-- живёт в localStorage браузера — эти таблицы нужны только для
-- витрины лидеров на главной (публичный XP/серия) и восстановления
-- доступа к своему имени с другого устройства.
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id                     INT PRIMARY KEY AUTO_INCREMENT,
    name                   VARCHAR(40) NOT NULL,
    email                  VARCHAR(190) NOT NULL UNIQUE,
    password_hash          VARCHAR(255) NOT NULL,
    email_verified_at      DATETIME DEFAULT NULL,
    verification_token     VARCHAR(64) DEFAULT NULL,
    is_admin               TINYINT(1) NOT NULL DEFAULT 0,
    is_sponsor             TINYINT(1) NOT NULL DEFAULT 0,
    sponsor_at             DATETIME DEFAULT NULL,
    sponsor_badge          VARCHAR(32) NOT NULL DEFAULT 'crown',
    failed_login_attempts  INT UNSIGNED NOT NULL DEFAULT 0,
    locked_until           DATETIME DEFAULT NULL,
    reset_token            VARCHAR(64) DEFAULT NULL,
    reset_token_expires    DATETIME DEFAULT NULL,
    last_reset_request_at  DATETIME DEFAULT NULL,
    created_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Публичный "слепок" прогресса из localStorage — обновляется при каждом
-- начислении XP/серии, пока пользователь залогинен. Только для лидерборда.
CREATE TABLE IF NOT EXISTS user_stats (
    user_id         INT PRIMARY KEY,
    xp              INT UNSIGNED NOT NULL DEFAULT 0,
    streak_count    INT UNSIGNED NOT NULL DEFAULT 0,
    streak_last_date DATE DEFAULT NULL,
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Полная синхронизация прогресса между устройствами (migration_10).
-- Весь Progress-объект из localStorage как JSON-блоб — приватное личное
-- хранилище, НЕ публичная витрина (для витрины — user_stats выше).
CREATE TABLE IF NOT EXISTS user_progress (
    user_id       INT PRIMARY KEY,
    progress_json LONGTEXT NOT NULL,
    updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Журнал начисления опыта (XP Analytics) и античит.
-- Хранит детальную ленту транзакций (до 30 дней) для каждого юзера.
CREATE TABLE IF NOT EXISTS xp_log (
    id            INT PRIMARY KEY AUTO_INCREMENT,
    user_id       INT NOT NULL,
    amount        INT NOT NULL,
    source        VARCHAR(50) NOT NULL,
    details       JSON NULL,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX (user_id, created_at),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------
-- Пожертвования, благодарности и сообщения со страницы donate.php
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS donations (
    id             INT PRIMARY KEY AUTO_INCREMENT,
    user_id        INT DEFAULT NULL,
    callsign       VARCHAR(64) NOT NULL,
    amount         INT NOT NULL DEFAULT 0,
    tier_title     VARCHAR(128) DEFAULT NULL,
    message        TEXT DEFAULT NULL,
    is_anonymous   TINYINT(1) NOT NULL DEFAULT 0,
    status         ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
    created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_status (status),
    INDEX idx_user_id (user_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------
-- Заказы аппаратных плат и DIY-наборов MorseWave Pro (keyer.php)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS hardware_orders (
    id              INT PRIMARY KEY AUTO_INCREMENT,
    user_id         INT DEFAULT NULL,
    callsign        VARCHAR(64) NOT NULL,
    contact         VARCHAR(160) NOT NULL,
    kit             VARCHAR(16) NOT NULL,
    quantity        INT NOT NULL DEFAULT 1,
    price_per_unit  INT NOT NULL DEFAULT 0,
    total_amount    INT NOT NULL DEFAULT 0,
    city            VARCHAR(128) DEFAULT NULL,
    notes           TEXT DEFAULT NULL,
    status          ENUM('new', 'processing', 'shipped', 'done', 'cancelled') NOT NULL DEFAULT 'new',
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME DEFAULT NULL,
    INDEX idx_status (status),
    INDEX idx_user_id (user_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------
-- Прямой чат поддержки спонсоров с администратором
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS support_messages (
    id           INT PRIMARY KEY AUTO_INCREMENT,
    user_id      INT NOT NULL,
    sender_type  ENUM('user', 'admin') NOT NULL,
    message      TEXT NOT NULL,
    is_read      TINYINT(1) NOT NULL DEFAULT 0,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_user_id (user_id),
    INDEX idx_is_read (is_read),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
