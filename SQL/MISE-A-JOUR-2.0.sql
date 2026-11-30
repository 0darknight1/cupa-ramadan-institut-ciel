-- RAMADAN CUP CIEL 2.0.0 — MISE A JOUR NON DESTRUCTIVE (DEPUIS 1.4 / 1.5 / 1.6)
-- Selectionnez votre base existante (ex. ramadan_cup ou u762332336_ramadan_cup) dans phpMyAdmin.
-- AUCUNE table ni donnee existante n'est supprimee ou modifiee de maniere destructive.
-- Toutes les donnees existantes (rc_admins, rc_state, rc_messages, rc_audit, rc_registrations,
-- rc_members, rc_player_claims, rc_limits) sont integralement conservees.
--
-- Les nouvelles fonctionnalites 2.0.0 (Reglement interieur versionne, phases live,
-- surnoms joueurs, archive d'editions, tableau jusqu'a 128 equipes) sont stockees de maniere
-- retrocompatible dans rc_state.data (JSON) et hydratees automatiquement au chargement.

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Verification non destructive de l'existence des 8 tables de base (aucune perte de donnees)
CREATE TABLE IF NOT EXISTS rc_state (id VARCHAR(40) NOT NULL PRIMARY KEY, revision BIGINT UNSIGNED NOT NULL DEFAULT 1, data LONGTEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rc_admins (id INT UNSIGNED NOT NULL PRIMARY KEY, email VARCHAR(180) NOT NULL UNIQUE, name VARCHAR(100) NOT NULL, password_hash VARCHAR(255) NOT NULL, auth_version INT UNSIGNED NOT NULL DEFAULT 1, created_at VARCHAR(30) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rc_registrations (id VARCHAR(100) NOT NULL PRIMARY KEY, normalized_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE, name VARCHAR(70) NOT NULL, players LONGTEXT NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'pending', created_at VARCHAR(30) NOT NULL, INDEX rc_registration_status(status)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rc_player_claims (name_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, registration_id VARCHAR(100) NOT NULL, INDEX rc_claim_registration(registration_id), FOREIGN KEY (registration_id) REFERENCES rc_registrations(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rc_messages (id VARCHAR(100) NOT NULL PRIMARY KEY, name VARCHAR(100) NOT NULL, email VARCHAR(180) NOT NULL, message TEXT NOT NULL, created_at VARCHAR(30) NOT NULL, is_read TINYINT NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rc_limits (limit_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, counter INT UNSIGNED NOT NULL DEFAULT 0, expires_at BIGINT NOT NULL, INDEX rc_limits_expiry(expires_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rc_audit (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, admin_id INT UNSIGNED NULL, action VARCHAR(50) NOT NULL, entity_id VARCHAR(100) NOT NULL DEFAULT '', ip_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, request_id CHAR(16) CHARACTER SET ascii NOT NULL, created_at VARCHAR(30) NOT NULL, INDEX rc_audit_created(created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rc_members (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, email VARCHAR(180) NOT NULL UNIQUE, name VARCHAR(100) NOT NULL, password_hash VARCHAR(255) NOT NULL, auth_version INT UNSIGNED NOT NULL DEFAULT 1, created_at VARCHAR(30) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
