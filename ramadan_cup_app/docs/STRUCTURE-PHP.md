# Structure du paquet Ramadan Cup CIEL 2.0.0

`public_html` est le seul dossier publié par le domaine sur Hostinger. Il contient le contrôleur `index.php`, les médias, les fichiers compilés de l’interface (`application-v2.0.0.js` / `application-v2.0.0.css`) et la PWA (`manifest.webmanifest`, `sw.js`, `offline.html`). Il charge le backend situé à `../ramadan_cup_app/app/bootstrap.php`. La configuration centrale se trouve dans `ramadan_cup_app/config.php` ; aucune valeur MySQL n’est injectée dans le navigateur.

| Emplacement | Rôle |
| --- | --- |
| `config.example.php` | Modèle Hostinger/production (copier vers `config.php`) |
| `config.local.example.php` | Modèle XAMPP local (`http://localhost/ramadan_cup`) |
| `app/bootstrap.php` | Chargement des modules PHP |
| `app/rules-default.php` | Source unique par défaut du Règlement intérieur (FR/AR/EN) |
| `app/functions.php` | Configuration, PDO, sessions, CSRF, rate limiting, audit |
| `app/router.php` | Routes publiques, blocage inscriptions/comptes publics, accès admin et API |
| `app/tournament.php` | Normalisation rétrocompatible `rc_state`, générateur de tableau 2..128, règles, événements |
| `app/actions.php` | Actions d’administration (19 modules), téléversement sécurisé, contact, audit |
| `app/views.php` | Connexion/sécurité admin, installation et HTML de chargement SPA |
| `app/push.php` & `app/push-events.php` | Module Web Push facultatif |
| `app/compat.php` | Adaptations Unicode et dates compatibles PHP 8.0+ |
| `app/install.php` | Installateur local sécurisé (désactivé en production) |
| `database/` | Schéma `schema.sql`, migrations non destructives et `seed.json` |
| `storage/` | Sessions et journaux privés créés à l’exécution |
| `vendor/` | Polyfills Unicode & Web Push livrés (sans Composer sur le serveur) |
| `public_html/assets/theme.js` | Application du thème mémorisé avant le rendu (sans flash) |
| `public_html/assets/uploads/.htaccess` | Bloque toute exécution de script dans les images téléversées |
| `frontend/` | Sources React/TypeScript, script `build.mjs` et tests unitaires |

Le frontend est précompilé dans `public_html/assets/application-v2.0.0.{js,css}`. Si vous modifiez les sources TypeScript/React, exécutez `npm ci && npx tsc --noEmit && npm run build` depuis `ramadan_cup_app/frontend` sur un poste de développement.
