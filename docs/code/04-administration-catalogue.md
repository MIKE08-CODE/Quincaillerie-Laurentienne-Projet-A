# 4. Administration du catalogue

Exigence couverte : A-ADM-01 (CRUD des produits, images, catégories et marques).
Décision sur les images : [ADR-009 stockage des images](../adr/0009-stockage-des-images.md).

| Fichier | Rôle |
|---|---|
| [`app/api/v1/routers/admin_catalog.py`](../../api/app/api/v1/routers/admin_catalog.py) | Routes `/api/v1/admin/*` |
| [`app/services/catalog_admin_service.py`](../../api/app/services/catalog_admin_service.py) | Règles de création, modification, désactivation |
| [`app/services/image_validation.py`](../../api/app/services/image_validation.py) | Vérification des fichiers image (type réel, taille, dimensions) |
| [`app/services/image_storage.py`](../../api/app/services/image_storage.py) | Stockage des fichiers (désactivé, mémoire ou Cloudinary) |
| [`app/schemas/catalog.py`](../../api/app/schemas/catalog.py) | `ProductCreate`, `ProductUpdate`, `ImageCreate`, `CategoryCreate`… |

## Contrôle d'accès

Le contrôle est posé **une seule fois, sur le routeur** :

```python
router = APIRouter(prefix="/admin", dependencies=[Depends(require_roles(UserRole.ADMIN))])
```

Aucune route de ce fichier n'est donc accessible sans être administrateur **avec MFA complétée** :
401 sans jeton, 403 pour tout autre rôle ou sans MFA. Impossible d'oublier la vérification sur une
nouvelle route ajoutée à ce routeur.

## Les routes

| Méthode et chemin | Service | Succès | Erreurs typiques |
|---|---|---|---|
| `GET /admin/products?page&size&is_active` | `list_products` | 200 `Page[ProductAdminOut]` | |
| `POST /admin/products` | `create_product` | 201 | 404 marque/catégorie, 409 `sku_taken`, 422 `brand_inactive` |
| `GET /admin/products/{id}` | `get_product` | 200 | 404 |
| `PATCH /admin/products/{id}` | `update_product` | 200 | 404, 409, 422 |
| `DELETE /admin/products/{id}` | `deactivate_product` | 204 (désactivation) | 404 |
| `POST /admin/products/{id}/images` | `add_image` (URL https) | 201 `ImageOut` | 404, 409 `image_position_taken` |
| `POST /admin/products/{id}/images/upload` | `upload_image` (fichier) | 201 `ImageOut` | 413, 415, 422, 503 |
| `DELETE /admin/products/{id}/images/{image_id}` | `delete_image` | 204 | 404 |
| `GET /admin/categories` | `list_categories` (liste à plat) | 200 | |
| `POST /admin/categories` | `create_category` | 201 | 404 parent, 409 `slug_taken` |
| `PATCH /admin/categories/{id}` | `update_category` | 200 | 422 `category_cycle` |
| `DELETE /admin/categories/{id}` | `delete_category` | 204 | 409 `category_has_children`, `category_in_use` |
| `GET /admin/brands` | `list_brands` | 200 | |
| `POST /admin/brands` | `create_brand` | 201 | 409 `brand_name_taken`, `slug_taken` |
| `PATCH /admin/brands/{id}` | `update_brand` | 200 | 404, 409 |
| `DELETE /admin/brands/{id}` | `deactivate_brand` | 204 (désactivation) | 404 |

## 4.1 Le point commun : `_commit`

Plutôt que de vérifier chaque doublon par une requête préalable (lente et sujette aux accès
concurrents), le service **laisse la base refuser** puis traduit le refus.
[`_commit()`](../../api/app/services/catalog_admin_service.py#L42) attrape l'`IntegrityError`, lit le
**nom de la contrainte** violée (`exc.orig.diag.constraint_name`) et le convertit :

| Contrainte | Erreur de l'API |
|---|---|
| `uq_products_sku` | 409 `sku_taken` |
| `uq_categories_slug`, `uq_brands_slug` | 409 `slug_taken` |
| `uq_brands_name_lower` | 409 `brand_name_taken` |
| `uq_product_images_product_id` | 409 `image_position_taken` |
| `ck_categories_no_cycle`, `ck_categories_not_own_parent` | 422 `category_cycle` |

Ces noms sont prévisibles grâce à la convention de nommage de [`db/base.py`](../../api/app/db/base.py).
Une autre violation n'est pas masquée : elle remonte en erreur 500.

## 4.2 Produits

### Validation des entrées (`schemas/catalog.py`)

`ProductCreate` impose :

- `sku` : converti en majuscules **avant** validation, puis motif `^[A-Z0-9][A-Z0-9._-]{0,63}$`;
- `price_cents` : entier **strict** (`strict=True` : `"89.99"` ou `89.99` sont refusés), de 0 à
  100 000 000 (borne anti-erreur de saisie);
- `specs` : au plus 50 clés de 1 à 60 caractères, au plus 10 000 caractères en JSON, valeurs simples
  (texte, nombre, booléen, liste);
- `extra="forbid"` et `str_strip_whitespace=True` : champs inconnus refusés, espaces superflus retirés.

### Modification partielle (PATCH)

`ProductUpdate` a tous ses champs facultatifs. Le service utilise
`data.model_dump(exclude_unset=True)` : seuls les champs **effectivement envoyés** sont modifiés.

| Envoi | Effet |
|---|---|
| Champ absent | Inchangé |
| `"description_fr": null` | Efface la description (champ facultatif) |
| `"name_fr": null` | 422 : un champ obligatoire ne peut pas être mis à `null` (`_required_fields_not_null`) |

[`update_product()`](../../api/app/services/catalog_admin_service.py#L110) vérifie la marque seulement
si elle **change** : un produit dont la marque a été désactivée reste modifiable tant qu'on ne lui
réattribue pas une marque désactivée.

### Désactivation, jamais de suppression

`DELETE /admin/products/{id}` met `is_active = false`. Le produit disparaît du catalogue public (404)
mais reste en base, car les stocks, les mouvements et les futures commandes y font référence. On peut
le réactiver par un PATCH `{"is_active": true}`.

`admin_view()` construit la réponse admin : la fiche publique (`catalog_service.product_detail`)
plus `brand_id`, `is_active`, `created_at`, `updated_at`.

## 4.3 Images

Deux façons d'ajouter une image :

### Par URL (`POST …/images`)

[`ImageCreate`](../../api/app/schemas/catalog.py) valide l'URL avec `_check_image_url` : **https
seulement**, hôte avec un point, pas d'identifiants (`https://user:pass@…`), pas de caractères de
contrôle, 500 caractères au plus. [`add_image()`](../../api/app/services/catalog_admin_service.py#L130)
place l'image en dernière position si aucune n'est fournie (`max(position) + 1`).

### Par téléversement (`POST …/images/upload`)

Le corps de la requête est **le fichier brut** (pas de formulaire multipart), avec
`Content-Type: image/jpeg|png|webp`. Les textes de remplacement passent en paramètres d'URL.

```mermaid
sequenceDiagram
    participant A as Admin (web)
    participant R as Routeur
    participant B as _image_body
    participant S as upload_image
    participant V as validate_image
    participant ST as Stockage
    participant DB as PostgreSQL

    A->>R: POST …/images/upload (octets du fichier)
    R->>B: lecture du corps
    B->>B: refuse si Content-Length > limite<br/>puis compte les octets reçus
    R->>S: upload_image(db, id, data, declared_type…)
    S->>DB: produit existe ? (sinon 404, avant tout traitement)
    S->>V: taille, signature, type déclaré, dimensions
    S->>ST: save("products/{id}/{uuid}.jpg") → URL https
    S->>DB: add_image(url)
    alt échec en base
        S->>ST: delete(url) (pas de fichier orphelin)
    end
    R-->>A: 201 ImageOut
```

**[`_image_body()`](../../api/app/api/v1/routers/admin_catalog.py#L125)** lit le corps par morceaux et
s'arrête dès que la limite (`IMAGE_MAX_BYTES`, 5 Mio) est dépassée : un fichier de 2 Go n'est jamais
chargé entièrement en mémoire.

**[`validate_image()`](../../api/app/services/image_validation.py#L92)** n'utilise **aucune
bibliothèque de décodage** (rien n'est décodé, donc aucune faille de décodeur exploitable) :

1. fichier non vide et pas trop lourd (413);
2. **type réel** d'après les premiers octets ([`detect()`](../../api/app/services/image_validation.py#L79)) :
   `FF D8 FF` = JPEG, `89 50 4E 47…` = PNG, `RIFF….WEBP` = WebP. Tout le reste (SVG qui peut contenir
   du script, GIF, HTML, PDF, exécutable) → 415;
3. le `Content-Type` déclaré doit correspondre au type réel (415 `image_type_mismatch`) : un fichier
   HTML renommé en `.jpg` est refusé;
4. **dimensions** lues dans l'en-tête de l'image (`_png_size`, `_webp_size`, `_jpeg_size`), au plus
   6000 pixels par côté. Cela bloque les « bombes de décompression » : quelques Ko sur disque mais
   des Go en mémoire une fois décodés.

Le **nom du fichier** est généré par le serveur (`products/{produit}/{uuid}.{ext}`), jamais repris du
client : pas de traversée de répertoire (`../../`) ni d'écrasement.

### Le stockage (`image_storage.py`)

L'interface [`ImageStorage`](../../api/app/services/image_storage.py#L40) a deux méthodes, `save` et
`delete`. [`get_image_storage()`](../../api/app/services/image_storage.py#L183) choisit l'implémentation
selon `IMAGE_STORAGE_BACKEND` et est injectée dans la route par `Depends`, ce qui permet aux tests de
la remplacer.

| Implémentation | Comportement |
|---|---|
| `DisabledStorage` (défaut) | `save` lève 503 `image_storage_not_configured` : utiliser une URL https en attendant |
| `MemoryStorage` (tests) | Garde les octets dans un dictionnaire, renvoie `https://images.test.invalid/…` |
| `CloudinaryStorage` | Envoi signé à l'API HTTPS de Cloudinary, sans SDK |

L'API ne garde **aucun fichier** : le disque de Render est effacé à chaque déploiement, et la base
gratuite de Neon n'est pas faite pour des images.

**Cloudinary en détail** :

- la signature ([`cloudinary_signature()`](../../api/app/services/image_storage.py#L85)) est un SHA-256
  des paramètres triés `nom=valeur&…` suivis du secret, comme le décrit la documentation de
  Cloudinary; le secret n'est jamais envoyé;
- `overwrite=false` et `allowed_formats=jpg,png,webp` : Cloudinary refuse lui aussi un autre format;
- l'URL renvoyée est vérifiée : elle doit commencer par `https://res.cloudinary.com/<notre compte>/…`;
- toute erreur réseau devient un 503 `image_storage_unavailable`, sans aucun secret dans le message;
- `delete` ne fait rien pour une URL externe (`public_id_from_url` renvoie `None`), et une erreur de
  suppression est journalisée mais pas propagée.

### Suppression d'une image

[`delete_image()`](../../api/app/services/catalog_admin_service.py#L177) vérifie que l'image appartient
bien au produit du chemin (sinon 404), supprime la ligne, **puis** le fichier dans le stockage.

## 4.4 Catégories

- [`create_category()`](../../api/app/services/catalog_admin_service.py#L204) vérifie que le parent
  existe.
- [`update_category()`](../../api/app/services/catalog_admin_service.py#L214) : `parent_id: null`
  place la catégorie à la racine. Un déplacement qui créerait une boucle est refusé par le
  **déclencheur SQL** `categories_prevent_cycle`, que `_commit` traduit en 422 `category_cycle`.
- [`delete_category()`](../../api/app/services/catalog_admin_service.py#L226) est la seule vraie
  suppression du catalogue, et seulement pour une catégorie **vide** : 409 si elle a des
  sous-catégories ou des produits. Si un produit y est ajouté entre la vérification et la
  suppression, la clé étrangère `RESTRICT` refuse et le service renvoie aussi 409.

## 4.5 Marques

Même principe que les produits : création, modification partielle, et `DELETE` qui **désactive**.
Une marque désactivée ne peut plus être attribuée à un produit (`_check_brand` → 422
`brand_inactive`), mais les produits qui l'ont déjà la gardent. La liste est triée sans tenir compte
de la casse (`lower(name)`).
