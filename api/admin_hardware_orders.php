<?php
header('Content-Type: application/json; charset=utf-8');
require __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/i18n.php';
require_once __DIR__ . '/../includes/hardware_orders.php';

require_admin_json($pdo);

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $orders = get_admin_hardware_orders($pdo);
    foreach ($orders as &$o) {
        $o['id'] = (int) $o['id'];
        $o['user_id'] = $o['user_id'] ? (int) $o['user_id'] : null;
        $o['quantity'] = (int) $o['quantity'];
        $o['price_per_unit'] = (int) $o['price_per_unit'];
        $o['total_amount'] = (int) $o['total_amount'];
    }
    unset($o);
    echo json_encode(['orders' => $orders], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($method === 'POST') {
    $input = json_decode(file_get_contents('php://input'), true) ?? [];
    $action = $input['action'] ?? '';
    $id = (int) ($input['id'] ?? 0);

    if ($id <= 0) {
        http_response_code(422);
        echo json_encode(['error' => t('admin.orders.err_invalid_id')]);
        exit;
    }

    if ($action === 'set_status') {
        $status = (string) ($input['status'] ?? '');
        if (!update_hardware_order_status($pdo, $id, $status)) {
            http_response_code(422);
            echo json_encode(['error' => t('admin.orders.err_invalid_status')]);
            exit;
        }
        echo json_encode(['ok' => true, 'id' => $id, 'status' => $status]);
        exit;
    }

    if ($action === 'delete') {
        delete_hardware_order($pdo, $id);
        echo json_encode(['ok' => true, 'id' => $id]);
        exit;
    }

    http_response_code(422);
    echo json_encode(['error' => t('admin.orders.err_unknown_action')]);
    exit;
}

http_response_code(405);
echo json_encode(['error' => t('api.method_not_allowed')]);
