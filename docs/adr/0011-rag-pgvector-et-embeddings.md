# ADR-011 — RAG v1 : pgvector, embeddings OpenAI et vectoriseur local de test

- **Statut :** Proposé (2 décembre 2026, #94). À accepter par le responsable.
- **Exigences :** §4.1 (RAG : pgvector ; embeddings et modèle de clavardage Azure OpenAI ou OpenAI, clé fournie) ; §7.1, étapes 2 et 3 ; §7.2 ; A.9.

## Contexte

L'agent « Conseiller Laurentien » doit retrouver les passages pertinents d'une base de connaissances d'au moins 25 documents avant de répondre (§7.1).

Le cahier impose PostgreSQL 16 avec pgvector et un fournisseur OpenAI ou Azure OpenAI dont la clé est fournie. Deux contraintes s'y ajoutent :
- le projet n'utilise que des offres gratuites ;
- les tests ne doivent faire aucun appel réseau.

## Décision

1. **Stockage :**
   - table `rag_documents` : métadonnées et empreinte de chaque document ;
   - table `document_chunks` : fragments, avec une colonne `vector(1536)` (pgvector, déjà disponible sur Neon et dans la CI) ;
   - index **HNSW** en distance cosinus.
   - Le type `vector` est déclaré sans dépendance Python supplémentaire.
2. **Embeddings :** `text-embedding-3-small` d'OpenAI, en 1536 dimensions, appelé directement en HTTPS avec la bibliothèque standard, comme Brevo et Cloudinary. Le modèle utilisé est enregistré avec chaque document : en changer provoque la réingestion.
3. **Vectoriseur local `hashing`** (mots normalisés, hachés dans 1536 dimensions) pour le développement et les tests. Il est déterministe, gratuit et sans réseau, mais **non sémantique** : la configuration le refuse en production.
4. **Production :** le RAG reste `disabled` tant qu'aucune clé n'est configurée. L'API démarre normalement.

## Conséquences

- La recherche et le stockage restent dans la base existante : aucun service vectoriel supplémentaire, aucun coût.
- Les tests vérifient le découpage, l'idempotence, l'atomicité, le classement cosinus, les filtres et les erreurs du fournisseur, sans clé ni réseau.
- Le classement réel, qui est sémantique, n'est mesuré qu'avec la clé OpenAI, lors de l'évaluation sur 20 questions (#98).
- Azure OpenAI n'est pas encore pris en charge : il demande un en-tête `api-key` et un nom de déploiement. Il sera ajouté seulement si la clé fournie est une clé Azure.

## Alternatives écartées

| Option | Raison |
|---|---|
| Modèle d'embeddings local (sentence-transformers) dans l'API | Trop lourd pour l'offre gratuite de Render (512 Mo) ; hors de la pile du cahier |
| Base vectorielle externe (Pinecone, Qdrant) | Service supplémentaire, compte, coût éventuel ; le cahier demande pgvector |
| Paquet Python `pgvector` | Dépendance de plus pour trois lignes de conversion |
| Index IVFFlat | Il demande un entraînement sur des données existantes ; HNSW se construit au fil des insertions et convient à une petite base |
