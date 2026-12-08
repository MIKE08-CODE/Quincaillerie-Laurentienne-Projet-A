# 5. Stocks et grand livre des mouvements

Exigences couvertes : A-INV-01 (grand livre, réconciliation), A-CAT-02 (statut de disponibilité).
Décision : [ADR-005 grand livre des stocks](../adr/0005-grand-livre-des-stocks.md).

| Fichier | Rôle |
|---|---|
| [`app/models/inventory.py`](../../api/app/models/inventory.py) | Tables `inventory` et `stock_movements`, règles de signe |
| [`app/services/inventory_service.py`](../../api/app/services/inventory_service.py) | Écriture des mouvements, statut, réconciliation |

> Au L1, **aucune route HTTP** ne modifie les stocks. Le service est utilisé par l'amorçage et par
> le calcul de la disponibilité publique. Les routes du personnel (réception, ajustements) et les
> réservations liées aux commandes arrivent au L2.

## 5.1 Deux tables, un invariant

| Table | Clé | Contenu |
|---|---|---|
| `inventory` | (`product_id`, `store_id`) | État courant : `on_hand` (en main), `reserved` (réservé), `reorder_threshold` (seuil de réapprovisionnement), `version` |
| `stock_movements` | `id` | Historique : `type`, `quantity` **signée**, `reason`, `actor_id`, `order_id`, `created_at` |

**Invariant de réconciliation** : pour chaque couple (produit, magasin),

```
on_hand = somme des quantités des mouvements PHYSIQUES
```

Les mouvements physiques sont `receipt`, `sale`, `adjustment`, `return`, `transfer_in`,
`transfer_out` (`PHYSICAL_MOVEMENT_TYPES`). `reservation` et `release` touchent `reserved` et non
`on_hand`; leur usage complet sera fixé au L2 avec les commandes.

### Garanties appliquées par la base elle-même

| Règle | Mécanisme |
|---|---|
| `0 ≤ reserved ≤ on_hand` | Contraintes `CHECK` sur `inventory` |
| Le signe dépend du type (entrée > 0, sortie < 0, ajustement ≠ 0) | `CHECK quantity_sign_matches_type` (`MOVEMENT_SIGN_RULE`) |
| Un ajustement a un motif non vide | `CHECK adjustment_has_reason` |
| Un mouvement vise une ligne d'inventaire existante | Clé étrangère composite vers `inventory` |
| Le grand livre n'est **jamais modifié ni effacé** | Déclencheur `stock_movements_append_only` qui refuse tout `UPDATE` et `DELETE` |

Une erreur se corrige donc par un **nouveau** mouvement (p. ex. un `adjustment` de −2 avec un
motif), jamais en réécrivant l'histoire. Ces règles protègent aussi les écritures faites hors de
l'API (script, console SQL).

## 5.2 Le statut public de disponibilité

[`availability_status(on_hand, reserved, threshold)`](../../api/app/services/inventory_service.py#L22) :

| Disponible = `on_hand − reserved` | Statut |
|---|---|
| ≤ 0 | `out_of_stock` (Rupture) |
| ≤ seuil | `low_stock` (Stock faible) |
| > seuil | `in_stock` (En stock) |

Le statut est **calculé à chaque lecture**, jamais stocké : il ne peut donc pas être en désaccord avec
le stock réel.

## 5.3 Écrire un mouvement : `record_movement`

[`record_movement()`](../../api/app/services/inventory_service.py#L53) est **le seul chemin** pour
modifier `on_hand` d'une ligne existante :

1. refuse les types non physiques (`movement_type_not_supported`);
2. **verrouille** la ligne d'inventaire (`SELECT … FOR UPDATE`, ADR-001) : deux mouvements
   simultanés sur le même produit et magasin s'exécutent l'un après l'autre;
3. refuse si la ligne n'existe pas (`inventory_not_found`);
4. refuse si le résultat descendrait sous la quantité réservée (`insufficient_stock`);
5. ajoute le mouvement, met à jour `on_hand` et incrémente `version`, **dans la même transaction**.

Il **ne fait pas de `commit`** : l'appelant valide (ou annule tout) à la fin de son opération. Ainsi,
une vente de trois articles est entièrement enregistrée, ou pas du tout.

`version` prépare un contrôle de concurrence optimiste pour le L2.

## 5.4 Créer le stock de départ

- [`ensure_inventory()`](../../api/app/services/inventory_service.py#L35) crée une ligne à zéro si elle
  n'existe pas encore.
- [`create_initial_stock()`](../../api/app/services/inventory_service.py#L98) est le chemin d'écriture
  **en lot** de l'amorçage : il crée une **nouvelle** ligne avec sa quantité et, si elle est positive,
  le mouvement `receipt` correspondant. Comme la ligne n'existait pas, aucun verrou n'est nécessaire,
  et l'invariant est respecté dès la création.

## 5.5 Réconciliation

[`find_discrepancies()`](../../api/app/services/inventory_service.py#L143) renvoie toutes les lignes où
`on_hand` diffère de la somme des mouvements physiques. Requête :

1. sous-requête `ledger` : somme des quantités physiques, groupée par (produit, magasin);
2. jointure externe avec `inventory` (`coalesce(total, 0)` : une ligne sans mouvement vaut 0);
3. on ne garde que les lignes en désaccord.

Une liste vide signifie que tout est cohérent. Les tests de l'amorçage et de l'inventaire vérifient
`find_discrepancies(db) == []`.
