# 3. Catalogue public

Exigences couvertes : A-CAT-01 (navigation, pagination), A-CAT-02 (disponibilité par magasin),
A-CAT-03 (recherche FR/EN). Décisions : [`../architecture/catalogue-l1.md`](../architecture/catalogue-l1.md),
[ADR-006 recherche plein texte](../adr/0006-recherche-plein-texte.md).

| Fichier | Rôle |
|---|---|
| [`app/api/v1/routers/catalog.py`](../../api/app/api/v1/routers/catalog.py) | Routes publiques `/categories`, `/stores`, `/products`, `/search` |
| [`app/services/catalog_service.py`](../../api/app/services/catalog_service.py) | Requêtes de lecture |
| [`app/models/catalog.py`](../../api/app/models/catalog.py) | Tables `categories`, `brands`, `products`, `product_images` |
| [`app/schemas/catalog.py`](../../api/app/schemas/catalog.py) | Formes des réponses (`ProductSummary`, `ProductDetail`…) |
| [`app/schemas/common.py`](../../api/app/schemas/common.py) | `Page[T]`, taille de page (20 par défaut, 50 au maximum) |

Aucune route du catalogue n'exige d'authentification. Toutes sont limitées à 120 requêtes par minute
et par IP. **Seuls les produits actifs** sont visibles : un produit désactivé répond 404.

## 3.1 Le modèle de données

```mermaid
erDiagram
    categories ||--o{ categories : "parent_id"
    categories ||--o{ products : "category_id"
    brands ||--o{ products : "brand_id"
    products ||--o{ product_images : "product_id"
    products ||--o{ inventory : "product_id"
    stores ||--o{ inventory : "store_id"
```

- **`Category`** : arbre auto-référencé (`parent_id`). Contraintes : pas son propre parent, `slug` au
  format `minuscules-et-tirets`. Les **cycles** (A parent de B parent de A) sont refusés par le
  service et par un déclencheur SQL (voir [chapitre 7](07-migrations-amorcage.md)).
- **`Brand`** : entité à part entière ([ADR-004](../adr/0004-marques-entite-dediee.md)), nom unique
  sans tenir compte de la casse (`lower(name)`), désactivable.
- **`Product`** : `sku` unique, noms et descriptions FR/EN, `price_cents` (entier ≥ 0), `specs`
  (objet JSONB libre : `{"tension_v": 18}`), `is_active`. La relation `brand` est chargée par jointure
  (`lazy="joined"`), `images` triées par `position`.
- **`ProductImage`** : URL **https** obligatoire (contrainte SQL), texte de remplacement FR/EN,
  `position` unique par produit.

### La colonne `search_vector`

`products.search_vector` est une colonne **générée** par PostgreSQL (`Computed(..., persisted=True)`) :
la base la recalcule seule à chaque modification. L'expression `SEARCH_VECTOR_SQL` combine :

| Texte | Configuration | Poids |
|---|---|---|
| `name_fr` | `fr_unaccent` | A (le plus fort) |
| `name_en` | `en_unaccent` | A |
| `description_fr` | `fr_unaccent` | C |
| `description_en` | `en_unaccent` | C |

`fr_unaccent` et `en_unaccent` sont des configurations créées par la migration : elles retirent les
accents **puis** ramènent les mots à leur racine (« perceuse » et « perceuses » donnent la même
racine, donc se trouvent l'un l'autre). Un index **GIN** rend
la recherche rapide. `deferred=True` évite de charger cette colonne à chaque lecture d'un produit.

> L'expression doit rester **identique** dans le modèle et dans la migration : Alembic ne compare pas
> les colonnes générées. Un test ([`test_catalog_schema.py`](../../api/tests/test_catalog_schema.py))
> vérifie la définition réellement présente en base.

## 3.2 Catégories : un arbre construit en mémoire

[`category_tree()`](../../api/app/services/catalog_service.py#L30) lit **toutes** les catégories en une
seule requête (triées par nom français), puis construit l'arbre en Python :

1. un dictionnaire `nodes` associe chaque `id` à un nœud `{…, "children": []}`;
2. pour chaque catégorie, son nœud est ajouté aux `children` de son parent, ou à `roots` si elle n'a
   pas de parent.

Comme la liste est déjà triée, les enfants sont triés eux aussi. Le résultat est le JSON récursif
`CategoryNode` renvoyé par `GET /categories`.

[`category_with_descendants()`](../../api/app/services/catalog_service.py#L43) renvoie une catégorie et
toutes ses sous-catégories avec une **CTE récursive** SQL :

```sql
WITH RECURSIVE tree AS (
    SELECT id FROM categories WHERE id = :category_id
    UNION ALL
    SELECT c.id FROM categories c JOIN tree ON c.parent_id = tree.id
)
SELECT id FROM tree
```

C'est ce qui permet au filtre `category_id=Outils` d'inclure aussi les perceuses et les scies.

## 3.3 Liste paginée des produits

`GET /products?page&size&sort&lang&category_id&brand_id` →
[`list_products()`](../../api/app/services/catalog_service.py#L104).

- [`_summary_query()`](../../api/app/services/catalog_service.py#L70) sélectionne le produit, le nom de
  la marque (jointure externe : un produit sans marque reste visible) et l'URL de la **première image**
  par une sous-requête corrélée (`_main_image_url`). Une seule requête SQL pour toute la page, sans
  problème « N+1 ».
- Les filtres sont ajoutés seulement s'ils sont fournis.
- `_SORTS` associe chaque tri à ses colonnes. Le **SKU est toujours le dernier critère** : deux
  produits au même prix ont un ordre stable, sinon la pagination pourrait montrer un produit deux
  fois ou jamais. Le tri par nom utilise `name_en` ou `name_fr` selon `lang`.
- [`_paginate()`](../../api/app/services/catalog_service.py#L98) compte le total (requête réduite à
  `Product.id`), puis applique `ORDER BY … OFFSET (page−1)×size LIMIT size`.

Le routeur valide les paramètres avant tout : `page ≥ 1`, `1 ≤ size ≤ 50`, `sort` parmi les valeurs de
`ProductSort`, UUID bien formés. Sinon 422.

## 3.4 Recherche plein texte FR/EN

`GET /search?q=…` → [`search_products()`](../../api/app/services/catalog_service.py#L123).

```python
ts_query = websearch_to_tsquery('fr_unaccent', q) || websearch_to_tsquery('en_unaccent', q)
WHERE search_vector @@ ts_query
ORDER BY ts_rank_cd(search_vector, ts_query) DESC, name_fr, sku
```

- La requête est analysée **dans les deux langues** puis combinée par OU : « perceuse » et « drill »
  trouvent les mêmes produits, « equerre » trouve « équerre ».
- `websearch_to_tsquery` comprend une syntaxe simple (`"mots exacts"`, `-exclure`) et **n'échoue
  jamais** sur une saisie mal formée, contrairement à `to_tsquery`.
- Les résultats sont triés par pertinence (`ts_rank_cd`, qui tient compte des poids A et C).
- Le texte est passé comme **paramètre** SQL, jamais concaténé : aucune injection possible.
- Le routeur refuse un texte vide ou fait seulement d'espaces (`query_blank`) et limite `q` à 100
  caractères.

## 3.5 Fiche produit et disponibilité

`GET /products/{id}` → [`get_product()`](../../api/app/services/catalog_service.py#L131) puis
[`product_detail()`](../../api/app/services/catalog_service.py#L158), qui ajoute au résumé la
description, les `specs`, toutes les images et la disponibilité.

`GET /products/{id}/availability` → [`availability()`](../../api/app/services/catalog_service.py#L141).

La disponibilité part des **magasins** avec une jointure externe vers `inventory` : chaque magasin
apparaît, même s'il n'a jamais eu ce produit (alors `on_hand` est `NULL` → rupture). Le statut est
calculé par `inventory_service.availability_status` ([chapitre 5](05-stocks.md#52-le-statut-public-de-disponibilité)).

**Les quantités ne sont jamais exposées** : seulement `in_stock`, `low_stock` ou `out_of_stock`. Un
concurrent ne peut pas connaître les stocks réels.

## 3.6 Magasins

`GET /stores` → [`list_stores()`](../../api/app/services/catalog_service.py#L52) : nom, adresse,
téléphone et `opening_hours`, un objet JSON `{"mon": ["08:00", "21:00"], …}`.
