<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== __DIR__)) {
    http_response_code(403);
    exit;
}

// Point de chargement commun à toutes les pages et à l’API.
// Aucun accès à la base n’est effectué tant qu’une page n’en a pas besoin.
if (PHP_SAPI === 'cli' && !defined('CIEL_APP_ROOT')) {
    define('CIEL_APP_ROOT', __DIR__);
    define('CIEL_PUBLIC_ROOT', realpath(dirname(__DIR__, 2) . '/public_html'));
}

require_once __DIR__ . '/compat.php';
require_once __DIR__ . '/rules-default.php';
require_once __DIR__ . '/functions.php';
require_once __DIR__ . '/tournament.php';
require_once __DIR__ . '/push.php';
require_once __DIR__ . '/push-events.php';
require_once __DIR__ . '/actions.php';
require_once __DIR__ . '/views.php';
require_once __DIR__ . '/accounts.php';
require_once __DIR__ . '/install.php';
require_once __DIR__ . '/router.php';
