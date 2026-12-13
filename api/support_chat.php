<?php
header('Content-Type: application/json; charset=utf-8');
require __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/i18n.php';
require_once __DIR__ . '/../includes/donation_service.php';

require_login_json();

$currentUserId = current_user_id();
$currentUser = current_user($pdo);
$isAdmin = is_admin_user($currentUser);
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    // Если админ запрашивает переписку конкретного пользователя
    if ($isAdmin && isset($_GET['user_id'])) {
        $targetUserId = (int) $_GET['user_id'];
        $messages = get_user_support_messages($pdo, $targetUserId);
        mark_messages_read($pdo, $targetUserId, 'admin');

        // Информация о пользователе
        $uStmt = $pdo->prepare("SELECT id, name, email, is_sponsor FROM users WHERE id = :id");
        $uStmt->execute(['id' => $targetUserId]);
        $targetUser = $uStmt->fetch();

        echo json_encode([
            'user'     => $targetUser,
            'messages' => $messages,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // Обычный пользователь (или админ для своего личного чата)
    $messages = get_user_support_messages($pdo, $currentUserId);
    mark_messages_read($pdo, $currentUserId, 'user');

    echo json_encode([
        'messages'   => $messages,
        'is_sponsor' => is_sponsor_user($currentUser),
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($method === 'POST') {
    $contentType = $_SERVER['CONTENT_TYPE'] ?? '';
    $isMultipart = stripos($contentType, 'multipart/form-data') !== false;

    if ($isMultipart) {
        $message = trim($_POST['message'] ?? '');
        $targetUserIdInput = $_POST['user_id'] ?? null;
    } else {
        $input = json_decode(file_get_contents('php://input'), true) ?? [];
        $message = trim($input['message'] ?? '');
        $targetUserIdInput = $input['user_id'] ?? null;
    }

    $attachmentFilename = null;
    if (!empty($_FILES['image']) && $_FILES['image']['error'] !== UPLOAD_ERR_NO_FILE) {
        $file = $_FILES['image'];
        if ($file['error'] !== UPLOAD_ERR_OK) {
            http_response_code(422);
            echo json_encode(['error' => 'Ошибка загрузки изображения (код ' . (int)$file['error'] . ')']);
            exit;
        }
        $maxBytes = 5 * 1024 * 1024;
        if ($file['size'] <= 0 || $file['size'] > $maxBytes) {
            http_response_code(422);
            echo json_encode(['error' => 'Размер изображения должен быть до 5 МБ']);
            exit;
        }
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->file($file['tmp_name']);
        $allowed = [
            'image/jpeg' => 'jpg',
            'image/png'  => 'png',
            'image/webp' => 'webp',
            'image/gif'  => 'gif',
        ];
        if (!isset($allowed[$mime])) {
            http_response_code(422);
            echo json_encode(['error' => 'Поддерживаются только изображения JPG, PNG, WebP и GIF']);
            exit;
        }
        $uploadDir = __DIR__ . '/../storage/chat_uploads';
        if (!is_dir($uploadDir)) {
            @mkdir($uploadDir, 0755, true);
        }
        $attachmentFilename = bin2hex(random_bytes(16)) . '.' . $allowed[$mime];
        $destPath = $uploadDir . '/' . $attachmentFilename;
        if (!move_uploaded_file($file['tmp_name'], $destPath)) {
            http_response_code(500);
            echo json_encode(['error' => 'Не удалось сохранить изображение']);
            exit;
        }
    }

    if ($message === '' && $attachmentFilename === null) {
        http_response_code(422);
        echo json_encode(['error' => t('chat.empty_message')]);
        exit;
    }

    if ($isAdmin && !empty($targetUserIdInput)) {
        // Админ пишет в тред конкретного пользователя
        $targetUserId = (int) $targetUserIdInput;
        $msgId = send_support_message($pdo, $targetUserId, 'admin', $message, $attachmentFilename);
        echo json_encode(['ok' => true, 'id' => $msgId, 'sender_type' => 'admin']);
        exit;
    }

    // Пользователь пишет админу
    $msgId = send_support_message($pdo, $currentUserId, 'user', $message, $attachmentFilename);
    echo json_encode(['ok' => true, 'id' => $msgId, 'sender_type' => 'user']);
    exit;
}

http_response_code(405);
echo json_encode(['error' => t('api.method_not_allowed')]);
