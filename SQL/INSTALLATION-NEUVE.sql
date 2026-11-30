-- RAMADAN CUP CIEL 1.6.0 — PREMIERE INSTALLATION HOSTINGER
-- Dans phpMyAdmin, selectionnez d'abord la base creee dans hPanel, puis importez ce fichier.
-- Utilisez une base vide reservee au projet. Le nom et l'utilisateur MySQL viennent de hPanel.
-- Ce fichier prepare les 8 tables ; il ne contient pas votre tournoi local ni de compte admin.
-- Apres import : configurez ramadan_cup_app/config.php en production, puis ouvrez /installation.
-- Creez votre propre compte admin dans le formulaire, avec votre cle d'installation.
-- Ensuite : setup_enabled=false et setup_key='' dans config.php.
-- Aucune suppression, aucune creation de base, aucun mot de passe par defaut.

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Ramadan Cup CIEL — MySQL 8 / MariaDB 10.6+, compatible phpMyAdmin Hostinger.
-- Select your existing database before import. No database creation, deletion or sample password.
CREATE TABLE IF NOT EXISTS rc_state (id VARCHAR(40) NOT NULL PRIMARY KEY, revision BIGINT UNSIGNED NOT NULL DEFAULT 1, data LONGTEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rc_admins (id INT UNSIGNED NOT NULL PRIMARY KEY, email VARCHAR(180) NOT NULL UNIQUE, name VARCHAR(100) NOT NULL, password_hash VARCHAR(255) NOT NULL, auth_version INT UNSIGNED NOT NULL DEFAULT 1, created_at VARCHAR(30) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rc_registrations (id VARCHAR(100) NOT NULL PRIMARY KEY, normalized_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE, name VARCHAR(70) NOT NULL, players LONGTEXT NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'pending', created_at VARCHAR(30) NOT NULL, INDEX rc_registration_status(status)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rc_player_claims (name_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, registration_id VARCHAR(100) NOT NULL, INDEX rc_claim_registration(registration_id), FOREIGN KEY (registration_id) REFERENCES rc_registrations(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rc_messages (id VARCHAR(100) NOT NULL PRIMARY KEY, name VARCHAR(100) NOT NULL, email VARCHAR(180) NOT NULL, message TEXT NOT NULL, created_at VARCHAR(30) NOT NULL, is_read TINYINT NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rc_limits (limit_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, counter INT UNSIGNED NOT NULL DEFAULT 0, expires_at BIGINT NOT NULL, INDEX rc_limits_expiry(expires_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS rc_audit (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, admin_id INT UNSIGNED NULL, action VARCHAR(50) NOT NULL, entity_id VARCHAR(100) NOT NULL DEFAULT '', ip_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, request_id CHAR(16) CHARACTER SET ascii NOT NULL, created_at VARCHAR(30) NOT NULL, INDEX rc_audit_created(created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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

-- Pour les notifications, activez ensuite le module dans Administration > Notifications.
-- Le script MISE-A-JOUR-NOTIFICATIONS.sql ajoute les 4 tables correspondantes si nécessaire.
