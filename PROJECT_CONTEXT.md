# PROJECT CONTEXT — Ramadan Cup Institut CIEL

Ce document conserve la mémoire technique complète du projet afin de pouvoir reprendre le développement depuis n’importe quel poste sans jamais perdre le contexte ni casser la compatibilité de production.

---

## 1. Identité et environnements

- **Projet :** Ramadan Cup — Institut CIEL (Tanger, Maroc)
- **Édition courante :** `2026 / 2027` (historique depuis `2022`)
- **Production (Hostinger) :** `https://cupa-ciel-ramadan.com/`
- **Développement local (XAMPP Windows) :** `http://localhost/ramadan_cup/` (`C:\xampp\htdocs\ramadan_cup\`)
- **Récupération :** Le code source original v1.6.2 (`public_html/`, `ramadan_cup_app/`, `SQL/`) ainsi que la base locale `ramadan_cup` (8 tables `rc_*`) ont été retrouvés dans le workspace local et vérifiés contre le site live `https://cupa-ciel-ramadan.com/`. La version **2.0.0** fait évoluer directement cette architecture sans réécriture destructive.

---

## 2. Architecture technique

- **Backend :** PHP 8.0+ / 8.2+ natif (compatible PHP 8.0.30 sous XAMPP et PHP 8.2/8.4 sur Hostinger), PDO avec requêtes préparées (`ATTR_EMULATE_PREPARES => false`), sans framework lourd ni Composer requis sur le serveur.
- **Séparation public / privé :**
  - `public_html/` : seul dossier exposé par le serveur web (Hostinger). Contient `index.php`, `.htaccess`, `manifest.webmanifest`, `sw.js`, `offline.html`, et `assets/`.
  - `ramadan_cup_app/` : dossier privé placé à côté de `public_html/`. Contient `config.php` (ignoré par Git), `app/`, `bin/`, `database/`, `storage/`, `vendor/`, `frontend/`.
  - En local XAMPP, un fichier racine `.htaccess` route de manière transparente `http://localhost/ramadan_cup/...` vers `public_html/...` tout en renvoyant `403 Forbidden` sur `ramadan_cup_app/`, `SQL/`, `.git/`, etc.
- **Frontend :** React 19 + TypeScript + `lucide-react` précompilés en local avec `esbuild` (`ramadan_cup_app/frontend/build.mjs`) vers deux fichiers statiques versionnés (`public_html/assets/application-v2.0.0.js` et `application-v2.0.0.css`). Aucun serveur Node.js n’est requis en exécution.
- **Bootstrap & API :**
  - `public_html/index.php` -> `app/bootstrap.php` -> `app/router.php`
  - Chaque page SPA reçoit l’état public JSON initial dans `<script id="cup-bootstrap">` puis rafraîchit `/api/cup` toutes les 10 secondes (network-first).
  - Endpoints API :
    - `GET /api/cup` — état public filtré (jamais de brouillons ni d’horodatages privés `recordedAt`)
    - `POST /api/contact` — formulaire de contact (honeypot `website` + rate limit + PDO -> `rc_messages`)
    - `POST /api/register` — désactivé (`403 PUBLIC_REGISTRATION_DISABLED`)
    - `GET /api/admin` — données complètes admin (session + `X-CIEL-Private: 1`)
    - `POST /api/admin` — mutations transactionnelles admin (session + Same-Origin + CSRF + verrou optimiste `revision` + `rc_audit`)
    - `POST /api/admin/upload` — téléversement sécurisé d’images historiques (JPG/PNG/WebP <= 3 Mo, `finfo` + `getimagesize`, nom hex aléatoire)
    - `/api/push/*` — module Web Push facultatif

---

## 3. Base de données MySQL (`ramadan_cup`) — Architecture `rc_*`

**Règle absolue : ne jamais créer de tables parallèles (`matches`, `teams`, `players`, `admins`) et ne jamais exécuter de `DROP TABLE` sur la production.**

### Les 8 tables principales (`SQL/INSTALLATION-NEUVE.sql`)

| Table | Rôle |
| --- | --- |
| `rc_state` | Stocke l’état complet du tournoi sous `id = 'main'`, avec verrou optimiste `revision BIGINT` et `data LONGTEXT` (JSON UTF-8). |
| `rc_admins` | Comptes administrateurs (`id`, `email`, `name`, `password_hash` bcrypt cost 12, `auth_version` pour révocation globale de sessions, `created_at`). |
| `rc_registrations` | Archive historique des anciennes inscriptions publiques (conservée en lecture seule). |
| `rc_player_claims` | Ancienne table de réservation de noms (conservée mais non bloquante ; les homonymes sont autorisés via UUID). |
| `rc_messages` | Messages reçus via `/contact` (`id`, `name`, `email`, `message`, `created_at`, `is_read`). |
| `rc_limits` | Limitation de débit par IP/action (`limit_key`, `counter`, `expires_at`). |
| `rc_audit` | Journal d’audit immuable des connexions et mutations admin (`admin_id`, `action`, `entity_id`, `ip_hash`, `request_id`, `created_at`). |
| `rc_members` | Ancienne table des comptes visiteurs (conservée pour historique ; routes `/connexion` et `/creer-compte` désactivées en v2.0.0). |

*(+ 4 tables Web Push facultatives dans `SQL/MISE-A-JOUR-NOTIFICATIONS.sql` : `rc_push_settings`, `rc_push_subscriptions`, `rc_push_events`, `rc_push_queue`.)*

### Structure JSON de `rc_state.data` (rétrocompatible v1.6 -> v2.0)

Au chargement, `normalize_loaded_cup()` dans `app/tournament.php` hydrate automatiquement en mémoire les champs v2.0 manquants des anciens enregistrements `rc_state` :

```json
{
  "revision": 42,
  "bracketPublished": true,
  "settings": {
    "edition": "2026 / 2027",
    "registrationOpen": "2026-11-01T00:00:00.000Z",
    "registrationClose": "2027-02-20T22:59:00.000Z",
    "registrationEnabled": false,
    "demo": false,
    "email": "",
    "phone": "",
    "address": { "fr": "Tanger, Maroc", "en": "Tangier, Morocco", "ar": "طنجة، المغرب" },
    "intro": { "fr": "...", "en": "...", "ar": "..." },
    "history": [
      { "id": "history-0", "title": "2022", "champion": "", "image": "", "text": { "fr": "...", "en": "...", "ar": "..." } }
    ],
    "rules": {
      "version": 1,
      "updatedAt": "",
      "incompleteNotice": { "fr": "...", "ar": "...", "en": "..." },
      "preamble": { "fr": "...", "ar": "...", "en": "..." },
      "articles": [
        { "id": "art-9", "number": "9", "title": { "fr": "...", "ar": "...", "en": "..." }, "body": { "fr": "...", "ar": "...", "en": "..." } }
      ],
      "closing": { "fr": "...", "ar": "...", "en": "..." }
    }
  },
  "teams": [
    {
      "id": "uuid",
      "name": "Nom",
      "short": "ABR",
      "color": "#34469b",
      "players": [
        { "id": "uuid", "firstName": "...", "lastName": "...", "nickname": "", "number": 1, "role": "goalkeeper" }
      ]
    }
  ],
  "rounds": [{ "fr": "Quarts de finale", "en": "Quarter-finals", "ar": "ربع النهائي" }],
  "matches": [
    {
      "id": "r1m1",
      "round": 0,
      "position": 0,
      "home": "team-id",
      "away": "team-id",
      "sourceHome": null,
      "sourceAway": null,
      "date": "2027-03-06T17:00:00.000Z",
      "venue": "Terrain CIEL",
      "status": "scheduled|live|finished|postponed|cancelled",
      "phase": "|first_half|half_time|second_half|extra_time|penalties",
      "liveMinute": null,
      "bye": false,
      "homeScore": null,
      "awayScore": null,
      "homePenalties": null,
      "awayPenalties": null,
      "events": [
        { "id": "uuid", "playerId": "uuid", "type": "goal|own_goal|penalty_goal|penalty_miss|yellow|red|injury|substitution", "minute": 12, "occurredAt": "...", "recordedAt": "..." }
      ],
      "validated": false,
      "winnerId": null,
      "livePublished": false,
      "liveUpdatedAt": null
    }
  ],
  "awards": { "goalkeeper": "", "mvp": "", "team": "", "bestScorer": "" },
  "editionsArchive": []
}
```

---

## 4. Règles métier clés

1. **Inscriptions publiques fermées :** Toutes les équipes et tous les joueurs sont créés manuellement par l’administration (individuellement ou via import multiple / saisie séquentielle de tirage au sort).
2. **Homonymes et surnoms autorisés :** Deux joueurs peuvent partager exactement le même prénom, nom et surnom ; chaque joueur possède un UUID unique (`id`) et un numéro de maillot distinct au sein de son équipe.
3. **Validation et progression du tableau :**
   - Un score brouillon ou en direct n’est jamais comptabilisé dans les statistiques officielles (Goleador, cartons, victoires/défaites).
   - Le score validé doit correspondre aux buts enregistrés (`goal` + `penalty_goal` + `own_goal` adverse).
   - La confirmation du vainqueur fait avancer l’équipe au tour suivant et marque l’équipe éliminée en gris + tampon/croix rouge.
   - Modifier un résultat ou un vainqueur déjà confirmé exige une confirmation explicite (`acknowledgeReset: true`) et réinitialise proprement les tours suivants sans écrasement silencieux.
4. **Classement Goleador :** Calculé automatiquement depuis les matchs validés uniquement ; inclut `goal` et `penalty_goal` en cours de match, exclut `own_goal` et les séances de tirs au but (`homePenalties`/`awayPenalties`). Les ex æquo partagent le même rang.
5. **Règlement intérieur unique et popup versionné :** La page `/reglement` et le popup de première visite lisent la même source `cup.settings.rules`. La clé d’acceptation est `ramadan_cup_rules_accepted_v{version}`. Publier une nouvelle version incrémente `version` et réaffiche le popup aux visiteurs. Les articles 1 à 8 restent clairement signalés en attente tant que les pages officielles ne sont pas saisies par l’administration.

---

## 5. Sécurité et PWA

- Cookies de session `__Host-CIEL_*` en production (`Secure`, `HttpOnly`, `SameSite=Lax`, `use_strict_mode=1`, `session_regenerate_id(true)` au login, expiration 30 min inactivité / 8 h max).
- Vérification systématique d’origine (`same_origin()`), jeton CSRF 64 hex (`X-CSRF-Token`), verrou optimiste (`revision`), transactions PDO, et rate limiting SQL (`rc_limits`).
- En-têtes de sécurité stricts (`CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `HSTS` en HTTPS production).
- Service Worker `public_html/sw.js` (`v2.0.0`) : ne met JAMAIS en cache `/administration`, `/admin`, `/compte`, `/deconnexion`, `/installation`, ni les réponses marquées `X-CIEL-Private: 1` ou `/api/admin`. Utilise `network-first` (`cache: no-store`) pour `/api/cup` afin que les scores en direct restent toujours frais.
