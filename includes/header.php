<?php
require_once __DIR__ . '/i18n.php';
require_once __DIR__ . '/version.php';
require_once __DIR__ . '/maintenance.php';
mw_maintenance_guard();
$mwLang = mw_current_lang();

/**
 * Добавляет ?v=<время изменения файла> к пути ассета, чтобы браузер
 * не отдавал закэшированную старую версию после обновления файлов.
 */
function asset_v($relPath) {
    $full = __DIR__ . '/../' . $relPath;
    $v = @filemtime($full);
    $ver = defined('MW_VERSION') ? MW_VERSION : 'v2.94.0';
    return $relPath . '?v=' . $ver . ($v ? '.' . $v : '');
}
$mwCanonicalBase = 'https://morsewave.ru';
$mwScript = basename($_SERVER['SCRIPT_NAME'] ?? 'index.php');
$mwPath = ($mwScript === 'index.php') ? '/' : '/' . $mwScript;

$mwExtraQuery = [];
if ($mwScript === 'keydocs.php' && !empty($_GET['doc']) && $_GET['doc'] !== 'guide') {
    $mwDocParam = (string) $_GET['doc'];
    if (in_array($mwDocParam, ['wiring', 'schematic', 'sketch', 'pcb'], true)) {
        $mwExtraQuery['doc'] = $mwDocParam;
    }
}

$mwBuildUrl = function ($query) use ($mwCanonicalBase, $mwPath) {
    $qs = $query ? ('?' . http_build_query($query)) : '';
    return $mwCanonicalBase . $mwPath . $qs;
};

$mwRuUrl = $mwBuildUrl($mwExtraQuery);
$mwEnQuery = $mwExtraQuery;
$mwEnQuery['lang'] = 'en';
$mwEnUrl = $mwBuildUrl($mwEnQuery);

$mwIsExplicitEn = (($_GET['lang'] ?? '') === 'en');
$mwCanonicalUrl = !empty($pageCanonical) ? $pageCanonical : ($mwIsExplicitEn ? $mwEnUrl : $mwRuUrl);
$mwFullTitle = (isset($pageTitle) && $pageTitle !== '')
    ? ($pageTitle . ' — ' . t('site.title_suffix'))
    : t('site.title_home');
$mwMetaDesc = !empty($pageDescription) ? $pageDescription : t('site.meta_description');
$mwOgImage = $mwCanonicalBase . '/assets/img/og-cover.png';
?>
<!DOCTYPE html>
<html lang="<?= $mwLang ?>">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
    <title><?= htmlspecialchars($mwFullTitle, ENT_QUOTES, 'UTF-8') ?></title>
    <meta name="description" content="<?= htmlspecialchars($mwMetaDesc, ENT_QUOTES, 'UTF-8') ?>">
<?php if (!empty($pageNoIndex)): ?>
    <meta name="robots" content="noindex, nofollow">
<?php else: ?>
    <link rel="canonical" href="<?= htmlspecialchars($mwCanonicalUrl, ENT_QUOTES, 'UTF-8') ?>">
    <link rel="alternate" hreflang="ru" href="<?= htmlspecialchars($mwRuUrl, ENT_QUOTES, 'UTF-8') ?>">
    <link rel="alternate" hreflang="en" href="<?= htmlspecialchars($mwEnUrl, ENT_QUOTES, 'UTF-8') ?>">
    <link rel="alternate" hreflang="x-default" href="<?= htmlspecialchars($mwRuUrl, ENT_QUOTES, 'UTF-8') ?>">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="MorseWave">
    <meta property="og:locale" content="<?= $mwLang === 'en' ? 'en_US' : 'ru_RU' ?>">
    <meta property="og:title" content="<?= htmlspecialchars($mwFullTitle, ENT_QUOTES, 'UTF-8') ?>">
    <meta property="og:description" content="<?= htmlspecialchars($mwMetaDesc, ENT_QUOTES, 'UTF-8') ?>">
    <meta property="og:url" content="<?= htmlspecialchars($mwCanonicalUrl, ENT_QUOTES, 'UTF-8') ?>">
    <meta property="og:image" content="<?= htmlspecialchars($mwOgImage, ENT_QUOTES, 'UTF-8') ?>">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="<?= htmlspecialchars($mwFullTitle, ENT_QUOTES, 'UTF-8') ?>">
    <meta name="twitter:description" content="<?= htmlspecialchars($mwMetaDesc, ENT_QUOTES, 'UTF-8') ?>">
    <meta name="twitter:image" content="<?= htmlspecialchars($mwOgImage, ENT_QUOTES, 'UTF-8') ?>">
<?php endif; ?>
    <link rel="icon" href="<?= asset_v('favicon.ico') ?>" sizes="any">
    <link rel="icon" type="image/svg+xml" href="<?= asset_v('assets/img/favicon.svg') ?>">
    <link rel="icon" type="image/png" sizes="32x32" href="<?= asset_v('assets/img/favicon-32.png') ?>">
    <link rel="apple-touch-icon" sizes="180x180" href="<?= asset_v('assets/img/apple-touch-icon.png') ?>">
<?php if (($activePage ?? '') === 'index'): ?>
    <script type="application/ld+json">
    <?= json_encode([
        '@context' => 'https://schema.org',
        '@graph' => [
            [
                '@type' => 'WebSite',
                'name' => 'MorseWave',
                'url' => 'https://morsewave.ru/',
                'inLanguage' => ['ru', 'en'],
            ],
            [
                '@type' => 'WebApplication',
                'name' => 'MorseWave',
                'url' => 'https://morsewave.ru/',
                'description' => $mwMetaDesc,
                'applicationCategory' => 'EducationalApplication',
                'operatingSystem' => 'Any (Web Browser)',
                'inLanguage' => ['ru', 'en'],
                'isAccessibleForFree' => true,
                'offers' => [
                    '@type' => 'Offer',
                    'price' => '0',
                    'priceCurrency' => 'RUB',
                ],
                'author' => [
                    '@type' => 'Person',
                    'name' => 'R9OGL',
                ],
            ],
        ],
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?>
    </script>
<?php endif; ?>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="<?= asset_v('assets/css/style.css') ?>">
    <script>
        window.MW_LANG = <?= json_encode($mwLang) ?>;
        window.MW_I18N = <?= mw_i18n_json_for_js() ?>;
    </script>
</head>
<body>
<?php include __DIR__ . '/nav.php'; ?>
<main class="page">
    <div class="container">
