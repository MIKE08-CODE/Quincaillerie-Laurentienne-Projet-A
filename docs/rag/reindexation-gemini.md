# Réindexation du corpus avec Gemini — procédure isolée et réversible

ADR-015. Aucune dépense : le projet Google de la clé n'a **aucune facturation active**.

## Avant (environnement isolé d'abord)

1. Base de **recette locale** (conteneur pgvector), jamais la production pour le premier essai.
2. Sauvegarde des deux tables du RAG :
   `pg_dump --data-only -t rag_documents -t document_chunks "$DATABASE_URL" > sauvegarde-rag-AAAAMMJJ.sql`
3. Variables (serveur seulement) : `RAG_EMBEDDING_BACKEND=gemini`, `GEMINI_API_KEY=…`.
4. Validation sans écriture : `python -m app.rag.ingest --check`.

## Réindexation

`python -m app.rag.ingest` (ajouter `--allow-production` seulement après la recette, avec autorisation).

- Chaque document dont le modèle diffère (`gemini:gemini-embedding-001:1536`) est revectorisé.
- **Tout ou rien** : une erreur (quota 429 après 3 réessais bornés, panne, délai) annule la transaction ;
  l'index précédent reste intact. Relancer plus tard reprend proprement.
- Volume attendu : ~34 documents, quelques dizaines de fragments, envoyés par lots de 100 au plus
  (`batchEmbedContents`) : quelques requêtes, très en deçà des quotas gratuits annoncés.

## Contrôles

- `SELECT embedding_model, count(*) FROM rag_documents GROUP BY 1;` → un seul modèle, `gemini:…:1536`.
- `python -m app.rag.evaluate --set v2 retrieval --k 5` → succès @k sur les 40 questions.
- Quelques questions Web et Mobile, en français et en anglais : citations présentes.

## Retour arrière

- Revenir à l'état précédent : restaurer la sauvegarde (`TRUNCATE rag_documents CASCADE;` puis
  `psql "$DATABASE_URL" < sauvegarde-rag-AAAAMMJJ.sql`) et rétablir l'ancienne valeur de
  `RAG_EMBEDDING_BACKEND`.
- Ou désactiver l'agent sans rien perdre : `RAG_EMBEDDING_BACKEND=disabled` (réponse 503 `rag_unavailable`).

## Évaluation réelle des 40 questions (§7.2, §9.3)

`python -m app.rag.evaluate --set v2 api --base-url <URL de l'API de recette> --pause 13`

- `--pause 13` : moins de 5 requêtes par minute. Si le quota quotidien est atteint (réponses
  `unavailable`), reprendre le lendemain avec `--ids Q21,Q22,…` ; aucune réponse n'est inventée.
- Mesures produites : succès @k, latence médiane et 95e centile, taux de refus et de redirection, statuts ;
  la grille CSV générée sert à noter l'exactitude des réponses et des citations, avec un second évaluateur.
