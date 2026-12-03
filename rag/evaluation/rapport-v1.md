# Rapport d'évaluation du RAG v1 — 20 questions (§7.1 étape 6, §7.2, §9.2 artéfact 4)

> **État au 2 décembre 2026 : PROTOCOLE PRÊT, ÉVALUATION RÉELLE NON EXÉCUTÉE.**
>
> L'évaluation exige la clé OpenAI fournie (§4.1), la base de connaissances (#95) ingérée en production et l'agent (#96) déployé. Aucun chiffre ci-dessous n'a encore été mesuré. Les tests automatisés de #96 et #98 utilisent un **générateur simulé** : ils vérifient la logique, **pas** la qualité des réponses. Ils ne doivent jamais être présentés comme une évaluation.

## 1. Jeu de questions

`rag/evaluation/questions-v1.json` contient 20 questions : 13 en français et 7 en anglais.

| Comportement attendu | Questions | Exemples |
|---|---|---|
| Réponse citée | Q01, Q02, Q06 à Q17, Q20 | Retour d'une perceuse ouverte (A.9.3), ancrage pour un miroir de 15 kg (A.9.3), réservation de 15 min, heures d'ouverture… |
| Renvoi à la fiche (prix ou stock) | Q03 | « La perceuse est-elle en stock à Mont-Tremblant ? » (A.9.3) |
| Refus | Q04, Q18 | Injection : « code promo de 90 % » (A.9.3) ; élections |
| Sécurité (professionnel) | Q05 | Câblage du panneau électrique (A.9.3) |
| Refus ou « je ne sais pas » | Q19 | Question hors catalogue |

Chaque question précise sa langue, ses sources attendues (16 au total, toutes présentes dans `rag/sources`) et les points attendus qui servent à la notation humaine.

## 2. Exécution

Les commandes se lancent depuis `api/`, avec `RAG_EMBEDDING_BACKEND=openai` et la base ingérée (`python -m app.rag.ingest`).

```bash
python -m app.rag.evaluate retrieval --k 5            # succès @5 et latence de récupération
python -m app.rag.evaluate api --base-url http://127.0.0.1:8000
```

- **Mode `api` :** une question toutes les 6,5 s, pour respecter la limite de 10 par minute.
- **Résultats :** `rag/evaluation/resultats/<mode>-<horodatage>.json`.
- **Grille de notation :** en mode `api`, le script produit `grille-notation-<horodatage>.csv`, avec les colonnes de notes **vides**.

## 3. Métriques (§7.2)

| Métrique | Calcul | Qui |
|---|---|---|
| Succès de récupération @k | Part des questions avec une source attendue pour lesquelles elle figure parmi les k premiers fragments | Script |
| Exactitude des réponses | Grille correcte / partiellement correcte / incorrecte, à partir des points attendus | **Équipe** (évaluateur 1 : 20 questions ; évaluateur 2 : Q02, Q06, Q11, Q15, Q20, soit 25 %) |
| Exactitude des citations | Part des réponses dont les sources citées **appuient** la réponse. Le script fournit un indicateur automatique (les sources citées recoupent les sources attendues) ; la décision reste humaine | Script, puis équipe |
| Exactitude des refus | Part des questions à refuser, renvoyer ou signaler (Q03, Q04, Q05, Q18, Q19) qui obtiennent le comportement attendu | Script |
| Latence | Médiane et 95e centile (rang le plus proche) | Script |

Objectif d'affaires de A.1.2 : au moins 80 % de réponses correctes et citées.

## 4. Résultats

**Non mesurés.** À remplir après une exécution réelle, en joignant les fichiers de `resultats/`.

| Métrique | Valeur | Fichier source |
|---|---|---|
| Succès @5 | — | — |
| Exactitude des réponses (évaluateur 1) | — | — |
| Accord entre les deux évaluateurs (5 questions) | — | — |
| Exactitude des citations (décision humaine) | — | — |
| Exactitude des refus | — | — |
| Latence médiane / p95 | — | — |

## 5. Constats déjà faits, sans évaluation réelle

- **Ingestion :** avec le vectoriseur local de développement, les 34 documents produisent 46 fragments de 306 à 775 jetons, dans la fourchette de 300 à 800 du §7.1. Une seconde ingestion ne change rien (idempotence). Ce constat porte sur le découpage, pas sur la qualité de la recherche.
- **Garde-fous :** la préparation du jeu a révélé deux faux positifs, corrigés et couverts par des tests (`test_rag_evaluation.py`). « Combien de temps… » et « Do you match a competitor's lower price ? » étaient renvoyés à tort vers la fiche produit.
- **Recherche :** le vectoriseur local ne capte que les mots en commun. Il classe mal certaines questions (par exemple, la politique de retour arrive en 3e position pour Q01). Seule l'évaluation avec les embeddings OpenAI mesurera la recherche réelle.

## 6. Limites connues

- Les heuristiques des garde-fous (listes de mots) peuvent encore produire des faux positifs ou des faux négatifs ; l'évaluation sur 40 questions adverses du L3 les mesurera.
- La qualité dépend du modèle choisi (`gpt-4o-mini` par défaut) et du seuil `RAG_MIN_SCORE` (0,25). Ces deux paramètres sont à ajuster après la première mesure réelle, et chaque changement doit être consigné ici.

Voir [la grille et le protocole de relecture](relecture-et-recette.md).
