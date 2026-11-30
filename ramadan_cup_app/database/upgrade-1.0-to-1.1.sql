-- Upgrade v1.0 -> v1.1; select the existing database and back it up first.
-- Existing tournament data, administrator password and messages are preserved.
SET @ciel_has_auth_version=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='rc_admins' AND COLUMN_NAME='auth_version');
SET @ciel_upgrade=IF(@ciel_has_auth_version=0,'ALTER TABLE rc_admins ADD COLUMN auth_version INT UNSIGNED NOT NULL DEFAULT 1 AFTER password_hash','SELECT 1');
PREPARE ciel_upgrade_stmt FROM @ciel_upgrade;
EXECUTE ciel_upgrade_stmt;
DEALLOCATE PREPARE ciel_upgrade_stmt;
CREATE TABLE IF NOT EXISTS rc_audit (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, admin_id INT UNSIGNED NULL, action VARCHAR(50) NOT NULL, entity_id VARCHAR(100) NOT NULL DEFAULT '', ip_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, request_id CHAR(16) CHARACTER SET ascii NOT NULL, created_at VARCHAR(30) NOT NULL, INDEX rc_audit_created(created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
