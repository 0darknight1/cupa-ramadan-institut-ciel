<?php

declare(strict_types=1);
ini_set('display_errors', '0');
ini_set('display_startup_errors', '0');

// Seul public_html est accessible depuis le domaine.
$publicRoot = realpath(__DIR__);
$privateRoot = realpath(dirname(__DIR__) . '/ramadan_cup_app/app');
$protected = ($_SERVER['CIEL_FOLDER_GUARD'] ?? $_SERVER['REDIRECT_CIEL_FOLDER_GUARD'] ?? '') === '1';
if (!$protected || !$privateRoot || !is_file($privateRoot . '/bootstrap.php') || str_starts_with($privateRoot . DIRECTORY_SEPARATOR, $publicRoot . DIRECTORY_SEPARATOR)) {
    http_response_code(503);
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: no-store');
    exit('Installation incomplète : placez ramadan_cup_app à côté de public_html et conservez le fichier .htaccess de public_html. Consultez LIRE-MOI-HOSTINGER.txt.');
}

define('CIEL_BASE_HINT', '');
define('CIEL_PUBLIC_ROOT', $publicRoot);
define('CIEL_APP_ROOT', $privateRoot);
if (PHP_VERSION_ID < 80000) {
    http_response_code(503);
    header('Content-Type: text/plain; charset=utf-8');
    exit('Version PHP insuffisante. Sélectionnez PHP 8.4 dans hPanel.');
}

require CIEL_APP_ROOT . '/bootstrap.php';
dispatch_request();
