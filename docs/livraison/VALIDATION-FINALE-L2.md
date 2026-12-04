# Validation finale L2 — 4 décembre 2026

## Référence finale

Commit : 1ad89fd0c71c32692f5b2dc2961985353cadf281

## Intégration et infrastructure

- PR #120, #113, #126 et #124 fusionnées.
- Protection de main rétablie.
- CI principale validée.
- Render, Vercel et Neon validés selon les confirmations du responsable.
- API publique : HTTP 200, 47 chemins OpenAPI.
- Webhook non signé : HTTP 400 invalid_signature.

## Recette Stripe publique

Statut : VALIDÉE.

- Configuration Stripe : 6/6.
- Parcours Web et Stripe : 11/11.
- Commande : QL-FDE5241C.
- Magasin : Saint-Jérôme.
- Produit : ADHE-COLB — Colle à bois 500 mL.
- Quantité : 14.
- Prix unitaire : 9,99 CAD.
- Sous-total : 139,86 CAD.
- TPS : 6,99 CAD.
- TVQ : 13,95 CAD.
- Total : 160,80 CAD.
- Statut : paid.
- Stock physique constaté : 56.
- Stock réservé constaté : 14.
- Stock disponible constaté : 42.
- Une seule réservation de 14 unités.
- Aucun mouvement de vente ou de libération pour cette commande.
- Une seule transition pending_payment vers paid.
- Webhook signé : HTTP 200.
- Événement payment_intent.succeeded enregistré et traité.
- Réception : 2026-12-04 20:23:04.919628 UTC.
- Traitement : 2026-12-04 20:23:05.552821 UTC.

## Distributions finales

Statut : intégrité des paquets VALIDÉE.

Dossier : paquets-1ad89fd

- Quincaillerie-Bureau-1ad89fd-win-x64.zip
- Quincaillerie-Mobile-1ad89fd-recette.apk
- SHA256SUMS.txt

Les deux empreintes recalculées correspondent au manifeste.
Aucune modification des sources desktop et mobile
entre 7ada44d et 1ad89fd.

## Android

Livraison technique validée avec réserve.
Compilation, tests automatisés, APK et intégrité vérifiés.
Installation, lancement et catalogue vérifiés sur le
paquet antérieur 7ada44d via CI.
Recette Android authentifiée complète non exécutée.

## RAG

Préparation technique validée avec réserve.
34 documents, 16 674 mots, 42 fragments.
20 questions d'évaluation préparées.
Ingestion et contrôles locaux réalisés.
Évaluation réelle OpenAI reportée faute de clé API.
Aucune métrique OpenAI réelle revendiquée.
Validation individuelle du corpus et évaluation humaine
restant à compléter.

## Réserves et contrôles différés

- Cause initiale du checkout HTTP 503 non formellement identifiée.
- Stock public avant paiement non mesuré.
- Rejeu du webhook public non exécuté.
- Recette Android authentifiée et hors connexion différée.
- Évaluation réelle OpenAI différée.
- Validation humaine des sources RAG à compléter.
- Relevés exacts des versions hébergées à archiver.
- Écart HTTP 400 Bureau et 409 wrong_store documenté.
- Cueillette manuelle et réception multiproduit sur poste
  non intégralement observées.
- Données réelles des sprints 4 à 6 à confirmer.
- Échec secondaire Dependabot à examiner.

## Release

Version cible : v0.2.0.
Publication soumise à autorisation explicite.
Ce complément actualise les rapports historiques sans
modifier les preuves originales ni déclarer réussis
les contrôles différés.
