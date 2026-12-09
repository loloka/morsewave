<?php
/**
 * Простая авторизация на PHP-сессиях. Никаких фреймворков — только
 * session_start() + password_hash()/password_verify(). Основной прогресс
 * пользователя по-прежнему в localStorage; аккаунт нужен только для
 * витрины лидеров и (в перспективе) синхронизации между устройствами.
 */

if (session_status() === PHP_SESSION_NONE) {
    // 30 дней — и для куки, и для срока жизни серверного файла сессии.
    $sessionLifetime = 60 * 60 * 24 * 30;
    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (!empty($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');

    // На шаред-хостингах (ISPmanager / SmartApe и др.) директивы
    // session.save_path и session.gc_maxlifetime часто зафиксированы через
    // php_admin_value в пуле PHP-FPM — тогда ini_set() тихо игнорируется,
    // сессии улетают в системный mod-tmp, а системный крон сносит их каждые
    // несколько часов, разлогинивая пользователей при живой 30-дневной куке.
    // Свой SessionHandlerInterface полностью обходит php_admin_value и держит
    // файлы сессий строго в storage/sessions ровно 30 дней.
    $sessionDir = __DIR__ . '/../storage/sessions';
    if (!is_dir($sessionDir)) {
        @mkdir($sessionDir, 0700, true);
    }

    if (is_dir($sessionDir) && is_writable($sessionDir)) {
        $fallbackDir = (string) session_save_path();
        if (strpos($fallbackDir, ';') !== false) {
            $parts = explode(';', $fallbackDir);
            $fallbackDir = end($parts);
        }

        $handler = new class($sessionDir, $fallbackDir, $sessionLifetime) implements SessionHandlerInterface {
            private string $dir;
            private string $fallbackDir;
            private int $lifetime;
            /** @var resource|null */
            private $lockFp = null;
            private string $lockPath = '';

            public function __construct(string $dir, string $fallbackDir, int $lifetime) {
                $this->dir = rtrim($dir, '/\\');
                $this->fallbackDir = rtrim($fallbackDir, '/\\');
                $this->lifetime = $lifetime;
            }

            private function filePath(string $id): string {
                $safe = preg_replace('/[^a-zA-Z0-9,-]/', '', $id);
                return $this->dir . DIRECTORY_SEPARATOR . 'sess_' . $safe;
            }

            public function open(string $path, string $name): bool {
                return is_dir($this->dir) && is_writable($this->dir);
            }

            public function close(): bool {
                if (is_resource($this->lockFp)) {
                    @flock($this->lockFp, LOCK_UN);
                    @fclose($this->lockFp);
                    $this->lockFp = null;
                    $this->lockPath = '';
                }
                return true;
            }

            public function read(string $id): string|false {
                $path = $this->filePath($id);
                // Мягкая миграция: если сессия ещё лежит в старом системном
                // каталоге (mod-tmp), переносим её при первом чтении без разлогина.
                if (!is_file($path) && $this->fallbackDir !== '' && $this->fallbackDir !== $this->dir) {
                    $safe = preg_replace('/[^a-zA-Z0-9,-]/', '', $id);
                    $legacyPath = $this->fallbackDir . DIRECTORY_SEPARATOR . 'sess_' . $safe;
                    if (is_file($legacyPath) && is_readable($legacyPath)) {
                        $legacyData = @file_get_contents($legacyPath);
                        if (is_string($legacyData) && $legacyData !== '') {
                            @file_put_contents($path, $legacyData, LOCK_EX);
                            @chmod($path, 0600);
                        }
                    }
                }

                $fp = @fopen($path, 'c+b');
                if (!$fp) {
                    return '';
                }
                @chmod($path, 0600);
                @flock($fp, LOCK_EX);
                $this->lockFp = $fp;
                $this->lockPath = $path;

                $data = stream_get_contents($fp);
                // Обновляем mtime не чаще раза в час, чтобы скользящий 30-дневный
                // TTL на диске продлевался даже при session.lazy_write = On.
                if (is_string($data) && $data !== '' && @filemtime($path) < time() - 3600) {
                    @touch($path);
                }
                return is_string($data) ? $data : '';
            }

            public function write(string $id, string $data): bool {
                $path = $this->filePath($id);
                if (is_resource($this->lockFp) && $this->lockPath === $path) {
                    rewind($this->lockFp);
                    ftruncate($this->lockFp, 0);
                    $written = fwrite($this->lockFp, $data);
                    fflush($this->lockFp);
                    return $written !== false;
                }
                $ok = @file_put_contents($path, $data, LOCK_EX) !== false;
                if ($ok) @chmod($path, 0600);
                return $ok;
            }

            public function destroy(string $id): bool {
                $path = $this->filePath($id);
                $this->close();
                if (is_file($path)) {
                    @unlink($path);
                }
                return true;
            }

            public function gc(int $max_lifetime): int|false {
                $ttl = max($max_lifetime, $this->lifetime);
                $cutoff = time() - $ttl;
                $deleted = 0;
                $files = @glob($this->dir . DIRECTORY_SEPARATOR . 'sess_*');
                if (!is_array($files)) {
                    return 0;
                }
                foreach ($files as $file) {
                    if (is_file($file) && @filemtime($file) < $cutoff) {
                        if (@unlink($file)) {
                            $deleted++;
                        }
                    }
                }
                return $deleted;
            }
        };

        session_set_save_handler($handler, true);
    }
    @ini_set('session.gc_maxlifetime', (string) $sessionLifetime);

    session_set_cookie_params([
        'lifetime' => $sessionLifetime, // кука живёт 30 дней, а не до закрытия браузера
        'path' => '/',
        'secure' => $isHttps,   // кука уходит только по HTTPS, если сайт на HTTPS
        'httponly' => true,     // недоступна из JS — базовая защита от XSS-кражи сессии
        'samesite' => 'Lax',    // базовая защита от CSRF
    ]);
    session_start();

    // «Скользящее» продление: у залогиненного пользователя на каждом заходе
    // сдвигаем срок куки вперёд, чтобы активный человек не разлогинивался
    // ровно через 30 дней от момента входа, а только после 30 дней БЕЗ визитов.
    if (!empty($_SESSION['user_id'])) {
        setcookie(session_name(), session_id(), [
            'expires' => time() + $sessionLifetime,
            'path' => '/',
            'secure' => $isHttps,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }
}

require_once __DIR__ . '/../config/database.php';

function mw_is_https(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (!empty($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');
}

function mw_remember_secret(): string {
    return hash('sha256', (string)($GLOBALS['DB_PASS'] ?? '') . '|' . (string)($GLOBALS['DB_NAME'] ?? '') . '|mw_remember_v1');
}

function mw_issue_remember_cookie($pdo, int $userId, ?string $passwordHash = null): void {
    if (headers_sent() || $userId <= 0 || !$pdo) return;
    if ($passwordHash === null) {
        try {
            $stmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = :id');
            $stmt->execute(['id' => $userId]);
            $passwordHash = (string) ($stmt->fetchColumn() ?: '');
        } catch (Throwable $e) {
            return;
        }
    }
    if ($passwordHash === '') return;

    $lifetime = 60 * 60 * 24 * 30;
    $expires = time() + $lifetime;
    $payload = $userId . '.' . $expires;
    $sig = hash_hmac('sha256', $payload . '.' . substr($passwordHash, 0, 24), mw_remember_secret());

    setcookie('mw_remember', $payload . '.' . $sig, [
        'expires' => $expires,
        'path' => '/',
        'secure' => mw_is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

function mw_clear_remember_cookie(): void {
    if (headers_sent()) return;
    setcookie('mw_remember', '', [
        'expires' => time() - 42000,
        'path' => '/',
        'secure' => mw_is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    unset($_COOKIE['mw_remember']);
}

// Если хостинг почистил серверный файл сессии (например, системный mod-tmp),
// бесшовно восстанавливаем $_SESSION['user_id'] из подписанной HMAC-куки
// mw_remember (привязанной к password_hash — смена пароля сбрасывает все куки).
if (isset($pdo) && $pdo instanceof PDO) {
    if (empty($_SESSION['user_id']) && !empty($_COOKIE['mw_remember'])) {
        $parts = explode('.', (string) $_COOKIE['mw_remember']);
        if (count($parts) === 3 && ctype_digit($parts[0]) && ctype_digit($parts[1])) {
            $uid = (int) $parts[0];
            $exp = (int) $parts[1];
            $sig = $parts[2];
            if ($uid > 0 && $exp > time()) {
                try {
                    $stmt = $pdo->prepare('SELECT id, password_hash FROM users WHERE id = :id');
                    $stmt->execute(['id' => $uid]);
                    $row = $stmt->fetch();
                    if ($row && !empty($row['password_hash'])) {
                        $expected = hash_hmac('sha256', $uid . '.' . $exp . '.' . substr($row['password_hash'], 0, 24), mw_remember_secret());
                        if (hash_equals($expected, $sig)) {
                            $_SESSION['user_id'] = (int) $row['id'];
                            // Скользящее продление куки, если до истечения меньше 29 дней
                            if ($exp < time() + 60 * 60 * 24 * 29) {
                                mw_issue_remember_cookie($pdo, (int) $row['id'], $row['password_hash']);
                            }
                        } else {
                            mw_clear_remember_cookie();
                        }
                    } else {
                        mw_clear_remember_cookie();
                    }
                } catch (Throwable $e) {
                    // не ломаем запрос при временной проблеме БД
                }
            } else {
                mw_clear_remember_cookie();
            }
        } else {
            mw_clear_remember_cookie();
        }
    } elseif (!empty($_SESSION['user_id']) && empty($_COOKIE['mw_remember'])) {
        // Автовыдача remember-куки уже залогиненным пользователям на первом же визите
        mw_issue_remember_cookie($pdo, (int) $_SESSION['user_id']);
    }
}

function current_user_id() {
    return $_SESSION['user_id'] ?? null;
}

function current_user($pdo) {
    $id = current_user_id();
    if (!$id) return null;
    try {
        $stmt = $pdo->prepare('SELECT id, name, email, email_verified_at, created_at, is_admin, is_sponsor, sponsor_at, sponsor_badge FROM users WHERE id = :id');
        $stmt->execute(['id' => $id]);
        $user = $stmt->fetch();
    } catch (Throwable $e) {
        $stmt = $pdo->prepare('SELECT id, name, email, email_verified_at, created_at, is_admin, is_sponsor, sponsor_at FROM users WHERE id = :id');
        $stmt->execute(['id' => $id]);
        $user = $stmt->fetch();
        if ($user) $user['sponsor_badge'] = '👑';
    }
    if ($user && !isset($user['sponsor_badge'])) {
        $user['sponsor_badge'] = '👑';
    }
    return $user ?: null;
}

function is_sponsor_user($user) {
    return $user && !empty($user['is_sponsor']);
}

function require_login_json() {
    if (!current_user_id()) {
        require_once __DIR__ . '/i18n.php';
        http_response_code(401);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['error' => t('api.account.need_login')]);
        exit;
    }
}

// Админ определяется флагом is_admin в таблице users (раньше был жёстко
// зашит e-mail — но так нельзя было передать права другому аккаунту и снять
// со старого). Права выдаются/снимаются из админки (api/admin_set_admin.php),
// а на пустой базе первый зарегистрированный аккаунт становится админом
// автоматически (api/register.php) — чтобы было кому раздать права.
function is_admin_user($user) {
    return $user && !empty($user['is_admin']);
}

function require_admin_json($pdo) {
    $user = current_user($pdo);
    if (!is_admin_user($user)) {
        require_once __DIR__ . '/i18n.php';
        http_response_code(403);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['error' => t('auth.admin_only')]);
        exit;
    }
    return $user;
}
