# Kart Rivals Discord

`/records` affiche les dix meilleurs tours d’un circuit. Cherche par nom ou ville.
Le serveur et le salon de test sont configurables. Discord affiche les réponses à la
personne qui utilise la commande.

## Installer

1. Crée une application dans le [portail développeur Discord](https://discord.com/developers/applications).
   Active **Guild Install**, ajoute les scopes `bot` et `applications.commands`, puis
   installe l’application sur ton serveur. Copie **Application ID**, **Public Key**,
   l’ID du serveur et l’ID du salon de test.
2. Déploie [l’API Kart Rivals](https://github.com/maelvanden/KART-RIVALS/blob/main/docs/discord-records.md).
   Renseigne sa clé dédiée et son URL ainsi que les valeurs Discord dans l’environnement
   du service. Utilise `.env.local` pour les tests locaux et `.env.example` comme modèle.
3. Héberge le service avec Node.js 24 et une URL HTTPS. Lance le processus avec
   `node server.mjs`, ou `node --env-file=.env.local server.mjs` en local.
   Ajoute `https://TON-HOTE/interactions` comme **Interactions Endpoint URL** dans Discord.
4. Ajoute temporairement `DISCORD_BOT_TOKEN` à ton environnement local, puis lance
   `node --env-file=.env.local register-discord-records.mjs`.
5. Dans le salon de test, compare `/records` au classement du même circuit dans Kart Rivals.

## Commandes disponibles

| Commande | Paramètres | Résultat |
| --- | --- | --- |
| `/records` | circuit | Top 10 des chronos validés |
| `/profil` | pilote | Elo, bilan des matchs, jusqu’à 5 records personnels |
| `/classement` | aucun | Top 10 Elo des pilotes publics ayant joué un match |
| `/circuit` | circuit | Ville, adresse, longueur, site officiel et record |
| `/comparaison` | pilote1, pilote2, circuit | Meilleurs chronos sur le même circuit et écart |
| `/mesrecords` | pilote, page facultative | Tous les records personnels, 10 circuits par page |
| `/rival` | pilote, circuit | Prochain chrono strictement meilleur parmi les pilotes publics |
| `/dernierschronos` | aucun | 10 derniers chronos validés de pilotes publics, toutes sources |
| `/circuits` | ville, page facultative | Recherche partielle par ville, 10 circuits par page |
| `/aide` | aucun | Commandes et mode d’emploi |

Les pilotes se sélectionnent par leur **pseudo Kart Rivals**, avec autocomplétion.
Les profils non découvrables, bannis et de démonstration sont exclus de la recherche,
des fiches, du classement et de la comparaison. Les réponses restent privées et limitées
au serveur/salon de test configurés. Aucun chrono manquant n’est inventé.
Les records utilisent les mêmes sources validées que l’application ; la comparaison
ne garantit pas les mêmes conditions de roulage entre deux sessions.

## Mise à jour depuis un téléphone (FadeHost)

1. Déployer d’abord la nouvelle fonction Supabase `discord-data` (workflow du dépôt de l’application).
2. Dans les variables FadeHost, renseigner `DISCORD_APPLICATION_ID`, `DISCORD_GUILD_ID`
   et `DISCORD_BOT_TOKEN` (le jeton du bot depuis le portail Discord, jamais la clé publique).
   Conserver les autres variables existantes, notamment `DISCORD_TEST_CHANNEL_ID`.
3. Redéployer la dernière version de `main`. Si le token est présent, le serveur
   enregistre les dix commandes au démarrage. Les logs confirment chaque commande.
4. Tester dans le salon configuré. Conserver le token : il sert aussi à la connexion
   permanente nécessaire à l’accueil automatique des nouveaux membres.

L’ancien script `node register-discord-records.mjs` enregistre désormais les dix commandes.
Il met à jour chacune d’elles sans supprimer les autres commandes éventuelles du serveur.

`/mesrecords` et `/rival` demandent un pseudo Kart Rivals : aucun compte Discord
n’est automatiquement lié. `/rival` ignore les ex æquo et choisit un seul pilote
si plusieurs personnes détiennent le prochain temps à battre. Il ne se limite pas au top 10.
Les profils privés, bannis et de démonstration ne sont pas affichés dans les nouvelles commandes.
`/dernierschronos` trie par date de validation, pas par date de roulage.

Pour poursuivre une liste, relancer la même commande avec `page:2`, puis 3, etc.
Le pied de l’embed indique s’il reste une page. Les commandes gardent leurs réponses privées.

La migration `20261223000083_discord_commands.sql` doit être appliquée avant le
redéploiement du bot ; elle ajoute deux fonctions SQL accessibles uniquement au service backend.

## Accueil automatique des nouveaux membres

Le bot envoie un embed vert lime avec la mention et l’avatar du nouveau membre dans
le salon `1571089851330068500`. Seuls les nouveaux membres humains du serveur
`DISCORD_GUILD_ID` sont concernés : aucun message de bienvenue au démarrage ni pour
les membres déjà présents. Les salons règlement et général sont repérés par leur nom ;
s’ils sont introuvables, le texte reste utilisable sans lien inventé.

1. Discord Developer Portal → application → **Bot → Privileged Gateway Intents** :
   activer **Server Members Intent**, puis enregistrer. Message Content Intent et
   Presence Intent ne sont pas nécessaires.
2. Conserver `DISCORD_BOT_TOKEN` et `DISCORD_GUILD_ID` dans FadeHost. Le jeton est
   désormais nécessaire en permanence pour recevoir les arrivées, pas seulement pour
   enregistrer les commandes. `DISCORD_WELCOME_CHANNEL_ID` permet de changer le salon
   (facultatif : l’identifiant ci-dessus est utilisé par défaut).
3. Dans le salon, autoriser le bot à **Voir le salon**, **Envoyer des messages** et
   **Intégrer des liens**.
4. **Save & redeploy** installe les dépendances puis démarre l’écoute Gateway. Le log
   `Accueil automatique connecté` confirme la connexion. Les commandes continuent de
   passer par le point de terminaison HTTP existant ; ne pas le supprimer.
5. Tester avec l’arrivée d’un nouveau membre. Les messages sont publics dans le salon
   d’accueil et seule la personne accueillie est mentionnée. Les doublons d’un même
   événement sont filtrés et les reprises utilisent un nonce Discord stable.

Le SDK Discord gère les heartbeats, les limites REST et la reconnexion. Une arrivée
pendant une coupure non récupérable n’est pas rejouée à partir de la liste des membres.
Ne pas retirer le jeton si l’accueil automatique doit rester actif.

### Bannière personnalisée

Chaque arrivée produit une image PNG 1200×440 intégrée à l’embed : fond noir,
accent jaune fluo, logo Kart Rivals original, avatar rond et pseudo du membre.
Les images sont calculées localement avec `@napi-rs/canvas` ; aucune API d’image ni
clé supplémentaire n’est nécessaire. Le logo et la police sont embarqués dans `assets/`.
La police DejaVu Sans Bold est distribuée avec sa licence (sous-ensemble Latin/grec/cyrillique).

Autoriser aussi **Joindre des fichiers** dans le salon d’accueil. Les anciens messages
ne sont pas modifiés ; la bannière est utilisée pour les prochaines arrivées après
redéploiement. Le téléchargement de l’avatar est limité au CDN Discord, 4 secondes
et 2 Mo. En cas d’échec, une silhouette neutre est affichée ; si la génération échoue,
le bot envoie l’embed d’origine avec son avatar miniature.

`previews/bienvenue-kart-rivals.png` est un exemple avec silhouette de démonstration.
Le vrai avatar est téléchargé au moment où le membre rejoint le serveur.

## Tickets privés

Après déploiement, un administrateur utilise `/tickets staff:@Staff` pour publier le panneau dans le salon `1571664348882018365` (surcharge possible via `DISCORD_TICKET_PANEL_CHANNEL_ID`). Choisir un rôle réservé aux personnes autorisées à lire les demandes : ne pas utiliser un rôle communautaire. Aucun nouvel identifiant d’environnement n’est nécessaire. Les tickets fonctionnent dans le serveur configuré, indépendamment du salon de test des commandes de chronos.

Le menu propose **Chrono suspect**, **Signaler un bug**, **Contacter le staff** et **Demande de partenariat** : chaque choix ouvre un formulaire puis un salon privé. Les boutons des anciens panneaux restent compatibles. Le membre peut y ajouter ses captures. Les autorisations sont définies dès la création : membre, rôle staff sélectionné et bot ; les administrateurs Discord ont également accès. Un seul ticket ouvert par membre ; l’état est conservé dans le sujet du salon, y compris après redémarrage (ne pas modifier ce sujet).

Le bouton **Fermer le ticket** ou `/fermer-ticket` demande confirmation. Seuls l’auteur, le rôle staff sélectionné et les administrateurs peuvent fermer. La fermeture conserve les messages et rend le salon accessible en lecture au demandeur. Le staff peut ensuite supprimer le salon manuellement selon sa politique de conservation. Aucun export ou envoi de transcript externe n’est effectué.

Permissions nécessaires au bot : Voir les salons, Envoyer des messages, Intégrer des liens, Lire l’historique, Joindre des fichiers, Gérer les salons et Gérer les rôles (modification des permissions). Le rôle staff ne doit pas être un rôle géré par une intégration. Si ce rôle est supprimé, republier le panneau avec un rôle valide. Pour modifier l’accès aux tickets déjà créés, ajuster leurs permissions et leur sujet avec précaution.

Les salons de tickets sont créés sans catégorie pour éviter d’hériter de permissions publiques. L’anti-doublon combine un verrou pendant la création et une recherche des tickets ouverts sur Discord. Exécuter une seule instance du bot ; plusieurs instances peuvent créer des doublons simultanés. L’envoi au staff est réalisé dans le salon privé sans mention de rôle globale.

## Lier son compte Kart Rivals

Dans l’application, ouvrir **Modifier ma licence → Mon compte Discord**, générer un code puis utiliser `/lier code:…` dans le serveur Kart Rivals. Le code est privé, valable 10 minutes et utilisable une seule fois. Le bot répond uniquement au membre. Un nouveau code invalide le précédent ; ne jamais demander le mot de passe Kart Rivals ni le token Discord du membre.

Après liaison, `/profil`, `/mesrecords [page]` et `/rival circuit` utilisent automatiquement le profil lié. L’option facultative `pilote` permet toujours de consulter un autre pilote public. Les commandes de statistiques restent dans le salon de test configuré ; `/lier` et `/delier` fonctionnent dans les salons du serveur. Les profils privés, bannis ou démo ne deviennent pas publics grâce à la liaison.

`/delier` dissocie le compte ; cette action est aussi disponible dans l’application. Une seule association par compte Discord et par pilote. Pour changer de compte, dissocier d’abord l’ancien. La liaison est enregistrée dans Supabase, pas dans la mémoire du bot. Déployer la migration et l’Edge Function `discord-data`, mettre à jour l’application puis redéployer le bot. Aucune nouvelle variable d’environnement n’est nécessaire.

## Niveaux d’activité Discord — `/rank [membre]`

Une carte PNG aux couleurs Kart Rivals montre l’avatar Discord, le niveau, la position dans le serveur, l’XP et la progression. `/rank` fonctionne dans tous les salons du serveur configuré ; l’option `membre` est facultative. Ce classement mesure l’activité Discord, indépendamment de l’Elo de l’application. Les ex æquo partagent une position. Les membres sans XP ne sont pas classés.

- Messages : 15 XP maximum par minute et par membre, tous salons confondus, plafond 900 XP par jour UTC. Bots, webhooks, messages système et salons `ticket-` exclus. Aucun contenu de message n’est lu ni enregistré ; les messages très courts comptent également, dans la limite du cooldown.
- Vocal : 5 XP par minute complète éligible, plafond 600 XP par jour UTC. Deux humains non muets et non assourdis au minimum dans le même salon. Pas de points dans le salon AFK, pour les bots ou les membres supprimés d’une scène. Le bot vérifie la présence, pas le son des conversations. Il ne rejoint pas les vocaux et n’enregistre aucun audio.
- Aucun rattrapage des anciennes conversations, des minutes inéligibles ou des périodes hors ligne. Les messages récompensés et minutes vocales affichés sont ceux crédités avant le plafond.
- Courbe : le niveau L commence à `50 × L² + 100 × L` XP. Niveau 1 : 150 XP, niveau 2 : 400 XP. Cooldown de 10 secondes par demandeur pour les images `/rank`.
- `RANK_IGNORED_CHANNEL_IDS` accepte des identifiants de salons ou catégories séparés par des virgules pour exclure d’autres espaces du gain d’XP.

### Conservation des points et activation

Les points et les cooldowns sont enregistrés immédiatement dans SQLite (Node 24 minimum), sans nouveau service payant ni paquet. Le fichier par défaut est `~/.kart-rivals/rank.sqlite`, **hors du dossier de code**. L’hébergeur doit conserver ce chemin entre les déploiements et redémarrages. Si le système de fichiers de l’hébergement est éphémère, configurer `RANK_DB_PATH` sur un volume persistant (par exemple `/data/kart-rivals/rank.sqlite`) **avant l’activation**, sinon les scores seront perdus quand le volume est remplacé. Ne jamais placer le fichier dans le dépôt Git. Une seule instance du bot doit suivre l’activité.

Sur FadeHost : mettre à jour le code avec **Settings → Edit build & start → Save & redeploy**. Le démarrage enregistre automatiquement `/rank` et ouvre la connexion Gateway commune à l’accueil et au suivi. `GuildMessages` et `GuildVoiceStates` sont inclus dans le code ; aucun nouvel intent privilégié ni accès au contenu des messages n’est requis. Conserver **Server Members Intent** pour l’accueil existant. Vérifier les permissions Voir les salons, Envoyer des messages et Joindre des fichiers dans le salon où `/rank` est utilisé.

Pour sauvegarder la base sur le même disque de manière cohérente, utiliser l’API `backup` de `node:sqlite` ou arrêter le bot avant de copier le fichier et ses éventuels fichiers WAL. Garder une copie hors de l’hébergement avant une migration. Les scores ne sont pas stockés dans Supabase et ne sont pas synchronisés avec les comptes Kart Rivals.

Vérification : `node --test test/*.test.mjs` (XP, limites, conservation sur disque, éligibilité vocale, reconnexion, filtrage, upload Discord et rendu PNG).


## Suivi des tâches privé du staff

Un administrateur lance `/taches installer staff:@rôle` : le bot crée un nouveau salon `suivi-staff`, masqué à @everyone, accessible au rôle choisi, au bot et aux administrateurs. L’installation est unique par serveur et ne modifie aucun salon existant. Ne pas choisir un rôle distribué à toute la communauté. Le bot a besoin de Gérer les salons, Voir le salon, Envoyer des messages, Intégrer des liens, Créer des fils publics et Envoyer des messages dans les fils.

Dans ce salon :
- Bouton **Créer une tâche** ou `/tache creer` : titre, description, priorité (basse/normale/haute), échéance facultative au format AAAA-MM-JJ.
- **Prendre la tâche** : s’attribuer une tâche libre. `/tache assigner numero:12 membre:@staff` permet de la réattribuer à un membre du staff.
- Boutons **À faire → En cours → À vérifier → Terminer** : modifier le statut, avec historique conservé dans la base.
- Un fil par tâche pour les échanges/captures, héritant du salon privé. Si sa création échoue, la tâche reste enregistrée et le bot explique la permission à vérifier.
- `/taches tableau` ou **Actualiser** : panneau permanent avec les cinq dernières tâches par statut et boutons pour parcourir les listes de dix.
- `/tache voir numero:12` retrouve une tâche enregistrée et republie sa carte si elle n’a pas encore été envoyée.

Toutes les commandes et interactions contrôlent le serveur, le rôle staff et le salon. Avant chaque opération asynchrone, le bot vérifie que le salon n’a pas été rendu public ou partagé avec un autre rôle. Les réponses aux commandes restent privées ; les cartes sont publiées uniquement dans le salon staff. Les membres ordinaires ne peuvent ni consulter ni modifier les tâches même s’ils voient les noms des commandes. Les administrateurs du serveur conservent l’accès inhérent à Discord.

Les tâches, identifiants Discord et historique sont enregistrés dans `tasks.sqlite`, à côté du fichier configuré par `RANK_DB_PATH`, donc `/data/rank/tasks.sqlite` sur l’installation FadeHost actuelle. `TASK_DB_PATH` peut définir un autre chemin persistant. Aucune connexion Trello n’est active ; les champs structurés et identifiants stables permettront d’ajouter une synchronisation plus tard. Les échéances sont informatives, sans notification programmée. Une seule instance du bot doit gérer le tableau.

## Sorties, suggestions, défis et notifications

`/communaute installer` (administrateur) crée une seule fois les salons publics en lecture seule **sorties-karting**, **suggestions**, **defi-semaine**, avec leurs panneaux. Les membres proposent via commandes ou boutons ; le staff peut écrire dans ces salons. Le bot crée les fils de discussion s’il dispose des permissions nécessaires. Les identifiants sont enregistrés pour éviter les doublons lors d’une nouvelle installation.

- **Sorties** : `/sortie creer`, `/sortie liste`, `/sortie annuler numero`. Formulaire : titre, informations, circuit/lieu, date `AAAA-MM-JJ HH:MM` (Paris), capacité 0–200. Présent/Peut-être/Absent : une réponse par membre, un second clic la retire, capacité appliquée aux présents. L’organisateur et le staff peuvent annuler. Rappels dans le salon 24 h et 1 h avant, sans mention automatique des membres. Les horaires impossibles/ambigus aux changements d’heure sont refusés.
- **Suggestions** : `/suggestion` ou bouton, votes Pour/Contre uniques et réversibles. Le staff choisit À étudier/Prévu/En cours/Réalisé/Non retenu. Cinq minutes minimum entre deux propositions de même type par membre.
- **Défi** : `/defi lancer circuit [objectif]` (staff) lance une période de sept jours, avec objectif facultatif au format `0:34.455`. `/defi voir` ou bouton affiche les dix meilleurs pilotes publics de l’application ayant un chrono validé pendant cette période. La date de validation fait foi, pas la date de saisie d’un ancien chrono ; les conditions de roulage ne sont pas normalisées. Les ex æquo conservent le même rang. Les profils privés, bannis et démo sont exclus. Mise à jour environ toutes les cinq minutes, résultat final publié une fois. Le staff choisit le circuit du défi suivant : pas de sélection automatique arbitraire.
- **Alertes** : `/alerterecord activer circuit`, `/alerterecord liste`, `/alerterecord desactiver [circuit]`. Opt-in uniquement, compte Kart Rivals lié et public, chrono validé nécessaire, cinq circuits maximum. Une confirmation MP vérifie la réception avant activation. Le bot prévient si la position recule alors que le chrono personnel est identique ; il n’affirme pas qui a dépassé le pilote. Pas de notification pour un simple nouveau record personnel. La liaison et la visibilité sont revérifiées, une dissociation désactive le suivi, une nouvelle liaison réinitialise la référence. Vérification toutes les cinq minutes environ, traitement tournant de 20 suivis/minute en cas de forte charge.
- **Staff** : `/tache modifier numero`, `/tache historique numero`, ou boutons Modifier/Historique. Les changements préservent responsable et statut. Les rappels d’échéance arrivent une fois, à partir de 9 h Paris le jour indiqué, uniquement dans le salon staff après vérification de sa confidentialité. Une tâche déjà terminée n’est pas rappelée.
- **Bilan** : le lundi à 9 h Paris, message dans suivi-staff (rattrapage après une interruption). `/bilan` affiche un aperçu privé au staff. Les compteurs commencent à l’activation : arrivées humaines, messages/minutes vocales récompensés par l’XP, tâches créées/passées à Terminé et suggestions. Aucun comptage rétroactif des anciens messages.

Les données et notifications en attente sont enregistrées dans `community.sqlite` à côté de la base XP (ou `COMMUNITY_DB_PATH`). Les clés de notification sont uniques, les erreurs temporaires sont retentées cinq fois au maximum, les MP fermés n’entraînent pas de boucle. Les messages Discord portent un nonce stable pour dédupliquer les reprises proches ; une interruption exactement après la livraison, avant sa confirmation locale, peut encore entraîner un doublon tardif. Une seule instance du bot doit fonctionner. Aucun rôle de niveau n’est créé ou attribué.

Backend : déployer la migration `20261231000102_discord_community_challenges.sql` et la nouvelle Edge Function `discord-data` avant de lancer un défi ou d’activer des alertes. L’API utilise la clé de bot déjà configurée, sans nouveau secret. Les notifications ne fonctionnent que lorsque le bot et son stockage persistant restent disponibles.
