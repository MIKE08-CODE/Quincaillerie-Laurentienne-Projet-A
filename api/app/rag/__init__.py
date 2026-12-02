"""Pipeline RAG de l'agent « Conseiller Laurentien » (§7.1, A.9).

- `sources`    : lecture des documents Markdown de /rag/sources et de leurs métadonnées;
- `chunking`   : découpage en fragments d'environ 300 à 800 jetons, avec chevauchement;
- `embeddings` : vectorisation (OpenAI en production, vectoriseur local déterministe en test);
- `ingestion`  : ingestion idempotente dans `rag_documents` et `document_chunks`;
- `retrieval`  : recherche cosinus top-k avec filtres de langue et de catégorie.
"""
