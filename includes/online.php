<?php
/**
 * Лёгкий трекер «кто сейчас онлайн» для админки и аналитики.
 * Хранится в storage/online.json (закрыт .htaccess), без миграций и лишних
 * UPDATE в MySQL на каждом открытии страницы.
 */

function mw_online_file_path(): string {
    return __DIR__ . '/../storage/online.json';
}

function mw_mark_user_online(int $userId): void {
    if ($userId <= 0) return;
    $path = mw_online_file_path();
    $dir = dirname($path);
    if (!is_dir($dir) || !is_writable($dir)) return;

    $fp = @fopen($path, 'c+b');
    if (!$fp) return;
    if (!@flock($fp, LOCK_EX)) {
        @fclose($fp);
        return;
    }

    $raw = stream_get_contents($fp);
    $map = (is_string($raw) && $raw !== '') ? json_decode($raw, true) : [];
    if (!is_array($map)) $map = [];

    $now = time();
    $cutoff = $now - 900; // держим последние 15 минут
    foreach ($map as $uid => $ts) {
        if (!is_numeric($ts) || (int)$ts < $cutoff) {
            unset($map[$uid]);
        }
    }
    $map[(string)$userId] = $now;

    rewind($fp);
    ftruncate($fp, 0);
    fwrite($fp, json_encode($map));
    fflush($fp);
    @flock($fp, LOCK_UN);
    @fclose($fp);
}

/**
 * Возвращает массив [user_id => last_seen_unix_ts] для пользователей,
 * активных за последние $ttlSeconds (по умолчанию 10 минут).
 */
function mw_get_online_users(int $ttlSeconds = 600): array {
    $path = mw_online_file_path();
    if (!is_file($path) || !is_readable($path)) return [];
    $raw = @file_get_contents($path);
    if (!is_string($raw) || $raw === '') return [];
    $map = json_decode($raw, true);
    if (!is_array($map)) return [];

    $cutoff = time() - $ttlSeconds;
    $out = [];
    foreach ($map as $uid => $ts) {
        $id = (int)$uid;
        $t = (int)$ts;
        if ($id > 0 && $t >= $cutoff) {
            $out[$id] = $t;
        }
    }
    return $out;
}
