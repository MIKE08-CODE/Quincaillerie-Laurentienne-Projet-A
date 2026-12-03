# Relecture du corpus et seconde évaluation RAG

## Corpus

Le fichier `validation-corpus.csv` inventorie les 34 documents et fige leur contenu par empreinte SHA-256 du texte UTF-8 normalisé en fins de ligne LF. Ouvrir chaque chemin dans `rag/sources` et vérifier la pertinence pour le projet, l’exactitude de la procédure et des données, la cohérence FR/EN, la source de référence, la date de révision, l’absence de données personnelles et d’instructions adressées au modèle. Confirmer la catégorie et les autres métadonnées dans l’en-tête. Renseigner `Décision` (approuvé, corrections, à retirer), le nom, la date et le commentaire. Relire la nouvelle version si l’empreinte change. Recueillir les décisions dans [#102](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/102).

## Exécution et grille

Après approbation du corpus et configuration d’un accès OpenAI autorisé, utiliser une base de recette neuve avec pgvector. Renseigner en privé `OPENAI_API_KEY`, `RAG_EMBEDDING_BACKEND=openai`, les modèles `OPENAI_EMBEDDING_MODEL` et `OPENAI_CHAT_MODEL`, et `DATABASE_URL` vers la base isolée. Exécuter depuis `api/`, après démarrage de l’API et migration :

```text
python -m app.rag.ingest --check
python -m app.rag.ingest
python -m app.rag.evaluate retrieval --k 5
python -m app.rag.evaluate api --base-url http://127.0.0.1:8000
```

L’évaluateur 1 note les 20 lignes dans la grille générée. Le [modèle à 20 lignes](grille-premier-evaluateur.csv) permet aussi de préparer la notation avant de recevoir les réponses. Transmettre au second évaluateur la réponse, les citations, les points attendus et cinq lignes sans les notes du premier. Utiliser `grille-second-evaluateur.csv`. Réconcilier ensuite les verdicts en conservant les deux grilles originales. Documenter commit, configuration, quatre familles de métriques et latences dans le [rapport d’évaluation](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/blob/3cf5a3e/rag/evaluation/rapport-v1.md). La recette technique avec le vectoriseur local et les réponses simulées vérifie l’intégration et les garde-fous. Les métriques de qualité réelles restent non mesurées avant cette exécution.

Utiliser l’inventaire des 34 documents dans [ce tableau](inventaire-validation-corpus.md) pour répartir la relecture et comparer les paires FR/EN.
