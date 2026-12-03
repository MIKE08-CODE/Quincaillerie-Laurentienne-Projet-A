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