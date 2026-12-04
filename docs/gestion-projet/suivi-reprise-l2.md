# Suivi de reprise L2

## 4 décembre 2026

- Dossier de remise publié sur #113. Les règles actives de `main` imposent une approbation, la résolution des discussions et les contrôles `api-ci` et `security` sur la révision à jour. Les protections observées sont définies par le ruleset `27773677`.
- Bureau #112 `c7285a7` et branche CI #114 `6fbba98`. Bordereau multi-produit et libellés de cueillette. Vingt-trois tests Windows passés sur les sources du correctif. Recette physique et revues attendues.
- Mobile #119 `b9426b4`, empilée sur la branche de #117. L’issue #118 reste ouverte. Les changements originaux restent dans le worktree d’intégration avec les corrections Web.
- La recette Stripe isolée a produit des résultats, dont l’expiration naturelle et le rejeu. L’évaluation OpenAI reste reportée. Le dossier et les preuves actuels figurent dans l’[index de remise](../livraison/L2-INDEX.md). Les entrées ci-dessous conservent les jalons antérieurs.

## 3 décembre 2026

- **#108 checkout** — ajout d'une clé de tentative liée au client, verrouillage concurrent, instantané des lignes de panier, remboursement tardif dédupliqué par PaymentIntent et expiration périodique pendant l'exécution de l'API. Les tests utilisent exclusivement la base PostgreSQL locale `ql_checkout_reprise` et un Stripe simulé.
- **#14 web** — suivi, détail et QR repris dans le worktree d'origine et enregistrés dans `9be943b`. Le lint, les 65 tests et le build Vite ont réussi sur ce travail. Le panier, les taxes serveur et le formulaire Stripe sont en cours de recette.
- **Préservation** — le worktree `QL-pr-q` reste à sa place avec son index. Les mises à niveau Python et la conversion des énumérations relèvent des travaux déjà intégrés à la L1. Le commit local `1f7e1d2` reste dans `QL-ci-clients-l1`. Les YAML actuels contiennent ses écosystèmes Dependabot et les langages CodeQL.
- **CI** — #89 et #93 restent à intégrer par revue indépendante. L'audit npm web signale encore l'avis critique transitoire tant que #93 n'est pas intégrée.
- **L1** — le guide d'exploitation est préparé dans la branche documentaire `docs/11-devops-l1`, basée sur `d90c198`, avant les fusions transactionnelles.

### Preuves et intégrations à obtenir

- Parcours Stripe test avec webhook signé, confirmation et preuve de libération via le traitement périodique dans l'environnement isolé cible.
- Promotion réellement enregistrée et lue au checkout, tests de calcul, API et clients intégrés, widget #104 et validation RAG réelle.
- Sessions et parcours mobile et bureau, essais des trois clients, rapport de conformité L2 intégré et données réelles des sprints 4 à 6.
### Dernier état vérifié

- #89 actualisée par `183ad84`, workflows verts, approbation indépendante attendue. #93 reste en revue indépendante. Les branches clientes héritent du faux positif Gitleaks de main et, pour les clients npm, de l'avis critique `cross-spawn` avant intégration de ces correctifs.
- #108 a atteint 96 % de couverture sur GitHub. Le premier passage complet avait un seul échec lié au temps d'émission dans un test MFA. Le test déterministe et les cas de remplacement du checkout ont passé la relance ciblée. Le prochain résultat complet est à relever sur la tête mise à jour de #108.
- #109 web, #110 mobile et #112 bureau sont en brouillon. Web : 66 tests et build. Mobile : 13 tests, un test d'intégration ignoré et export Android réussi. Bureau : build Release et formatage des nouveaux fichiers conformes. VSTest est bloqué localement par l'Application Control (`0x800711C7`), d'où la vérification en CI Windows.
- #111 guide L1 et #113 matrice et modèles L2 sont en brouillon. Les deux dossiers sont sur des branches dédiées. Les issues #13, #14, #15 et #19 sont en cours et la PR #108 est en revue dans Projects.
- L'accès à Stripe test et OpenAI, la revue humaine du corpus, les approbations indépendantes et les données réelles des sprints sont nécessaires à la réception. Aucun tag ni release n'a été créé.
## Recette consolidée locale

Branche `integration/l2-recette-locale`. Assemblage des 18 PR L2, conflits de routes et de réglages réconciliés, têtes Alembic jointes. La [procédure d’intégration](integration-recette-l2.md) indique l’ordre proposé et les interventions. Le [rapport de recette](rapport-recette-technique-l2.md) rassemble les preuves. Stripe sandbox, OpenAI réel et les validations humaines restent à exécuter.

## Sauvegarde de la recette et transfert en revue

La [preuve originale de la suite API](preuve-api-consolidee-l2.md) conserve les 866 tests, les 94 % et les deux avertissements. Les PR ciblées #114 à #117 isolent les contrôles des clients et le test d’expiration de la branche de recette locale. Le [guide des interventions A à H](interventions-l2.md) et l’[ordre de fusion](integration-recette-l2.md) indiquent les conditions de réception restantes.

## Intégration officielle et artefacts du 3 décembre 2026

- #89, commit `3308f08`. Une instance de compte chargée avant le verrou pouvait conserver un ancien nom. La régression a échoué avant le correctif. Après rafraîchissement sous verrou, 54 tests profil et panier ont réussi sur PostgreSQL isolé, avec un avertissement Starlette relatif à httpx. La CI et la revue indépendante portent sur la nouvelle tête.
- #93, commit `20de4dc`. Contrôles réussis lors de la vérification. Revue indépendante requise. #116 et #117 restent en brouillon jusqu’à actualisation avec les dépendances de #93 et réussite des audits npm.
- #114 et #115 sont prêts pour une revue indépendante. Faire intégrer chaque enfant dans sa branche parente respective (#112 et #108), puis vérifier la CI et obtenir une revue indépendante de la nouvelle tête parente.
- Les bases locales distinctes `ql_l2_stripe_sandbox` et `ql_l2_openai_recette` sont à la migration `e546af193527`, avec pgvector 0.8.7 et l’index HNSW. La base Stripe contient 157 produits. Le corpus OpenAI reste à valider humainement avant ingestion. Application Control bloque l’exécution de Stripe CLI sur ce poste. Employer un poste autorisé ou une destination HTTPS de recette autorisée.
- Trois archives locales de recette sont livrables à partir de `d009242` avec manifeste SHA-256. Le paquet web contient le build Vite, l’archive Android contient le bundle Expo et le paquet bureau contient la publication autonome Windows x64. Le paquet bureau cible une URL fictive par défaut. La configuration d’une API isolée et les démonstrations sur appareils restent à effectuer.

Consulter les [procédures de réception](interventions-l2.md) et les [destinations des corrections](integration-recette-l2.md#changements-à-reporter-hors-de-la-branche-de-recette).
