<?php
header('Content-Type: application/json; charset=utf-8');
require __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/donation_service.php';
ensure_donation_tables($pdo);

require_admin_json($pdo);

try {
            $sort = $_GET['sort'] ?? 'date_desc';
        $orderBy = 'u.created_at DESC';
        if ($sort === 'xp_desc') {
            $orderBy = 's.xp DESC, u.created_at DESC';
        } elseif ($sort === 'active_desc') {
            $orderBy = 'last_active_at DESC, u.created_at DESC';
        }

        $stmt = $pdo->query("
            SELECT u.id, u.name, u.email, u.email_verified_at, u.created_at, u.is_admin, u.is_sponsor, u.sponsor_at, u.sponsor_badge,
                   s.xp, s.streak_count,
                   (SELECT MAX(created_at) FROM xp_log WHERE user_id = u.id) as last_active_at,
                   EXISTS(
                       SELECT 1 FROM xp_log 
                       WHERE user_id = u.id 
                         AND amount >= 1500 
                         AND created_at >= DATE_SUB(NOW(), INTERVAL 1 DAY)
                   ) as recent_anomalies
            FROM users u
            LEFT JOIN user_stats s ON s.user_id = u.id
            ORDER BY $orderBy
        ");
    $users = $stmt->fetchAll();
} catch (PDOException $e) {
    if (strpos($e->getMessage(), 'Base table or view not found') !== false) {
        // Fallback если таблица xp_log еще не создана
                $sort = $_GET['sort'] ?? 'date_desc';
        $orderBy = 'u.created_at DESC';
        if ($sort === 'xp_desc') {
            $orderBy = 's.xp DESC, u.created_at DESC';
        } elseif ($sort === 'active_desc') {
            $orderBy = 'last_active_at DESC, u.created_at DESC';
        }

        $stmt = $pdo->query("
            SELECT u.id, u.name, u.email, u.email_verified_at, u.created_at, u.is_admin, u.is_sponsor, u.sponsor_at, u.sponsor_badge,
                   s.xp, s.streak_count,
                   u.created_at as last_active_at,
                   0 as recent_anomalies
            FROM users u
            LEFT JOIN user_stats s ON s.user_id = u.id
            ORDER BY $orderBy
        ");
        $users = $stmt->fetchAll();
    } else {
        throw $e;
    }
}

require_once __DIR__ . '/../includes/online.php';
$onlineMap = mw_get_online_users(600);
$nowTs = time();
foreach ($users as &$u) {
    $uid = (int)$u['id'];
    if (isset($onlineMap[$uid])) {
        $u['is_online'] = true;
        $u['online_ago_sec'] = max(0, $nowTs - $onlineMap[$uid]);
    } else {
        $u['is_online'] = false;
        $u['online_ago_sec'] = null;
    }
}
unset($u);

echo json_encode(['users' => $users], JSON_UNESCAPED_UNICODE);
