# Base de connaissances du « Conseiller Laurentien » (#95)

Documents **fictifs mais réalistes** (§7.1), en français et en anglais, pour l'agent RAG.

> **Rédaction assistée par IA, à valider par l'équipe.** Tous les documents portent `status: brouillon-a-valider`. Aucun n'a encore été relu par une personne de l'équipe. Après une relecture réelle, le relecteur passe le champ à `status: valide` et remplit le tableau de validation ci-dessous.

## Contenu (34 documents, 17 sujets × 2 langues)

| Catégorie (A.9.1) | Sujets |
|---|---|
| `politiques` | Retours et échanges · Garantie · Égalisation des prix · Cueillette des commandes · Heures et coordonnées des magasins · Résumé de la confidentialité |
| `guides-achat` | Perceuse · Ancrages muraux · Fini de peinture · Pelle ou souffleuse à neige · Terre de jardin |
| `installation-securite` | Installer une tablette · Remplacer une cartouche de robinet · Sécurité électrique de base · Échelles |
| `fiches-techniques` | Outils (9 produits) · Quincaillerie, plomberie, électricité, peinture, jardin et saisonnier (28 produits) |

Chaque sujet existe en deux fichiers, `-fr.md` et `-en.md`.

## Règles de rédaction

- **Cohérence avec le cahier :**
  - retours de 30 jours avec le numéro de commande, remboursement sur le mode de paiement d'origine (RA-A-08) ;
  - prix non rétroactifs (RA-A-09) ;
  - 20 unités au plus par produit et par commande (RA-A-07) ;
  - réservation de 15 minutes (RA-A-02) ;
  - un seul magasin par commande (RA-A-01) ;
  - annulation par le client seulement avant la préparation (RA-A-05) ;
  - jeton de cueillette à usage unique (RA-A-06) ;
  - commandes non récupérées après 7 jours (A-PCK-04).
- **Magasins, heures et téléphones :** ceux de l'amorçage (`api/app/seed/data_l1.py`), tous fictifs.
- **Produits :** seulement des SKU et des caractéristiques du catalogue de l'amorçage ; les 46 SKU cités ont été vérifiés.
- **Aucun prix ni stock** (A.9.2) : les documents renvoient à la fiche produit.
- **Aucun renseignement personnel** (§7.2).
- **Électricité, gaz, structure :** renvoi à un professionnel qualifié (A.9.2), par exemple un maître électricien.
- **Points présentés comme des propositions à valider**, parce que le cahier ne les fixe pas :
  - les exclusions de retour (peinture teintée, produits coupés, sacs de terre ouverts) ;
  - les conditions d'égalisation des prix ;
  - la fermeture du comptoir de cueillette 15 minutes avant la fermeture du magasin.

## Contrôle automatique

```bash
python rag/scripts/check_sources.py
```

Le workflow `rag-ci` l'exécute à chaque modification de `rag/`. Il vérifie :
- au moins 25 documents et au moins 15 000 mots ;
- le français et l'anglais, avec une version dans chaque langue pour chaque document ;
- les métadonnées, les catégories et la structure ;
- l'absence de montants en dollars, de quantités en stock et de courriels non fictifs.

**Il ne remplace pas la relecture humaine.**

## Tableau de validation (à remplir par l'équipe, sans valeur inventée)

| Document | Relu par | Date | Décision (valide / à corriger + motif) |
|---|---|---|---|
| politiques/retours-echanges (fr, en) | | | |
| politiques/garantie (fr, en) | | | |
| politiques/egalisation-prix (fr, en) | | | |
| politiques/cueillette-commandes (fr, en) | | | |
| politiques/magasins-heures (fr, en) | | | |
| politiques/confidentialite-resume (fr, en) | | | |
| guides-achat/choisir-perceuse (fr, en) | | | |
| guides-achat/choisir-ancrages-muraux (fr, en) | | | |
| guides-achat/choisir-fini-peinture (fr, en) | | | |
| guides-achat/choisir-pelle-souffleuse (fr, en) | | | |
| guides-achat/choisir-terre-jardin (fr, en) | | | |
| installation-securite/installer-tablette (fr, en) | | | |
| installation-securite/cartouche-robinet (fr, en) | | | |
| installation-securite/securite-electrique (fr, en) | | | |
| installation-securite/echelles (fr, en) | | | |
| fiches-techniques/outils (fr, en) | | | |
| fiches-techniques/maison-jardin (fr, en) | | | |
