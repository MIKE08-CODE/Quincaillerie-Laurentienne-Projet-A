# Dossier de livraison L2 — Projet A

## Référence et révisions

Cahier des charges officiel de Quincaillerie Laurentienne, version 1.0, octobre 2026. Les sections A.4, A.5 et A.8 à A.11 définissent le périmètre Projet A. Les sections 6 à 8 et 9.2 et l’annexe C fixent les contrôles, l’évaluation, la remise et le README. Le PDF est distribué hors dépôt avec le projet de cours.

Le 4 décembre 2026, GitHub donnait `80e1d8c442c234a58dd79e2f01fa3787a730cae8` pour `main`. `d009242` est le dernier commit de l’assemblage local de recette. Le worktree associé conserve les modifications Mobile et Web. Les six fichiers Mobile de #118 ont été reportés dans #119. La correction Bureau a sa propre tête dans #112. La révision de remise doit réunir les changements approuvés sur `main`.

## Audit des six artéfacts (§9.2)

| Nº | Exigence | Document ou composant | Statut et justification |
| --- | --- | --- | --- |
| 1 | Incrément A.11 déployé sur les trois clients | [Matrice détaillée](../gestion-projet/matrice-tracabilite-l2.md), [ordre des PR](../gestion-projet/integration-recette-l2.md) | **PARTIELLEMENT CONFORME**. Paiement Stripe et parcours locaux documentés. Déploiement commun, réception Bureau et validation Mobile restent à démontrer. |
| 2 | Défis, démonstration, correction et preuves | [Rapport A-D1 à A-D4](../challenges.md) | **PARTIELLEMENT CONFORME**. Protocoles et preuves après correction disponibles. Les démonstrations historiques avant correction restent à retrouver. |
| 3 | Tests critiques, charge et couverture ≥ 60 % | [Rapport consolidé](../gestion-projet/rapport-recette-technique-l2.md), [couverture](../gestion-projet/preuve-api-consolidee-l2.md) | **PARTIELLEMENT CONFORME**. 867 tests API réussis et 94,81 % sur `d009242`. Rejouer sur la révision de remise et terminer la recette physique. |
| 4 | Corpus, ingestion, widget et mesures des 20 questions | [Relecture et recette](../../rag/evaluation/relecture-et-recette.md), [PR #102](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/102), [PR #105](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/105) | **BLOQUÉ** pour les mesures réelles pendant le report de l’accès OpenAI. Approbation du corpus et notation indépendante attendues. |
| 5 | Modèle, ADR, OpenAPI, menaces et README | [Modèle](../fondations/modele-de-donnees_Quincaillerie-Laurentienne.md), [architecture](../architecture/architecture_Quincaillerie_Laurentienne.md), [ADR](../adr/), [OpenAPI intégré](../api/openapi-l2.json), [menaces](../fondations/modele-de-menaces_Quincaillerie-Laurentienne.md), [README](../../README.md) | **PARTIELLEMENT CONFORME**. Contrat et modèles documentaires à recaler sur la révision de remise. |
| 6 | Sprints 4–6, graphique, temps, risques et rétrospectives | [Rapports](../gestion-projet/rapports-sprints-1-a-6.md), [temps](../gestion-projet/feuilles-de-temps.md), [risques](../gestion-projet/registre-des-risques.md) | **EN ATTENTE DE VALIDATION HUMAINE**. Les relevés GitHub couvrent l’avancement observé, les dates et décisions d’équipe restent à confirmer. |

## Applications, preuves et remise

- Le Web et la santé de l’API ont répondu HTTP 200 le 4 décembre 2026. Le premier contrôle de l’API a expiré après 45 secondes, puis le deuxième a réussi. L’association des URLs à un SHA L2 reste à établir. [Web public](https://quincaillerie-laurentienne-seven.vercel.app), [santé de l’API](https://quincaillerie-laurentienne-api.onrender.com/health)
- [Preuves L2](L2-PREUVES.md), [conducteur de 25 minutes](../gestion-projet/integration-recette-l2.md#démonstration-l2-25-minutes), [notes v0.2.0](../gestion-projet/notes-de-version-v0.2.0.md).
- Bureau et Mobile. Publier les clients de la révision approuvée sur GitHub Releases et via l’APK ou le lien Expo retenu. Consigner la révision et les empreintes des distributions.

## Checklist finale

- [ ] Obtenir les approbations indépendantes et les contrôles obligatoires sur les têtes des PR, puis relever le SHA de `main`.
- [ ] Tester les migrations sur une base isolée et relancer la CI et les suites consolidées sur ce SHA. Vérifier l’OpenAPI généré.
- [ ] Valider les bordereaux multi-produits avec le correctif #112, installer les clients distribuables et rejouer #118 et les scénarios physiques. Confirmer le SHA des URLs et la recette Stripe autorisée.
- [ ] Approuver le corpus, exécuter l’évaluation réelle et recueillir les deux grilles humaines.
- [ ] Rattacher les relevés d’équipe aux sprints 4–6, compléter les durées et les actions approuvées.
- [ ] Obtenir l’autorisation de publier `v0.2.0` et joindre les notes, les URLs et les distributions à la remise.

**Verdict au 4 décembre 2026 — L2 NON ENCORE PRÊTE POUR LA REMISE OFFICIELLE.**
