# Notes de version v0.2.0 — brouillon

Relever le SHA de `main` après intégration, puis reconstruire les distributions qui doivent porter ce SHA. Consigner leurs empreintes, les résultats de recette sur appareil et les révisions déployées. La publication reste soumise à l’autorisation du responsable du projet.

Le candidat de recette `3c6b0e1` (#120) couvre les sessions Web et natives, le paiement Stripe test, la préparation et la cueillette, la réception multi-produit et le Conseiller Laurentien. **870 tests API ont réussi** avec 95 % de couverture affichée. Le parcours iPhone–API–Bureau avec QR hors ligne et anti-rejeu est attesté. La cueillette manuelle au bon magasin et la réception multi-produit disposent de preuves automatisées. Le rapport distingue la recette physique et les limites de l’évaluation RAG. [Rapport de recette](rapport-recette-technique-l2.md)

Les livrables candidats sont l’exécutable Bureau Windows x64 autonome, l’APK Android de recette signé et l’export Expo Metro. L’APK couvre les architectures arm64-v8a et x86_64. Sa recette sur appareil et sa reconstruction sur le SHA de remise restent à effectuer. Le SHA de release et les URLs définitives seront renseignés après approbation et contrôle des déploiements. [Compilation et signature Android](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/actions/runs/47379458210)

## Installation et exploitation

Depuis le SHA approuvé, appliquer les migrations Alembic, charger les données fictives dans l’environnement de démonstration et vérifier la santé de l’API. Publier le Web par Vercel et l’API par Render selon les pipelines du dépôt. Distribuer le Bureau Windows avec l’URL de l’API configurable et joindre l’APK Android ou le lien Expo approuvé. Les URLs définitives, les empreintes des clients et le SHA seront ajoutés au moment de la validation. [Dossier de remise](../livraison/L2-INDEX.md)

## Vérifications et limitations

L’incrément comprend le recalcul serveur des taxes, le verrouillage du stock, l’expiration des réservations, la déduplication des événements Stripe et les contrôles de propriété et d’affectation. La confirmation Web a ensuite fait l’objet d’une régression Sandbox. La correction des fiches Mobile et de la langue figure dans #119. La réception multi-produit et les libellés de cueillette figurent dans #112. Les recettes de ces nouvelles têtes et les mesures RAG réelles restent à joindre. [Rapport de recette](rapport-recette-technique-l2.md)

Projet A, livrable L2. Portée proposée : sessions natives, profil, panier et paiement test, commandes et cueillette, réception et stock, RAG v1 et widget. Le statut de réception se lit dans la [matrice L2](matrice-tracabilite-l2.md) et dans le rapport de cette recette. Dépendances d’exploitation : migrations Alembic, Stripe test, configuration OpenAI autorisée et corpus approuvé. Préparer les artefacts Android et Windows sur une révision approuvée. Créer l’étiquette et la release uniquement après autorisation.

## Révision à retenir et répétition officielle

La version distribuable sera construite depuis la tête approuvée de `main`. Le candidat testé est `3c6b0e1` (#120). `d009242` conserve le relevé historique. Le corpus révisé à approuver est `a17f888`. Utiliser la [matrice globale](matrice-conformite-l1-l2.md) pour contrôler la réception.

La [démonstration de 25 minutes](integration-recette-l2.md#démonstration-l2-25-minutes) suit le parcours Web (choix du magasin, checkout, confirmation), Android (historique et QR accessible hors ligne), Windows (préparation, retrait, réception), puis le widget et les preuves du défi de concurrence ou d’accès. Le parcours Stripe peut s’appuyer sur les preuves isolées déjà conservées. Les répétitions physiques, la recette RAG réelle et les sprints 4 à 6 restent à compléter avant l’autorisation du tag ou de la release.
