# rag — agent « Conseiller Laurentien » (RAG, §7.1 et A.9 du cahier)

| Dossier | Rôle |
|---|---|
| `sources/` | Base de connaissances : documents Markdown fictifs mais réalistes, en FR et en EN (#95) |
| `ingestion/` | Notes sur l'ingestion ; le code est dans `api/app/rag/` (#94) |
| `retrieval/` | Notes sur la récupération ; le code est dans `api/app/rag/retrieval.py` (#94) |
| `prompts/` | Invites versionnées : `api/app/rag/prompts.py` (`systeme-v1`, #96) ; politique : [`garde-fous.md`](garde-fous.md) |
| `evaluation/` | Jeu de 20 questions, script de mesure et rapport (#98) |

**Règle §7.2 :** aucun renseignement personnel de client dans la base de connaissances. Seuls des documents de politique, des guides et des fiches techniques. L'agent n'affiche jamais un prix ni un stock tiré de ces documents (A.9.2).

## Format d'un document de `sources/`

Un fichier `.md` par document et par langue (p. ex. `politiques/retours-fr.md` et `politiques/retours-en.md`), qui commence par un en-tête obligatoire :

```markdown
---
title: Politique de retour et d'échange
language: fr
category: politiques
version: 1.0
date: 2026-12-02
---
# Politique de retour et d'échange

Texte du document…
```

| Champ | Règle |
|---|---|
| `title` | Titre cité par l'agent dans ses réponses (300 caractères au plus) |
| `language` | `fr` ou `en` |
| `category` | Minuscules, chiffres et tirets (p. ex. `politiques`, `guides-achat`, `installation-securite`, `fiches-techniques`) |
| `version` | Version du document (p. ex. `1.0`) |
| `date` | Date de la version, `AAAA-MM-JJ` |

Les fichiers `README.md` et ceux dont le nom commence par `_` sont ignorés.

## Ingestion (§7.1, étape 2)

Les commandes se lancent depuis `api/` :

```bash
python -m app.rag.ingest --check              # valide les documents (nombre, mots, langues), sans rien écrire
python -m app.rag.ingest                      # ingère ../rag/sources
python -m app.rag.ingest --allow-production   # obligatoire si APP_ENV=production
```

- **Découpage :** fragments d'environ 300 à 800 jetons (estimés), avec un chevauchement d'environ 60 jetons.
- **Idempotence :**
  - un document inchangé (même empreinte SHA-256 du contenu et des métadonnées, même modèle) n'est pas retraité ;
  - un document modifié est réingéré ;
  - un document retiré est supprimé.
- **Atomicité :** tout se fait en une transaction. Un document invalide ou une panne du fournisseur ne laisse aucune écriture partielle.

## Récupération (§7.1, étape 3)

- **Recherche :** similarité cosinus avec pgvector (`<=>`), index HNSW.
- **Paramètres :** top-k de 1 à 20 (`RAG_TOP_K`, 5 par défaut), filtres facultatifs de langue et de catégorie.
- **Journalisation :** la durée de la vectorisation et de la recherche est journalisée (`app.rag`), jamais le texte de la question.

## Fournisseur d'embeddings (ADR-011, ADR-015)

| `RAG_EMBEDDING_BACKEND` | Usage |
|---|---|
| `gemini` | **RAG réel retenu** (offre gratuite) : `gemini-embedding-001`, 1536 dimensions, normalisées. Exige `GEMINI_API_KEY`, saisie seulement chez l'hébergeur |
| `openai` | Facultatif et payant, jamais activé par défaut : `text-embedding-3-small`, 1536 dimensions, `OPENAI_API_KEY` |
| `hashing` | Vectoriseur local déterministe (mots hachés). Sans réseau ni coût. Développement et tests seulement ; **refusé en production** |
| `disabled` | RAG désactivé : défaut en production tant qu'aucune clé n'est configurée |

## Génération et garde-fous (#96)

`POST /api/v1/chat/messages` répond à partir des passages récupérés, avec des citations `[n]` obligatoires. Il refuse les demandes hors portée et les tentatives de détournement, recommande un professionnel pour l'électricité, le gaz et la structure, et ne donne jamais de prix ni de stock. Voir la politique détaillée dans [`garde-fous.md`](garde-fous.md).

| `RAG_EMBEDDING_BACKEND` | Générateur |
|---|---|
| `gemini` | `GEMINI_CHAT_MODEL` (par défaut `gemini-3.6-flash`) : génération retenue; quota atteint → statut `unavailable`, sans invention |
| `openai` | `OPENAI_CHAT_MODEL` (par défaut `gpt-4o-mini`) : facultatif, payant |
| `hashing` | `extractif-local` : recopie le début du meilleur passage, **sans modèle de langage**. Sert au développement du widget seulement ; ne jamais l'utiliser pour évaluer le RAG |

