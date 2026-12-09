# Clôture opérationnelle L1/L2 — revues et déploiements

Référence : matrice à `dcaa464`. Aucun changement sur main ni aucun déploiement déclenché lors de ce relevé.

## Revues indépendantes à traiter en premier

- [#89 — 3308f08de45d18919478f056634feee0e813f975](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/89/files). Vérifier le contrôle de propriété du profil et la validation du schéma, le verrou sur l’utilisateur et le rafraîchissement d’une instance SQLAlchemy déjà chargée, l’audit du consentement et la portée de l’unique empreinte Gitleaks historique. La régression ciblée couvre le rétablissement d’une ancienne valeur après une mise à jour concurrente. CI verte; aucune approbation indépendante effective lors du relevé.
- [#93 — 20de4dc7bd1c1b99febb9c07ca24a4300c205fe5](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/93/files). Vérifier les lockfiles `cross-spawn` et `node-forge`, puis le périmètre, la date d’expiration et l’échec en cas d’audit illisible des exceptions npm. CI verte; aucune approbation indépendante effective lors du relevé.

Le réviseur examine le diff de la tête, publie une décision dans GitHub et confirme les contrôles obligatoires. Une mise à jour de tête est suivie d’une nouvelle vérification selon les protections. Après les fusions autorisées, actualiser normalement #88 et la pile client; réconcilier les lockfiles de #109/#110 avec #93, puis actualiser [#116](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/116) et [#117](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/117) sur leurs parents et relancer les audits. Pour les autres dépendances et revues, suivre le [plan d’intégration](integration-recette-l2.md). Toute PR empilée exige également une revue indépendante selon les règles du projet.

## Déploiements observables en lecture seule

| Cible | Preuve observée | Limite |
| --- | --- | --- |
| Render | Événement GitHub de déploiement 8151147287 sur `80e1d8c442c234a58dd79e2f01fa3787a730cae8`, statut réussi, URL publique correspondante; `/health` retourne `{"status":"ok"}`. | Le fichier Render de cette révision exécute `alembic upgrade head` avant le démarrage. La tête attendue `e2c9a4b7d3f1` est vérifiée sur le code. La table de migration en production n’est pas exposée et reste à vérifier par les journaux ou un accès de lecture autorisé. |
| Vercel | Deux statuts Vercel réussis rattachés à `80e1d8c`. Le domaine public sert les mêmes octets JS/CSS que le build Web L1 sur `d90c198`. | Ces fichiers sont compatibles avec plusieurs commits qui ont le même frontend. Le rattachement exact de l’alias et de la révision active doit être confirmé sur la fiche du déploiement Production dans Vercel. |
| PostgreSQL isolé L2 | Lecture locale du schéma `ql_l2_stripe_sandbox` : révision `e546af193527`. | Constat local, indépendant de la migration de production. |

Les codes HTTP et la construction des artefacts ne remplacent pas les démonstrations Windows et Android. Les dossiers de publication locale et les preuves Stripe restent à leurs révisions respectives. Les 34 documents RAG et leurs grilles restent en attente d’une validation individuelle et d’un accès API fourni.

## Contrôles des PR ouvertes au relevé

Les compteurs incluent les contrôles réussis et échoués observés; les contrôles ignorés et neutres ne font pas partie du total. La colonne d’état ne constitue pas une approbation.

| PR | Tête | Base | Réussis | Échecs | En attente | État |
| --- | --- | --- | ---: | ---: | ---: | --- |
| [#80](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/80) | c5d8a79 | main | 18 | 0 | 0 | BLOCKED |
| [#81](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/81) | cf93bdf | main | 21 | 0 | 0 | BLOCKED |
| [#82](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/82) | 04f1f3b | main | 19 | 0 | 0 | BLOCKED |
| [#83](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/83) | 8a7e8db | main | 15 | 4 | 0 | BLOCKED |
| [#84](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/84) | f41fc07 | main | 19 | 0 | 0 | BLOCKED |
| [#85](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/85) | 0165029 | main | 19 | 0 | 0 | BLOCKED |
| [#86](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/86) | dbf5b26 | main | 19 | 0 | 0 | BLOCKED |
| [#88](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/88) | 2fa106d | main | 38 | 2 | 0 | BEHIND |
| [#89](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/89) | 3308f08 | main | 21 | 0 | 0 | BLOCKED |
| [#90](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/90) | 4a9d48a | main | 38 | 0 | 0 | BEHIND |
| [#91](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/91) | 9ff8d8d | main | 38 | 0 | 0 | BLOCKED |
| [#93](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/93) | 20de4dc | main | 20 | 0 | 0 | BLOCKED |
| [#100](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/100) | 58975eb | main | 21 | 0 | 0 | BLOCKED |
| [#101](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/101) | 8c504c8 | main | 21 | 0 | 0 | BLOCKED |
| [#102](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/102) | a17f888 | main | 19 | 0 | 0 | BLOCKED |
| [#103](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/103) | 4f347c6 | feature/94-rag-ingestion-recuperation | 14 | 0 | 0 | CLEAN |
| [#104](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/104) | fb046f4 | main | 17 | 2 | 0 | BLOCKED |
| [#105](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/105) | cb1d2bb | feature/96-rag-generation | 14 | 0 | 0 | CLEAN |
| [#106](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/106) | b4c3409 | main | 21 | 0 | 0 | BLOCKED |
| [#107](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/107) | e9c9d8c | main | 21 | 0 | 0 | BLOCKED |
| [#108](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/108) | 83e4c41 | main | 21 | 0 | 0 | BLOCKED |
| [#109](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/109) | 29f40f9 | main | 17 | 2 | 0 | BLOCKED · brouillon |
| [#110](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/110) | 5066343 | main | 17 | 2 | 0 | BLOCKED · brouillon |
| [#111](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/111) | cfc26f8 | main | 18 | 0 | 0 | BLOCKED · brouillon |
| [#112](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/112) | a00e1e6 | main | 19 | 0 | 0 | BLOCKED · brouillon |
| [#113](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/113) | dcaa464 | main | 18 | 0 | 0 | BLOCKED · brouillon |
| [#114](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/114) | c2ce72a | feature/19-commandes-bureau | 12 | 0 | 0 | CLEAN |
| [#115](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/115) | c7edc79 | feature/73-checkout-expiration | 14 | 0 | 0 | CLEAN |
| [#116](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/116) | 7ecda46 | feature/14-commandes-web | 10 | 2 | 0 | UNSTABLE · brouillon |
| [#117](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/117) | 4144ac4 | feature/15-parcours-mobile | 10 | 2 | 0 | UNSTABLE · brouillon |
