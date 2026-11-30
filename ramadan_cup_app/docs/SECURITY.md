# Sécurité — Ramadan Cup Institut CIEL (v2.0.0)

## Isolation des fichiers et contrôleur frontal
- Sur Hostinger, **seul `public_html/`** est dans le document root. `ramadan_cup_app/` (configuration, backend PHP, sessions, journaux, SQL, sources) reste **à côté** de `public_html/`, jamais à l’intérieur.
- `public_html/index.php` exige le marqueur interne `CIEL_FOLDER_GUARD=1` défini par Apache `.htaccess` et vérifie que le backend n’a pas été déplacé dans `public_html/`.
- En local XAMPP, le `.htaccess` racine bloque tout accès HTTP direct à `ramadan_cup_app/`, `SQL/`, `.git/`, `dist/`, `.env` et aux fichiers `.sql`, `.log`, `.bak`, `.ini`, `.zip` (HTTP `403 Forbidden`).
- Les photos historiques téléversées sont stockées dans `public_html/assets/uploads/` protégé par un `.htaccess` dédié désactivant l’exécution PHP (`php_flag engine off`, `Options -Indexes -ExecCGI`, blocage `.php/.phtml/.phar`).

## Authentification, sessions et accès
- Les inscriptions publiques d’équipes (`/inscription`, `POST /api/register`) et comptes visiteurs (`/connexion`, `/creer-compte`, `/mon-compte`) sont désactivés sur le frontend ET bloqués côté serveur (`HTTP 403`). Les données historiques `rc_registrations` et `rc_members` sont conservées sans modification destructive.
- L’administration reste protégée par authentification serveur obligatoire sur `/admin/connexion` et `/administration` (masquer le lien public ne remplace jamais l’autorisation serveur).
- Mots de passe hachés via `password_hash(..., PASSWORD_BCRYPT, ['cost' => 12])` et vérifiés en temps constant avec `password_verify()` (y compris sur un hash factice si l’e-mail n’existe pas, pour éviter l’énumération de timing).
- Aucun mot de passe administrateur par défaut n’est codé en dur. L’installateur `/installation` exige une clé aléatoire >= 32 caractères (production) et se verrouille dès la création du premier compte.
- Cookies de session `__Host-CIEL_*` (en production HTTPS) : `Secure`, `HttpOnly`, `SameSite=Lax`, `use_strict_mode=1`, régénération d’ID (`session_regenerate_id(true)`) au login, expiration après 30 min d’inactivité ou 8 h maximum, et révocation globale de toutes les sessions via incrémentation de `auth_version` lors d’un changement/réinitialisation de mot de passe.

## Protections applicatives et base de données
- **PDO préparé natif** (`PDO::ATTR_EMULATE_PREPARES => false`) sur toutes les requêtes SQL.
- **Transactions SQL + verrouillage optimiste (`revision`)** sur toutes les mutations de `rc_state` et la gestion des administrateurs.
- **Protection CSRF** : jeton aléatoire 64 caractères hexadécimaux (`X-CSRF-Token` pour l’API, champ caché `csrf` pour les formulaires) + vérification stricte `same_origin()` (`Origin`, `Referer`, `Sec-Fetch-Site`).
- **Limitation de débit** (`rc_limits`) sur la connexion admin, le changement de mot de passe, le formulaire de contact, l’installation et le téléversement d’images.
- **Anti-spam** sur `/api/contact` : champ honeypot caché `website` + validation serveur stricte + rate limiting.
- **Téléversement sécurisé** (`POST /api/admin/upload`) : réservé aux administrateurs authentifiés + CSRF + limite 3 Mo + double vérification MIME (`finfo` + `getimagesize`) limitée à JPG/PNG/WebP + nom de fichier aléatoire 128 bits.
- **En-têtes HTTP** : `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Permissions-Policy`, `Cross-Origin-Resource-Policy: same-origin`, `Cross-Origin-Opener-Policy: same-origin`, `Strict-Transport-Security` (HTTPS production).
- **Journal d’audit** (`rc_audit`) : enregistre toutes les connexions, échecs d’authentification et mutations d’administration avec `request_id` et hash IP.
- **PWA** : `public_html/sw.js` ne met jamais en cache `/administration`, `/admin`, `/compte`, `/deconnexion`, `/installation`, `/api/admin` ni aucune réponse portant `X-CIEL-Private: 1`.
