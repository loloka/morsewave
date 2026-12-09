<?php
header('Content-Type: application/json; charset=utf-8');
require __DIR__ . '/../includes/auth.php';
require __DIR__ . '/../config/database.php';

require_admin_json($pdo);

$days = isset($_GET['days']) ? (int)$_GET['days'] : 30;
if ($days < 1) $days = 1;
if ($days > 30) $days = 30;

// Безопасные SQL-выражения для извлечения числовых метрик из JSON details
// (устойчивы к null, пустым строкам и строковым числам вроде "20")
$wpmExpr = "CASE WHEN l.details IS NOT NULL AND JSON_VALID(l.details) AND JSON_UNQUOTE(JSON_EXTRACT(l.details, '$.wpm')) REGEXP '^[0-9]+(\\.[0-9]+)?$' THEN CAST(JSON_UNQUOTE(JSON_EXTRACT(l.details, '$.wpm')) AS DECIMAL(10,2)) ELSE NULL END";
$accExpr = "CASE WHEN l.details IS NOT NULL AND JSON_VALID(l.details) AND JSON_UNQUOTE(JSON_EXTRACT(l.details, '$.acc')) REGEXP '^[0-9]+(\\.[0-9]+)?$' THEN CAST(JSON_UNQUOTE(JSON_EXTRACT(l.details, '$.acc')) AS DECIMAL(10,2)) ELSE NULL END";
$durExpr = "CASE WHEN l.details IS NOT NULL AND JSON_VALID(l.details) AND JSON_UNQUOTE(JSON_EXTRACT(l.details, '$.dur')) REGEXP '^[0-9]+(\\.[0-9]+)?$' THEN CAST(JSON_UNQUOTE(JSON_EXTRACT(l.details, '$.dur')) AS UNSIGNED) ELSE NULL END";

try {
    // 1. Общая сводка за период
    $summaryStmt = $pdo->query("
        SELECT
            COUNT(DISTINCT l.user_id) AS active_users,
            COUNT(*) AS total_sessions,
            COALESCE(SUM(l.amount), 0) AS total_xp,
            COALESCE(ROUND(AVG(l.amount)), 0) AS avg_xp,
            SUM(CASE WHEN l.amount >= 1500 THEN 1 ELSE 0 END) AS anomalies_count,
            COALESCE(SUM($durExpr), 0) AS total_dur,
            ROUND(AVG($wpmExpr), 1) AS avg_wpm,
            ROUND(AVG($accExpr), 1) AS avg_acc
        FROM xp_log l
        WHERE l.created_at >= DATE_SUB(NOW(), INTERVAL $days DAY)
    ");
    $summary = $summaryStmt->fetch(PDO::FETCH_ASSOC) ?: [];

    // 2. Распределение по режимам
    $modeStmt = $pdo->query("
        SELECT
            l.source,
            COUNT(*) AS sessions,
            COUNT(DISTINCT l.user_id) AS unique_users,
            COALESCE(SUM(l.amount), 0) AS total_xp,
            COALESCE(ROUND(AVG(l.amount)), 0) AS avg_xp,
            COALESCE(MAX(l.amount), 0) AS max_xp,
            ROUND(AVG($wpmExpr), 1) AS avg_wpm,
            ROUND(AVG($accExpr), 1) AS avg_acc,
            COALESCE(SUM($durExpr), 0) AS total_dur
        FROM xp_log l
        WHERE l.created_at >= DATE_SUB(NOW(), INTERVAL $days DAY)
        GROUP BY l.source
        ORDER BY total_xp DESC
    ");
    $byMode = $modeStmt->fetchAll(PDO::FETCH_ASSOC);

    // 3. Активность по дням
    $dayStmt = $pdo->query("
        SELECT
            DATE(l.created_at) AS day,
            COUNT(*) AS sessions,
            COUNT(DISTINCT l.user_id) AS active_users,
            COALESCE(SUM(l.amount), 0) AS total_xp
        FROM xp_log l
        WHERE l.created_at >= DATE_SUB(CURDATE(), INTERVAL " . ($days - 1) . " DAY)
        GROUP BY DATE(l.created_at)
        ORDER BY day ASC
    ");
    $dayRows = $dayStmt->fetchAll(PDO::FETCH_ASSOC);
    $dayMap = [];
    foreach ($dayRows as $r) {
        $dayMap[$r['day']] = [
            'day' => $r['day'],
            'sessions' => (int)$r['sessions'],
            'active_users' => (int)$r['active_users'],
            'total_xp' => (int)$r['total_xp'],
        ];
    }

    // Заполняем все дни периода без пропусков для ровной оси X
    $byDay = [];
    for ($i = $days - 1; $i >= 0; $i--) {
        $d = date('Y-m-d', strtotime("-$i days"));
        $byDay[] = $dayMap[$d] ?? [
            'day' => $d,
            'sessions' => 0,
            'active_users' => 0,
            'total_xp' => 0,
        ];
    }

    // 4. Сводка по пользователям (кто как тренируется)
    $usersStmt = $pdo->query("
        SELECT
            u.id,
            u.name,
            u.is_sponsor,
            u.sponsor_badge,
            u.email_verified_at,
            COALESCE(s.xp, 0) AS profile_xp,
            COALESCE(s.streak_count, 0) AS streak_count,
            COUNT(l.id) AS sessions,
            COALESCE(SUM(l.amount), 0) AS period_xp,
            COALESCE(ROUND(AVG(l.amount)), 0) AS avg_xp,
            COALESCE(MAX(l.amount), 0) AS max_xp,
            ROUND(AVG($wpmExpr), 1) AS avg_wpm,
            ROUND(MAX($wpmExpr), 1) AS max_wpm,
            ROUND(AVG($accExpr), 1) AS avg_acc,
            COALESCE(SUM($durExpr), 0) AS total_dur,
            SUM(CASE WHEN l.amount >= 1500 THEN 1 ELSE 0 END) AS anomalies,
            MAX(l.created_at) AS last_active_at
        FROM xp_log l
        INNER JOIN users u ON u.id = l.user_id
        LEFT JOIN user_stats s ON s.user_id = u.id
        WHERE l.created_at >= DATE_SUB(NOW(), INTERVAL $days DAY)
        GROUP BY u.id, u.name, u.is_sponsor, u.sponsor_badge, u.email_verified_at, s.xp, s.streak_count
        ORDER BY period_xp DESC
        LIMIT 100
    ");
    $users = $usersStmt->fetchAll(PDO::FETCH_ASSOC);

    // Разбивка режимов по каждому юзеру одним запросом
    $userModesStmt = $pdo->query("
        SELECT
            l.user_id,
            l.source,
            COUNT(*) AS sessions,
            COALESCE(SUM(l.amount), 0) AS xp
        FROM xp_log l
        WHERE l.created_at >= DATE_SUB(NOW(), INTERVAL $days DAY)
        GROUP BY l.user_id, l.source
        ORDER BY xp DESC
    ");
    $userModesMap = [];
    foreach ($userModesStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $uid = (int)$row['user_id'];
        if (!isset($userModesMap[$uid])) {
            $userModesMap[$uid] = [];
        }
        $userModesMap[$uid][] = [
            'source' => $row['source'],
            'sessions' => (int)$row['sessions'],
            'xp' => (int)$row['xp'],
        ];
    }

    require_once __DIR__ . '/../includes/online.php';
    $onlineMap = mw_get_online_users(600);
    $nowTs = time();

    foreach ($users as &$u) {
        $uid = (int)$u['id'];
        $u['id'] = $uid;
        $u['is_sponsor'] = (int)$u['is_sponsor'];
        $u['profile_xp'] = (int)$u['profile_xp'];
        $u['streak_count'] = (int)$u['streak_count'];
        $u['sessions'] = (int)$u['sessions'];
        $u['period_xp'] = (int)$u['period_xp'];
        $u['avg_xp'] = (int)$u['avg_xp'];
        $u['max_xp'] = (int)$u['max_xp'];
        $u['total_dur'] = (int)$u['total_dur'];
        $u['anomalies'] = (int)$u['anomalies'];
        $u['modes'] = $userModesMap[$uid] ?? [];
        $u['is_online'] = isset($onlineMap[$uid]);
        $u['online_ago_sec'] = isset($onlineMap[$uid]) ? max(0, $nowTs - $onlineMap[$uid]) : null;
    }
    unset($u);

    echo json_encode([
        'ok' => true,
        'days' => $days,
        'summary' => [
            'active_users' => (int)($summary['active_users'] ?? 0),
            'online_now' => count($onlineMap),
            'total_sessions' => (int)($summary['total_sessions'] ?? 0),
            'total_xp' => (int)($summary['total_xp'] ?? 0),
            'avg_xp' => (int)($summary['avg_xp'] ?? 0),
            'anomalies_count' => (int)($summary['anomalies_count'] ?? 0),
            'total_dur' => (int)($summary['total_dur'] ?? 0),
            'avg_wpm' => $summary['avg_wpm'] !== null ? (float)$summary['avg_wpm'] : null,
            'avg_acc' => $summary['avg_acc'] !== null ? (float)$summary['avg_acc'] : null,
        ],
        'by_mode' => $byMode,
        'by_day' => $byDay,
        'users' => $users,
    ], JSON_UNESCAPED_UNICODE);

} catch (PDOException $e) {
    if (strpos($e->getMessage(), 'Base table or view not found') !== false) {
        echo json_encode([
            'ok' => true,
            'days' => $days,
            'summary' => [
                'active_users' => 0,
                'total_sessions' => 0,
                'total_xp' => 0,
                'avg_xp' => 0,
                'anomalies_count' => 0,
                'total_dur' => 0,
                'avg_wpm' => null,
                'avg_acc' => null,
            ],
            'by_mode' => [],
            'by_day' => [],
            'users' => [],
        ]);
    } else {
        http_response_code(500);
        echo json_encode(['error' => 'Database error']);
    }
}
