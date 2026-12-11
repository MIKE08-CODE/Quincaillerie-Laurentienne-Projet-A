# Réindexation du corpus avec Gemini — procédure isolée et réversible

ADR-015. Aucune dépense : le projet Google de la clé n'a **aucune facturation active**.

## Procédure automatisée (recette locale, sans Render ni Neon)

`scripts/recette-gemini.ps1` : clé saisie masquée (mémoire du processus seulement), base isolée
`ql_rag_recette` dans le conteneur local.

1. `-Etape verifier` : modèles réellement accessibles avec la clé, appel minimal d'embedding (1536) et de
   génération, codes HTTP (429 = quota). Les quotas se lisent dans AI Studio (l'API ne les expose pas).
2. `-Etape indexer -Sources <corpus validé>` : audit, migrations et amorçage de la base isolée, sauvegarde,
   réindexation tout ou rien, contrôle du modèle, récupération @5 sur les 40 questions.
3. `-Etape evaluer [-Ids Q21,Q22]` : API locale temporaire, évaluation des 40 questions, reprise après quota.
4. `-Etape restaurer` : retour à la dernière sauvegarde.

## Audit obligatoire du corpus

`python -m app.rag.corpus_audit --sources <dossier>` — l'ingestion vers Gemini ou OpenAI est **refusée**
tant que : un document n'est pas `status: valide`, ou qu'un renseignement sensible est détecté (courriel,
téléphone, carte, NAS, code postal, adresse civique, nom avec civilité ou fonction, identifiant client ou
commande, UUID, IP, secret ou clé, marqueur « confidentiel »). Les coordonnées PUBLIQUES d'un magasin ne
passent que si une personne les inscrit dans `rag/audit-autorisations.txt`.

État au 2026-12-11 (corpus #102) : 34 documents `brouillon-a-valider`; 12 constats = adresses et
téléphones des trois magasins (fictifs, à autoriser ou retirer par le valideur). Réindexation bloquée.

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
