# ADR-015 — Fournisseur d'IA : Google Gemini (offre gratuite), OpenAI facultatif

- **Statut :** accepté (décision du responsable, 2026-12-11) — remplace la partie « fournisseur » de l'ADR-011
- **Contexte :** budget nul (0 FCFA). Le cahier des charges n'impose aucun fournisseur (§4.1 : « fournisseur
  de LLM ») mais exige « uniquement des offres gratuites; aucune ressource payante sans approbation » (§6.3)
  et cite les « quotas LLM » parmi les risques. La dépendance obligatoire à OpenAI (payant) est abandonnée.

## Décision

| Rôle | Modèle | Raison |
|---|---|---|
| Embeddings | `gemini-embedding-001`, **1536 dimensions** | Gratuit sur l'API Gemini Developer, multilingue (FR/EN), dimensions 768/1536/3072 recommandées : 1536 conserve la colonne `vector(1536)` et l'index HNSW **sans migration**. Vecteurs normalisés côté API (le modèle ne normalise que la sortie 3072). Types de tâche `RETRIEVAL_DOCUMENT` / `RETRIEVAL_QUERY`. |
| Génération | `gemini-3.6-flash` (configurable : `GEMINI_CHAT_MODEL`) | Modèle Flash **stable** listé avec un niveau gratuit. Les quotas gratuits par modèle ne sont pas garantis par Google et varient : la valeur réelle se lit dans Google AI Studio. Un autre modèle Flash ou Flash-Lite **gratuit** peut être choisi par configuration, jamais automatiquement. |

- `RAG_EMBEDDING_BACKEND=gemini` active les deux; `GEMINI_API_KEY` reste **côté serveur** (tableau de bord de
  l'hébergeur), envoyée seulement dans l'en-tête `x-goog-api-key`, jamais journalisée.
- OpenAI reste disponible (`RAG_EMBEDDING_BACKEND=openai`) mais **désactivé par défaut**; aucune bascule
  automatique entre fournisseurs. Le projet Google Cloud de la clé ne doit avoir **aucune facturation active**.
- Implémentation REST avec la bibliothèque standard (`app/rag/gemini.py`) : **aucune nouvelle dépendance**.

## Conséquences

- **Quotas :** un 429, une erreur 5xx ou un délai dépassé donnent le statut `unavailable` (« momentanément
  indisponible »), sans réponse inventée et sans autre fournisseur. L'ingestion hors ligne réessaie un 429
  au plus 3 fois en respectant le délai demandé (plafonné à 60 s).
- **Vie privée (Loi 25) :** les questions sont masquées (courriels, téléphones, cartes) avant tout envoi au
  fournisseur; le corpus ne contient aucun renseignement personnel; aucune clé ni secret dans les invites.
  Sur l'offre gratuite, Google peut utiliser les contenus pour améliorer ses produits : c'est acceptable
  uniquement parce que rien de personnel ou de confidentiel n'est transmis.
- **Réindexation :** les vecteurs portent le nom du modèle (`gemini:gemini-embedding-001:1536`); la
  récupération ne lit que ceux du modèle actif. L'ingestion est transactionnelle (tout ou rien) : un quota
  atteint en cours de route laisse l'ancien index intact. Procédure : `docs/rag/reindexation-gemini.md`.
- **Refus du fournisseur :** un blocage de sécurité côté Gemini devient un refus (`[REFUS]`), jamais une
  réponse partielle.
- **Disponibilité :** l'offre gratuite peut être réduite par Google; le risque est consigné et la
  dégradation reste honnête (statut `unavailable`, numéros des magasins).
