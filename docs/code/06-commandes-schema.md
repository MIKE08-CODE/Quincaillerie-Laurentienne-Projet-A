# 6. Paniers, commandes et paiements (schéma préparé pour le L2)

Exigences visées : A-ORD-01 à 07, A-PCK-01 à 03.

| Fichier | Rôle |
|---|---|
| [`app/models/order.py`](../../api/app/models/order.py) | Tables `carts`, `cart_items`, `orders`, `order_items`, `order_status_history`, `payment_events` |
| [`alembic/versions/20261121_0920_…_must_carts_orders_payments.py`](../../api/alembic/versions/) | Migration correspondante |
| [`tests/test_orders_schema.py`](../../api/tests/test_orders_schema.py) | Vérifie les contraintes en base |

Le cahier exige « des migrations pour toutes les entités Must » dès le L1 : ces tables existent donc
déjà, avec leurs contraintes, mais **aucune route ni aucun service ne les utilise encore**.

## Les tables et leurs règles

| Table | Règles importantes |
|---|---|
| `carts` | **Un panier par client** (`user_id` unique); `store_id` = magasin de cueillette choisi |
| `cart_items` | Un produit au plus une fois par panier (`UNIQUE cart_id, product_id`); quantité de 1 à 20 (`MAX_ITEM_QUANTITY`) |
| `orders` | `number` lisible et unique; montants en cents ≥ 0; `discount ≤ subtotal`; **`total = subtotal − discount + TPS + TVQ`** vérifié par un `CHECK`; `stripe_payment_intent_id` unique; `pickup_token_hash` (empreinte du code QR, jamais le code) |
| `order_items` | **Instantané** du nom et du prix unitaire au moment de la commande : un changement de prix ultérieur ne modifie pas une commande passée |
| `order_status_history` | Chaque transition (`from_status` → `to_status`) avec son auteur |
| `payment_events` | `stripe_event_id` est la **clé primaire** : un webhook Stripe rejoué ne peut pas être enregistré deux fois (idempotence) |

## La machine à états des commandes

[`OrderStatus`](../../api/app/models/order.py) définit les états. Les transitions seront appliquées
par le service au L2 :

```mermaid
stateDiagram-v2
    [*] --> pending_payment
    pending_payment --> paid : webhook Stripe vérifié
    pending_payment --> expired
    pending_payment --> cancelled
    paid --> preparing
    paid --> refunded
    preparing --> ready_for_pickup
    ready_for_pickup --> picked_up : code QR validé
    paid --> cancelled
    picked_up --> [*]
```

> Le diagramme montre l'intention décrite dans le cahier (A-ORD-07); les transitions exactes seront
> fixées par le service du L2.

## Pourquoi les contraintes dès maintenant

Les contraintes SQL (`CHECK`, `UNIQUE`, clés étrangères `RESTRICT`) protègent les données même si le
code du L2 contient une erreur : une commande au total incohérent ou un paiement enregistré deux fois
sont refusés par la base elle-même.
