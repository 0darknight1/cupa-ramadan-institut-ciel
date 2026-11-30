-- Ajout des comptes visiteurs (v1.4). Sélectionnez la base ramadan_cup dans phpMyAdmin.
-- Aucune table ni donnée existante n’est supprimée ou remplacée.
CREATE TABLE IF NOT EXISTS rc_members (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(180) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    auth_version INT UNSIGNED NOT NULL DEFAULT 1,
    created_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
