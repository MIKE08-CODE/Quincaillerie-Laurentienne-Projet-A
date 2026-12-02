# Défis techniques — Projet A (cahier des charges, A.10)

Pour chaque défi, le cahier exige : (1) démontrer le problème par un test ou un script, (2) implémenter
la correction, (3) prouver la correction par un test automatisé, (4) l'expliquer ici. Le livrable L2
(§9.2, artéfact 2) demande au minimum le défi de concurrence (A-D1) et le défi de contrôle d'accès (A-D4).

| Défi | Sujet | État |
|---|---|---|
| A-D1 | Survente des dernières unités (condition de course) | **Résolu au niveau du service** (#72) ; test de charge HTTP à ajouter avec `/checkout` (#73) |
| A-D2 | Falsification de prix | En cours : panier (#70) refuse tout prix ; recalcul au paiement à démontrer avec `/checkout` (#73) |
| A-D3 | Webhooks Stripe en double et falsifiés | À faire (#73) ; seul l'acteur système peut confirmer un paiement (#75) |
| A-D4 | IDOR sur `/orders/{id}` et routes du personnel | **Résolu** (#74 commandes et cueillette, #99 stock du personnel) ; aussi dans le panier (#70) et la machine à états (#75) |
| A-D5 | Injection d'invite par du contenu ingéré | Hors back-end mobile (agent RAG, L3) |
| A-D6 | Virgule flottante et arrondi des taxes | Montants en cents entiers partout ; arrondi des taxes à documenter avec `/checkout` (#73) |

---

## A-D1 — Survente des dernières unités lors de paiements simultanés

**Exigences :** A-ORD-04 (« 50 acheteurs simultanés pour 5 unités → exactement 5 commandes réussies »),
RA-A-02 (disponible = en main − réservé), ADR-001 (verrouillage), ADR-005 (grand livre).

### 1. Le problème

Le stock disponible d'un produit dans un magasin est `on_hand − reserved`. Une réservation « naïve »
lit cette valeur, vérifie qu'il en reste assez, puis écrit la nouvelle valeur de `reserved` :

```
A lit reserved = 0          B lit reserved = 0          (5 unités en main)
A vérifie 5 − 0 ≥ 3  ✔      B vérifie 5 − 0 ≥ 3  ✔
A écrit reserved = 3        B écrit reserved = 3        ← écrase la valeur de A
```

C'est une **mise à jour perdue** : 6 unités ont été promises pour 5 en stock, mais `reserved` ne vaut
que 3. Aucune contrainte SQL ne le détecte (`0 ≤ reserved ≤ on_hand` reste vraie), et le magasin
**survend**. Avec 50 acheteurs sur les 5 dernières unités, des dizaines de commandes pourraient être
acceptées.

**Démonstration automatisée :** `test_problem_lost_update_without_lock_oversells`
(`api/tests/test_inventory_reservations.py`) reproduit exactement ce scénario avec deux sessions
PostgreSQL réelles et constate que `reserved` vaut 3 au lieu de 6.

### 2. La correction

`inventory_service.reserve_for_order` (dépôt : `inventory_repository.lock_rows`) :

1. **verrouille** les lignes d'inventaire des produits de la commande (`SELECT … FOR UPDATE`) ; un
   second acheteur attend que le premier ait validé ou annulé sa transaction, puis **relit** la valeur
   à jour ;
2. vérifie le disponible **sous verrou** et réserve **tout ou rien** : si un seul produit manque, rien
   n'est réservé (409 `insufficient_stock`) ;
3. écrit `reserved` et le mouvement `reservation` du grand livre dans la **même transaction** ;
4. prend les verrous **toujours dans le même ordre** (par identifiant de produit) : deux commandes qui
   contiennent les mêmes produits dans un ordre différent ne peuvent pas s'interbloquer.

La libération (`release_for_order`, expiration ou annulation) et la vente à la cueillette
(`sell_for_order`) relisent les réservations **après** avoir pris les verrous : rejouées ou exécutées
en même temps, elles n'agissent qu'une fois.

En dernier recours, les contraintes SQL (`reserved ≤ on_hand`, `on_hand ≥ 0`) refusent toute écriture
incohérente, et la réconciliation (`find_discrepancies`) vérifie que `reserved` est égal à la somme des
mouvements `reservation` et `release`.

### 3. Verrouillage pessimiste ou optimiste ?

| | Pessimiste (`SELECT … FOR UPDATE`) — **retenu** | Optimiste (colonne `version`) |
|---|---|---|
| Principe | On verrouille la ligne avant de la modifier ; les autres attendent | On modifie seulement si la version n'a pas changé (`UPDATE … WHERE version = v`) ; sinon on recommence |
| Sous forte contention (les dernières unités) | Chacun attend quelques millisecondes puis obtient une réponse **définitive** | La plupart des tentatives échouent et doivent être rejouées : beaucoup de travail perdu, réponses plus lentes |
| Faible contention | Petit coût de verrou | Aucun verrou, très efficace |
| Risques | Interblocage si les verrous sont pris dans des ordres différents → **ordre fixe** | Boucles de nouvelles tentatives, à borner |

Les achats concurrents portent justement sur les **mêmes** lignes (produits populaires, dernières
unités) : c'est le cas où le verrouillage pessimiste est le plus adapté. Les transactions restent
courtes (verrou pris au moment de réserver, relâché au `commit`). La colonne `inventory.version` est
tout de même incrémentée à chaque changement : elle permettrait de passer à un contrôle optimiste si
le profil de charge changeait.

### 4. Preuves

| Preuve | Où |
|---|---|
| Problème démontré (mise à jour perdue) | `test_problem_lost_update_without_lock_oversells` |
| Même scénario corrigé : le second acheteur est refusé | `test_fix_same_scenario_with_the_service_refuses_the_second_buyer` |
| **50 réservations simultanées sur 5 unités → exactement 5 réussites, 45 refus, aucune survente, grand livre réconcilié** | `test_a_d1_fifty_concurrent_buyers_for_five_units` (50 fils d'exécution, 50 connexions PostgreSQL, départ synchronisé) |
| Pas d'interblocage avec des ordres de produits opposés | `test_no_deadlock_when_orders_lock_products_in_opposite_order` |
| Libérations simultanées → une seule | `test_concurrent_releases_release_only_once` |
| Exécution en CI | Workflow `api-ci` (PostgreSQL 16 réel) sur la PR de #72 |

**À compléter avec #73 :** le cahier cite un test de charge (Locust, k6 ou script asyncio) de
**50 paiements** simultanés. Il sera fait sur `POST /checkout` quand la route existera ; ses résultats
seront ajoutés ici.

---

## A-D4 — IDOR sur les commandes et les routes du personnel

**Exigence (A.10) :** le client A ne peut pas lire la commande de B (404 ou 403) ; le commis du magasin 1 ne peut pas valider une cueillette du magasin 2.

### 1. Le problème

Une route comme `GET /orders/{id}` qui chargerait la commande par son seul identifiant donnerait à tout client connecté la commande d'un autre, puisque les identifiants circulent : courriels, captures, historique du navigateur. Une route du personnel qui ne vérifierait que le rôle (« commis ») laisserait un commis agir sur tous les magasins.

### 2. La correction

- **Client** (`order_service._owned`) : la commande est chargée puis comparée au propriétaire. Une commande d'un autre client répond **404 `order_not_found`**, exactement comme une commande inexistante, pour ne pas révéler qu'elle existe. Le code QR suit la même règle.
- **Personnel** (`deps.ensure_store_access`) : le magasin de la ressource (commande, comptoir, stock) est comparé aux affectations du membre du personnel, relues en base à chaque requête. Un autre magasin répond **403 `store_access_denied`**.
- **Cueillette :** même avec un code QR valide, une commande d'un autre magasin est refusée (**409 `wrong_store`**, avec le nom du bon magasin), car le jeton porte un identifiant de magasin signé.

### 3. La preuve (tests automatisés)

| Test | Fichier | Vérifie |
|---|---|---|
| `test_a_d4_client_cannot_read_another_clients_order` | `test_orders_pickup.py` | Bob → 404 sur la commande et le QR d'Alice ; sa liste est vide |
| `test_a_d4_staff_of_another_store_cannot_prepare_or_list` | `test_orders_pickup.py` | Commis du magasin 2 → 403 sur la préparation et la liste du magasin 1 |
| `test_clerk_cannot_validate_at_a_counter_outside_his_store` | `test_orders_pickup.py` | Commis du magasin 1 au comptoir du magasin 2 → 403 |
| `test_order_of_another_store_is_refused_with_a_clear_message` | `test_orders_pickup.py` | QR valide présenté au mauvais magasin → 409 `wrong_store`, commande inchangée |
| `test_staff_of_store_1_cannot_read_store_2` (×3 routes) | `test_staff_inventory.py` (#99) | Stock, mouvements et réconciliation d'un autre magasin → 403 |
| `test_cannot_touch_another_clients_item` | `test_cart.py` (#70) | Article du panier d'un autre client → 404 |

### 4. Défaut trouvé en cours de route

Le test de quatre cueillettes simultanées du même code a révélé que `order_repository.get_for_update` renvoyait l'objet déjà chargé dans la session, **sans relire** la ligne verrouillée. Les quatre lectures réussissaient. La correction (`populate_existing=True`) fait relire la ligne : une seule cueillette réussit, les trois autres reçoivent 409 `already_picked_up`. Un test de non-régression le garantit.

