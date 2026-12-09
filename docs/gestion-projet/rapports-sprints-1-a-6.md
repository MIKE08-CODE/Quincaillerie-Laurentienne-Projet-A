# Rapports de sprint 1 à 6 — relevé factuel

## Avancement cumulé des issues observées

Extraction du 3 décembre 2026, 38 issues. Pour chaque date UTC, compter les valeurs `createdAt` et `closedAt` inférieures ou égales à la fin de la journée. Une case représente environ deux issues. Les dates affichées correspondent aux changements du cumul.

| Date UTC | Créées (cumul) | Fermées (cumul) |
| --- | --- | --- |
| 19 nov. | ██████ 12 | █ 1 |
| 20 nov. | ██████████ 20 | ███ 6 |
| 21 nov. | ████████████ 23 | ████ 8 |
| 26 nov. | ████████████ 23 | ███████ 13 |
| 27 nov. | ████████████████ 31 | ███████ 14 |
| 29 nov. | ████████████████ 31 | ████████ 16 |
| 2 déc. | ███████████████████ 38 | ████████ 16 |

Le relevé décrit le périmètre de l’extraction GitHub, avec 22 issues ouvertes et 16 fermées. L’affectation aux sprints et les estimations restent à confirmer avant tout calcul de vélocité ou de burndown.

### Suivi des actions pour la rétrospective des semaines 4 à 6

| Constat vérifiable | Action | État de l’action |
| --- | --- | --- |
| #116 et #117 ont échoué à l’audit npm de leur branche | Rejouer les audits après intégration de #93 | Proposée dans l’ordre de revue, décision d’équipe à confirmer |
| #118 consigne deux défauts sur iPhone | Tester la fiche, le retour à la liste et la langue après redémarrage | Cinq contrôles physiques confirmés par l’utilisateur sur `3c6b0e1`. La décision de clôture suit l’intégration du candidat. |
| Les données de sprints et les durées sont incomplètes | Compléter les champs Project et les relevés hebdomadaires auprès des membres | Proposée, responsables et validation d’équipe à confirmer |
| L’évaluation réelle du RAG nécessite un autre évaluateur | Assigner les cinq questions et conserver les grilles indépendantes | Grilles préparées, affectation et exécution en attente |

Source : extraction du dépôt et du tableau GitHub Projects le 3 décembre 2026. Les rubriques suivent le §10 du cahier des charges. Les liens sont des preuves utiles par thème. Leur regroupement ne constitue pas une affectation historique à un sprint.

Le tableau contient 125 éléments; aucun ne porte de numéro de sprint exploitable (125 champs vides ou « À compléter »). 67 champs Responsable et 125 champs Heures sont également vides ou à compléter. L’extraction retourne 38 issues et 79 PR. Le journal de main contient 42 entrées datées du 2026-11-19 au 2026-11-29. Une date de commit ou de fusion n’est ni une date de cérémonie ni une durée de travail.

Les états d’issues et PR proviennent des listes GitHub. Les preuves Stripe et RAG conservent les limites de la recette consignée. Les champs ci-dessous sont à compléter d’après les registres de l’équipe.

## Sprint 1 — Conception, carnet, architecture et squelette CI

Vision, ADR, règles de branche et squelette CI disponibles. La date, les participants, l’entretien client et le compte rendu de lancement ne figurent pas dans les extractions.

Issues observées : [#11](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/11) fermée, [#12](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/12) fermée, [#22](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/22) fermée, [#27](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/27) fermée.

PR et dates de fusion relevées : [#21](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/21) fusionnée, 2026-11-21, `a17a6f8`, [#49](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/49) fusionnée, 2026-11-22, `c7e18aa`, [#50](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/50) fusionnée, 2026-11-22, `a16c301`, [#56](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/56) fusionnée, 2026-11-23, `0aa8549`.

| Champ | Donnée à fournir |
| --- | --- |
| Dates du sprint, participants et répartition réelle | À compléter |
| Objectif décidé, items engagés et reportés | À compléter |
| Heures par personne et activité, feuille de temps | À compléter |
| Avancement par point d’estimation et vélocité si documentée | À compléter |
| Revue : date, déroulé, résultats et preuve | À compléter |
| Risques et rétrospective : décisions, responsables, échéances | À compléter |

## Sprint 2 — Fondations, comptes, catalogue et persistance

L’historique confirme les lots d’authentification/catalogue et les migrations de fondation. Rattacher la recette des trois clients à une date et à des participants réels.

Issues observées : [#1](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/1) fermée, [#3](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/3) fermée, [#5](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/5) fermée, [#7](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/7) ouverte, [#8](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/8) fermée, [#9](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/9) fermée.

PR et dates de fusion relevées : [#49](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/49) fusionnée, 2026-11-22, `c7e18aa`, [#50](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/50) fusionnée, 2026-11-22, `a16c301`, [#51](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/51) fusionnée, 2026-11-22, `26ddc0e`, [#52](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/52) fusionnée, 2026-11-22, `f030dea`, [#53](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/53) fusionnée, 2026-11-22, `24a3436`.

| Champ | Donnée à fournir |
| --- | --- |
| Dates du sprint, participants et répartition réelle | À compléter |
| Objectif décidé, items engagés et reportés | À compléter |
| Heures par personne et activité, feuille de temps | À compléter |
| Avancement par point d’estimation et vélocité si documentée | À compléter |
| Revue : date, déroulé, résultats et preuve | À compléter |
| Risques et rétrospective : décisions, responsables, échéances | À compléter |

## Sprint 3 — Démonstration et incrément L1

Révision candidate d90c198 et artefacts préparés. Le statut d’un ticket ne certifie ni la démonstration ni la date de remise. Ajouter les résultats et preuves de l’équipe.

Issues observées : [#6](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/6) fermée, [#7](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/7) ouverte, [#10](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/10) fermée, [#11](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/11) fermée, [#12](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/12) fermée, [#22](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/22) fermée, [#27](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/27) fermée.

PR et dates de fusion relevées : [#54](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/54) fusionnée, 2026-11-23, `4a5ef71`, [#55](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/55) fusionnée, 2026-11-23, `765034f`, [#63](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/63) fusionnée, 2026-11-26, `1266317`, [#64](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/64) fusionnée, 2026-11-26, `a8d88cf`, [#65](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/65) fusionnée, 2026-11-26, `d90c198`, [#111](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/111) ouverte.

| Champ | Donnée à fournir |
| --- | --- |
| Dates du sprint, participants et répartition réelle | À compléter |
| Objectif décidé, items engagés et reportés | À compléter |
| Heures par personne et activité, feuille de temps | À compléter |
| Avancement par point d’estimation et vélocité si documentée | À compléter |
| Revue : date, déroulé, résultats et preuve | À compléter |
| Risques et rétrospective : décisions, responsables, échéances | À compléter |

## Sprint 4 — Paiement, machine à états et lancement RAG

Panier et machine à états apparaissent dans main. La preuve Stripe Sandbox est sur #113. Les branches d’achat et du corpus portent encore des revues. Renseigner la session technique RAG réellement tenue.

Issues observées : [#68](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/68) ouverte, [#73](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/73) ouverte, [#95](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/95) ouverte.

PR et dates de fusion relevées : [#76](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/76) fusionnée, 2026-11-29, `e623ca4`, [#77](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/77) fusionnée, 2026-11-29, `80e1d8c`, [#89](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/89) ouverte, [#90](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/90) ouverte, [#100](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/100) ouverte, [#102](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/102) ouverte, [#106](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/106) ouverte, [#108](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/108) ouverte.

| Champ | Donnée à fournir |
| --- | --- |
| Dates du sprint, participants et répartition réelle | À compléter |
| Objectif décidé, items engagés et reportés | À compléter |
| Heures par personne et activité, feuille de temps | À compléter |
| Avancement par point d’estimation et vélocité si documentée | À compléter |
| Revue : date, déroulé, résultats et preuve | À compléter |
| Risques et rétrospective : décisions, responsables, échéances | À compléter |

## Sprint 5 — Concurrence, clients, ingestion et récupération

Tests de concurrence et de contrôle d’accès en recette. Retrait, paiement et récupération hors ligne vérifiés selon le rapport. La démonstration physique et les revues restent à consigner.

Issues observées : [#14](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/14) ouverte, [#15](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/15) ouverte, [#19](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/19) ouverte, [#73](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/73) ouverte, [#74](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/74) ouverte, [#95](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/95) ouverte.

PR et dates de fusion relevées : [#90](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/90) ouverte, [#101](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/101) ouverte, [#103](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/103) ouverte, [#107](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/107) ouverte, [#109](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/109) ouverte, [#110](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/110) ouverte, [#112](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/112) ouverte, [#114](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/114) ouverte, [#115](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/115) ouverte.

| Champ | Donnée à fournir |
| --- | --- |
| Dates du sprint, participants et répartition réelle | À compléter |
| Objectif décidé, items engagés et reportés | À compléter |
| Heures par personne et activité, feuille de temps | À compléter |
| Avancement par point d’estimation et vélocité si documentée | À compléter |
| Revue : date, déroulé, résultats et preuve | À compléter |
| Risques et rétrospective : décisions, responsables, échéances | À compléter |

## Sprint 6 — Intégration L2, couverture et évaluation RAG

Recette consolidée API et Stripe conservée. Corpus et protocole en revue; évaluation réelle en attente. Documenter la démonstration de 25 minutes et les actions de rétrospective.

Issues observées : [#14](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/14) ouverte, [#15](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/15) ouverte, [#19](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/19) ouverte, [#73](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/73) ouverte, [#92](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/92) ouverte, [#95](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/95) ouverte, [#98](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/98) ouverte.

PR et dates de fusion relevées : [#93](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/93) ouverte, [#102](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/102) ouverte, [#104](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/104) ouverte, [#105](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/105) ouverte, [#108](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/108) ouverte, [#113](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/113) ouverte, [#116](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/116) ouverte, [#117](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/117) ouverte.

| Champ | Donnée à fournir |
| --- | --- |
| Dates du sprint, participants et répartition réelle | À compléter |
| Objectif décidé, items engagés et reportés | À compléter |
| Heures par personne et activité, feuille de temps | À compléter |
| Avancement par point d’estimation et vélocité si documentée | À compléter |
| Revue : date, déroulé, résultats et preuve | À compléter |
| Risques et rétrospective : décisions, responsables, échéances | À compléter |

## Sources de vérification

- [Tableau GitHub Projects](https://github.com/users/MIKE08-CODE/projects/1)
- [Issues](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues) et [PR](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pulls)
- [Historique main](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/commits/main/), [notes L1](notes-de-version-v0.1.0.md), [rapport L2](rapport-recette-technique-l2.md)
