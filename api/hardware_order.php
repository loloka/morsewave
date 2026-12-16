<?php
header('Content-Type: application/json; charset=utf-8');
require __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/i18n.php';
require_once __DIR__ . '/../includes/hardware_orders.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => t('api.method_not_allowed')]);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);
if (!is_array($input)) {
    http_response_code(400);
    echo json_encode(['error' => t('keyer.order_err_request')]);
    exit;
}

// Honeypot: боты заполняют скрытое поле — отвечаем как обычно, но не сохраняем
$honeypot = trim((string) ($input['website'] ?? ''));
if ($honeypot !== '') {
    echo json_encode([
        'ok' => true,
        'order_id' => 0,
        'message' => t('keyer.order_success', ['{id}' => '—']),
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$catalog = hardware_kit_catalog();
$kit = (string) ($input['kit'] ?? '');
if (!isset($catalog[$kit])) {
    http_response_code(422);
    echo json_encode(['error' => t('keyer.order_err_kit')]);
    exit;
}

$maxStock = (int) ($catalog[$kit]['stock'] ?? 0);
if ($maxStock <= 0) {
    http_response_code(422);
    echo json_encode(['error' => t('keyer.order_err_out_of_stock')], JSON_UNESCAPED_UNICODE);
    exit;
}

$quantity = (int) ($input['quantity'] ?? 1);
if ($quantity < 1 || $quantity > $maxStock) {
    http_response_code(422);
    echo json_encode(['error' => t('keyer.order_err_qty')]);
    exit;
}

$callsign = trim((string) ($input['callsign'] ?? ''));
$contact = trim((string) ($input['contact'] ?? ''));
$city = trim((string) ($input['city'] ?? ''));
$notes = trim((string) ($input['notes'] ?? ''));

if ($callsign === '' || $contact === '') {
    http_response_code(422);
    echo json_encode(['error' => t('keyer.order_err_fields')]);
    exit;
}
if (mb_strlen($callsign) > 64 || mb_strlen($contact) > 160 || mb_strlen($city) > 128 || mb_strlen($notes) > 1000) {
    http_response_code(422);
    echo json_encode(['error' => t('keyer.order_err_too_long')]);
    exit;
}

$userId = current_user_id();
$orderId = create_hardware_order($pdo, $userId, $callsign, $contact, $kit, $quantity, $city, $notes);
$total = hardware_kit_price($kit) * $quantity;

echo json_encode([
    'ok' => true,
    'order_id' => $orderId,
    'total_amount' => $total,
    'message' => t('keyer.order_success', ['{id}' => (string) $orderId]),
], JSON_UNESCAPED_UNICODE);
