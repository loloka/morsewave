<?php
header('Content-Type: application/json; charset=utf-8');
require __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/i18n.php';

// Batch-эндпоинт: объединяет то, что раньше было 4 отдельными GET-запросами
// (achievements.php, stats.php, leaderboard.php, pull_progress.php),
// вызывавшимися практически одновременно при КАЖДОЙ загрузке страницы
// (app.js: renderNavStats/checkAchievements/syncWithServer — на каждой
// странице сайта через footer.php; home.js добавлял ещё stats+leaderboard
// на главной). Каждый такой запрос открывал своё соединение с MySQL —
// под нагрузкой (много одновременных посетителей) это давало резкий всплеск
// параллельных подключений и ловило "Host is blocked because of many
// connection errors" (см. CHANGELOG/DEPLOY про инцидент 2026-08-09).
//
// Здесь — одно соединение (из auth.php → config/database.php) на все части
// сразу. Клиент запрашивает только то, что ему реально нужно, через ?parts=.
//
// Части, которые ПИШУТ в БД (push_progress.php, refresh_published_stats.php),
// сюда намеренно не включены — это POST с другой семантикой (не читаются
// параллельно, идут последовательно ПОСЛЕ обработки pull на клиенте).

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    echo json_encode(['error' => t('api.method_not_allowed')]);
    exit;
}

$requested = isset($_GET['parts']) ? explode(',', $_GET['parts']) : ['achievements', 'stats', 'leaderboard', 'progress'];
$requested = array_map('trim', $requested);
$want = array_flip($requested);

$userId = current_user_id();
// Прогресс и "моё место" в лидерборде читаются из БД — дальше $_SESSION не
// нужен, закрываем блокировку сразу (тот же приём, что в pull_progress.php).
session_write_close();

// Всегда отдаём отдельным полем, независимо от запрошенных parts: клиенту
// (Progress.syncWithServer) нужно ОТЛИЧИТЬ гостя (progress:null, ничего не
// мержим и не пушим) от залогиненного без серверной копии прогресса
// (progress:null, но мержим/пушим как обычно) — раньше это отличал
// HTTP-статус pull_progress.php (401 vs ok:true), тут его больше нет.
$out = ['loggedIn' => (bool) $userId];
if ($userId) {
    require_once __DIR__ . '/../includes/online.php';
    mw_mark_user_online((int) $userId);
    try {
        $uStmt = $pdo->prepare('SELECT name FROM users WHERE id = :id');
        $uStmt->execute(['id' => $userId]);
        $uName = $uStmt->fetchColumn();
        if ($uName !== false && $uName !== null && $uName !== '') {
            $out['userName'] = (string) $uName;
        }
    } catch (Throwable $e) {}
}

if (isset($want['achievements']) || isset($want['leaderboard']) || isset($want['progress'])) {
    require_once __DIR__ . '/../includes/donation_service.php';
    ensure_donation_tables($pdo);
}

if (isset($want['achievements'])) {
    try {
        $pdo->exec("ALTER TABLE achievements MODIFY COLUMN condition_type VARCHAR(64) NOT NULL");
        $pdo->exec("
            INSERT IGNORE INTO achievements (code, title, description, icon, condition_type, condition_value, sort_order) VALUES
            ('contest_first_qso', 'Первое QSO', 'Проведите первую радиосвязь в контест-тренажёре', '📻', 'contest_qsos', 1, 33),
            ('contest_marathon', 'Контест-марафон', 'Проведите суммарно 60 минут в эфире контест-тренажёра', '⏱️', 'contest_time_seconds', 3600, 34),
            ('qso_first', 'В эфире!', 'Проведите первую радиосвязь в QSO-тренажёре «Эфир»', '📡', 'qso_completed', 1, 35),
            ('qso_10', 'Короткая волна', 'Проведите 10 радиосвязей в QSO-тренажёре «Эфир»', '🌊', 'qso_completed', 10, 36),
            ('qso_unique_25', 'Охотник за DX', 'Проведите связи с 25 разными корреспондентами в «Эфире»', '🌍', 'qso_unique_calls', 25, 37),
            ('qso_ragchew', 'Беседчик', 'Проведите 5 бесед (Ragchew) с разными корреспондентами', '💬', 'qso_ragchew_count', 5, 38),
            ('qso_clean', 'Чистый почерк', 'Проведите 5 связей без подсказок с точным приёмом ≥ 90%', '🎯', 'qso_clean_count', 5, 39)
        ");
    } catch (Throwable $e) {}

    $stmt = $pdo->query('SELECT code, title, description, icon, condition_type, condition_value FROM achievements ORDER BY sort_order ASC');
    $rows = $stmt->fetchAll();

    // Тексты достижений живут в БД на русском — единственный источник
    // истины. Для остальных языков накладываем перевод по коду, если он
    // есть; иначе молча остаётся оригинал из БД (см. api/achievements.php).
    foreach ($rows as &$row) {
        $titleKey = 'ach_def.' . $row['code'] . '.title';
        $descKey = 'ach_def.' . $row['code'] . '.desc';
        $translatedTitle = t($titleKey);
        $translatedDesc = t($descKey);
        if ($translatedTitle !== $titleKey) $row['title'] = $translatedTitle;
        if ($translatedDesc !== $descKey) $row['description'] = $translatedDesc;
    }
    unset($row);

    $out['achievements'] = $rows;
}

if (isset($want['stats'])) {
    $stmt = $pdo->query('SELECT total_sessions, total_groups, total_letters_events, total_callsigns FROM global_stats WHERE id = 1');
    $out['stats'] = $stmt->fetch();
}

if (isset($want['leaderboard'])) {
    $limit = isset($_GET['limit']) ? max(1, min((int) $_GET['limit'], 50)) : 10;

    $byXp = $pdo->prepare('
        SELECT u.id AS user_id, u.name, u.is_sponsor, u.sponsor_badge, s.xp
        FROM user_stats s JOIN users u ON u.id = s.user_id
        WHERE s.xp > 0
        ORDER BY s.xp DESC, u.id ASC
        LIMIT :limit
    ');
    $byXp->bindValue(':limit', $limit, PDO::PARAM_INT);
    $byXp->execute();

    $byStreak = $pdo->prepare('
        SELECT u.id AS user_id, u.name, u.is_sponsor, u.sponsor_badge, s.streak_count
        FROM user_stats s JOIN users u ON u.id = s.user_id
        WHERE s.streak_count > 0
        ORDER BY s.streak_count DESC, u.id ASC
        LIMIT :limit
    ');
    $byStreak->bindValue(':limit', $limit, PDO::PARAM_INT);
    $byStreak->execute();

    $me = null;
    if ($userId) {
        $meStmt = $pdo->prepare('
            SELECT u.id AS user_id, u.name, u.is_sponsor, u.sponsor_badge, s.xp, s.streak_count
            FROM user_stats s JOIN users u ON u.id = s.user_id
            WHERE s.user_id = :id
        ');
        $meStmt->execute(['id' => $userId]);
        $meRow = $meStmt->fetch();

        if ($meRow) {
            $me = [
                'user_id'       => (int) $meRow['user_id'],
                'name'          => $meRow['name'],
                'is_sponsor'         => !empty($meRow['is_sponsor']),
                'sponsor_badge'      => sponsor_badge_slug($meRow['sponsor_badge'] ?? 'crown'),
                'sponsor_badge_icon' => sponsor_badge_icon($meRow['sponsor_badge'] ?? 'crown'),
            ];

            if ((int) $meRow['xp'] > 0) {
                $rankStmt = $pdo->prepare('SELECT COUNT(*) + 1 FROM user_stats WHERE xp > :xp');
                $rankStmt->execute(['xp' => $meRow['xp']]);
                $me['xp'] = (int) $meRow['xp'];
                $me['xp_rank'] = (int) $rankStmt->fetchColumn();
            }

            if ((int) $meRow['streak_count'] > 0) {
                $rankStmt = $pdo->prepare('SELECT COUNT(*) + 1 FROM user_stats WHERE streak_count > :s');
                $rankStmt->execute(['s' => $meRow['streak_count']]);
                $me['streak_count'] = (int) $meRow['streak_count'];
                $me['streak_rank'] = (int) $rankStmt->fetchColumn();
            }
        }
    }

    $formatRows = function($rows) {
        foreach ($rows as &$r) {
            $r['user_id'] = (int) $r['user_id'];
            $r['is_sponsor'] = !empty($r['is_sponsor']);
            $r['sponsor_badge'] = sponsor_badge_slug($r['sponsor_badge'] ?? 'crown');
            $r['sponsor_badge_icon'] = sponsor_badge_icon($r['sponsor_badge'] ?? 'crown');
        }
        unset($r);
        return $rows;
    };

    $out['leaderboard'] = [
        'byXp' => $formatRows($byXp->fetchAll()),
        'byStreak' => $formatRows($byStreak->fetchAll()),
        'me' => $me,
    ];
}

if (isset($want['progress'])) {
    if (!$userId) {
        // Как и pull_progress.php — без логина это не ошибка, просто нечего
        // отдавать. Клиент (Progress.syncWithServer) отличает null от
        // отсутствия ключа тем же способом, что раньше отличал ok:false.
        $out['progress'] = null;
    } else {
        $stmt = $pdo->prepare('SELECT progress_json, updated_at FROM user_progress WHERE user_id = :id');
        $stmt->execute(['id' => $userId]);
        $row = $stmt->fetch();
        $progress = $row ? json_decode($row['progress_json'], true) : null;
        if (!is_array($progress) && $progress !== null) $progress = null;

        // Автоматически синхронизируем статус спонсора/донатера с ачивкой «Друг MorseWave»
        $suppCheck = $pdo->prepare('
            SELECT 1 FROM users WHERE id = :id AND is_sponsor = 1
            UNION
            SELECT 1 FROM donations WHERE user_id = :id2
            LIMIT 1
        ');
        $suppCheck->execute(['id' => $userId, 'id2' => $userId]);
        if ($suppCheck->fetch()) {
            if (!$progress) {
                $progress = ['stats' => ['projectSupporter' => 1], 'unlockedAchievements' => ['project_supporter']];
                grant_supporter_progress($pdo, $userId);
            } else {
                $needsSave = false;
                if (!isset($progress['stats']) || !is_array($progress['stats'])) {
                    $progress['stats'] = [];
                }
                if (empty($progress['stats']['projectSupporter'])) {
                    $progress['stats']['projectSupporter'] = 1;
                    $needsSave = true;
                }
                if (!isset($progress['unlockedAchievements']) || !is_array($progress['unlockedAchievements'])) {
                    $progress['unlockedAchievements'] = [];
                }
                if (!in_array('project_supporter', $progress['unlockedAchievements'], true)) {
                    $progress['unlockedAchievements'][] = 'project_supporter';
                    $needsSave = true;
                }
                if ($needsSave) {
                    grant_supporter_progress($pdo, $userId);
                }
            }
        }

        // Автоматически подтягиваем историю тренировок из логов XP за последние 7 дней,
        // чтобы недельная норма точно учитывала сессии, пройденные до появления trainingHistory
        if ($progress) {
            try {
                $logStmt = $pdo->prepare("
                    SELECT DATE(created_at) as log_date, details
                    FROM xp_log
                    WHERE user_id = :id
                      AND created_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
                      AND details IS NOT NULL
                ");
                $logStmt->execute(['id' => $userId]);
                $logRows = $logStmt->fetchAll(PDO::FETCH_ASSOC);
                if ($logRows) {
                    if (!isset($progress['trainingHistory']) || !is_array($progress['trainingHistory'])) {
                        $progress['trainingHistory'] = [];
                    }
                    $historyFromLogs = [];
                    foreach ($logRows as $lr) {
                        $det = json_decode($lr['details'], true);
                        if (is_array($det) && isset($det['dur']) && (int)$det['dur'] > 0) {
                            $d = $lr['log_date'];
                            $historyFromLogs[$d] = ($historyFromLogs[$d] ?? 0) + (int)$det['dur'];
                        }
                    }
                    foreach ($historyFromLogs as $d => $sec) {
                        $progress['trainingHistory'][$d] = max((int)($progress['trainingHistory'][$d] ?? 0), $sec);
                    }
                }
            } catch (Exception $e) {
                // Игнорируем ошибки при чтении логов
            }
        }

        $out['progress'] = $progress;
        $out['progress_updated_at'] = $row['updated_at'] ?? null;
    }
}

echo json_encode($out, JSON_UNESCAPED_UNICODE);
