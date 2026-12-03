# Rapport de recette technique L2

Environnement local isolé, PostgreSQL 16 et pgvector. Les vérifications Stripe automatisées simulent le prestataire. La recette de service OpenAI et le paiement Stripe en bac à sable sont des preuves distinctes.

| Périmètre | Résultat |
| --- | --- |
| API complète | **866 tests réussis, 94 % de couverture**, 4 339 instructions, 264 non couvertes, 2 avertissements conservés. Voir la [sortie pytest et la révision testée](preuve-api-consolidee-l2.md). |
| API ciblée | 284 tests réussis. Sessions natives, profil, checkout, commandes, cueillette, stocks, calculs et RAG. |
| Migration | Jointure Alembic `e546af193527`. Mise à niveau réussie sur base neuve et `alembic check` sans opération manquante. |
| OpenAPI | 47 chemins exportés depuis FastAPI, dont auth, panier invité, checkout, webhook, commandes, inventaire et chat. |
| Web | Formatage Prettier, ESLint, TypeScript, 75 tests Vitest, build Vite et audit npm conformes. Le widget et le commerce figurent ensemble sur cette révision. Un test supplémentaire a appelé le client HTTP du widget contre une API de recette sur loopback et a confirmé les citations, la session, les refus et l’unicité du feedback. |
| Mobile | ESLint, Prettier, 13 tests Jest réussis, un test d’intégration ignoré, TypeScript et export du bundle Android. L’audit #93 applique les quatre exceptions modérées existantes, datées jusqu’au 21 décembre 2026. |
| Bureau | Build Release local .NET 8, formatage et audit NuGet sans avis détecté. Application Control bloque VSTest sur ce worktree avec `0x800711C7`. La PR CI #114 sur la branche applicative #112 a exécuté le formatage, le build et les 21 tests sur le [runner Windows](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/actions/runs/47109721648), tête 5c9b173. Le chemin du premier montage CI a été corrigé pour le dossier de travail desktop. |
| RAG | 34 documents FR/EN et 18 370 mots. 46 fragments écrits au premier passage sur base neuve, 34 documents inchangés et zéro fragment au second. Une requête de recette a renvoyé une citation, une seconde question a conservé la session et déclenché un refus. Feedback accepté une fois (204), puis rejeté (409). Génération extractive locale. |

## Défis et contrôles

- **A-D1** : requêtes checkout concurrentes sur stock limité, tests d’annulation et de remplacement, rejoués dans la suite ciblée. Le test du lifespan vieillit une réservation dans la base de recette, démarre le traitement périodique, puis attend l’expiration avec un intervalle accéléré. Aucun second checkout n’est envoyé. Le stock revient à sa disponibilité initiale et le rapprochement est vide.
- **A-D2 et A-D6** : prix client falsifié ignoré, arrondis en cents, remise appliquée avant taxes, montant Stripe simulé égal au total de la commande.
- **A-D3** : signature invalide et événement déjà traité, livraisons concurrentes, remboursement du paiement tardif dans les tests simulés.
- **A-D4** : propriété de la commande et affectation magasin, préparation, validation QR et saisie manuelle. Scan concurrent, une vente et une transition. Réconciliation de l’inventaire et détection d’un écart.
- La [procédure Stripe](../deploiement/stripe-recette-l2.md) précise les preuves de la recette réelle en bac à sable. La [grille RAG](../../rag/evaluation/relecture-et-recette.md) sépare le contrôle fonctionnel des 20 mesures à exécuter sous OpenAI.

## Concordance avec A.11 et §9.2

L’intégration, les défis de concurrence et les contrôles fonctionnels automatisés disposent de preuves locales. La démonstration intégrée des trois applications dans un environnement autorisé, la preuve de paiement Stripe de test, les mesures RAG réelles, les données des sprints et les autorisations de livraison restent des jalons de réception. Voir l’[ordre de revue et le scénario de 25 minutes](integration-recette-l2.md).

## Reproduction

- Définir `TEST_DATABASE_URL` sur une base PostgreSQL locale jetable. Depuis `api/`, exécuter `ruff check .`, `ruff format --check .`, `pytest --cov=app --cov-report=term`, `bandit -r app` et `pip-audit -r requirements-dev.txt`. Pytest recrée et nettoie les tables de la base indiquée.
- Depuis `web/`, exécuter `npm ci`, `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` et `npm audit --audit-level=moderate`.
- Depuis `mobile/`, exécuter `npm ci`, `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test -- --runInBand`, `npx --no-install expo export --platform android` et `npm run audit:check`. Le lint mobile utilise ESLint 9 et le parseur Babel 7 pour garder TypeScript 7 et Expo. ESLint 9 est déclaré en fin de support par npm. Réexaminer ce choix avant transfert du contrôle à la branche protégée.
- Depuis la racine, exécuter `dotnet restore desktop/QuincaillerieLaurentienne.Desktop.sln`, `dotnet format whitespace desktop/QuincaillerieLaurentienne.Desktop.sln --no-restore --verify-no-changes`, le build Release et `dotnet test desktop/QuincaillerieLaurentienne.Desktop.sln -c Release --filter Category!=Integration` sur un runner Windows autorisé.

## Vérifications de la reprise

Le scénario HTTP du widget a été rejoué après l’ajout du garde-fou loopback et a passé avec les embeddings locaux. Ruff lint et format, Bandit et pip-audit ont passé sur l’API. L’audit mobile a accepté les quatre exceptions déjà documentées par #93. Un rapport simulant une erreur de registre a été refusé avec le code 1. Aucune exception globale n’est ajoutée. Les PR web et mobile empilées attendent l’intégration de #93 pour que leur audit de branche puisse bénéficier des corrections npm.

## Vérifications des PR ciblées

- [#114 bureau](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/114), tête `5c9b173` : formatage .NET, build et 21 tests sur le [runner Windows](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/actions/runs/47109721648). Le poste local est toujours soumis à Application Control.
- [#115 expiration](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/115), tête `c7edc79` : test local ciblé puis [CI API verte](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/actions/runs/47110433717). La CI exécute la suite de la PR parente checkout.
- [#116 web](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/116) et [#117 mobile](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/117) : [échec d’audit npm web](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/actions/runs/47110576636) et [échec d’audit npm mobile](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/actions/runs/47110578419) sur les branches avant #93. Les étapes de formatage ont été exécutées. En recette consolidée, l’audit web est vierge et le mobile n’accepte que les quatre avis modérés de glob/minimatch pour l’outillage Expo/Jest, jusqu’au 21 décembre 2026. Les avis élevés ou critiques, les identifiants inconnus, les rapports incomplets et les exceptions échues font échouer le contrôle.
