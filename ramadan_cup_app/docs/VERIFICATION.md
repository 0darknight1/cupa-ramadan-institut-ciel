# Vérifications — Ramadan Cup Hostinger 1.6.1

Date : 29 novembre 2026, heure de Casablanca.

| Contrôle | Résultat |
| --- | --- |
| Tournoi et sécurité API, avec homonymes dans une équipe et entre équipes | 24/24, groupe principal inclus |
| Comptes visiteurs et accès administrateur séparés | 9/9, groupe principal inclus |
| Abonnements, incidents, reports, corrections et file Web Push | 12/12, groupe principal inclus |
| Interface, thèmes, onglets et service worker | 33/33 |
| Transport chiffré, VAPID, locales, reprises et expiration | 164 assertions réussies |
| Identité des homonymes, confidentialité des événements et regroupements | 24 assertions réussies |
| Unicode/dates du socle sans intl ni mbstring | 17 assertions réussies |
| PHP 8.4.27, dépendances et fichiers de développement inclus | 774 fichiers valides |
| Vérification TypeScript et compilation JS/CSS 1.6 | Réussies |
| Contrôle visuel Chromium | Accueil, thème clair/sombre, équipes et tampon, fiche de match, récompenses, arabe et navigation par tour |
| Format étroit | Largeur CSS 337 px vérifiée ; tableau d’effectif défile à l’intérieur de sa zone, sans élargir la page |

Le serveur de test est Apache 2.4.71, PHP 8.4.27 et MariaDB 11.8.9 sous Linux en HTTPS. Toutes les bases sont jetables. Aucun identifiant réel ni donnée du tournoi en production n’a été utilisé. La compatibilité sans intl/mbstring concerne le socle ; Web Push exige PHP 8.2+, curl, openssl et mbstring.

Les tests d’inscription et d’administration autorisent deux joueurs ayant le même nom complet, dans une même équipe ou dans des équipes et demandes différentes. Ils vérifient les identifiants propres à chaque joueur et le refus de numéros de maillot identiques dans une équipe. Les contrôles de noms d’équipes, d’accès, de CSRF, d’origine et de révision restent actifs.

Les scénarios de notification vérifient plusieurs buts enregistrés à la même publication, les cartons jaunes/rouges et blessures sans changement de score, les corrections et annulations, le report d’un match, le changement de terrain, la fin du match et les sauvegardes sans doublon. Les brouillons et les heures privées de saisie restent exclus. Une panne de la file ne fait pas perdre le score enregistré. Un clic sur une alerte ouvre la fiche du bon match. La première publication ne rejoue pas tous les événements d’un ancien brouillon.

Les requêtes de transport sont réellement chiffrées en aes128gcm avec VAPID ; les réponses des services Push sont simulées. Les erreurs temporaires, nouvelles tentatives, limites, expiration et suppression d’un abonnement expiré sont contrôlées. Les tests du service worker simulent une réception sans page ouverte et des incidents distincts à la même révision, les doublons silencieux, les versions retardées et les liens sûrs. Aucun push n’a été envoyé à des abonnés réels.

Le contrôle visuel utilise un aperçu local avec données fictives, les mêmes fichiers compilés et un profil de téléphone simulé par le zoom du navigateur. Il ne remplace pas un essai sur téléphone physique. Le thème est conservé après navigation, les onglets changent les rencontres affichées et la fiche montre le joueur avec son maillot. Le tampon apparaît sur le perdant confirmé, y compris après tirs au but. La vidéo et les logos restent ceux de la version 1.5.

La version 1.6 conserve les tables et les clés VAPID de la 1.5. Le paquet ne contient ni config.php réel, ni session, journal, base de test, node_modules ou runtime de test. config.example.php sert uniquement aux installations neuves. Les dépendances PHP livrées restent celles de la version 1.5, dont l’audit Composer n’avait signalé aucun avis de sécurité lors du contrôle.

Cette mise à jour n’a pas été déployée sur le compte Hostinger du propriétaire. La réception réelle sur téléphone et PC reste à vérifier après transfert, avec le bouton de test. Les réglages du navigateur, les autorisations du système, HTTPS et le cron sont nécessaires. Le guide LIRE-MOI-MISE-A-JOUR.txt décrit les étapes.

La version 1.6.1 ajoute le paquet XAMPP correspondant et reconnaît les tables facultatives du module Push dans l’installateur local. Le contact VAPID est configurable pour les essais localhost. Les fichiers compilés de l’interface restent identiques à la 1.6.0, et le cache de service worker passe en 1.6.1. Le guide de transfert distingue une mise à jour de code d’une première migration de données.
