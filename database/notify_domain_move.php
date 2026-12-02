<?php
/**
 * Одноразовая сервисная рассылка подтверждённым пользователям о переезде
 * MorseWave с morse.r9old.ru на morsewave.ru (через Resend API).
 *
 * Только CLI! Защита от случайного запуска: по умолчанию работает в --dry-run.
 *
 * Примеры запуска:
 *   php database/notify_domain_move.php --test-email=you@example.com
 *   php database/notify_domain_move.php --days=14 --dry-run
 *   php database/notify_domain_move.php --days=14 --limit=90 --send
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("CLI only\n");
}

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../includes/resend_mailer.php';
require_once __DIR__ . '/../includes/mailer.php';

function parse_cli_options($argv) {
    $opts = array(
        'send' => false,
        'days' => 14,
        'limit' => 90,
        'testEmail' => null,
        'testName' => 'Радист',
    );

    foreach (array_slice($argv, 1) as $arg) {
        if ($arg === '--send') {
            $opts['send'] = true;
        } elseif ($arg === '--dry-run') {
            $opts['send'] = false;
        } elseif (strpos($arg, '--days=') === 0) {
            $opts['days'] = max(0, (int) substr($arg, 7));
        } elseif (strpos($arg, '--limit=') === 0) {
            $opts['limit'] = max(1, (int) substr($arg, 8));
        } elseif (strpos($arg, '--test-email=') === 0) {
            $opts['testEmail'] = trim(substr($arg, 13));
        } elseif (strpos($arg, '--test-name=') === 0) {
            $opts['testName'] = trim(substr($arg, 12));
        }
    }
    return $opts;
}

function mask_email($email) {
    $parts = explode('@', $email, 2);
    if (count($parts) !== 2) {
        return '***';
    }
    $local = $parts[0];
    $prefix = function_exists('mb_substr') ? mb_substr($local, 0, 2, 'UTF-8') : substr($local, 0, 2);
    return $prefix . '***@' . $parts[1];
}

function load_sent_ids($logFile) {
    $sent = array();
    if (!is_file($logFile)) {
        return $sent;
    }
    $lines = file($logFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if (!$lines) {
        return $sent;
    }
    foreach ($lines as $line) {
        if (preg_match('/^(\d+)\t/', $line, $m)) {
            $sent[(int) $m[1]] = true;
        }
    }
    return $sent;
}

function render_domain_move_email_html($name) {
    $safeName = htmlspecialchars($name ?: 'Радист', ENT_QUOTES, 'UTF-8');
    $targetUrl = 'https://morsewave.ru';

    return <<<HTML
<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MorseWave переезжает на morsewave.ru</title>
</head>
<body style="margin:0; padding:0; background-color:#0d0f11;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0d0f11; padding:32px 16px;">
  <tr>
    <td align="center">
      <table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px; width:100%; background-color:#16191c; border:1px solid #262b30; border-radius:14px; overflow:hidden;">

        <tr>
          <td style="padding:28px 32px 0 32px;">
            <div style="font-family:'JetBrains Mono',Consolas,monospace; font-size:13px; letter-spacing:0.05em; color:#e8a33d;">·−· −−−−· −−− · QSY</div>
            <div style="font-family:Arial,Helvetica,sans-serif; font-weight:700; font-size:20px; color:#eae6df; margin-top:4px;">
              R9O <span style="font-weight:500; font-size:11px; letter-spacing:0.08em; color:#8b9198; text-transform:uppercase;">MorseWave</span>
            </div>
          </td>
        </tr>

        <tr>
          <td style="padding:24px 32px 8px 32px; font-family:Arial,Helvetica,sans-serif; color:#eae6df;">
            <h1 style="font-size:20px; margin:0 0 12px 0; color:#eae6df;">Привет, {$safeName}!</h1>
            <p style="font-size:15px; line-height:1.6; color:#b6bcc2; margin:0 0 14px 0;">
              Вы регистрировались в тренажёре азбуки Морзе <strong style="color:#eae6df;">MorseWave</strong> (раньше он работал по адресу <span style="color:#8b9198;">morse.r9old.ru</span>).
            </p>
            <p style="font-size:15px; line-height:1.6; color:#b6bcc2; margin:0 0 14px 0;">
              Проект переехал на новый постоянный домен — <strong style="color:#4fd8c4;">morsewave.ru</strong>. Старый адрес скоро закроется, поэтому обновите закладку в браузере.
            </p>
            <p style="font-size:14px; line-height:1.6; color:#8b9198; margin:0 0 18px 0;">
              Ваш аккаунт и сохранённый прогресс уже ждут на новом домене — достаточно войти в профиль под своим логином и паролем. А если часть тренировок осталась локально в браузере на старом сайте, на главной <span style="color:#eae6df;">morse.r9old.ru</span> есть кнопка переноса прогресса в один клик.
            </p>

            <div style="background-color:#121518; border:1px solid #262b30; border-radius:10px; padding:14px 16px; margin:0 0 22px 0;">
              <div style="font-size:13px; font-weight:700; color:#e8a33d; margin-bottom:8px;">Что нового появилось в тренажёре:</div>
              <div style="font-size:13px; line-height:1.6; color:#b6bcc2;">
                • <strong style="color:#eae6df;">Курс ДОСААФ</strong> — 7 ступеней с напевами, зачётами и классностью радиста<br>
                • <strong style="color:#eae6df;">50 000+ реальных позывных</strong> — контесты с пайлапами и скоростной спринт<br>
                • <strong style="color:#eae6df;">Аркады «Вторжение I и II»</strong> и поддержка реального телеграфного ключа
              </div>
            </div>
          </td>
        </tr>

        <tr>
          <td style="padding:0 32px 24px 32px;" align="center">
            <a href="{$targetUrl}" target="_blank" rel="noopener"
               style="display:inline-block; background-color:#e8a33d; color:#1a1200; font-family:Arial,Helvetica,sans-serif; font-weight:700; font-size:15px; text-decoration:none; padding:13px 28px; border-radius:8px;">
              Перейти на morsewave.ru
            </a>
          </td>
        </tr>

        <tr>
          <td style="padding:0 32px 22px 32px; font-family:Arial,Helvetica,sans-serif;">
            <p style="font-size:13px; line-height:1.5; color:#8b9198; margin:0;">
              73 и приятных тренировок!<br>
              Автор MorseWave (R9OGL)
            </p>
          </td>
        </tr>

        <tr>
          <td style="padding:16px 32px; background-color:#0d0f11; border-top:1px solid #262b30; font-family:Arial,Helvetica,sans-serif;">
            <p style="font-size:11.5px; line-height:1.55; color:#565c62; margin:0;">
              Это разовое сервисное уведомление о смене домена — рекламных рассылок мы не делаем. По любым вопросам или для удаления аккаунта пишите на <a href="mailto:morse@r9o.ru" style="color:#8b9198;">morse@r9o.ru</a>.<br>
              — MorseWave · <a href="{$targetUrl}" style="color:#8b9198;">morsewave.ru</a>
            </p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>
HTML;
}

function render_domain_move_email_text($name) {
    $safeName = $name ?: 'Радист';
    return "Привет, {$safeName}!\n\n"
        . "Вы регистрировались в тренажёре азбуки Морзе MorseWave (раньше — morse.r9old.ru).\n"
        . "Проект переехал на новый постоянный домен: https://morsewave.ru\n"
        . "Старый адрес скоро закроется, поэтому сохраните новую ссылку в закладках.\n\n"
        . "Ваш аккаунт и сохранённый прогресс уже доступны на morsewave.ru — просто войдите в профиль под своим логином и паролем.\n"
        . "Если часть тренировок осталась в браузере на старом сайте, на главной morse.r9old.ru есть кнопка переноса прогресса в один клик.\n\n"
        . "Что нового появилось в тренажёре:\n"
        . "- Курс ДОСААФ (7 ступеней с напевами, зачётами и классностью радиста)\n"
        . "- 50 000+ реальных позывных, контесты с пайлапами и скоростной спринт\n"
        . "- Аркады «Вторжение I и II» и поддержка реального телеграфного ключа\n\n"
        . "73 и приятных тренировок!\n"
        . "Автор MorseWave (R9OGL)\n\n"
        . "---\n"
        . "Это разовое сервисное уведомление о смене домена, рекламных рассылок мы не делаем.\n"
        . "Вопросы и удаление аккаунта: morse@r9o.ru\n"
        . "— MorseWave (morsewave.ru)";
}

$opts = parse_cli_options($argv);
$config = load_mail_config();
if (!$config) {
    fwrite(STDERR, "Ошибка: config/mail.php не найден или не настроен.\n");
    exit(1);
}

$subject = 'MorseWave переезжает на новый адрес — morsewave.ru';

if ($opts['testEmail'] !== null) {
    if (!filter_var($opts['testEmail'], FILTER_VALIDATE_EMAIL)) {
        fwrite(STDERR, "Некорректный e-mail: {$opts['testEmail']}\n");
        exit(1);
    }
    $html = render_domain_move_email_html($opts['testName']);
    $text = render_domain_move_email_text($opts['testName']);
    $res = send_via_resend($config, $opts['testEmail'], $subject, $text, $html);
    if ($res['success']) {
        echo "OK: тестовое письмо отправлено с {$config['from_email']} на " . mask_email($opts['testEmail']) . "\n";
        exit(0);
    }
    fwrite(STDERR, "FAIL: {$res['error']}\n");
    exit(1);
}

$logFile = __DIR__ . '/../storage/domain_move_sent.log';
$sentIds = load_sent_ids($logFile);

$whereActivity = '';
if ($opts['days'] > 0) {
    $daysInt = (int) $opts['days'];
    $whereActivity = " AND GREATEST(u.created_at, COALESCE(s.updated_at, u.created_at), COALESCE(p.updated_at, u.created_at)) < NOW() - INTERVAL {$daysInt} DAY";
}

$sql = "SELECT u.id, u.name, u.email, u.created_at,
        GREATEST(u.created_at, COALESCE(s.updated_at, u.created_at), COALESCE(p.updated_at, u.created_at)) AS last_seen
        FROM users u
        LEFT JOIN user_stats s ON s.user_id = u.id
        LEFT JOIN user_progress p ON p.user_id = u.id
        WHERE u.email_verified_at IS NOT NULL {$whereActivity}
        ORDER BY u.id ASC";

$rows = $pdo->query($sql)->fetchAll(PDO::FETCH_ASSOC);
$candidates = array();
foreach ($rows as $row) {
    if (!isset($sentIds[(int) $row['id']]) && filter_var($row['email'], FILTER_VALIDATE_EMAIL)) {
        $candidates[] = $row;
    }
}

$totalCandidates = count($candidates);
$batch = array_slice($candidates, 0, $opts['limit']);
$modeLabel = $opts['send'] ? 'SEND' : 'DRY-RUN';

echo "Режим: {$modeLabel} | Отправитель: {$config['from_email']} | Порог неактивности: {$opts['days']} дн.\n";
echo "Подтверждённых к отправке (ещё не получали): {$totalCandidates} | В текущем запуске (limit={$opts['limit']}): " . count($batch) . "\n";

if (!$opts['send']) {
    foreach (array_slice($batch, 0, 10) as $row) {
        echo sprintf("  #%d | %s | %s | last=%s\n", $row['id'], $row['name'], mask_email($row['email']), $row['last_seen']);
    }
    if (count($batch) > 10) {
        echo "  ... и ещё " . (count($batch) - 10) . "\n";
    }
    echo "Для реальной отправки добавьте флаг --send\n";
    exit(0);
}

$sentCount = 0;
$failCount = 0;

foreach ($batch as $idx => $row) {
    $uid = (int) $row['id'];
    $html = render_domain_move_email_html($row['name']);
    $text = render_domain_move_email_text($row['name']);
    $res = send_via_resend($config, $row['email'], $subject, $text, $html);

    if ($res['success']) {
        $sentCount++;
        $line = sprintf("%d\t%s\t%s\n", $uid, gmdate('Y-m-d\TH:i:s\Z'), mask_email($row['email']));
        file_put_contents($logFile, $line, FILE_APPEND | LOCK_EX);
        echo sprintf("[%d/%d] SENT #%d (%s)\n", $idx + 1, count($batch), $uid, mask_email($row['email']));
    } else {
        $failCount++;
        fwrite(STDERR, sprintf("[%d/%d] FAIL #%d (%s): %s\n", $idx + 1, count($batch), $uid, mask_email($row['email']), $res['error']));
        if (strpos($res['error'], 'код 429') !== false || strpos($res['error'], 'код 403') !== false) {
            fwrite(STDERR, "Остановка рассылки из-за ограничения API Resend.\n");
            break;
        }
    }

    if ($idx + 1 < count($batch)) {
        usleep(650000);
    }
}

echo "Итого: отправлено {$sentCount}, ошибок {$failCount}.\n";
