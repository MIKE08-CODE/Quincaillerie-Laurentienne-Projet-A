# Notes de version v0.2.0 — Livraison L2

## État final de la livraison

Livraison autorisée avec réserves le 4 décembre 2026.

Référence des distributions :
`1ad89fd0c71c32692f5b2dc2961985353cadf281`.

### Distributions

- Quincaillerie-Bureau-1ad89fd-win-x64.zip
- Quincaillerie-Mobile-1ad89fd-recette.apk
- SHA256SUMS.txt

Les empreintes des deux paquets sont conformes.
Le futur tag peut pointer vers un commit documentaire
ultérieur si le code applicatif reste identique.

### Validation publique

- Web et API opérationnels.
- OpenAPI : 47 chemins.
- Paiement Stripe Sandbox : commande QL-FDE5241C.
- Total : 160,80 CAD.
- Webhook signé HTTP 200.
- Réservation et transition de paiement uniques.

### Réserves

- Recette Android authentifiée complète différée.
- Évaluation OpenAI réelle et validation humaine du RAG différées.
- Données des sprints 4 à 6 restant à confirmer.
- Contrôles physiques secondaires non intégralement observés.
- Échec secondaire Dependabot à examiner.

[Rapport final et réserves détaillées](../livraison/VALIDATION-FINALE-L2.md)

Les sections suivantes conservent les résultats historiques
et les consignes de répétition. Le présent état actualisé
prévaut sur les anciennes actions préparatoires.


Relever le SHA de `main` après intégration, puis reconstruire les distributions qui doivent porter ce SHA. Consigner leurs empreintes, les résultats de recette sur appareil et les révisions déployées. La publication reste soumise à l’autorisation du responsable du projet.

Le candidat de recette `3c6b0e1` (#120) couvre les sessions Web et natives, le paiement Stripe test, la préparation et la cueillette, la réception multi-produit et le Conseiller Laurentien. **870 tests API ont réussi** avec 95 % de couverture affichée. Le parcours iPhone–API–Bureau avec QR hors ligne et anti-rejeu est attesté. La cueillette manuelle au bon magasin et la réception multi-produit disposent de preuves automatisées. Le rapport distingue la recette physique et les limites de l’évaluation RAG. [Rapport de recette](rapport-recette-technique-l2.md)

Le Bureau Windows x64 autonome et l’APK Android de recette signé ont été reconstruits sur `7ada44d`. L’APK couvre arm64-v8a et x86_64. Le paquet de recette Android et les contrôles de recette finaux sont suivis séparément. [Compilation et signature Android](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/actions/runs/47383768263)

## Installation et exploitation

Pour une répétition isolée, appliquer les migrations Alembic, charger les données fictives et vérifier la santé de l’API. Le Web public est hébergé par Vercel et l’API par Render. Les deux clients distribuables utilisent la racine API HTTPS `/api/v1`. Reporter dans la release les empreintes et le SHA des distributions effectivement jointes. [Web public](https://quincaillerie-laurentienne-seven.vercel.app) · [Contrat API public](https://quincaillerie-laurentienne-api.onrender.com/openapi.json)

## Vérifications et limitations

L’incrément comprend le recalcul serveur des taxes, le verrouillage du stock, l’expiration des réservations, la déduplication des événements Stripe et les contrôles de propriété et d’affectation. La confirmation Web a ensuite fait l’objet d’une régression Sandbox. La correction des fiches Mobile et de la langue figure dans #119. La réception multi-produit et les libellés de cueillette figurent dans #112. Les recettes de ces nouvelles têtes et les mesures RAG réelles restent à joindre. [Rapport de recette](rapport-recette-technique-l2.md)

Projet A, livrable L2. Portée proposée : sessions natives, profil, panier et paiement test, commandes et cueillette, réception et stock, RAG v1 et widget. Le statut de réception se lit dans la [matrice L2](matrice-tracabilite-l2.md) et dans le rapport de cette recette. Dépendances d’exploitation : migrations Alembic, Stripe test, configuration OpenAI autorisée et corpus approuvé. Préparer les artefacts Android et Windows sur une révision approuvée. Créer l’étiquette et la release uniquement après autorisation.

## Révision à retenir et répétition officielle

La version distribuable sera construite depuis la tête approuvée de `main`. Le candidat testé est `3c6b0e1` (#120). `d009242` conserve le relevé historique. Le corpus révisé à approuver est `a17f888`. Utiliser la [matrice globale](matrice-conformite-l1-l2.md) pour contrôler la réception.

La [démonstration de 25 minutes](integration-recette-l2.md#démonstration-l2-25-minutes) suit le parcours Web (choix du magasin, checkout, confirmation), Android (historique et QR accessible hors ligne), Windows (préparation, retrait, réception), puis le widget et les preuves du défi de concurrence ou d’accès. Le parcours Stripe peut s’appuyer sur les preuves isolées déjà conservées. Les répétitions physiques, la recette RAG réelle et les sprints 4 à 6 restent à compléter avant l’autorisation du tag ou de la release.
