# Interventions du responsable — réception L1 et L2

## A. Revues et fusions GitHub

Suivre l’[ordre détaillé des PR](integration-recette-l2.md#ordre-proposé-sur-github). Pour chaque PR, faire examiner le diff par un coéquipier indépendant, vérifier la tête réellement testée, fermer les discussions, confirmer les contrôles requis et procéder au squash autorisé. Une PR révisée ou actualisée doit être réexaminée selon les protections et l’accord du réviseur. Pour les PR empilées, intégrer leur correctif en revue dans la branche parente, puis contrôler et faire approuver de nouveau la tête parente avant sa fusion vers main. Après un squash de #100 ou #103, actualiser les descendantes par une fusion normale de la base, recaler la cible GitHub et contrôler le diff. Voir [PR ouvertes](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pulls).

## B. Stripe

Dans le [bac à sable Stripe](https://dashboard.stripe.com/sandboxes), sélectionner un espace de test dédié. Dans l’environnement privé de l’API de recette, renseigner `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` et `STRIPE_WEBHOOK_SECRET`. Vérifier que `DATABASE_URL` désigne la base isolée. Pour une API locale, utiliser le secret affiché par le listener Stripe CLI, et pour une destination HTTPS utiliser le secret de cette destination. Écouter `payment_intent.succeeded` et `payment_intent.payment_failed` sur `/api/v1/webhooks/stripe`.

Suivre le [guide Stripe complet](../deploiement/stripe-recette-l2.md) pour le paiement par carte de test, le rejeu et la cueillette. Attendu : même montant CAD côté Stripe et API, passage à payée par webhook, un seul mouvement de vente à la cueillette, aucun mouvement supplémentaire au rejeu. Les paramètres sensibles sont saisis dans l’environnement autorisé, sans les partager dans la conversation.

## C. OpenAI en recette

Dans la configuration privée de l’API isolée, définir les variables suivantes. Vérifier que l’accès OpenAI est déjà autorisé pour la recette et qu’aucune dépense supplémentaire n’est engagée.

| Variable | Valeur de recette |
| --- | --- |
| `OPENAI_API_KEY` | Clé autorisée, stockée dans le gestionnaire de secrets |
| `RAG_EMBEDDING_BACKEND` | `openai` |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` |
| `OPENAI_EMBEDDING_MODEL` | `text-embedding-3-small` |
| `OPENAI_CHAT_MODEL` | `gpt-4o-mini` |
| `RAG_TOP_K` et `RAG_MIN_SCORE` | `5` et `0.25` |
| `DATABASE_URL` | Base PostgreSQL de recette avec pgvector |

Dans `api/`, exécuter `alembic upgrade head`, `python -m app.rag.ingest --check`, puis `python -m app.rag.ingest`. Utiliser une base dédiée aux vecteurs OpenAI. Avant la mesure, vérifier un démarrage réussi, l’ingestion des 34 documents approuvés et la provenance des modèles. [Réglages du dépôt](../../.env.example)

Pour la recette locale, le fichier privé `.env.openai-recette.local` est ignoré par Git et cible `ql_l2_openai_recette`. Renseigner uniquement un accès OpenAI déjà autorisé, puis confirmer la validation humaine du corpus avant de lancer l’ingestion. Le contrôle hors ligne `python -m app.rag.ingest --check` a trouvé 34 documents, 18 370 mots et les langues FR/EN. Aucune ingestion OpenAI ni mesure réelle n’a été lancée lors de ce contrôle.

Pour démarrer l’API RAG isolée depuis `.codex-l2-integration/api`, utiliser l’environnement Python de recette et lancer `python -m uvicorn app.main:app --host 127.0.0.1 --port 8013 --env-file ../../.env.openai-recette.local`. Pour les commandes d’ingestion et d’évaluation, charger ces mêmes variables dans la session de recette. Viser `http://localhost:8013` pour l’évaluation de l’API. Vérifier une base dédiée au modèle OpenAI et zéro jeu de données de production.

## D. Corpus et évaluation RAG

Chaque validateur ouvre le [registre des 34 documents](../../rag/evaluation/validation-corpus.csv), contrôle métadonnées, contenu et empreinte, puis inscrit décision, nom, date et commentaire. Suivre le [protocole de relecture](../../rag/evaluation/relecture-et-recette.md) et référencer la révision approuvée dans [#102](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/102).

Avec OpenAI et le corpus réellement activés, lancer les commandes depuis `api/` :

```text
python -m app.rag.evaluate retrieval --k 5
python -m app.rag.evaluate api --base-url http://localhost:8013
```

Après validation humaine et confirmation de l’accès autorisé, utiliser ces commandes PowerShell depuis `.codex-l2-integration/api`. Lancer Uvicorn dans un deuxième terminal avec les deux premières variables ci-dessous et le laisser actif pendant l’évaluation.

```powershell
$ragPython = '../../.codex-checkout-work/.test-venv/Scripts/python.exe'
$ragRunner = 'from dotenv import load_dotenv; import os, runpy, sys; from urllib.parse import urlparse; load_dotenv("../../.env.openai-recette.local", override=True); db = urlparse(os.environ["DATABASE_URL"]); assert os.environ["APP_ENV"] == "test" and db.hostname == "127.0.0.1" and db.port == 5433 and db.path == "/ql_l2_openai_recette" and os.environ["RAG_EMBEDDING_BACKEND"] == "openai" and os.environ.get("OPENAI_API_KEY"); module = sys.argv.pop(1); runpy.run_module(module, run_name="__main__", alter_sys=True)'
& $ragPython -c $ragRunner app.rag.ingest --check
& $ragPython -c $ragRunner app.rag.ingest
& $ragPython -c $ragRunner uvicorn app.main:app --host 127.0.0.1 --port 8013
& $ragPython -c $ragRunner app.rag.evaluate retrieval --k 5
& $ragPython -c $ragRunner app.rag.evaluate api --base-url http://localhost:8013 --pause 6.5
```

Le programme écrit dans `rag/evaluation/resultats/` des JSON horodatés avec les statuts, citations et latences, ainsi qu’un CSV avec les réponses complètes et les champs de notation.

Le premier évaluateur remplit les 20 lignes générées. Le second reçoit les résultats bruts de Q02, Q06, Q11, Q15 et Q20 sans les notes du premier et remplit sa [grille](../../rag/evaluation/grille-second-evaluateur.csv). Conserver les deux grilles, les résultats et la méthode de rapprochement. Publier les métriques mesurées au [rapport RAG](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/blob/3cf5a3e/rag/evaluation/rapport-v1.md).

## E. Démonstration Android

Sur un appareil de recette autorisé, installer le build de développement Android comprenant les modules natifs Stripe et SecureStore. Avec le SDK Android existant et l’appareil joignable via ADB, configurer `EXPO_PUBLIC_API_BASE_URL` sur l’URL de recette avec suffixe `/api/v1`, puis depuis `mobile/` exécuter `npx expo run:android --device`. Pour un serveur local sur USB, `adb reverse tcp:8000 tcp:8000` permet de viser `http://127.0.0.1:8000/api/v1`. Vérifier l’appareil sélectionné et l’API affichée avant de payer.

Sur [#15](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/15), fournir une preuve expurgée de connexion, fusion du panier invité, choix du magasin, paiement test, lecture de l’historique et ouverture du QR après mise hors ligne. Après déconnexion, vérifier que le QR conservé est supprimé.

## F. Démonstration Windows

Sur une machine Windows autorisée, définir `QL_API_BASE_URL` sur `<API-recette>/api/v1`. Depuis `desktop/`, lancer le package de recette ou `dotnet run --project src/QuincaillerieLaurentienne.Desktop` sur un poste autorisant cette exécution. Ouvrir Personnel, se connecter avec MFA, choisir le magasin affecté, préparer puis marquer prête la commande test. Scanner le QR avec un lecteur clavier ou utiliser la saisie manuelle. Vérifier le refus d’un second scan et d’un autre magasin, puis enregistrer une réception de stock et consulter le rapprochement. Joindre les preuves à [#19](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/issues/19).

## G. Sprints

Compléter les vraies données des sprints 1 à 3 pour la L1 et 4 à 6 pour la L2 dans [GitHub Projects](https://github.com/users/MIKE08-CODE/projects/1). Pour chaque sprint, fournir dates, participants, contributions, heures réellement saisies, avancement, risques et actions de rétrospective. Vérifier la concordance avec les issues et PR. Laisser les données inconnues en attente.

## H. Releases

- **L1** : `d90c1982dcdf1e29026f9c6924c155ceb687c3b5` est le dernier commit de l’historique actuel de main avant #76 et #77. C’est une référence candidate de périmètre, à vérifier avec les résultats de recette, les documents approuvés et les données des sprints 1 à 3. La [documentation L1 #111](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/111) reste distincte des fonctionnalités L2.
- **L2** : prendre le commit effectif de main après toutes les fusions approuvées et après vérification de la jointure Alembic, de la CI, des trois clients, du paiement Stripe test et du rapport OpenAI. La branche locale sert de référence de recette, tandis que la révision candidate de livraison sera choisie sur l’historique officiellement approuvé. Relire les [notes v0.2.0](notes-de-version-v0.2.0.md) et le [scénario de 25 minutes](integration-recette-l2.md#démonstration-l2-25-minutes).
- Autoriser explicitement chacun des tags et releases après contrôle des artefacts, notes et preuves. [Releases GitHub](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/releases)

## Point de départ de la recette OpenAI autorisée

Employer une révision isolée qui réunit le code de #100 et #103, le jeu de questions de #105 et les 34 sources effectivement relues de #102. Les copies et le suivi sont dans le dossier local `QL-validation-RAG/Principes-approuves`. Associer les 34 décisions nominatives aux empreintes des fichiers effectivement utilisés. Les sources de la première recette locale `d009242` ne constituent plus le lot documentaire à ingérer.

Après validation du lot et configuration privée de l’accès fourni, exécuter dans le répertoire `api` de cette révision isolée. Réutiliser le lanceur `$ragRunner` défini ci-dessus avec le chemin de son Python de recette.

```powershell
$ragSources = 'C:/Users/aram1/QL-validation-RAG/Principes-approuves/Sources'
& $ragPython -c $ragRunner app.rag.ingest --check --sources $ragSources
& $ragPython -c $ragRunner app.rag.ingest --sources $ragSources
& $ragPython -c $ragRunner app.rag.ingest --sources $ragSources
```

Le second passage doit reconnaître les empreintes et conserver les comptes de documents et de fragments. Dans un autre terminal, avec le même environnement privé, lancer l’API sur `127.0.0.1:8013`. Garder l’évaluateur local sur `localhost:8013`.

```powershell
& $ragPython -c $ragRunner uvicorn app.main:app --host 127.0.0.1 --port 8013
# Dans le terminal d’évaluation, avec le même lanceur et la même configuration.
& $ragPython -c $ragRunner app.rag.evaluate retrieval --k 5
& $ragPython -c $ragRunner app.rag.evaluate api --base-url http://localhost:8013 --pause 6.5 --timeout 90
```

Archiver les deux JSON et le CSV horodatés. Dans les JSON, vérifier les résultats classés avec score, les statuts (y compris refus et incidents), les sources citées, les réponses et les latences. Renseigner les verdicts des deux évaluateurs dans leurs grilles séparées. Documenter les incidents sans transformer une réponse absente en mesure de qualité.
