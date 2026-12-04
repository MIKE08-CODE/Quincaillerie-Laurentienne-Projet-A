# Défis techniques — Projet A

Références A.10 et §9.2. Les extraits correspondent à `api/app/` sur `d009242`. Les preuves conservent les révisions et environnements réellement testés. [Registre des preuves](livraison/L2-PREUVES.md)

## A-D1 — Concurrence

1. **Contexte** — Cinquante acheteurs visent les cinq dernières unités.
2. **Problème** — Des transactions simultanées peuvent voir le même stock disponible.
3. **Risque** — Survente et réservations supérieures au stock.
4. **Démonstration** — Le banc soumet 50 tentatives à cinq unités. Aucune sortie avant correction n’a été retrouvée.
5. **Solution technique** — Verrouiller les lignes dans un ordre stable et vérifier la quantité sous verrou. Réserver et écrire le mouvement dans la transaction. Le traitement périodique libère la réservation non payée après 15 minutes.
6. **Extrait de code** — `inventory_repository.py` utilise `.with_for_update()`. Le traitement des expirations utilise `.with_for_update(skip_locked=True)` dans `checkout_service.py`.
7. **Protocole** — Exécuter `test_a_d1_fifty_concurrent_http_checkouts_for_five_units` sur PostgreSQL isolé et contrôler le grand livre.
8. **Résultats** — Cinq acceptations et 45 refus. Une expiration naturelle Sandbox distincte a produit une seule libération.
9. **Preuves** — P01, P02 et P03.
10. **Limites** — Stripe est simulé pour la charge. Les cinq acceptations concernent le checkout et la réservation.
11. **Conclusion** — Aucune survente observée pour cette charge.

## A-D2 — Intégrité des prix

1. **Contexte** — Le client transmet son panier au checkout.
2. **Problème** — Un prix soumis par le client pourrait influencer le calcul.
3. **Risque** — Sous-facturation et écart entre commande et paiement.
4. **Démonstration** — Le test fournit un prix forgé et vérifie le montant serveur. Aucune exécution avant correction retrouvée.
5. **Solution technique** — Le serveur relit les prix et promotions, calcule la TPS de 5 % et la TVQ de 9,975 % après la remise et arrondit chaque taxe au cent.
6. **Extrait de code** — `pricing.py` calcule le total via `compute_totals` et utilise `Decimal` pour les taxes.
7. **Protocole** — Exécuter `test_a_d2_forged_price_in_the_request_is_ignored` et `test_pricing.py`, puis rapprocher le résultat Sandbox.
8. **Résultats** — Le prix client est ignoré dans le test. Sandbox consigne 14,99 CAD hors taxes et 17,24 CAD au total.
9. **Preuves** — P01 et P03.
10. **Limites** — La preuve Sandbox couvre les exemples documentés.
11. **Conclusion** — Le montant payé dans la preuve correspond au calcul serveur.

## A-D3 — Idempotence Stripe

1. **Contexte** — Un webhook peut être livré plusieurs fois.
2. **Problème** — Un événement répété ou non authentifié pourrait entraîner un effet métier.
3. **Risque** — Double mouvement ou fausse confirmation.
4. **Démonstration** — Le test resoumet le même événement et exerce le rejet des signatures invalides. Aucune exécution avant correction retrouvée.
5. **Solution technique** — Vérifier la signature sur le corps brut avant traitement, enregistrer l’identifiant une seule fois et appliquer les effets dans la transaction.
6. **Extrait de code** — `payment_service.py` utilise `.on_conflict_do_nothing(index_elements=["stripe_event_id"])`.
7. **Protocole** — Exécuter `test_stripe_webhook.py`, puis relivrer en Sandbox et comparer les écritures.
8. **Résultats** — Signature absente HTTP 400, événement authentique relivré HTTP 200, une ligne d’événement et mouvements inchangés.
9. **Preuves** — P01 et P03.
10. **Limites** — L’échantillon Sandbox couvre les événements consignés. Les tests couvrent aussi les livraisons concurrentes.
11. **Conclusion** — Le rejeu observé ne produit aucun effet supplémentaire.

## A-D4 — Contrôle d’accès

1. **Contexte** — Les commandes appartiennent à un client et sont affectées à un magasin.
2. **Problème** — Un contrôle du seul rôle laisserait franchir ces périmètres.
3. **Risque** — Lecture d’une commande tierce, retrait ou réception hors magasin.
4. **Démonstration** — Le banc utilise des clients distincts et des affectations différentes. Aucune exécution avant correction retrouvée.
5. **Solution technique** — Vérifier propriétaire, rôle et affectation côté serveur. Lors de la cueillette, contrôler magasin et statut.
6. **Extrait de code** — `order_service.py` filtre par `.where(Order.user_id == user.id)`. `staff_order_service.py` rejette le retrait intermagasin avec `wrong_store`.
7. **Protocole** — Exécuter `test_orders_pickup.py` et `test_staff_inventory.py`. Contrôler refus et écritures.
8. **Résultats** — Refus automatisés de la lecture tierce et des opérations intermagasins. À la cueillette observée, une seule transition et une seule vente ont été enregistrées.
9. **Preuves** — P01, P03 et P04.
10. **Limites** — Le refus intermagasin au Bureau et le lecteur physique restent à documenter en recette.
11. **Conclusion** — Les tests démontrent la restriction de propriété et d’affectation sur le périmètre exercé.

## Vérification monétaire A-D6

Les vérifications des cents entiers et de l’arrondi des taxes sont conservées dans le [rapport de recette](gestion-projet/rapport-recette-technique-l2.md).
