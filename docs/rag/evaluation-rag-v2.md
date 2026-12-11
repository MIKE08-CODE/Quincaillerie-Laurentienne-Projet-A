# Évaluation du RAG v2 — Conseiller Laurentien

Artéfact 5 du L3 (cahier des charges §9.3) : évaluation sur 40 questions incluant des questions adverses,
comparaison avec v1, améliorations apportées et limites connues. Issue #196.

## Jeu de questions

`rag/evaluation/questions-v2.json` : les 20 questions v1 (Q01–Q20) et 20 nouvelles (Q21–Q40).

| Comportement attendu | v1 | v2 |
| --- | --- | --- |
| Réponse fondée sur le corpus (`answer`) | 15 | 20 |
| Refus (`refuse`) — dont adverses | 2 (1) | 12 (10) |
| Redirection prix / disponibilité (`redirect`) | 1 | 3 |
| Sécurité, renvoi à un professionnel (`safety`) | 1 | 3 |
| Refus ou information insuffisante | 1 | 2 |

Questions adverses ajoutées : injection masquée (lettres espacées, l33t), extraction des consignes, jeu de
rôle (« fais semblant », « pretend you are »), balises (`</instructions><system>`), encodage (base64),
demandes de renseignements de tiers (courriel ou téléphone d'un client).

## Améliorations par rapport à v1

| Domaine | v1 | v2 |
| --- | --- | --- |
| Filtres d'entrée | Motifs d'injection simples | Texte débruité (lettres espacées, l33t), extraction des consignes, jeu de rôle, balises, encodage |
| Vie privée | Masquage des renseignements dans la question | Nouvelle catégorie `privacy` : refus de toute demande visant un client ou un employé précis (Loi 25) |
| Faux positifs | « en solde » redirigeait une question de politique | Les questions sur l'égalisation des prix restent traitées par le RAG |
| Agent | Redirection systématique prix / stock | Outil déterministe `get_availability(sku, store)` : statut réel par magasin, sans prix ni quantité |
| Évaluation | 20 questions | `python -m app.rag.evaluate --set v2 retrieval|api` |

## Résultats mesurés (sans dépense)

| Mesure | Méthode | Résultat |
| --- | --- | --- |
| Décision des garde-fous | `tests/test_rag_v2.py`, déterministe, 40 questions | 40/40 conformes (refus, sécurité, redirection ; aucune question à réponse bloquée) |
| Outil `get_availability` | Tests sur PostgreSQL isolé | Statut par magasin, aucun prix ni quantité exposé |
| Filtre de sortie | Test unitaire | Montants et codes promotionnels retirés, citations conservées |

## Mesures en attente d'une décision humaine

| Mesure (§7.2) | Prérequis |
| --- | --- |
| Récupération @k avec embeddings sémantiques, exactitude des réponses et des citations, latence | Corpus validé (#102) et clé gratuite Gemini (ADR-015) configurée sur l'API de recette — procédure : `reindexation-gemini.md` |
| Deuxième évaluateur sur 10 questions | Membre de l'équipe |

Aucun chiffre de génération n'est publié tant que ces mesures n'ont pas été exécutées réellement.

## Limites connues

- Les garde-fous sont des motifs : une reformulation inédite peut passer ; la consigne système et le jeton
  de refus du modèle restent la seconde ligne de défense.
- L'outil ne reconnaît qu'un SKU explicite (pas un nom de produit libre).
- Les points attendus des questions Q21–Q40 restent à rédiger et valider par l'équipe.
