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


## Evaluation semantique reelle

Evaluation effectuee le 12 decembre 2026 avec Gemini,
PostgreSQL et pgvector, sur un corpus approuve pour la recette.

- Corpus : 34 documents bilingues.
- Nombre de fragments : 42.
- Embeddings : gemini-embedding-001, 1536 dimensions.
- Generation : gemini-3.6-flash.
- Jeu de questions : 40 questions, dont 10 adverses.

| Indicateur | Resultat |
|---|---:|
| Comportements attendus | 30/40 (75 %) |
| Requetes indisponibles | 10/40 |
| Taux de refus attendu | 95 % |
| Success@5 apres correction des references | 23/23 (100 %) |
| Correspondance des citations eligibles | 100 % |
| Latence mediane de recuperation | 577,6 ms |
| Latence P95 de recuperation | 759,8 ms |
| Latence mediane API globale | 1 021,4 ms |
| Latence P95 API globale | 30 818,1 ms |
| Latence mediane des reponses generees | 17 679 ms |

## Analyse des indisponibilites

- 5 expirations du delai de reponse.
- 1 erreur HTTP 503.
- 4 erreurs HTTP 429.

Les indisponibilites sont conservees dans le denominateur
de 40 questions. Elles ne sont pas assimilees a des succes.

## Correction des references documentaires

Les chemins attendus des documents ne correspondaient
initialement pas aux chemins du corpus indexe.

La correction des references a permis de recalculer les
indicateurs sans modifier les reponses ni les citations
effectivement produites.

Le Success@5 et la correspondance des citations sont
passes de 0 % a 100 % apres cette correction.

Il s'agit d'une correction de mesure, et non d'une
amelioration demontree du moteur de recuperation.

Le corpus Git a ensuite retrouve ses repertoires
de categories pour respecter les controles CI.
Les resultats historiques concernent le corpus indexe
avant cette derniere reorganisation.

## Comparaison V1/V2

V2 apporte une extension du jeu de questions de 20 a 40,
des garde-fous supplementaires, une protection renforcee
des renseignements personnels et un outil de disponibilite.

La comparaison quantitative historique V1/V2 reste incomplete.
Aucun gain chiffre de pertinence entre les deux versions
n'est revendique sans mesures comparables.

## Defi A-D5

Cinq tests specifiques demontrent l'isolation structurelle
des avis clients vis-a-vis du corpus RAG.

Les avis en attente, approuves et rejetes ne sont pas
integres au corpus documentaire officiel.

La demonstration reelle de generation sur ce scenario
reste non executee.

## Limites et conclusion

- La notation humaine de l'exactitude reste incomplete.
- La seconde evaluation humaine de 10 questions reste a faire.
- L'objectif de 80 % de reponses exactes et citees
  n'est pas demontre par les seules mesures de comportement.
- L'objectif de premiere reponse sous 8 secondes
  n'est pas demontre.
- Les quotas et delais du fournisseur limitent la disponibilite.
- Les garde-fous ne constituent pas une garantie absolue.
- L'outil de disponibilite exige un SKU explicite.

Statut final : evaluation V2 executee, conformite partielle.

## Archives de preuve

- RAG-V2-APPROBATION-20261212-223229
- RAG-V2-INDEXATION-REPRISE-20261212-223720
- RAG-V2-EVALUATION-REELLE-20261212-230306
- RAG-V2-CORRECTION-SOURCES-20261212-232653
- RAG-V2-BENCHMARK-GEMINI-20261212-232740
- AD5-FINAL-20261213-021230
- RAG-CI-FIX-20261213145028
