<?php

// HOSTINGER / PRODUCTION — CONFIGURATION EXEMPLE.
// Copiez ce fichier vers ramadan_cup_app/config.php et renseignez vos identifiants réels.
// Ce dossier doit rester A COTE de public_html, jamais dedans.
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== realpath(__DIR__ . '/app'))) {
    http_response_code(403);
    exit;
}

return [
    // 1. Adresse exacte de votre domaine, en HTTPS et sans / final.
    'app_env' => 'production',
    'app_url' => 'https://cupa-ciel-ramadan.com',

    // 2. Identifiants MySQL affichés dans hPanel (noms complets, préfixes compris).
    'db_host' => 'localhost',
    'db_port' => 3306,
    'db_name' => 'REMPLACER_PAR_NOM_BASE_MYSQL',
    'db_user' => 'REMPLACER_PAR_UTILISATEUR_MYSQL',
    'db_password' => 'REMPLACER_PAR_MOT_DE_PASSE_MYSQL',

    // 3. Installation initiale uniquement :
    // - Pour une nouvelle base vide, mettez setup_enabled => true et générez une clé aléatoire >= 32 caractères.
    // - Après création du compte admin ou sur une base existante : setup_enabled => false et setup_key => ''.
    'setup_enabled' => false,
    'local_install_enabled' => false,
    'setup_key' => '',
];
