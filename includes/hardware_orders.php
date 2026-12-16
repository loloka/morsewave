<?php
/**
 * Заказы аппаратных плат и DIY-наборов MorseWave Pro (keyer.php).
 * Таблица создаётся лениво, как и таблицы донатов, чтобы не требовать
 * ручной миграции на уже работающем сайте.
 */

function hardware_kit_catalog(): array {
    return [
        'board' => [
            'price' => 1000,
            'stock' => 6,
        ],
        'kit' => [
            'price' => 3000,
            'stock' => 0,
        ],
    ];
}

function hardware_kit_price(string $kit): int {
    $catalog = hardware_kit_catalog();
    return isset($catalog[$kit]) ? (int) $catalog[$kit]['price'] : 0;
}

function ensure_hardware_orders_table(PDO $pdo): void {
    static $checked = false;
    if ($checked) return;

    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS hardware_orders (
                id              INT PRIMARY KEY AUTO_INCREMENT,
                user_id         INT DEFAULT NULL,
                callsign        VARCHAR(64) NOT NULL,
                contact         VARCHAR(160) NOT NULL,
                kit             VARCHAR(16) NOT NULL,
                quantity        INT NOT NULL DEFAULT 1,
                price_per_unit  INT NOT NULL DEFAULT 0,
                total_amount    INT NOT NULL DEFAULT 0,
                city            VARCHAR(128) DEFAULT NULL,
                notes           TEXT DEFAULT NULL,
                status          ENUM('new', 'processing', 'shipped', 'done', 'cancelled') NOT NULL DEFAULT 'new',
                created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at      DATETIME DEFAULT NULL,
                INDEX idx_status (status),
                INDEX idx_user_id (user_id),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
    } catch (Throwable $e) {
        // Таблица уже есть либо нет прав — не роняем страницу
    }

    $checked = true;
}

function create_hardware_order(
    PDO $pdo,
    ?int $userId,
    string $callsign,
    string $contact,
    string $kit,
    int $quantity,
    string $city,
    string $notes
): int {
    ensure_hardware_orders_table($pdo);
    $price = hardware_kit_price($kit);
    $catalog = hardware_kit_catalog();
    $maxStock = (int) ($catalog[$kit]['stock'] ?? 0);
    if ($maxStock <= 0) {
        throw new RuntimeException(t('keyer.order_err_out_of_stock'));
    }
    $qty = max(1, min($maxStock, $quantity));
    $total = $price * $qty;

    $stmt = $pdo->prepare("
        INSERT INTO hardware_orders
            (user_id, callsign, contact, kit, quantity, price_per_unit, total_amount, city, notes, status, created_at)
        VALUES
            (:user_id, :callsign, :contact, :kit, :quantity, :price, :total, :city, :notes, 'new', NOW())
    ");
    $stmt->execute([
        'user_id'  => $userId,
        'callsign' => mb_substr(trim($callsign), 0, 64),
        'contact'  => mb_substr(trim($contact), 0, 160),
        'kit'      => $kit,
        'quantity' => $qty,
        'price'    => $price,
        'total'    => $total,
        'city'     => $city !== '' ? mb_substr(trim($city), 0, 128) : null,
        'notes'    => $notes !== '' ? mb_substr(trim($notes), 0, 1000) : null,
    ]);

    return (int) $pdo->lastInsertId();
}

function get_admin_hardware_orders(PDO $pdo): array {
    ensure_hardware_orders_table($pdo);
    $stmt = $pdo->query("
        SELECT o.*, u.name AS user_name, u.email AS user_email
        FROM hardware_orders o
        LEFT JOIN users u ON u.id = o.user_id
        ORDER BY o.id DESC
    ");
    return $stmt->fetchAll();
}

function update_hardware_order_status(PDO $pdo, int $id, string $status): bool {
    ensure_hardware_orders_table($pdo);
    if (!in_array($status, ['new', 'processing', 'shipped', 'done', 'cancelled'], true)) {
        return false;
    }
    $stmt = $pdo->prepare("UPDATE hardware_orders SET status = :status, updated_at = NOW() WHERE id = :id");
    return $stmt->execute(['status' => $status, 'id' => $id]);
}

function delete_hardware_order(PDO $pdo, int $id): bool {
    ensure_hardware_orders_table($pdo);
    $stmt = $pdo->prepare("DELETE FROM hardware_orders WHERE id = :id");
    return $stmt->execute(['id' => $id]);
}
