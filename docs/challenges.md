# Défis techniques — Projet A (cahier des charges, A.10)

Pour chaque défi, le cahier exige : (1) démontrer le problème par un test ou un script, (2) implémenter
la correction, (3) prouver la correction par un test automatisé, (4) l'expliquer ici. Le livrable L2
(§9.2, artéfact 2) demande au minimum le défi de concurrence (A-D1) et le défi de contrôle d'accès (A-D4).

| Défi | Sujet | État |
|---|---|---|
| A-D1 | Survente des dernières unités (condition de course) | **Résolu** : service (#72) et test de charge HTTP de 50 paiements simultanés (#73) |
| A-D2 | Falsification de prix | **Résolu** : le panier (#70) refuse tout prix ; `/checkout` (#73) ignore un total forgé et relit les prix en base (tests `test_a_d2_*`) |
| A-D3 | Webhooks Stripe en double et falsifiés | **Résolu** (#73) : signature HMAC vérifiée (400), rejeu et livraisons simultanées traités une fois (`test_stripe_webhook.py`) |
| A-D4 | IDOR sur `/orders/{id}` et routes du personnel | **Résolu** (#74 commandes et cueillette, #99 stock du personnel) ; aussi dans le panier (#70) et la machine à états (#75) |

## Vérification sur l’intégration locale L2

Les suites ciblées sur PostgreSQL isolé ont rejoué A-D1 à A-D4 et A-D6. La recette couvre aussi le double checkout, le remplacement sans perte de la réservation précédente, le rejeu signé, le paiement tardif et le rapprochement de stock. Le test du lifespan vérifie la libération d’une réservation échue sans nouvelle requête de checkout. Voir le [rapport de recette technique](gestion-projet/rapport-recette-technique-l2.md).


### A-D1 — Survente des dernières unités lors de paiements simultanés

Le risque est que plusieurs transactions valident la même disponibilité. Le service prend les verrous de lignes dans un ordre stable, valide sous verrou et réserve atomiquement. Dans le test HTTP isolé `test_a_d1_fifty_concurrent_http_checkouts_for_five_units`, cinq des 50 tentatives obtiennent une réservation et 45 sont refusées pour cinq unités; Stripe est simulé pour ce test de concurrence. Dans Stripe Sandbox, la réservation non payée a expiré sans nouveau checkout et a libéré le stock une seule fois. [Preuves de recette](gestion-projet/rapport-recette-technique-l2.md)

### A-D2 — Prix client et calcul monétaire

Le serveur relit les prix et promotions, applique les taxes et arrondit en cents. Le test `test_a_d2_forged_price_in_the_request_is_ignored` couvre l’écart entre le prix fourni et le montant serveur. Les tests de taxes et de promotions, ainsi que les montants rapprochés avec Stripe Sandbox, couvrent aussi A-D6. [Preuves de recette](gestion-projet/rapport-recette-technique-l2.md)

### A-D3 — Signature et idempotence du paiement

L’API vérifie le corps brut et la signature avant l’écriture. Une clé unique par événement empêche les doubles effets. La recette a reçu 400 pour une requête sans signature puis 200 après relivraison Stripe du même événement authentique, sans nouveau mouvement de stock. [Preuves de recette](gestion-projet/rapport-recette-technique-l2.md)

### A-D4 — Autorisation sur la commande et le magasin

Les lectures client sont limitées au propriétaire et les opérations du personnel au magasin affecté. Les tests API vérifient les rôles, les refus entre magasins et le rejet d’une seconde cueillette. La recette Sandbox a constaté un seul mouvement de vente et un refus 409 à la seconde validation. [Preuves de recette](gestion-projet/rapport-recette-technique-l2.md)
