# Relecture du corpus et seconde évaluation RAG

## Corpus

Le fichier `validation-corpus.csv` inventorie les 34 documents et fige leur contenu par empreinte SHA-256 du texte UTF-8 normalisé en fins de ligne LF. Ouvrir chaque chemin dans `rag/sources` et vérifier la pertinence pour le projet, l’exactitude de la procédure et des données, la cohérence FR/EN, la source de référence, la date de révision, l’absence de données personnelles et d’instructions adressées au modèle. Confirmer la catégorie et les autres métadonnées dans l’en-tête. Renseigner `Décision` (approuvé, corrections, à retirer), le nom, la date et le commentaire. Relire la nouvelle version si l’empreinte change. Recueillir les décisions dans [#102](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/102).

## Exécution et grille

Consigner avant l’exécution le SHA exact, le mode OpenAI, l’approbation des 34 sources et le budget autorisé. Utiliser un projet OpenAI dédié. Saisir la clé dans le gestionnaire de secrets de l’environnement ou dans une invite locale masquée. Elle doit être accessible aux seuls processus d’ingestion et d’évaluation qui en ont besoin. Conserver les exports bruts et les grilles sous un identifiant de campagne commun.

Après approbation du corpus et configuration d’un accès OpenAI autorisé, utiliser une base de recette neuve avec pgvector. Renseigner en privé `OPENAI_API_KEY`, `RAG_EMBEDDING_BACKEND=openai`, les modèles `OPENAI_EMBEDDING_MODEL` et `OPENAI_CHAT_MODEL`, et `DATABASE_URL` vers la base isolée. Exécuter depuis `api/`, après démarrage de l’API et migration :

```text
python -m app.rag.ingest --check
python -m app.rag.ingest
python -m app.rag.ingest
python -m app.rag.evaluate retrieval --k 5
python -m app.rag.evaluate api --base-url http://127.0.0.1:8000
```

L’évaluateur 1 note les 20 lignes dans la grille générée. Le [modèle à 20 lignes](grille-premier-evaluateur.csv) permet aussi de préparer la notation avant de recevoir les réponses. Transmettre au second évaluateur la réponse, les citations, les points attendus et cinq lignes sans les notes du premier. Utiliser `grille-second-evaluateur.csv`. Réconcilier ensuite les verdicts en conservant les deux grilles originales. Documenter commit, configuration, quatre familles de métriques et latences dans le [rapport d’évaluation](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/blob/3cf5a3e/rag/evaluation/rapport-v1.md). La recette technique avec le vectoriseur local et les réponses simulées vérifie l’intégration et les garde-fous. Les métriques de qualité réelles restent non mesurées avant cette exécution.

La grille à 20 lignes reprend les attentes de `cb1d2bb`, tête de #105 lors du relevé. Pour la compléter, rapprocher les deux exports par identifiant de question. Verser la réponse, les citations, les sources récupérées, le succès @k, le statut de refus et la latence avant la notation. Si la révision retenue modifie une question ou le corpus, synchroniser les attentes avant de lancer la campagne.

Utiliser l’inventaire des 34 documents dans [ce tableau](inventaire-validation-corpus.md) pour répartir la relecture et comparer les paires FR/EN.

## Pipeline et contrôle des sorties

Le candidat utilise `RAG_TOP_K=5` et `RAG_MIN_SCORE=0.25` par défaut. Le service de chat filtre les fragments selon ce seuil avant génération. Conserver ces paramètres avec les résultats et noter toute modification.

```mermaid
flowchart LR
    S["Sources Markdown FR/EN approuvées"] --> P["Métadonnées, nettoyage, fragments et empreintes"]
    P --> E["Embeddings"]
    E --> V["PostgreSQL pgvector / HNSW"]
    Q["Question Web"] --> R["Vectorisation, similarité cosinus et top-k"]
    V --> R
    R --> G["Seuil, génération cadrée ou refus"]
    G --> W["Widget, citations et retour utile/inutile"]
    W --> H["Session et rétroaction"]
```

Appliquer `python -m alembic upgrade head` dans la base dédiée et démarrer `python -m uvicorn app.main:app --host 127.0.0.1 --port 8000`. Vérifier que la deuxième ingestion conserve les empreintes et n’écrit aucun fragment. Ouvrir le widget du Web de recette, poser une question dans chaque langue, vérifier les titres cités et tester un retour utile. Les exemples de commandes utilisent une boucle locale sur le même poste.

Le script écrit `retrieval-*.json`, `api-*.json` et `grille-notation-*.csv` sous `rag/evaluation/resultats/`. Conserver le SHA, le modèle, le top-k, le seuil de pertinence et le dénominateur de chaque indicateur. Pour l’exactitude, publier les effectifs correcte, partielle, incorrecte et les échecs techniques séparément. Diviser les réponses dont les citations étayent effectivement le contenu par les réponses évaluables qui doivent citer. Diviser les refus conformes par les questions qui appellent un refus. Calculer médiane et p95 sur les réponses chronométrées et indiquer l’effectif. Tracer la méthode de percentile et la liste des cinq questions relues indépendamment.

Au 4 décembre 2026, `ingest --check` exécuté sur l’assemblage `d009242` confirme **34 documents, 18 370 mots, FR et EN**, au-dessus des seuils §7.1 de 25 documents et 15 000 mots. Consigner les décisions de relecture commerciale et technique et contrôler le corpus finalement approuvé après intégration de #102. L’accès OpenAI reste reporté et les résultats réels restent à mesurer.

Sur le corpus révisé `a17f888`, `ingest --check` confirme **34 documents et 16 674 mots**, soit 17 documents par langue et un volume supérieur au seuil. Le registre de validation et les liens de l’inventaire pointent vers cette version. Le contrôle structurel confirme les cinq champs de métadonnées sur les 34 sources et la présence de toutes les sources attendues par les questions de `cb1d2bb`. La recherche de formats usuels de clés OpenAI/Stripe et d’adresses courriel ne remonte aucun candidat. La relecture ligne par ligne des renseignements personnels, du contenu technique et des politiques commerciales reste dans la grille d’approbation.

Sur une base PostgreSQL jetable migrée à `e546af193527`, l’API `d009242` et le modèle local `hashing-v1-1536` ont ingéré les 34 sources de `a17f888` en 42 fragments. Le deuxième passage a trouvé 34 documents inchangés et écrit zéro fragment. `alembic check` a réussi. Le contrôle valide la structure et l’idempotence avec le modèle local.

Pour la finalisation, une base distincte dédiée à l’évaluation réelle a été migrée depuis zéro jusqu’à `e546af193527` sur `3c6b0e1`. Le contrôle sans appel OpenAI a retrouvé 34 documents, 16 674 mots et les deux langues. Cette base attend l’approbation du corpus et l’autorisation de budget avant la première ingestion OpenAI.
