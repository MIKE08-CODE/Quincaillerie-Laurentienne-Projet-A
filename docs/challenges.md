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

## Annexe — analyses techniques A-D1 et A-D4

Cette annexe reprend les analyses des PR historiques #90, #107, #108 et #115 (issue #154). Leur code est intégré dans `main` par #120. Les noms de fonctions et de tests ont été vérifiés sur `main` le 9 décembre 2026. Les fiches ci-dessus restent la synthèse de référence.

### A-D1 — Mise à jour perdue et verrouillage

**Le problème.** Le disponible est `on_hand − reserved`. Une réservation naïve lit cette valeur, vérifie le reste, puis écrit `reserved` :

```
A lit reserved = 0          B lit reserved = 0          (5 unités en main)
A vérifie 5 − 0 ≥ 3  ✔      B vérifie 5 − 0 ≥ 3  ✔
A écrit reserved = 3        B écrit reserved = 3        ← écrase la valeur de A
```

Six unités sont promises pour cinq en main, mais `reserved` vaut 3. La contrainte `0 ≤ reserved ≤ on_hand` reste vraie : aucune erreur SQL ne signale la survente.

**La correction.** `inventory_service` s'appuie sur `inventory_repository.lock_rows` :

1. Les lignes d'inventaire de la commande sont verrouillées par `SELECT … FOR UPDATE`. Un second acheteur attend la fin de la transaction du premier, puis relit la valeur à jour.
2. Le disponible est vérifié sous verrou, et la réservation est faite en tout ou rien : si un produit manque, rien n'est réservé (409 `insufficient_stock`).
3. `reserved` et le mouvement `reservation` du grand livre sont écrits dans la même transaction.
4. Les verrous sont toujours pris dans le même ordre (`order_by(Inventory.product_id)`). Deux commandes qui listent les mêmes produits dans un ordre différent ne peuvent donc pas s'interbloquer.

`release_for_order` et `sell_for_order` relisent aussi l'état sous verrou : rejouées ou exécutées en même temps, elles n'agissent qu'une fois. En dernier recours, les contraintes `CHECK` (`on_hand >= 0`, `reserved <= on_hand`) refusent toute écriture incohérente. `find_discrepancies` vérifie la cohérence entre `reserved` et le grand livre.

**Verrouillage pessimiste ou optimiste ?**

| | Pessimiste (`SELECT … FOR UPDATE`), **retenu** | Optimiste (colonne `version`) |
|---|---|---|
| Principe | Verrouiller la ligne avant de la modifier ; les autres attendent. | Modifier seulement si la version n'a pas changé, sinon recommencer. |
| Forte contention (dernières unités) | Attente brève, puis réponse définitive. | La plupart des tentatives échouent et doivent être rejouées. |
| Faible contention | Petit coût de verrou. | Aucun verrou. |
| Risque | Interblocage si l'ordre des verrous varie, évité par l'ordre fixe. | Boucles de nouvelles tentatives à borner. |

Les achats concurrents visent justement les mêmes lignes : c'est le cas favorable au verrouillage pessimiste. La colonne `inventory.version` est tout de même incrémentée à chaque changement (`inventory_service`). Elle permettrait de passer à un contrôle optimiste si le profil de charge changeait.

**Tests (`api/tests/test_inventory_reservations.py`, sauf mention) :**

| Test | Vérifie |
|---|---|
| `test_problem_lost_update_without_lock_oversells` | Démontre le problème : sans verrou, `reserved` vaut 3 au lieu de 6. |
| `test_fix_same_scenario_with_the_service_refuses_the_second_buyer` | Même scénario avec le service : le second acheteur est refusé. |
| `test_a_d1_fifty_concurrent_buyers_for_five_units` | 50 réservations simultanées pour 5 unités. |
| `test_no_deadlock_when_orders_lock_products_in_opposite_order` | Aucun interblocage avec des ordres de produits opposés. |
| `test_concurrent_releases_release_only_once` | Des libérations simultanées n'agissent qu'une fois. |
| `test_a_d1_fifty_concurrent_http_checkouts_for_five_units` (`test_checkout.py`) | 50 `POST /checkout` simultanés sur 5 unités, contre la base de test isolée, jamais contre la production. |

### A-D4 — Isolation des commandes et des magasins

**Le problème.** Une route qui chargerait une commande par son seul identifiant la livrerait à tout client connecté, alors que les identifiants circulent (courriels, captures, historique). Une route du personnel qui ne vérifierait que le rôle laisserait un commis agir sur tous les magasins.

**La correction :**

- **Client** (`order_service._owned`) : la commande d'un autre client répond 404 `order_not_found`, comme une commande inexistante. Le code QR suit la même règle.
- **Personnel** (`deps.ensure_store_access`) : le magasin de la ressource est comparé aux affectations de l'utilisateur (`User.store_ids`), chargées avec l'utilisateur à chaque requête. Un autre magasin répond 403.
- **Cueillette** (`staff_order_service`) : même avec un code QR valide, une commande d'un autre magasin répond 409 `wrong_store`, avec le nom du bon magasin.

**Tests :**

| Test | Fichier | Vérifie |
|---|---|---|
| `test_a_d4_client_cannot_read_another_clients_order` | `test_orders_pickup.py` | Bob reçoit 404 sur la commande et le QR d'Alice. |
| `test_a_d4_staff_of_another_store_cannot_prepare_or_list` | `test_orders_pickup.py` | Un commis d'un autre magasin reçoit 403. |
| `test_clerk_cannot_validate_at_a_counter_outside_his_store` | `test_orders_pickup.py` | Comptoir hors affectation : 403. |
| `test_order_of_another_store_is_refused_with_a_clear_message` | `test_orders_pickup.py` | QR présenté au mauvais magasin : 409 `wrong_store`, commande inchangée. |
| `test_staff_of_store_1_cannot_read_store_2` | `test_staff_inventory.py` | Stock, mouvements et réconciliation d'un autre magasin : 403. |
| `test_cannot_touch_another_clients_item` | `test_cart.py` | Article du panier d'un autre client : 404. |

**Défaut trouvé en cours de route : `populate_existing`.** Le test de cueillettes simultanées d'un même code a révélé que `order_repository.get_for_update` renvoyait l'objet déjà présent dans la session, sans relire la ligne verrouillée. Plusieurs validations réussissaient. La correction ajoute `populate_existing=True`, ce qui force la relecture de la ligne verrouillée. Le test de non-régression est `test_simultaneous_scans_of_the_same_code_succeed_only_once` (`test_orders_pickup.py`).

### Preuves : historiques et actuelles

- **Historiques**, rapportées par les PR d'origine et non rejouées ici :
  - exécution des tests A-D1 en CI sur la PR de #72 ;
  - test HTTP de #73, rapporté dans #108 avec 5 réponses 201, 45 réponses 409 `insufficient_stock`, 5 unités réservées et aucun écart au grand livre ;
  - tests A-D4 de #74 et #99.
- **Actuelles :** sur `main` (`39d6ab8`), l'exécution `api-ci` [48363275679](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/actions/runs/48363275679) donne **872 tests réussis, 0 ignoré**, sur PostgreSQL 16. `test_inventory_reservations.py`, `test_orders_pickup.py`, `test_checkout.py`, `test_staff_inventory.py` et `test_cart.py` y passent sans échec. Le journal est en mode `-q` : il ne nomme pas les tests individuellement, et aucune mesure chiffrée n'en est extraite ici. Les résultats chiffrés de recette sont dans le [registre des preuves](livraison/L2-PREUVES.md).

## A-D5 - Isolation des avis clients et protection du RAG

### Risque

Un avis client constitue une donnee non fiable. Son contenu
ne doit pas modifier les instructions de l'assistant.

### Solution retenue

- Separation des avis clients et du corpus documentaire.
- Ingestion depuis des documents Markdown controles.
- Audit et validation humaine avant ingestion externe.
- Exclusion des avis, independamment de leur statut.
- Passages documentaires traites comme des donnees.
- Garde-fous et filtrage des reponses du RAG.

### Validation locale du 13 decembre 2026

Commit source : `3d4ccc8843f6e03567aa3b026b331b31e3d8f14f`.

| Verification | Resultat |
| --- | --- |
| Pipeline RAG, RAG V2 et audit du corpus | 90/90 |
| Isolation des avis pending | Reussi |
| Isolation des avis approved | Reussi |
| Isolation des avis rejected | Reussi |
| Regle documentaire FR | Reussi |
| Regle documentaire EN | Reussi |

Total : 95 tests reussis sur deux executions distinctes.

Les tests utilisent PostgreSQL dans des bases isolees et
HashingEmbedder pour eviter tout appel au fournisseur externe.

Le marqueur synthetique des avis reste absent des fragments
indexes et du contexte documentaire construit. Le document
officiel reste accessible.

Test de non-regression :
`api/tests/test_ad5_review_isolation.py`.

### References des preuves locales

- `AD5-TESTS-20261213020103`
- `AD5-ISOLATION-20261213020945`

Les archives contiennent les journaux pytest, rapports XML,
rapports JSON et empreintes SHA256.

### Limites

Les avis sont inseres directement dans la base de test.
Le parcours complet de publication et de moderation via API
n'est pas couvert par cette recette.

Le contexte documentaire est verifie sans appel au modele
Gemini reel. Le comportement du modele externe n'est donc
pas valide par ces tests.

Statut : isolation structurelle validee localement.
Validation de bout en bout restante.
