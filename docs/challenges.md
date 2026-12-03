# Défis techniques — Projet A (cahier des charges, A.10)

Pour chaque défi, le cahier exige : (1) démontrer le problème par un test ou un script, (2) implémenter
la correction, (3) prouver la correction par un test automatisé, (4) l'expliquer ici. Le livrable L2
(§9.2, artéfact 2) demande au minimum le défi de concurrence (A-D1) et le défi de contrôle d'accès (A-D4).

| Défi | Sujet | État |
|---|---|---|
| A-D1 | Survente des dernières unités (condition de course) | **Résolu** : service (#72) et test de charge HTTP de 50 paiements simultanés (#73) |
| A-D2 | Falsification de prix | **Résolu** : le panier (#70) refuse tout prix ; `/checkout` (#73) ignore un total forgé et relit les prix en base (tests `test_a_d2_*`) |
| A-D3 | Webhooks Stripe en double et falsifiés | **Résolu** (#73) : signature HMAC vérifiée (400), rejeu et livraisons simultanées traités une fois (`test_stripe_webhook.py`) |
| A-D4 | IDOR sur `/orders/{id}` et routes du personnel | À faire (#74) ; règles déjà en place dans le panier (#70) et la machine à états (#75) |
| A-D5 | Injection d'invite par du contenu ingéré | Hors back-end mobile (agent RAG, L3) |
| A-D6 | Virgule flottante et arrondi des taxes | **Résolu** (#73) : cents entiers et `Decimal` ; TPS et TVQ calculées sur le sous-total après rabais, arrondies au cent, la demie vers le haut (ADR-012, `test_pricing.py`) |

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

**Test de charge HTTP (#73, partie 2) :** `test_a_d1_fifty_concurrent_http_checkouts_for_five_units` (`api/tests/test_checkout.py`) lance **50 requêtes `POST /api/v1/checkout` simultanées** : 50 clients distincts, 50 threads synchronisés par une barrière, une connexion PostgreSQL réelle par requête, sur 5 unités. Résultat vérifié :
- **exactement 5 réponses 201** et 45 réponses 409 `insufficient_stock` ;
- stock : en main 5, réservé 5, donc aucune survente ;
- 5 commandes `pending_payment` ;
- `find_discrepancies` vide.

Ce test s'exécute contre la base de test isolée et dans la CI, **jamais contre la production**.