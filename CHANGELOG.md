# Changelog — Ramadan Cup Institut CIEL

Toutes les modifications notables du projet sont documentées ici.

## [2.0.0] — 2026-11-30

### En-tête, navigation, langues et thèmes
- Suppression complète de la barre supérieure secondaire (`.utility-bar`).
- Suppression de tous les liens et formulaires publics `Connexion`, `Inscription` et `Inscrire mon équipe` (en-tête, accueil, menu mobile, pied de page et backend).
- Blocage serveur des routes `/inscription`, `/connexion`, `/creer-compte`, `/mon-compte` (HTTP 403) et `POST /api/register` (`PUBLIC_REGISTRATION_DISABLED`), tout en préservant les tables historiques `rc_registrations` et `rc_members`.
- Nouvelle navigation principale unifiée à 9 entrées : **Accueil, Tournoi, Équipes, Matchs, Règlement, Goleador, Récompenses, Notre histoire, Contact** (`Règlement` immédiatement à côté de `Matchs`).
- Remplacement des 3 boutons de langue par un sélecteur unique **Icône Globe + code (FR/AR/EN) + flèche déroulante** affichant `Français — FR`, `العربية — AR`, `English — EN` avec coche de sélection, support complet RTL/LTR et persistance `localStorage`.
- Remplacement du bouton texte `Mode clair / Mode sombre` par un **bouton icône unique** (Lune en mode clair, Soleil en mode sombre), sans flash au chargement (`theme.js`).

### Règlement intérieur et fenêtre obligatoire de première visite
- Nouvelle page publique dédiée `/reglement` (`Règlement intérieur` / `القانون الداخلي` / `Tournament Rules`) alimentée par une source unique (`cup.settings.rules` / `app/rules-default.php`).
- Intégration exacte du texte arabe officiel disponible (préambule + articles 9, 10 et 11 + conclusion) avec traductions fidèles en français et anglais, et bandeau indiquant que les articles 1 à 8 sont en attente des pages officielles restantes.
- Fenêtre modale obligatoire à la première visite avec logos Institut CIEL + Accréditation, défilement obligatoire jusqu’en bas, case à cocher de confirmation, bouton traduit (`J'ai compris` / `فهمت` / `I understand`), blocage Escape/clic extérieur, clé versionnée `ramadan_cup_rules_accepted_v1`, jamais affichée dans l’administration.
- Possibilité pour l’administration d’éditer, traduire et publier une nouvelle version (`v2`, `v3`…) réaffichant automatiquement la fenêtre aux visiteurs.

### Tournoi, Matchs, Équipes, Live Score et Récompenses
- Support des tableaux à élimination directe de **2, 4, 8, 16, 32, 64 et 128 équipes** ainsi que des nombres arbitraires avec exemptions automatiques (BYEs).
- Export / impression PDF du tableau du tournoi (`@media print` paysage avec logos Institut CIEL) et défilement horizontal sur mobile (avec bascule optionnelle en vue par tour).
- Page unifiée `/matchs` avec onglets de statut (**Tous les matchs, À venir, En direct, Terminés, Reportés**) + filtres par tour, équipe et date.
- Support des phases en direct (`1re mi-temps`, `Mi-temps`, `2e mi-temps`, `Prolongation`, `Tirs au but`), minute manuelle, statut `Annulé`, et types d’événements enrichis (`goal`, `own_goal`, `penalty_goal`, `penalty_miss`, `yellow`, `red`, `injury`, `substitution`).
- Comptabilisation exacte des buts contre son camp et exclusions des tirs au but / CSC du classement Goleador.
- Fiches équipes enrichies : matchs joués, victoires, défaites, buts, cartons jaunes/rouges, surnoms des joueurs (homonymes et surnoms identiques toujours autorisés via UUID uniques).

### Administration complète et sécurité
- Extension du tableau de bord d’administration avec les 19 modules : **Tableau de bord, Éditions, Tournois, Équipes, Joueurs, Planning, Matchs, Live Score, Résultats, Cartons, Goleador, Récompenses, Règlement intérieur, Notre histoire, Messages, Notifications, Administrateurs, Paramètres, Journal d’activité** + Déconnexion.
- Générateur de tableau vide + **Saisie séquentielle en masse** dans l’ordre du tirage au sort hors ligne (sans listes déroulantes individuelles) + import multiple d’équipes.
- Console Live Score dédiée avec contrôle des phases, minute manuelle et ajout rapide d’événements.
- Gestion multi-administrateurs sécurisée sur `rc_admins`, téléversement d’images historiques sécurisé (`finfo` + `getimagesize` + `.htaccess` bloquant PHP), suppression sécurisée de messages, archivage des éditions et export JSON.
- Compatibilité 100 % non destructive avec la base existante `ramadan_cup` (`rc_*`), plus routeur XAMPP `.htaccess` permettant `http://localhost/ramadan_cup/` sans configuration complexe.
- Mise à jour du Service Worker PWA (`v2.0.0`) avec stratégie network-first stricte pour `/api/cup` et exclusion totale de l’administration.

## [1.6.2] — 2026-11-29
- Version de production précédente déployée sur `https://cupa-ciel-ramadan.com/` : thème clair/sombre, Web Push, tampon `ELIMINATED`, homonymes autorisés, bandeau des scores en direct, comptes visiteurs (`rc_members`).
