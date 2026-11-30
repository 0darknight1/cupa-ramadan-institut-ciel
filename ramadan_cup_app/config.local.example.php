<?php

// XAMPP / LOCAL DEVELOPMENT — CONFIGURATION EXEMPLE.
// Copiez ce fichier vers ramadan_cup_app/config.php pour travailler en local sur http://localhost/ramadan_cup/.
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== realpath(__DIR__ . '/app'))) {
    http_response_code(403);
    exit;
}

return [
    'app_env' => 'development',
    'app_url' => 'http://localhost/ramadan_cup',

    'db_host' => '127.0.0.1',
    'db_port' => 3306,
    'db_name' => 'ramadan_cup',
    'db_user' => 'root',
    'db_password' => '',

    'setup_enabled' => true,
    'local_install_enabled' => true,
    'setup_key' => '',
];
