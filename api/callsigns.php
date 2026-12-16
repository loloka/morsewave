<?php
header('Content-Type: application/json; charset=utf-8');
$SUPPRESS_DB_DIE = true;
require __DIR__ . '/../config/database.php';

$count = isset($_GET['count']) ? (int) $_GET['count'] : 10;
$count = max(1, min($count, 100));

$preset = isset($_GET['preset']) ? trim($_GET['preset']) : '';
$regionsParam = isset($_GET['regions']) ? trim($_GET['regions']) : '';
$shortOnly = !empty($_GET['short_only']) ? 1 : 0;

// Необязательный список слабых букв для адаптивного подбора (например E,I,A).
// Отсутствие параметра сохраняет прежнее полностью случайное поведение.
$weakLetters = [];
$weakRaw = isset($_GET['weak_letters']) ? preg_replace('/[^A-Z]/', '', strtoupper((string) $_GET['weak_letters'])) : '';
for ($wi = 0, $wl = strlen($weakRaw); $wi < $wl && count($weakLetters) < 8; $wi++) {
    $wch = $weakRaw[$wi];
    if (!in_array($wch, $weakLetters, true)) {
        $weakLetters[] = $wch;
    }
}
$lastCallsign = isset($_GET['last_callsign']) ? strtoupper(trim((string) $_GET['last_callsign'])) : '';
if (strlen($lastCallsign) > 20) {
    $lastCallsign = '';
}

/**
 * Случайная выборка без немедленного повтора первого позывного подряд.
 */
function mw_cs_avoid_first_repeat(array $items, int $count, string $lastCallsign): array {
    $items = array_values($items);
    if ($lastCallsign !== '' && count($items) > 1) {
        $first = strtoupper((string) ($items[0]['callsign'] ?? ''));
        if ($first === $lastCallsign) {
            for ($i = 1, $n = count($items); $i < $n; $i++) {
                if (strtoupper((string) ($items[$i]['callsign'] ?? '')) !== $lastCallsign) {
                    $tmp = $items[0];
                    $items[0] = $items[$i];
                    $items[$i] = $tmp;
                    break;
                }
            }
        }
    }
    return array_slice($items, 0, $count);
}

function mw_cs_callsign_weight(string $callsign, array $weakSet): float {
    $sum = 0.0;
    $len = strlen($callsign);
    for ($i = 0; $i < $len; $i++) {
        $ch = $callsign[$i];
        $sum += isset($weakSet[$ch]) ? 2.2 : 1.0;
    }
    // Ограничиваем максимальный вес, чтобы не зацикливаться на одних и тех же.
    return min($sum, 8.0);
}

/**
 * Адаптивно-смешанная выборка из пула кандидатов:
 * ~65% обычных случайных позиций + ~35% взвешенных по слабым буквам.
 */
function mw_cs_pick_adaptive(array $pool, int $count, array $weakLetters, string $lastCallsign): array {
    $unique = [];
    foreach ($pool as $item) {
        if (!is_array($item) || empty($item['callsign'])) continue;
        $call = strtoupper((string) $item['callsign']);
        if (!isset($unique[$call])) $unique[$call] = $item;
    }
    $remaining = array_values($unique);
    if (empty($remaining)) return [];

    $weakSet = array_fill_keys($weakLetters, true);
    $share = 0.35;
    $out = [];
    $prev = $lastCallsign;
    $take = min($count, count($remaining));

    while (count($out) < $take && !empty($remaining)) {
        $allowed = $remaining;
        if (count($remaining) > 1) {
            $filtered = [];
            foreach ($remaining as $it) {
                if (strtoupper((string) ($it['callsign'] ?? '')) !== $prev) {
                    $filtered[] = $it;
                }
            }
            if (!empty($filtered)) $allowed = $filtered;
        }

        $idx = 0;
        $allowedCount = count($allowed);
        if (!empty($weakSet) && (mt_rand() / mt_getrandmax()) < $share) {
            // Для адаптивной доли предпочитаем позывные со слабыми буквами,
            // внутри них — взвешенно по сумме весов (с ограничением максимума).
            $weakCandidates = [];
            foreach ($allowed as $it) {
                $call = strtoupper((string) ($it['callsign'] ?? ''));
                for ($ci = 0, $cl = strlen($call); $ci < $cl; $ci++) {
                    if (isset($weakSet[$call[$ci]])) {
                        $weakCandidates[] = $it;
                        break;
                    }
                }
            }
            $weightedFrom = !empty($weakCandidates) ? $weakCandidates : $allowed;
            $weightedCalls = [];
            $weights = [];
            $total = 0.0;
            foreach ($weightedFrom as $it) {
                $call = strtoupper((string) ($it['callsign'] ?? ''));
                $w = mw_cs_callsign_weight($call, $weakSet);
                $weightedCalls[] = $call;
                $weights[] = $w;
                $total += $w;
            }
            $r = (mt_rand() / mt_getrandmax()) * $total;
            $chosenCall = $weightedCalls[0] ?? '';
            for ($i = 0, $wn = count($weights); $i < $wn; $i++) {
                if ($r < $weights[$i]) {
                    $chosenCall = $weightedCalls[$i];
                    break;
                }
                $r -= $weights[$i];
            }
            foreach ($allowed as $ai => $ait) {
                if (strtoupper((string) ($ait['callsign'] ?? '')) === $chosenCall) {
                    $idx = $ai;
                    break;
                }
            }
        } else {
            $idx = random_int(0, max(0, $allowedCount - 1));
        }

        $picked = $allowed[$idx];
        $pickedCall = strtoupper((string) ($picked['callsign'] ?? ''));
        $out[] = $picked;
        $prev = $pickedCall;
        foreach ($remaining as $rk => $rit) {
            if (strtoupper((string) ($rit['callsign'] ?? '')) === $pickedCall) {
                unset($remaining[$rk]);
                break;
            }
        }
        $remaining = array_values($remaining);
    }
    return $out;
}

// Определение списка выбранных регионов
$allowedRegions = ['russia', 'central_asia', 'japan', 'north_america', 'europe', 'other', 'world'];
$selectedRegions = [];

if ($preset === 'ru') {
    $selectedRegions = ['russia'];
} elseif ($preset === 'ru_asia') {
    $selectedRegions = ['russia', 'central_asia'];
} elseif ($preset === 'world') {
    $selectedRegions = ['world'];
} elseif ($regionsParam !== '') {
    $parts = explode(',', strtolower($regionsParam));
    foreach ($parts as $p) {
        $p = trim($p);
        if (in_array($p, $allowedRegions, true)) {
            $selectedRegions[] = $p;
        }
    }
}

// По умолчанию: Россия (дефолтный пресет)
if (empty($selectedRegions)) {
    $selectedRegions = ['russia'];
}

$items = [];

// 1. Попытка запроса из MySQL
if (!empty($pdo)) {
    try {
        $where = [];
        $params = [];

        if (!in_array('world', $selectedRegions, true)) {
            $placeholders = implode(',', array_fill(0, count($selectedRegions), '?'));
            $where[] = "region IN ($placeholders)";
            $params = array_merge($params, $selectedRegions);
        }

        if ($shortOnly) {
            $where[] = "is_short = 1";
        }

        $whereSql = !empty($where) ? 'WHERE ' . implode(' AND ', $where) : '';
        if (!empty($weakLetters)) {
            // Берём достаточно широкий случайный пул, чтобы адаптивный выбор
            // реально находил позывные со слабыми буквами в большом каталоге.
            $poolLimit = min(max($count * 8, 300), 800);
            $sql = "SELECT callsign, country, country_code, region, is_short FROM callsigns $whereSql ORDER BY RAND() LIMIT " . (int)$poolLimit;
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $pool = $stmt->fetchAll(PDO::FETCH_ASSOC);
            $items = mw_cs_pick_adaptive($pool, $count, $weakLetters, $lastCallsign);
        } else {
            $queryLimit = $count + ($lastCallsign !== '' ? 1 : 0);
            $sql = "SELECT callsign, country, country_code, region, is_short FROM callsigns $whereSql ORDER BY RAND() LIMIT " . (int)$queryLimit;
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $items = mw_cs_avoid_first_repeat($stmt->fetchAll(PDO::FETCH_ASSOC), $count, $lastCallsign);
        }
    } catch (Throwable $e) {
        $items = [];
    }
}

// 2. Если база пуста или недоступна — используем структурированный JSON-фоллбэк
if (empty($items)) {
    $fallbackFile = __DIR__ . '/../database/callsigns_fallback.json';
    if (file_exists($fallbackFile)) {
        $rawPool = json_decode(file_get_contents($fallbackFile), true);
        if (is_array($rawPool)) {
            $candidates = [];
            $isWorld = in_array('world', $selectedRegions, true);

            foreach ($rawPool as $reg => $callList) {
                if ($isWorld || in_array($reg, $selectedRegions, true)) {
                    foreach ($callList as $c) {
                        if ($shortOnly && empty($c['is_short'])) continue;
                        $candidates[] = $c;
                    }
                }
            }

            if (!empty($candidates)) {
                if (!empty($weakLetters)) {
                    $items = mw_cs_pick_adaptive($candidates, $count, $weakLetters, $lastCallsign);
                } else {
                    shuffle($candidates);
                    $items = mw_cs_avoid_first_repeat($candidates, $count, $lastCallsign);
                }
            }
        }
    }
}

// 3. Аварийный минимальный фоллбэк (если JSON файла нет)
if (empty($items)) {
    $hardcodedFallback = [
        ['callsign' => 'R1ABC', 'country' => 'Россия', 'country_code' => 'RU', 'region' => 'russia', 'is_short' => 0],
        ['callsign' => 'UA3XYZ', 'country' => 'Россия', 'country_code' => 'RU', 'region' => 'russia', 'is_short' => 0],
        ['callsign' => 'RA9F', 'country' => 'Россия', 'country_code' => 'RU', 'region' => 'russia', 'is_short' => 1],
        ['callsign' => 'RZ6D', 'country' => 'Россия', 'country_code' => 'RU', 'region' => 'russia', 'is_short' => 1],
        ['callsign' => 'RT6A', 'country' => 'Россия', 'country_code' => 'RU', 'region' => 'russia', 'is_short' => 1],
        ['callsign' => 'R9O', 'country' => 'Россия', 'country_code' => 'RU', 'region' => 'russia', 'is_short' => 1],
        ['callsign' => 'UN7LZ', 'country' => 'Казахстан', 'country_code' => 'KZ', 'region' => 'central_asia', 'is_short' => 0],
        ['callsign' => 'UN9L', 'country' => 'Казахстан', 'country_code' => 'KZ', 'region' => 'central_asia', 'is_short' => 1],
        ['callsign' => 'UK8AA', 'country' => 'Узбекистан', 'country_code' => 'UZ', 'region' => 'central_asia', 'is_short' => 0],
        ['callsign' => 'EX8M', 'country' => 'Кыргызстан', 'country_code' => 'KG', 'region' => 'central_asia', 'is_short' => 1],
        ['callsign' => 'EY8MM', 'country' => 'Таджикистан', 'country_code' => 'TJ', 'region' => 'central_asia', 'is_short' => 0],
        ['callsign' => 'JA1ABC', 'country' => 'Япония', 'country_code' => 'JP', 'region' => 'japan', 'is_short' => 0],
        ['callsign' => 'JH3XYZ', 'country' => 'Япония', 'country_code' => 'JP', 'region' => 'japan', 'is_short' => 0],
        ['callsign' => 'JR4OZR', 'country' => 'Япония', 'country_code' => 'JP', 'region' => 'japan', 'is_short' => 0],
        ['callsign' => 'W1AW', 'country' => 'США', 'country_code' => 'US', 'region' => 'north_america', 'is_short' => 1],
        ['callsign' => 'K5ZZ', 'country' => 'США', 'country_code' => 'US', 'region' => 'north_america', 'is_short' => 1],
        ['callsign' => 'DL1ABC', 'country' => 'Германия', 'country_code' => 'DE', 'region' => 'europe', 'is_short' => 0],
        ['callsign' => 'G0ABC', 'country' => 'Великобритания', 'country_code' => 'GB', 'region' => 'europe', 'is_short' => 0],
    ];

    $filtered = [];
    $isWorld = in_array('world', $selectedRegions, true);
    foreach ($hardcodedFallback as $item) {
        if ($isWorld || in_array($item['region'], $selectedRegions, true)) {
            if ($shortOnly && empty($item['is_short'])) continue;
            $filtered[] = $item;
        }
    }
    if (empty($filtered)) $filtered = $hardcodedFallback;
    if (!empty($weakLetters)) {
        $items = mw_cs_pick_adaptive($filtered, $count, $weakLetters, $lastCallsign);
    } else {
        shuffle($filtered);
        $items = mw_cs_avoid_first_repeat($filtered, $count, $lastCallsign);
    }
}

echo json_encode($items, JSON_UNESCAPED_UNICODE);
