# Notifications des matchs — version 1.6.0

Les visiteurs s’abonnent volontairement depuis /notifications, accessible dans l’en-tête, le pied de page, l’accueil et le direct. Le navigateur demande l’autorisation après un clic. L’abonnement est associé à cet appareil et reste indépendant du compte visiteur. Les abonnements sont proposés en français, arabe et anglais. L’utilisateur peut envoyer un test personnel et se désabonner depuis cette page.

## Publications prises en compte

| Modification publiée | Alerte |
| --- | --- |
| Première diffusion d’un match en direct | Le match est en direct, avec son score courant |
| Augmentation du total d’un seul but | But |
| Autre augmentation de score | Nouveau score |
| Baisse de score ou correction d’un résultat final publié | Score corrigé |
| Première validation du résultat final | Fin du match |
| Nouveau carton jaune, carton rouge ou blessure | Une alerte par événement, même sans changement de score |
| Nouveau but avec son joueur renseigné | Une alerte par but, avec minute et maillot ; pas de deuxième alerte identique pour le même changement de score |
| Minute, joueur ou type d’un événement publié corrigé | Événement corrigé |
| Événement publié supprimé | Événement annulé |
| Match reporté, date ou terrain modifié | Report ou rendez-vous modifié |
| Sauvegarde identique, brouillon, horodatage privé ou confirmation du vainqueur seule | Aucune nouvelle alerte |

Les données envoyées sont les noms des équipes, le score publié, le joueur et son numéro, le type d’événement et la minute ou l’heure publique renseignée, éventuellement les tirs au but. Deux homonymes sont distingués par leur équipe et leur maillot. Les dates privées de saisie, les messages, les mots de passe et les demandes d’inscription ne font pas partie des alertes. Une notification ouvre la fiche de la rencontre concernée depuis /direct, /resultats ou /planning, avec un paramètre match limité aux identifiants existants du tournoi. Le service worker refuse une destination externe ou privée. Les synthèses sont regroupées par match, et chaque incident possède son propre regroupement pour ne pas écraser un autre incident publié à la même sauvegarde. Une correction remplace l’incident correspondant. Une réémission est silencieuse et un message retardé ne remplace pas une version plus récente de ce même regroupement. La première publication établit une référence sans rejouer tous les événements d’un ancien brouillon.

## Administration et file d’envoi

Administration > Notifications active ou suspend le module. Une activation peut préparer les quatre tables si le compte MySQL possède CREATE. Sinon, le SQL non destructif SQL/MISE-A-JOUR-NOTIFICATIONS.sql est fourni. Les clés VAPID sont créées uniquement par l’administrateur, stockées dans rc_push_settings et conservées lors d’une désactivation/réactivation. La clé privée n’est jamais renvoyée à l’interface ou au navigateur.

Les alertes et leurs destinataires sont ajoutés dans une file lors de la transaction de publication. Un point de sauvegarde SQL isole les erreurs de cette file : le score reste enregistré et l’administrateur reçoit un avertissement si les alertes ne peuvent pas être préparées. Les révisions concurrentes restent contrôlées. Une sauvegarde identique ne produit pas un deuxième événement.

Un premier lot est envoyé après validation de la transaction, à la fin de la requête HTTP. FastCGI ou LiteSpeed peut libérer la réponse avant l’envoi. Les traitements continuent indépendamment de la page publique ouverte. Chaque lot utilise au maximum huit requêtes réseau simultanées ; un verrou MySQL évite deux workers concurrents sur la même file. Le script CLI ramadan_cup_app/bin/send-push.php reprend les envois restants et les nouvelles tentatives. Il doit être planifié toutes les minutes dans les tâches cron Hostinger.

Un événement expire après cinq minutes. Les erreurs transitoires réseau, HTTP 429 et HTTP 5xx sont reprises jusqu’à quatre tentatives au total, avec délai croissant. Les abonnements signalés expirés sont supprimés. Les enregistrements d’événements sont nettoyés après sept jours lorsque le worker fonctionne. Suspendre le module annule les alertes encore en attente ; les réactiver ne renvoie pas les anciens scores. Les compteurs « acceptés » correspondent à l’acceptation par le service Push, pas à une lecture sur l’appareil.

## Accès et protections

Le public ne peut pas activer le module, consulter les statistiques privées ou déclencher une diffusion générale. Les mutations vérifient l’origine et un jeton CSRF. Chaque appareil conserve une preuve de gestion aléatoire de 32 octets ; le serveur n’enregistre que son hash. Modifier ou supprimer un abonnement existant exige cette preuve. Les clés d’abonnement P-256 sont validées. Les destinations réseau sont limitées aux services Push connus de Google, Mozilla, Microsoft et Apple en HTTPS. Les redirections HTTP sont désactivées et les certificats TLS sont vérifiés.

Le transport utilise minishlink/web-push 11.0.0, VAPID et le chiffrement aes128gcm. Toutes les dépendances PHP sont livrées dans vendor/push ; Composer n’est pas requis sur le serveur. PHP 8.2+, curl, openssl et mbstring sont nécessaires. GMP ou BCMath peut améliorer les performances cryptographiques. L’interface signale les permissions refusées et les environnements non compatibles. Aucune permission n’est demandée automatiquement lors de l’ouverture du site.

## Téléphone et ordinateur

Les notifications peuvent arriver alors que les pages du site sont fermées, sous réserve du support du navigateur, du réseau et des réglages système. Sur iPhone/iPad, le site doit être ajouté à l’écran d’accueil et ouvert depuis cette icône pour demander les notifications, sur iOS/iPadOS compatible. Un navigateur entièrement arrêté ou des notifications bloquées par le système peuvent retarder ou empêcher la réception. Le bouton de test permet de vérifier chaque appareil après la mise en ligne.

## Développement

Le backend est dans app/push.php et app/push-events.php. Le worker privé est bin/send-push.php. Les pages sont frontend/source/app/notifications-page.tsx et admin-notifications.tsx ; les helpers sont frontend/source/lib/push-client.ts et push-text.ts. Le gestionnaire d’événements Push fait partie de public_html/sw.js. Les alertes utilisent la version publique des données du tournoi et n’ajoutent pas de dépendance à une page ouverte ou à son rafraîchissement périodique.

Les tests de développement utilisent des bases locales jetables et des clients réseau simulés. CIEL_PUSH_AUTORUN=0 désactive seulement l’envoi de fin de requête dans ces tests ; aucune route HTTP ne peut choisir ce réglage. Le callback de test du worker n’est pas exposé par l’API. Les tests de navigateur sont simulés avec JSDOM et fake-indexeddb ; le développement utilise Node.js 24.22+.

Sources officielles :
- https://github.com/web-push-libs/web-push-php
- https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- https://learn.microsoft.com/en-us/microsoft-edge/progressive-web-apps/how-to/push
- https://www.hostinger.com/support/1583465-how-to-set-up-a-cron-job-at-hostinger/
- https://www.hostinger.com/support/5792082-how-to-solve-common-composer-issues-at-hostinger/

La version 1.6 conserve les quatre tables et les clés de la version 1.5. Aucun nouvel import SQL n’est requis si le module fonctionne déjà. Ce site utilise les événements saisis et publiés par son organisation ; il ne récupère pas de données de matchs auprès de Flashscore.

Les paquets Push conservent un type de transport compris par le service worker 1.5, avec le type d’incident détaillé dans incidentKind. Les abonnés dont le site est fermé peuvent donc recevoir les nouveaux cartons et blessures avant leur prochaine visite. La version 1.6 utilise targetUrl pour ouvrir directement le planning d’un report ; le lien de repli reste la fiche de match accessible depuis le direct. Les abonnements et la clé VAPID ne sont pas réinitialisés.
