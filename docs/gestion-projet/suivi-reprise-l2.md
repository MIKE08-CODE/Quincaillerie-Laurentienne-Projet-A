# Suivi de reprise L2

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
