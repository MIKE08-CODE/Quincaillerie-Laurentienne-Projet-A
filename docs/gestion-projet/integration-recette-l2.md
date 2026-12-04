# Intégration et recette L2

## Stratégie finale pour le candidat `3c6b0e1`

Faire relire #120 comme lot technique unique. Cette PR rassemble les changements des PR sources et leurs corrections d’intégration. Si cette trajectoire est approuvée, fusionner #120 une seule fois par squash. Les PR sources servent de références de revue. Après la fusion, comparer leurs écarts résiduels avant de décider de leur fermeture ou du report d’un changement absent. Traiter #111 et les PR Dependabot séparément.

Après la fusion technique, actualiser #113 contre la nouvelle tête de `main`, conserver son seul apport documentaire, puis obtenir sa revue indépendante. Sur chaque PR destinée à `main`, résoudre les discussions et vérifier les contrôles obligatoires `api-ci` et `security` sur la tête courante. Le déploiement automatique de Render suit `main` et doit rester soumis à ces conditions. Relever le SHA réellement déployé dans Render et Vercel avant de distribuer les paquets.

Pour le démarrage Render, vérifier la base PostgreSQL et pgvector, la migration `e546af193527`, les paramètres CORS et Web, les secrets de session et MFA, puis le jeu Stripe Sandbox. Renseigner les valeurs exclusivement dans les hébergeurs. Le proxy Vercel relaie `/api/v1` vers Render. Maintenir le RAG sur le mode autorisé tant que la clé OpenAI reste reportée.

Pour la démonstration, privilégier la séquence attestée iPhone → Stripe Sandbox → Bureau → QR hors ligne → cueillette → anti-rejeu. Montrer ensuite le rapprochement de stock et la charge de cinq unités pour 50 acheteurs. Présenter les scénarios Bureau restants à l’aide des tests automatisés, et distinguer le widget local de l’évaluation avec OpenAI.

Branche locale `integration/l2-recette-locale`, issue #73. Base distante constatée `80e1d8c`. Les fusions techniques sont limitées au worktree `.codex-l2-integration`. GitHub comptait 26 PR ouvertes, dont 19 PR projet et sept PR Dependabot. Les 18 PR du lot L2 sont assemblées localement. La documentation L1 #111 est suivie séparément.

## Dépendances historiques des PR sources

Ce tableau conserve l’ordre de construction du candidat. Pour la remise, appliquer la stratégie #120 puis #113 décrite ci-dessus. Contrôler les écarts résiduels des PR sources après le squash.

| Ordre | PR | Dépendances et point de contrôle |
| --- | --- | --- |
| 1 | [#89 profil et sécurité](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/89), [#93 correctifs npm](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/93) | Deux PR indépendantes, contrôles verts constatés. Vérifier leur intégration avant d’actualiser les clients. |
| 2 | [#88 sessions natives](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/88), [#91 panier invité](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/91), [#90 réservation](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/90), [#106 Stripe](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/106), [#101 stock](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/101) | #88 recouvre les imports et schémas de #89. #91 consomme le panier #76 déjà fusionné. #90 et #106 précèdent #108. #101 fournit l’inventaire et la réception au bureau. |
| 3 | [#108 checkout](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/108), [#107 commandes et QR](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/107) | #108 contient l’historique de #90 et #106. #107 contient celui de #90. Actualiser après squash pour revoir les diffs, préserver tous les routeurs, séparer les tests de paiement et de cueillette. |
| 4 | [#100 RAG pgvector](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/100), [#102 corpus](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/102), [#103 génération](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/103), [#105 évaluation](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/105) | #102 est indépendant dans Git. #103 cible #100, puis #105 cible #103. Après chaque fusion par squash, recaler la base de la PR suivante et contrôler le diff résiduel. Préparer la jointure Alembic checkout/RAG une fois les deux lignes présentes. |
| 5 | [#104 widget](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/104), [#109 web](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/109), [#110 mobile](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/110), [#112 bureau](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/112) | #104 utilise #103 en recette. #109 utilise #89/#91/#107/#108. #110 utilise #88/#91/#107/#108. #112 utilise #88/#101/#107. #93 fournit les lockfiles sécurisés du web et du mobile. |
| 6 | [#113 documentation L2](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/113) | Publier la matrice et le contrat OpenAPI correspondant à la révision intégrée approuvée. |
| L1 | [#111 exploitation](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/111) | Revue documentaire indépendante du lot L2. Le guide rattache ses preuves à la révision L1 d90c198. Relancer les contrôles après actualisation. |

Les PR Dependabot [#80 Actions](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/80), [#81 Python](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/81), [#82 web mineures](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/82), [#83 TypeScript web](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/83), [#84 globals](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/84), [#85 jsdom](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/85) et [#86 mobile mineures](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/86) sont des mises à jour parallèles, sans dépendance métier L2 établie. Les traiter après stabilisation du lot et une à une pour les manifestes et lockfiles communs. Contrôler sur #83/#85 la compatibilité des montées majeures avec ESLint et les tests.

La pile Mobile inclut maintenant #119 sur #117, qui cible elle-même #110. Réconcilier d’abord les dépendances de #93, puis vérifier les contrôles et les revues de la pile. La branche CI Bureau #114 inclut la nouvelle tête `c7285a7` de #112 et porte son contrôle de formatage.

## Conflits observés

- #88/#89 dans les imports auth. Conserver profil et renouvellement natif.
- #91/#108/#107/#103 dans le contrat API. Conserver les routes de panier, checkout, cueillette et chat.
- #101/#107/#103/#108 dans le montage FastAPI. Conserver routeurs, limites, en-têtes CORS, gestionnaires et lifespan du checkout.
- #100/#103/#106/#108 dans la configuration Stripe/RAG et le registre de modèles. Conserver les deux familles de validateurs. Joindre les révisions Alembic `d5445e93ce31` et `a9b8c7d6e5f4` sans modifier la filiation des migrations déjà présentes.
- #104/#109 dans les traductions, CSS et disposition web. Conserver le widget et les parcours commerce. Préserver les deux empreintes Gitleaks ciblées déjà documentées. Le lockfile doit conserver les correctifs #93 avec les dépendances clientes.

## Démonstration L2, 25 minutes

| Minutes | Parcours | Preuve attendue |
| --- | --- | --- |
| 0–3 | Révision, schéma Web–Bureau–Mobile–API–PostgreSQL, Stripe Sandbox et état de CI | SHA de chaque client, origine de recette et environnement de paiement |
| 3–9 | Catalogue Web, profil client, panier invité et fusion, choix du magasin, taxes et paiement test | Montant CAD, webhook signé, commande payée, stock réservé |
| 9–13 | Connexion Bureau avec MFA, commande payée, préparation et passage à prête | Checklist complète, historique et commande disponible pour la cueillette |
| 13–18 | Historique Mobile, QR hors ligne, refus intermagasin, retrait, rejeu du QR et réception Bureau | Une transition de retrait et une vente. Aucun mouvement au rejeu. Preuve automatisée de réception si la recette physique reste indisponible. |
| 18–22 | Widget RAG FR/EN, citations, refus, feedback | Démonstration et grille d’évaluation réelle si exécutée |
| 22–25 | Démonstration A-D1, extrait de code et synthèse A-D2 à A-D4 | Verrou transactionnel, résultats de charge sur le SHA, liens CI et limites de recette |

## Livraison

### Préparation de la répétition

- Préparer un compte client vérifié, un commis et un gérant affectés à un magasin, ainsi qu’une affectation distincte pour le contrôle intermagasin. Distribuer les accès par canal privé. Prévoir deux commandes de recette, cinq unités pour le banc A-D1 et un bordereau de réception unique.
- Sur le candidat isolé, lancer les migrations et l’API, puis le Web et Expo selon le [README](../../README.md). Utiliser le paquet Windows du même candidat et pointer chaque client vers l’API de recette. Vérifier le statut de l’API, le listener Stripe test et les traces expurgées avant la répétition.
- Au Bureau, présenter le jeton au magasin incorrect, vérifier le refus, puis réaliser une cueillette autorisée et une réception. Prévoir un lecteur agissant comme clavier et documenter le mode de saisie utilisé.
- Si un service est indisponible, présenter la preuve datée et le SHA du scénario historique correspondant, puis indiquer l’étape qui nécessite une nouvelle exécution. Pour le RAG local, annoncer le mode extractif et laisser les métriques OpenAI en attente.

### Questions techniques

| Question | Réponse à montrer dans le code |
| --- | --- |
| Pourquoi cinq clients peuvent-ils réserver les cinq dernières unités sans survente ? | Le dépôt d’inventaire verrouille les lignes et le service vérifie la quantité sous verrou. Montrer le test HTTP A-D1 et les assertions de grand livre. |
| Comment Stripe confirme-t-il la commande et que produit une relivraison ? | La signature est vérifiée, puis l’identifiant d’événement est enregistré avec une contrainte d’unicité. Montrer la transition et le rapprochement Sandbox. |
| Comment le Bureau bloque-t-il une commande hors magasin ? | L’API contrôle rôle et affectation, puis compare le magasin de la commande avant de valider la cueillette. |
| D’où viennent les citations ? | La récupération pgvector sélectionne les fragments pertinents. La génération et les contrôles de réponse utilisent ces fragments et leurs titres. |

Voir les [notes de version v0.2.0](notes-de-version-v0.2.0.md) à relire avant autorisation de livraison.

## Interventions du responsable

| Intervention | Procédure et résultat attendu |
| --- | --- |
| Revues GitHub | Obtenir la revue indépendante de [#120](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/120) et vérifier les contrôles requis avant le squash. Actualiser ensuite [#113](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/113) sur `main` et faire revoir sa nouvelle tête. |
| Stripe | Suivre la [procédure Stripe de recette](../deploiement/stripe-recette-l2.md) dans le [Dashboard Sandbox](https://dashboard.stripe.com/sandboxes). Résultat : événement signé, état commande et mouvements traçables. |
| OpenAI et corpus | Configurer l’accès OpenAI autorisé dans l’environnement isolé, puis faire approuver les documents de [#102](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/102). Attendre une validation nominative et datée par document. |
| Évaluation RAG | Suivre le [protocole des 20 questions](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/blob/3cf5a3e/rag/evaluation/rapport-v1.md). Deux évaluateurs indépendants remettent leurs grilles, cinq réponses sont notées par le second. |
| Démonstrations physiques | Exécuter le scénario ci-dessus sur Android et Windows avec les artefacts de recette. Déposer les preuves expurgées dans les tickets [#15](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/15) et [#19](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/19). |
| Sprints 4–6 | Compléter le [tableau Projet A](https://github.com/users/MIKE08-CODE/projects/1) avec heures, avancement, risques et rétrospectives effectivement consignés. |
| Livraison | Valider la recette, les artefacts et les notes, puis donner l’autorisation explicite de livraison. [Releases GitHub](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/releases) |

## Vérification du guide DevOps L1

Les liens relatifs de #111 ont été résolus à sa propre révision. Les contrôles et les preuves présentés correspondent au périmètre technique L1 décrit dans le guide. Conserver ce périmètre et sa révision de référence lors de la revue. Le rapport consolidé ci-joint porte sur L2.

## Changements à reporter hors de la branche de recette

| Changement | Source de recette | Destination et condition |
| --- | --- | --- |
| Réconciliation profil et sessions | `a181474` | #88 après #89. Conserver `ProfileUpdate` et `RefreshRequest` et vérifier les deux suites. |
| Réservation, paiement, inventaire et suivi | `f69ed83`, `3ee4bc8`, `4d81536` et corrections de `3cd77d0` | Reporter seulement les blocs pertinents dans #108, #101 et #107, selon les routeurs déjà présents dans la base après #90 et #106. Préserver l’en-tête `Idempotency-Key`, le lifespan et les limites par route. |
| RAG, configuration et registre des modèles | `dddf7dd`, `5643c68`, corrections de `3cd77d0` | #100 puis #103, selon les réglages Stripe déjà intégrés. Garder chaque famille de validateurs et les imports des modèles Promotion, RAG et Chat. La jointure `e546af193527` ira dans une PR migration dédiée dès que les deux révisions parentes existent sur la base GitHub. Vérifier `alembic heads` (une tête), `alembic upgrade head` et `alembic check` sur base isolée. |
| Test d’expiration périodique | `3cd77d0`, branche `fix/73-expiration-recette` | [#115](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/115) vers #108. Revue indépendante sur #115, puis contrôle et revue de #108 après actualisation. |
| Widget et commerce web | `76cc286` | #104 puis #109. Réconcilier CSS, clés FR/EN et layout en gardant widget, panier et navigation. Reporter le test HTTP local `web/src/api/chat.integration.test.ts` sur une PR ciblée après cohabitation du widget et du commerce. |
| CI bureau | `93568a2` et correction du chemin relative à `desktop/` | [#114](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/114) avant #112. Exécution Windows réussie sur `5c9b173`. |
| CI web et mobile, audit mobile fermé en cas d’erreur | `93568a2` + contrôle de validité du rapport npm | [#116](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/116) avant #109 et [#117](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/117) avant #110. Reprendre les lockfiles avec le correctif #93, vérifier à nouveau les avis et le formatage après intégration de #104. La PR mobile conserve le contrôle de version et de structure du rapport au registre. |
| Preuves, contrat, rubriques de réception | Dossier `docs/` et grilles `rag/evaluation/` de la branche locale | Reporter la preuve API, la matrice, le rapport, les guides et l’export sur #113 après les PR de fonctionnalité et #105 pour le rapport RAG. Régénérer l’OpenAPI sur le candidat approuvé. Garder #111 indépendant pour L1. |

Ordre d’approbation des correctifs empilés : faire relire et contrôler chaque enfant dans sa branche parente, puis la parente dans le lot indiqué ci-dessus. Mettre à jour les PR par fusion ordinaire de leur nouvelle base. Examiner les différences résultant des squashs sur main avant de transférer chaque résolution. Les commits d’intégration servent de référence de résolution.
