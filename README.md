# Ramadan Cup — Institut CIEL (v2.0.0)

Application web & PWA officielle du tournoi **Ramadan Cup — Institut CIEL (Tanger, Maroc)** — Édition **2026 / 2027**.

- **Production :** https://cupa-ciel-ramadan.com/
- **Développement local (XAMPP) :** http://localhost/ramadan_cup/
- **Stack :** PHP 8.0+ / 8.2+ (PDO), MySQL / MariaDB (architecture `rc_*`), HTML5, CSS3, React/TypeScript précompilé (`esbuild`), PWA (`manifest.webmanifest` + `sw.js`), Apache `.htaccess`.

---

## Architecture du dépôt

```text
ramadan_cup/
├── .htaccess                     # Routeur XAMPP local uniquement (ne PAS téléverser dans public_html Hostinger)
├── .gitignore                    # Exclut config.php, sessions, logs, node_modules, ZIPs
├── README.md                     # Guide complet d’installation XAMPP & Hostinger
├── CHANGELOG.md                  # Journal des versions (v1.6.2 -> v2.0.0)
├── PROJECT_CONTEXT.md            # Contexte technique, schéma rc_*, règles métier et décisions
├── SQL/
│   ├── INSTALLATION-NEUVE.sql    # Schéma complet pour installation neuve (8 tables rc_*)
│   ├── MISE-A-JOUR-2.0.sql       # Vérification / migration non destructive 1.6 -> 2.0
│   ├── MISE-A-JOUR-COMPTES.sql   # Table historique rc_members
│   └── MISE-A-JOUR-NOTIFICATIONS.sql # 4 tables Web Push facultatives
├── public_html/                  # SEUL dossier exposé publiquement sur Hostinger
│   ├── .htaccess
│   ├── index.php
│   ├── manifest.webmanifest
│   ├── sw.js
│   ├── offline.html
│   ├── favicon.svg
│   └── assets/
│       ├── application-v2.0.0.css
│       ├── application-v2.0.0.js
│       ├── access.css
│       ├── offline.css
│       ├── theme.js
│       ├── ciel.png
│       ├── accredite.png
│       ├── eliminated-stamp.png
│       ├── hero-poster.jpg
│       ├── ramadan-night.mp4
│       ├── icon-192.png
│       ├── icon-512.png
│       ├── fonts/
│       └── uploads/              # Photos historiques téléversées (.htaccess bloque toute exécution PHP)
└── ramadan_cup_app/              # Dossier PRIVÉ (à placer À CÔTÉ de public_html sur Hostinger)
    ├── config.example.php        # Modèle de configuration production Hostinger
    ├── config.local.example.php  # Modèle de configuration locale XAMPP
    ├── app/                      # Modules PHP (bootstrap, router, functions, tournament, actions, views, rules-default, push)
    ├── bin/send-push.php         # Worker CLI cron Web Push
    ├── database/                 # schema.sql, seed.json, migrations/
    ├── docs/                     # Documentation sécurité, assets, notifications, licences
    ├── frontend/                 # Sources TypeScript/React + build.mjs (compilé en local uniquement)
    ├── storage/                  # sessions/ et logs/ (privés)
    └── vendor/                   # Polyfills Unicode & Web Push inclus (sans Composer requis sur Hostinger)
```

---

## Installation locale (Windows + XAMPP)

1. Placez le dossier `ramadan_cup` dans `C:\xampp\htdocs\ramadan_cup\`.
2. Démarrez **Apache** et **MySQL** dans **XAMPP Control Panel**.
3. Copiez `ramadan_cup_app/config.local.example.php` vers `ramadan_cup_app/config.php` :
   - `app_env`: `'development'`
   - `app_url`: `'http://localhost/ramadan_cup'`
   - `db_host`: `'127.0.0.1'`, `db_name`: `'ramadan_cup'`, `db_user`: `'root'`, `db_password`: `''`
4. **Si la base `ramadan_cup` existe déjà** (tables `rc_*`) : aucune réinitialisation n’est nécessaire ! Ouvrez directement `http://localhost/ramadan_cup/`.
5. **Pour une nouvelle base vide** : ouvrez `http://localhost/ramadan_cup/installation` et créez votre premier compte administrateur (mot de passe 12 caractères minimum). Aucun mot de passe par défaut n’est codé en dur.

---

## Déploiement sur Hostinger (Production)

### A. Mise à jour d’une installation existante (`cupa-ciel-ramadan.com`)

> **IMPORTANT :** Ne supprimez ni ne réinitialisez JAMAIS la base de données MySQL existante. Conservez votre `ramadan_cup_app/config.php` et votre dossier `ramadan_cup_app/storage/` existants.

1. Utilisez l’archive **`ramadan-cup-v2.0.0-update-only.zip`** (elle ne contient PAS `config.php` ni `storage/`).
2. Sauvegardez d’abord votre base MySQL via phpMyAdmin (Export SQL) et votre dossier actuel.
3. Téléversez les fichiers mis à jour :
   - Contenu de `public_html/` → dans votre dossier `public_html/` Hostinger.
   - Contenu de `ramadan_cup_app/` → dans votre dossier `ramadan_cup_app/` situé **à côté** de `public_html/`.
4. *(Facultatif)* `SQL/MISE-A-JOUR-2.0.sql` est strictement non destructif : les 8 tables `rc_*` existantes restent 100 % compatibles sans aucune perte de données.
5. Vérifiez que `ramadan_cup_app/config.php` contient `setup_enabled => false` et `setup_key => ''`.
6. Ouvrez `https://cupa-ciel-ramadan.com/` : le nouveau service worker (`v2.0.0`) actualisera automatiquement le cache PWA, et les visiteurs verront la fenêtre obligatoire du Règlement intérieur (`v1`).

### B. Nouvelle installation complète sur Hostinger

1. Extrayez **`ramadan-cup-v2.0.0-full.zip`**.
2. Placez `public_html/*` dans le document root `public_html/` et placez `ramadan_cup_app/` **au-dessus** (au même niveau que `public_html/`, jamais dedans).
3. Dans phpMyAdmin, sélectionnez votre base MySQL créée dans hPanel et importez `SQL/INSTALLATION-NEUVE.sql`.
4. Copiez `ramadan_cup_app/config.example.php` vers `ramadan_cup_app/config.php`, remplissez vos identifiants MySQL hPanel, mettez `setup_enabled => true` et une clé aléatoire `setup_key` de 64 caractères hexadécimaux.
5. Ouvrez `https://votre-domaine/installation`, créez votre compte administrateur.
6. Immédiatement après, remettez `setup_enabled => false` et `setup_key => ''` dans `ramadan_cup_app/config.php`.

---

## Accès Administration

- **URL de connexion :** `/admin/connexion` (ex. `http://localhost/ramadan_cup/admin/connexion` ou `https://cupa-ciel-ramadan.com/admin/connexion`)
- **Tableau de bord :** `/administration`
- Les liens publics d’inscription d’équipe et de création de compte visiteur sont entièrement désactivés (frontend et backend). Les équipes et joueurs sont créés manuellement par l’administration.

---

## Recompiler le frontend (développement uniquement)

Node.js n’est **pas requis** sur XAMPP ni sur Hostinger. Il sert uniquement si vous modifiez les sources React/TypeScript dans `ramadan_cup_app/frontend/source/` :

```bash
cd ramadan_cup_app/frontend
npm ci
npx tsc --noEmit
npm run build
```
