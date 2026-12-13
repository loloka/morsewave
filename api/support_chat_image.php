<?php
require __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/donation_service.php';

if (!current_user_id()) {
    http_response_code(401);
    exit('Unauthorized');
}

$msgId = isset($_GET['id']) ? (int) $_GET['id'] : 0;
if ($msgId <= 0) {
    http_response_code(400);
    exit('Bad request');
}

$currentUserId = current_user_id();
$currentUser = current_user($pdo);
$isAdmin = is_admin_user($currentUser);

ensure_donation_tables($pdo);
$stmt = $pdo->prepare("SELECT user_id, attachment_path FROM support_messages WHERE id = :id LIMIT 1");
$stmt->execute(['id' => $msgId]);
$row = $stmt->fetch();

if (!$row || empty($row['attachment_path'])) {
    http_response_code(404);
    exit('Not found');
}

if (!$isAdmin && (int) $row['user_id'] !== $currentUserId) {
    http_response_code(403);
    exit('Forbidden');
}

$filename = basename($row['attachment_path']);
$filePath = __DIR__ . '/../storage/chat_uploads/' . $filename;
if (!is_file($filePath)) {
    http_response_code(404);
    exit('File not found');
}

$finfo = new finfo(FILEINFO_MIME_TYPE);
$mime = $finfo->file($filePath) ?: 'application/octet-stream';
if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], true)) {
    http_response_code(403);
    exit('Forbidden');
}

header('Content-Type: ' . $mime);
header('Content-Length: ' . filesize($filePath));
header('Cache-Control: private, max-age=86400');
header('X-Content-Type-Options: nosniff');
readfile($filePath);
