# Dossier de livraison L2 — Projet A


## Actualisation finale — 4 décembre 2026

Cette section prévaut sur les constats historiques
et les actions préparatoires figurant ci-dessous.

- Référence applicative : `1ad89fd0c71c32692f5b2dc2961985353cadf281`.
- PR #120, #113, #126 et #124 fusionnées.
- Protection de main rétablie et CI principale verte.
- Render, Vercel et Neon confirmés par le responsable.
- API publique : HTTP 200 et 47 chemins OpenAPI.
- Recette Stripe publique réussie : commande QL-FDE5241C.
- Webhook signé HTTP 200 et réservation unique confirmée.
- Distributions Windows et Android disponibles sur 1ad89fd.
- Empreintes SHA-256 conformes aux manifestes.
- Android : livraison technique validée avec réserve.
- RAG : préparation technique validée, évaluation réelle reportée.
- Sprints 4 à 6 : données humaines restant à confirmer.
- Livraison v0.2.0 autorisée avec réserves.
- Tag et publication encore à réaliser.

[Rapport actualisé de validation finale](VALIDATION-FINALE-L2.md)

Les sections historiques suivantes conservent la provenance
des preuves. Les actions déjà réalisées sont actualisées
par le rapport de validation finale.

## Décision de remise historique

La PR #120 a été fusionnée par squash sous `f5e8882e191ab9eec3359a3b25c313655b2ed6c6`. Son arbre correspond exactement à `3c6b0e1`. Le responsable du projet a autorisé une dérogation exceptionnelle pour #120 et #113 : faire passer le nombre d’approbations obligatoires de 1 à 0 pendant la seule fusion visée. Pour #120, les 25 contrôles étaient verts et le compteur a été rétabli immédiatement après le squash. Le contrôle technique effectué par l’assistant n’est pas une approbation humaine indépendante.

Le candidat intégré `3c6b0e1ddc4584839104280f3cd018ca47db0e7e` de la PR #120 présente une CI verte, **870 tests API réussis, 95 % de couverture affichée et 65 contrôles physiques déclarés réussis**. Le dernier test physique intermagasins a effectivement refusé la cueillette avec un HTTP 400. La règle métier rejouée en lecture seule sur le cas réel est documentée dans le rapport. La cueillette manuelle au bon magasin, la réception multiproduit sur poste et la déconnexion sur iPhone restent à observer physiquement. [Rapport de recette actualisé](../gestion-projet/rapport-recette-technique-l2.md)

La remise officielle attend la revue indépendante, la fusion approuvée, l’identification des révisions effectivement déployées et l’évaluation RAG réelle. La release `v0.2.0` est préparée sous forme de notes. [Trajectoire de fusion et démonstration](../gestion-projet/integration-recette-l2.md)

Le Web, le proxy des magasins et la santé de l’API publique répondent HTTP 200. Le relevé public final confirme 47 chemins OpenAPI et un checkout opérationnel, validé par une commande Stripe Sandbox. Les archives locales du Bureau autonome et du bundle Expo Android ont été vérifiées. L’empreinte de l’exécutable Bureau correspond au candidat. Le manifeste SHA-256 des archives est conservé avec les paquets de recette. [Web public](https://quincaillerie-laurentienne-seven.vercel.app), [OpenAPI public](https://quincaillerie-laurentienne-api.onrender.com/openapi.json)

## Référence et révisions

Cahier des charges officiel de Quincaillerie Laurentienne, version 1.0, octobre 2026. Les sections A.4, A.5 et A.8 à A.11 définissent le périmètre Projet A. Les sections 6 à 8 et 9.2 et l’annexe C fixent les contrôles, l’évaluation, la remise et le README. Le PDF est distribué hors dépôt avec le projet de cours.

Le 4 décembre 2026, GitHub donnait `80e1d8c442c234a58dd79e2f01fa3787a730cae8` pour `main`. `d009242` est l’assemblage historique. `3c6b0e1` réunit les correctifs des clients et de sécurité dans #120. Le SHA de remise sera celui de `main` après intégration et revue.

## Audit des six artéfacts (§9.2)

| Nº | Exigence | Document ou composant | Statut et justification |
| --- | --- | --- | --- |
| 1 | Incrément A.11 déployé sur les trois clients | [Matrice détaillée](../gestion-projet/matrice-tracabilite-l2.md), [ordre des PR](../gestion-projet/integration-recette-l2.md) | **PARTIELLEMENT CONFORME**. Paiement Stripe et parcours iPhone–Bureau attestés localement. Déploiement commun, distribution Android et scénarios physiques restants à établir. |
| 2 | Défis, démonstration, correction et preuves | [Rapport A-D1 à A-D4](../challenges.md) | **PARTIELLEMENT CONFORME**. Protocoles et preuves après correction disponibles. Les démonstrations historiques avant correction restent à retrouver. |
| 3 | Tests critiques, charge et couverture ≥ 60 % | [Rapport consolidé](../gestion-projet/rapport-recette-technique-l2.md), [CI du candidat](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/120/checks) | **PARTIELLEMENT CONFORME**. 870 tests API réussis et 95 % sur `3c6b0e1`. Le seuil est atteint sur le candidat. Vérifier le SHA de remise et les scénarios physiques restants. |
| 4 | Corpus, ingestion, widget et mesures des 20 questions | [Relecture et recette](../../rag/evaluation/relecture-et-recette.md), [PR #102](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/102), [PR #105](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/105) | **BLOQUÉ** pour les mesures réelles pendant le report de l’accès OpenAI. Approbation du corpus et notation indépendante attendues. |
| 5 | Modèle, ADR, OpenAPI, menaces et README | [Modèle](../fondations/modele-de-donnees_Quincaillerie-Laurentienne.md), [architecture](../architecture/architecture_Quincaillerie_Laurentienne.md), [ADR](../adr/), [OpenAPI intégré](../api/openapi-l2.json), [menaces](../fondations/modele-de-menaces_Quincaillerie-Laurentienne.md), [README](../../README.md) | **PARTIELLEMENT CONFORME**. Contrat et modèles documentaires à recaler sur la révision de remise. |
| 6 | Sprints 4–6, graphique, temps, risques et rétrospectives | [Rapports](../gestion-projet/rapports-sprints-1-a-6.md), [temps](../gestion-projet/feuilles-de-temps.md), [risques](../gestion-projet/registre-des-risques.md) | **EN ATTENTE DE VALIDATION HUMAINE**. Les relevés GitHub couvrent l’avancement observé, les dates et décisions d’équipe restent à confirmer. |

## Applications, preuves et remise

- Le Web et la santé de l’API ont répondu HTTP 200 le 4 décembre 2026. Le premier contrôle de l’API a expiré après 45 secondes, puis le deuxième a réussi. L’association des URLs à un SHA L2 reste à établir. [Web public](https://quincaillerie-laurentienne-seven.vercel.app), [santé de l’API](https://quincaillerie-laurentienne-api.onrender.com/health)
- [Preuves L2](L2-PREUVES.md), [conducteur de 25 minutes](../gestion-projet/integration-recette-l2.md#démonstration-l2-25-minutes), [notes v0.2.0](../gestion-projet/notes-de-version-v0.2.0.md).
- Bureau et Mobile. Publier les clients de la révision approuvée sur GitHub Releases et via l’APK ou le lien Expo retenu. Consigner la révision et les empreintes des distributions.

## Checklist finale

Le cahier des charges a été relu pour cette consolidation. Le §7.1 impose au moins 25 documents et 15 000 mots en français et en anglais. Le §7.2 demande une deuxième notation indépendante sur 25 % des questions, soit cinq sur vingt. Le §9.2 exige un graphique d’avancement ou de vélocité. Le relevé cumulé des issues couvre cette rubrique, sous réserve de la confirmation des affectations aux sprints et de la complétude du tableau d’équipe.

Le lot d’intégration est #120. Les anciennes PR servent à vérifier les écarts résiduels avec le candidat. Actualiser ensuite #113 sur le SHA résultant du squash. Les archives existantes et l’APK Android signé correspondent au candidat `3c6b0e1`. La recette Android sur appareil et la reconstruction sur le SHA de remise restent à effectuer. [Compilation Android](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/actions/runs/47379458210)

- [ ] Obtenir les approbations indépendantes et les contrôles obligatoires sur les têtes des PR, puis relever le SHA de `main`.
- [ ] Tester les migrations sur une base isolée et relancer la CI et les suites consolidées sur ce SHA. Vérifier l’OpenAPI généré.
- [ ] Valider les bordereaux multi-produits avec le correctif #112, installer les clients distribuables et rejouer #118 et les scénarios physiques. Confirmer le SHA des URLs et la recette Stripe autorisée.
- [ ] Approuver le corpus, exécuter l’évaluation réelle et recueillir les deux grilles humaines.
- [ ] Rattacher les relevés d’équipe aux sprints 4–6, compléter les durées et les actions approuvées.
- [ ] Obtenir l’autorisation de publier `v0.2.0` et joindre les notes, les URLs et les distributions à la remise.

**Verdict actualisé au 4 décembre 2026 — Livraison L2 autorisée avec réserves. Conformité intégrale non revendiquée.**
