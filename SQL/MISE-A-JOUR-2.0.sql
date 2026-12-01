-- ============================================================================
-- RAMADAN CUP CIEL 2.0.0 — MISE A JOUR BASE DE DONNEES NON DESTRUCTIVE
-- Compatible MySQL 8 / MariaDB 10.6+ / phpMyAdmin (Hostinger & XAMPP)
--
-- Mode d'emploi :
-- 1. Dans phpMyAdmin, selectionnez votre base existante (ex. ramadan_cup).
-- 2. Importez ce fichier ou collez son contenu dans l'onglet SQL.
-- 3. Toutes les tables manquantes parmi les 12 tables rc_* seront creees.
-- 4. AUCUNE table ni donnee existante n'est supprimee ou ecrasee.
-- ============================================================================

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 1. Tables principales du tournoi (8 tables)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS rc_state (
    id VARCHAR(40) NOT NULL PRIMARY KEY,
    revision BIGINT UNSIGNED NOT NULL DEFAULT 1,
    data LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rc_admins (
    id INT UNSIGNED NOT NULL PRIMARY KEY,
    email VARCHAR(180) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    auth_version INT UNSIGNED NOT NULL DEFAULT 1,
    created_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rc_registrations (
    id VARCHAR(100) NOT NULL PRIMARY KEY,
    normalized_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
    name VARCHAR(70) NOT NULL,
    players LONGTEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at VARCHAR(30) NOT NULL,
    INDEX rc_registration_status(status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rc_player_claims (
    name_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    registration_id VARCHAR(100) NOT NULL,
    INDEX rc_claim_registration(registration_id),
    FOREIGN KEY (registration_id) REFERENCES rc_registrations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rc_messages (
    id VARCHAR(100) NOT NULL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(180) NOT NULL,
    message TEXT NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    is_read TINYINT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rc_limits (
    limit_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    counter INT UNSIGNED NOT NULL DEFAULT 0,
    expires_at BIGINT NOT NULL,
    INDEX rc_limits_expiry(expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rc_audit (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    admin_id INT UNSIGNED NULL,
    action VARCHAR(50) NOT NULL,
    entity_id VARCHAR(100) NOT NULL DEFAULT '',
    ip_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    request_id CHAR(16) CHARACTER SET ascii NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    INDEX rc_audit_created(created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rc_members (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(180) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    auth_version INT UNSIGNED NOT NULL DEFAULT 1,
    created_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. Tables des notifications Web Push (4 tables)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS rc_push_settings (
    id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
    enabled TINYINT UNSIGNED NOT NULL DEFAULT 0,
    public_key VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
    private_key VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rc_push_subscriptions (
    id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    endpoint VARCHAR(2048) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    public_key VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    auth_secret VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    language CHAR(2) CHARACTER SET ascii NOT NULL DEFAULT 'fr',
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rc_push_events (
    id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    match_id VARCHAR(100) NOT NULL,
    kind VARCHAR(30) NOT NULL,
    revision BIGINT UNSIGNED NOT NULL,
    data LONGTEXT NOT NULL,
    created_at BIGINT NOT NULL,
    INDEX rc_push_events_created(created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rc_push_queue (
    event_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    subscription_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    status TINYINT UNSIGNED NOT NULL DEFAULT 0,
    attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    available_at BIGINT NOT NULL,
    sent_at BIGINT NULL,
    last_error VARCHAR(80) NOT NULL DEFAULT '',
    PRIMARY KEY(event_id, subscription_id),
    INDEX rc_push_queue_pending(status, available_at),
    FOREIGN KEY(event_id) REFERENCES rc_push_events(id) ON DELETE CASCADE,
    FOREIGN KEY(subscription_id) REFERENCES rc_push_subscriptions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
