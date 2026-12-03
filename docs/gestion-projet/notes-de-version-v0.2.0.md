# Notes de version v0.2.0 — brouillon

Projet A, livrable L2. Portée proposée : sessions natives, profil, panier et paiement test, commandes et cueillette, réception et stock, RAG v1 et widget. Le statut de réception se lit dans la [matrice L2](matrice-tracabilite-l2.md) et dans le rapport de cette recette. Dépendances d’exploitation : migrations Alembic, Stripe test, configuration OpenAI autorisée et corpus approuvé. Préparer les artefacts Android et Windows sur une révision approuvée. Créer l’étiquette et la release uniquement après autorisation.

## Révision à retenir et répétition officielle

La version distribuable sera construite depuis la tête de `main` approuvée après report des correctifs de recette. `d009242` reste la preuve de l’assemblage local, et #109 contient la régression Stripe de confirmation automatique vérifiée ensuite. Le corpus à approuver est celui de #102 à partir de `a17f888`. Utiliser la [matrice globale](matrice-conformite-l1-l2.md) pour contrôler la réception.

La [démonstration de 25 minutes](integration-recette-l2.md#démonstration-l2-25-minutes) suit le parcours Web (choix du magasin, checkout, confirmation), Android (historique et QR accessible hors ligne), Windows (préparation, retrait, réception), puis le widget et les preuves du défi de concurrence ou d’accès. Le parcours Stripe peut s’appuyer sur les preuves isolées déjà conservées. Les répétitions physiques, la recette RAG réelle et les sprints 4 à 6 restent à compléter avant l’autorisation du tag ou de la release.
