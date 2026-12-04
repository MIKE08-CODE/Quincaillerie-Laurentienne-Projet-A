# Rapport de recette technique L2

Pour l’écart intermagasins, le client Bureau donne priorité au champ QR s’il contient du texte, même lorsque le numéro et le nom sont renseignés. Dans ce cas, l’API vérifie d’abord le jeton et peut renvoyer HTTP 400 avant le contrôle du magasin. Cette branche est compatible avec le symptôme observé, dont le corps de réponse n’a pas été conservé. Le diagnostic du cas réel en lecture seule a confirmé `409 wrong_store` en mode manuel. Attribuer le HTTP 400 historique à une cause précise exige le code applicatif de sa réponse ou une reproduction avec le même parcours. En mode manuel, vérifier visuellement que le champ QR est vide.

## Clôture du candidat intégré `3c6b0e1`

| Périmètre | Validation | Preuve et limites |
| --- | --- | --- |
| API | Automatisée, 870 réussites et 95 % de couverture affichée | CI PostgreSQL/pgvector. A-D1 confirme cinq réservations et 45 refus pour cinq unités. Migration neuve depuis la base L1 vers `e546af193527` et `alembic check` réussis en recette. |
| Web et Stripe | Automatisée et physique sur iPhone | 79 tests Web et intégration HTTP du widget. Paiement Mobile confirmé, webhook signé et réservation vérifiés. Le rejeu Stripe et l’expiration accélérée ont été vérifiés en Sandbox. |
| iPhone et Bureau | Physique, confirmée par le démonstrateur | 65 contrôles déclarés réussis. Paiement, préparation, QR hors ligne, cueillette QR et anti-rejeu de la première commande confirmés. La seconde commande a été payée puis préparée. |
| Intermagasins | Physique pour le refus, technique pour le contrat | L’interface a refusé la cueillette. Le journal de cette tentative montre HTTP 400. Les deux stocks, les mouvements et l’historique sont demeurés identiques. L’appel interne en transaction PostgreSQL en lecture seule avec `QL-E32AD064`, le nom exact et le gérant de Saint-Jérôme a renvoyé `409 wrong_store`. La réponse 409 n’a pas été observée depuis le Bureau pendant la recette physique. |
| Cueillette manuelle, réception, droits et doublons | Automatisée | Les suites API et Bureau couvrent la saisie manuelle, le bordereau multiproduit, les permissions et le doublon. La cueillette manuelle et la réception n’ont pas été exécutées physiquement au bon magasin. |
| Mobile et déconnexion | Automatisée | 16 tests locaux réussis, 15 réussis et un ignoré en CI faute d’API locale. La révocation du rafraîchissement et l’effacement du jeton sont testés. La déconnexion sur appareil reste à observer. |
| Sécurité et RAG | Automatisée et intégration locale | CodeQL, Gitleaks, Bandit et pip-audit réussis. Audit Web sans avis. Quatre exceptions Mobile existantes jusqu’au 21 décembre 2026. Le corpus révisé compte 34 documents et 16 674 mots. L’ingestion locale a écrit 42 fragments, puis zéro à la relance. La qualité OpenAI reste à mesurer. |

[CI du candidat](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/120/checks), [anti-rejeu](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/74#issuecomment-7414646734), [écart intermagasins](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/74#issuecomment-7416085089)

Lors de la clôture, huit tests API ciblés ont réussi sur PostgreSQL jetable. Ils couvrent le refus intermagasins, le comptoir non autorisé, la cueillette manuelle, le bordereau multiproduit, la réception refusée au commis et au gérant hors magasin, le doublon et la révocation du jeton de rafraîchissement. Le test Jest de session native a aussi réussi.

## Recette sur appareil et poste Windows

| Client | Révision et environnement | Réussites ou échecs observés | Vérifications restantes |
| --- | --- | --- | --- |
| Bureau | `a00e1e6`, Windows, API locale isolée | Premier lancement bloqué par Application Control. Un lancement interactif ultérieur a permis de confirmer les phases de connexion/MFA et de préparation avec checklist. Le démonstrateur a confirmé la validation par jeton QR et le refus du rejeu. Le relevé SQL confirme une transition, une libération et une vente. | Lecture par matériel physique, numéro et nom de famille, refus intermagasin, réception et rôles depuis le client. La commande utilisée pour le contrôle manuel est restée payée. |
| Mobile iPhone | `d009242`, Expo Go, API isolée | Application ouverte sur l’appareil, catalogue disponible. Sélection de produit sans fiche et sélecteur FR/EN absent. [Issue #118](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/118) | Vérifier la fiche, le retour, la langue persistante, la connexion, le panier, le paiement, le suivi, le QR hors ligne et la sécurité de session. |
| Mobile Android | `d009242`, export Expo | Bundle généré. | Installer la distribution candidate et rejouer le scénario sur appareil ou émulateur autorisé. |

Les fichiers Mobile et Web modifiés dans le worktree d’intégration restent préservés. Aucun résultat physique de #118 n’est attribué à ces modifications. [Index des preuves et limites](../livraison/L2-PREUVES.md)

### Relance du 4 décembre 2026

- **API** — 867 tests réussis, couverture de **94,81 %**, seuil de 60 % atteint, 2 avertissements, aucun test ignoré dans la sortie. Sources API de `d009242` et PostgreSQL 16/pgvector jetable. [Commande, contexte et sortie](preuve-api-consolidee-l2.md#relance-du-4-décembre-2026-sur-d009242)

- **Web** — 79 tests réussis, 1 ignoré, TypeScript réussi. Base `d009242` et sept fichiers locaux modifiés ou ajoutés.
- **Mobile** — première exécution, 14 réussis, 1 ignoré, 1 échec par délai Jest de 5 secondes dans le test d’ouverture de fiche. Relance, 15 réussis, 1 ignoré, TypeScript réussi. Jest a signalé des opérations asynchrones encore ouvertes à la fin. Base `d009242` et six fichiers locaux modifiés ou ajoutés. Le rejeu sur iPhone et Android reste nécessaire.
- **OpenAPI** — l’objet régénéré via `app.openapi()` sur `d009242` contient 47 chemins et est exactement égal au JSON versionné après lecture. La génération n’a utilisé aucun service distant.

Empreinte SHA-256 des modifications testées, obtenue en concaténant pour chaque chemin trié son nom UTF-8, un octet nul et le SHA-256 binaire du fichier. Web `848741817177ced048a52c55d33528be80cc62b89d06733100bfbf4cc0a8aab1`. Mobile `32b5c95a86be9e1de9f403b1eda5665b7f064ce8d86945843efcc3c1d5428356`.

**Écart A-INV-02 et correction.** Le contrat API accepte entre 1 et 100 lignes distinctes. Sur `d009242`, l’écran Bureau envoie une seule ligne. Sur `c7285a7`, le gérant constitue puis transmet le bordereau avec plusieurs produits. Le build Windows et 23 tests ont réussi, dont un scénario avec deux produits et une seule requête HTTP. Le formatage des fichiers C# modifiés a réussi. Le formatage global du parent #112 signale un écart existant sur `AssemblyInfo.cs`, traité dans #114. Les libellés de cueillette sont visibles dans le XAML révisé. Rejouer sur le paquet Windows, avec l’API isolée et le refus de réutilisation du bordereau.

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

L’intégration, les défis de concurrence et les contrôles fonctionnels automatisés disposent de preuves locales. La démonstration intégrée des trois applications dans un environnement autorisé, les mesures RAG réelles, les données des sprints et les autorisations de livraison restent des jalons de réception. Voir l’[ordre de revue et le scénario de 25 minutes](integration-recette-l2.md).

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

### Recette Stripe Sandbox exécutée sur `d009242`

API locale sur le port 8012, base dédiée `ql_l2_stripe_sandbox`, listener Docker Stripe CLI 1.55.17. Les trois paramètres Stripe ont été vérifiés sans journaliser leurs valeurs. Les paiements et le remboursement ont été exécutés en bac à sable.

| Scénario | Preuve et résultat |
| --- | --- |
| Paiement réussi et taxes | Commande `c61ac6f3-1fb6-43a5-9f57-d92d2a35e1b5`, événement signé suffixe `05IXj3TY`. Sous-total 14,99 CAD, TPS 0,75 CAD, TVQ 1,50 CAD, total Stripe 17,24 CAD. La commande passe à `paid`, une unité reste réservée sur 33. |
| Signature et rejeu | La requête sans signature reçoit HTTP 400. L’événement Stripe authentique, récupéré et soumis de nouveau au service applicatif, retourne `duplicate` sans mouvement supplémentaire. Le 3 décembre à 18:19:33 UTC, Stripe a aussi relivré le même événement via `events resend` et le listener. La route a répondu HTTP 200, l’API a journalisé la déduplication et la commande est restée `picked_up`. Le nombre de mouvements est resté à 3 et le nombre d’enregistrements de cet événement à 1. |
| Refus et expiration | Commande `7f4796f4-e213-4394-865e-c8bd5e667014`, événement signé suffixe `1v5bL2Dr`. Stripe refuse le paiement (402). Le traitement périodique annule l’intention, libère l’unité une fois et marque la commande `expired`. Stripe refuse ensuite la confirmation de l’intention annulée (400). |
| Paiement tardif | Commande `d00b1606-401e-4dec-991e-d891d5d79e09`, événement signé suffixe `0KrJhraA`. Paiement Stripe réussi, commande expirée, unité libérée une seule fois et remboursement Stripe intégral réussi de 17,24 CAD (suffixe `0BLdrDtI`). |
| Cueillette et rapprochement | La commande payée passe en préparation, prête, puis `picked_up` via l’API et son QR. Le stock physique passe de 33 à 32 avec zéro réservation et un seul mouvement de vente. Une seconde validation retourne 409. Le rapprochement ne détecte aucun écart. |

Les scénarios accélérés de refus et de paiement tardif ont utilisé une commande antidatée de 16 minutes dans la base isolée. Une vérification distincte a laissé la réservation de la commande `12da3216-62d2-45f2-9216-357c30c3704d` atteindre naturellement son échéance de 900 secondes, sans nouveau checkout ni intervention sur sa date de création. Le 3 décembre, le contrôle à 18:33:57 UTC, environ 914 secondes après le départ, a constaté le statut `expired`, l’intention Stripe annulée et une seule libération. Le stock physique est resté à 32 et le réservé est passé de 1 à 0. Les identifiants Stripe sont tronqués dans les preuves.

Le parcours navigateur a été exécuté sous Edge sur le web consolidé en `http://127.0.0.1:5173` avec l’API isolée. Connexion, panier, checkout, saisie de la carte de test dans Stripe Elements et confirmation ont abouti pour la commande `f7a8d6c7-7fd3-408e-aabe-8463f255f3dd`. Le webhook signé (suffixe `1PtSVwBU`) confirme 103,47 CAD, soit 89,99 CAD de sous-total, 4,50 CAD de TPS et 8,98 CAD de TVQ. Une réservation et aucune vente sont enregistrées. Le premier affichage après la redirection n’a pas évolué pendant l’attente automatisée. Après réouverture du détail, le navigateur a affiché « Payée ». Le bouton « Actualiser le statut » permet de relire le statut depuis le détail.

Journal local expurgé : `.codex-l2-livraison-20261203/stripe-recette.jsonl`.


### Suivi automatique après paiement

Le détail effectuait une seule lecture à l’ouverture. Si cette lecture précédait le webhook, le bouton manuel était le seul moyen de récupérer le nouveau statut. Le [correctif web #109](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/109), commit `29f40f9`, relit le statut toutes les deux secondes pendant l’attente, jusqu’à confirmation ou après 60 secondes. Les erreurs transitoires sont retentées et l’actualisation manuelle reste accessible.

Régression Edge sur le web consolidé avec la correction. Le listener Docker a été brièvement suspendu pour afficher « En attente de paiement » sur la commande `146a70c6-1f55-4f85-8008-081db4331744`. Après reprise du listener, le webhook réel Stripe (suffixe `1zU9Zid9`) a fait apparaître « Payée » sur la même page, sans réouverture ni clic d’actualisation. Le seul paiement supplémentaire était celui de cette régression (103,47 CAD en bac à sable). Les 10 tests commandes, le build et le lint sont passés sur la branche web. La suite web consolidée compte 79 tests réussis et un test ignoré.
