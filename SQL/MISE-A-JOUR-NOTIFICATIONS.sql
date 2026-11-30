-- Ramadan Cup 1.5 : notifications Web Push. Import non destructif et réexécutable.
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
    PRIMARY KEY(event_id,subscription_id),
    INDEX rc_push_queue_pending(status,available_at),
    FOREIGN KEY(event_id) REFERENCES rc_push_events(id) ON DELETE CASCADE,
    FOREIGN KEY(subscription_id) REFERENCES rc_push_subscriptions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
