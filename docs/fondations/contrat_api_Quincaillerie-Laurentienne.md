# Contrat d'API — Quincaillerie Laurentienne (Projet A)

|  |  |
| :---- | :---- |
| **Livrable** | L1 — Fondations (cible applicative `v0.1.0`) |
| **Auteur** | \[à compléter\] |
| **Version de l'API** | `v1` |
| **Version documentaire** | `1.3` — 21 novembre 2026 |
| **Statut** | Contrat cible L1 ; conformité au code et déploiement à vérifier |
| **Sources** | Cahier des charges — Projet A (Quincaillerie Laurentienne) : A.7, A.4, A.5, A.6, A.11, section 4 et section 5 (ENF) |

**Portée :** contrat cible de **toute l’API du Projet A (L1, L2 et L3)**, livré documentairement en L1. Le jalon n’indique pas que la route est implémentée. Les champs, méthodes et codes proposés au-delà de la liste indicative A.7 sont des **propositions contractuelles à approuver**.

**Contenu :** 1\. Informations générales · 2\. Sécurité · 3\. En-têtes HTTP · 4\. Pagination, tri et filtres · 5\. Limitation de débit · 6\. Format des erreurs · 7\. Routes contractuelles (L1) · 8\. Schémas et types · 9\. Exemples · 10\. Routes contractuelles cibles (L2 et L3).

**Colonne « Source » :** **CC** \= demandé par le cahier des charges (avec l'exigence). **Proposé** \= valeur choisie par l'équipe, que le cahier des charges ne précise pas; à valider.

FastAPI peut exposer `/docs` (Swagger UI), `/redoc` et `/openapi.json` selon la configuration. **Ce document décrit le contrat visé, et non une preuve de déploiement ou de conformité du code.** La spécification OpenAPI exportée depuis l'API réellement exécutée fera foi pour les endpoints implémentés ; tout écart doit être consigné et résolu avant validation.

---

## 1\. Informations générales

| Sujet | Valeur | Source |
| :---- | :---- | :---- |
| Style d'API | REST, versionnée | CC (section 4\) |
| Préfixe de toutes les routes | `/api/v1` | CC (A.7) |
| Protocole | HTTPS uniquement | CC (ENF-03) |
| Format des données | **JSON** (`application/json; charset=utf-8`). **XML non pris en charge.** | CC (FastAPI \+ Pydantic, section 4.1) |
| Format des envois de fichiers | `multipart/form-data` (images produit, seule exception) | CC (A-ADM-01) |
| Cadre de l'API | FastAPI, Python 3.11+, validation Pydantic | CC (section 4.1) |
| Documentation | `/docs`, `/redoc`, `/openapi.json` | CC (section 4.1) |
| Identifiants | UUID | CC (A.6) |
| Montants | Entiers en cents (`price_cents`), jamais de nombre à virgule flottante | CC (RA-A-04) |
| Dates et heures | ISO 8601, en UTC (ex. `2026-11-20T14:30:00Z`) | Proposé |
| Langues | Champs de texte bilingues `*_fr` et `*_en`; le client choisit | CC (ENF-10, A.6) |
| CORS | Limité aux origines connues | CC (ENF-03) |
| Performance visée | Médiane \< 300 ms en lecture; première réponse de l'agent \< 8 s | CC (ENF-07) |
| Collections | Collections potentiellement volumineuses paginées ; exceptions bornées documentées au §4.2 | CC (ENF-07), modalités proposées |

---

## 2\. Sécurité

### 2.1 Authentification

| Élément | Règle | Source |
| :---- | :---- | :---- |
| Jeton d'accès | JWT, durée de vie de 15 minutes maximum, envoyé dans `Authorization: Bearer <jeton>` | CC (A-AUTH-02) |
| Jeton de rafraîchissement | Cookie `HttpOnly`, `Secure`, `SameSite` pour le Web ; révocation à la déconnexion. Rotation, protection CSRF et stratégie native Mobile/Bureau à vérifier/valider. | CC (A-AUTH-02) + précisions proposées |
| Mot de passe | 12 caractères minimum, vérifié contre une liste de mots de passe courants, haché en Argon2id | CC (A-AUTH-03, ENF-02) |
| Verrouillage | Blocage progressif après des échecs répétés | CC (A-AUTH-07, ENF-05) |
| MFA (TOTP) | Mesure cible pour le personnel et les administrateurs, prévue pour L3 ; non présumée implémentée en L1 | CC (A-AUTH-06) |
| Message d'échec de connexion | Identique que le courriel existe ou non (aucune énumération d'utilisateurs) | CC (A-AUTH-04) |

### 2.2 Autorisation

| Rôle | Accès |
| :---- | :---- |
| Visiteur | Routes publiques : catalogue, recherche, magasins, disponibilité, agent, création de compte |
| Client | Routes publiques \+ panier, commandes, profil, vie privée (ses propres ressources seulement) |
| Commis | Routes `/staff/*` de **son** magasin |
| Gérant | Routes du commis \+ réception, approbation des ajustements, rapports du magasin |
| Administrateur | Routes `/admin/*` |
| Stripe (système) | `POST /webhooks/stripe` seulement, avec signature valide |

| Situation | Réponse | Source |
| :---- | :---- | :---- |
| Jeton absent, invalide ou expiré | 401 | CC (A-AUTH-02) |
| Rôle insuffisant | 403 | CC (ENF-04) |
| Ressource d'un autre utilisateur (IDOR) | 404 | CC (A-D4) |
| Commis d'un autre magasin | 403 ou 404 | CC (A-D4) |

---

## 3\. En-têtes HTTP

### 3.1 En-têtes de requête

| En-tête | Valeur | Obligatoire | Routes | Source |
| :---- | :---- | :---- | :---- | :---- |
| `Authorization` | `Bearer <jeton d'accès>` | Oui | Toutes les routes protégées | CC (A-AUTH-02) |
| `Content-Type` | `application/json` | Oui, si la requête a un corps | `POST`, `PUT` | CC |
| `Content-Type` | `multipart/form-data` | Oui | Téléversement d'images | CC (A-ADM-01) |
| `Accept` | `application/json` | Recommandé | Toutes | CC |
| `Cookie` | `refresh_token=<jeton>` | Oui | `/auth/refresh`, `/auth/logout` | CC (A-AUTH-02) |
| `Stripe-Signature` | Signature du webhook | Oui | `POST /webhooks/stripe` (L2) | CC (A-ORD-05) |

### 3.2 En-têtes de réponse

| En-tête | Valeur | Routes | Source |
| :---- | :---- | :---- | :---- |
| `Content-Type` | `application/json; charset=utf-8` | Toutes (sauf 204\) | CC |
| `Set-Cookie` | `refresh_token=<jeton>; HttpOnly; Secure; SameSite=<valeur à confirmer>; Path=/api/v1/auth` | `/auth/login`, `/auth/refresh` | CC (A-AUTH-02) |
| `X-Request-ID` | Identifiant unique de la requête, le même que dans les journaux | Toutes | Proposé (ENF-13 exige un identifiant de requête dans les journaux) |
| `Retry-After` | Nombre de secondes avant de réessayer | Réponses 429 | Proposé |
| `X-RateLimit-Limit` | Nombre de requêtes autorisées dans la fenêtre | Routes à débit limité | Proposé |
| `X-RateLimit-Remaining` | Requêtes restantes dans la fenêtre | Routes à débit limité | Proposé |
| `X-RateLimit-Reset` | Secondes avant la réinitialisation de la fenêtre | Routes à débit limité | Proposé |
| `Cache-Control` | `no-store` | Réponses d'authentification | Proposé |
| `Strict-Transport-Security` | HSTS | Toutes | CC (ENF-03) |
| `X-Content-Type-Options` | `nosniff` | Toutes | CC (ENF-03) |
| `Referrer-Policy` | Politique de référent | Toutes | CC (ENF-03) |

La `Content-Security-Policy` s'applique à l'application web (ENF-03). Les attributs exacts `SameSite`, `Path` et éventuellement `Domain` du cookie, la rotation/révocation des jetons et la protection CSRF des requêtes authentifiées par cookie restent à confirmer. Sur Mobile et Bureau, prévoir un stockage sécurisé natif des secrets, sans supposer l'usage du cookie navigateur. Les en-têtes listés ici sont contractuels, **pas attestés sur l'API en cours d'exécution**.

---

## 4\. Pagination, tri et filtres

Les collections potentiellement volumineuses sont paginées (A-CAT-01, ENF-07). Les exceptions bornées sont explicitées au §4.2.

### 4.1 Paramètres de requête

| Paramètre | Type | Défaut | Contraintes | Source |
| :---- | :---- | :---- | :---- | :---- |
| `page` | integer | 1 | ≥ 1 | CC (A-CAT-01) |
| `size` | integer | 20 | de 1 à **50** | CC (maximum de 50, A-CAT-01); défaut proposé |
| `sort` | string | `newest` | `price_asc`, `price_desc`, `name_asc`, `name_desc`, `newest` | CC (tri par prix, nom ou nouveauté); valeurs proposées |
| `category_id` | UUID | aucun | catégorie existante | CC (navigation par catégorie) |
| `q` | string | obligatoire sur `/search` | au moins 1 caractère | CC (A-CAT-03) |

Une valeur hors limites (`size=100`, `page=0`) renvoie une erreur **422**.

### 4.2 Corps de réponse paginé

```json
{
  "items": [],
  "page": 1,
  "size": 20,
  "total": 152
}
```

| Champ | Type | Description |
| :---- | :---- | :---- |
| `items` | array | Éléments de la page |
| `page` | integer | Numéro de la page courante |
| `size` | integer | Nombre d'éléments demandés par page |
| `total` | integer | Nombre total d'éléments correspondant à la requête |

Exceptions contractuelles : `GET /categories` (arbre de catégories) et `GET /stores` (magasins) peuvent renvoyer une liste complète non paginée, sous réserve de limites raisonnables et de vérification dans l’OpenAPI réel. Les 3 magasins concernent les données initiales L1, et non une limite permanente du système.

---

## 5\. Limitation de débit

Le cahier des charges exige une limitation sur la connexion, l'inscription, la réinitialisation du mot de passe et l'agent conversationnel (ENF-05), mais ne donne de valeur que pour la connexion. Les autres limites sont proposées et à valider.

| Route | Limite | Clé de comptage | Source |
| :---- | :---- | :---- | :---- |
| `POST /auth/login` (échecs) | 5 échecs consécutifs : blocage de 15 minutes | Compte | CC (exemple de A-AUTH-07) |
| `POST /auth/login` | 10 requêtes par minute | Adresse IP | Proposé |
| `POST /auth/register` | 5 requêtes par heure | Adresse IP | Proposé |
| `POST /auth/verify-email` | 10 requêtes par heure | Adresse IP | Proposé |
| `POST /auth/password/forgot` | 3 requêtes par heure | Adresse IP et courriel | Proposé |
| `POST /auth/password/reset` | 5 requêtes par heure | Adresse IP | Proposé |
| `POST /chat/messages` (L2) | 20 requêtes par minute | Adresse IP | Proposé |
| Autres routes publiques (lecture) | 120 requêtes par minute | Adresse IP | Proposé |
| Routes authentifiées | 300 requêtes par minute | Utilisateur | Proposé |

**Comportement en cas de dépassement :** réponse **429** avec le corps `ErrorOut` (code `rate_limited`) et l'en-tête `Retry-After`. Le webhook Stripe ne doit pas dépendre d’une liste d’IP comme unique contrôle : la signature doit être vérifiée sur le corps brut avant tout traitement métier (A-ORD-05). Des limites de taille, des délais d’attente, une protection contre les abus et l’idempotence restent nécessaires. Les seuils proposés dans ce tableau ne sont **pas réputés actifs** sans vérification de configuration et tests.

---

## 6\. Format des erreurs

### 6.1 Modèle d'erreur général : `ErrorOut` (cible contractuelle)

| Champ | Type | Obligatoire | Description |
| :---- | :---- | :---- | :---- |
| `code` | string | Oui | Code stable lisible par une machine (voir 6.3) |
| `message` | string | Oui | Message lisible; générique pour les erreurs d'authentification |
| `details` | object ou null | Non | Informations additionnelles, sans donnée sensible |
| `request_id` | string | Oui | Identifiant de la requête, le même que `X-Request-ID` |

### 6.2 Erreur de validation : `ValidationErrorOut` (422, cible contractuelle)

| Champ | Type | Obligatoire | Description |
| :---- | :---- | :---- | :---- |
| `code` | string | Oui | Toujours `validation_error` |
| `message` | string | Oui | Message général |
| `errors` | array de `FieldError` | Oui | Une entrée par champ invalide |
| `request_id` | string | Oui | Identifiant de la requête |

`FieldError` : `field` (string, ex. `body.email`), `message` (string), `type` (string, ex. `value_error`). **Attention :** FastAPI/Pydantic renvoie par défaut les erreurs 422 dans `detail`. Le format `ValidationErrorOut` exige un traitement personnalisé ; sa présence doit être vérifiée dans le code et dans `/openapi.json`.

### 6.3 Codes HTTP et codes d'erreur

| HTTP | `code` | Signification | Exemple dans le projet |
| :---- | :---- | :---- | :---- |
| 200 |  | Succès avec corps | `GET /products` |
| 201 |  | Ressource créée | `POST /auth/register`, `POST /admin/products` |
| 202 |  | Demande acceptée | `POST /auth/password/forgot` |
| 204 |  | Succès sans corps | `POST /auth/logout`, `POST /auth/password/reset` |
| 400 | `bad_request` | Requête invalide ou jeton à usage unique invalide | Jeton de réinitialisation déjà utilisé |
| 401 | `unauthorized` | Authentification absente ou invalide | Jeton expiré ou révoqué |
| 403 | `forbidden` | Rôle insuffisant | Client sur une route `/admin/*` |
| 404 | `not_found` | Ressource inexistante ou d'un autre utilisateur | `GET /products/{id}` inconnu |
| 409 | `conflict` | Conflit avec l'état actuel | SKU ou courriel déjà utilisé |
| 413 | `payload_too_large` | Fichier trop volumineux | Image trop grande |
| 415 | `unsupported_media_type` | Type de fichier refusé | Fichier non image |
| 422 | `validation_error` | Données invalides | Mot de passe de moins de 12 caractères |
| 429 | `rate_limited` | Trop de requêtes | Trop d'échecs de connexion |
| 500 | `internal_error` | Erreur interne; message générique, jamais de trace d'exécution |  |

Les erreurs d'authentification ont un message identique, que le courriel existe ou non (A-AUTH-04, ENF-01).

---

## 7\. Routes contractuelles (L1)

Portée de L1 d’après A.11 : A-AUTH-01 à 05 et 07, A-CAT-01 à 03, A-ADM-01, données d’amorçage. **Les tableaux ci-dessous sont des engagements documentaires, pas un inventaire vérifié des routes en production.** Les méthodes, chemins et schémas devront être comparés à l’OpenAPI généré.

### 7.1 Authentification

| Route | Accès | Exigences | Requête | Succès | Erreurs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| `POST /auth/register` | Public | A-AUTH-01, A-AUTH-03 | `RegisterIn` | 201 `UserOut` | 409, 422, 429 |
| `POST /auth/login` | Public | A-AUTH-02, A-AUTH-07 | `LoginIn` (`client` : `web` par défaut ou `native`, ADR-010) | 200 `TokenOut` \+ cookie de rafraîchissement (web) ; `refresh_token` dans le corps, sans cookie (natif) | 401, 422, 429 |
| `POST /auth/refresh` | Cookie de rafraîchissement (web) ou jeton dans le corps (natif) | A-AUTH-02 | (cookie) ou `{"refresh_token"}` | 200 `TokenOut` \+ nouveau cookie (web) ; nouveau `refresh_token` dans le corps (natif) | 401, 422 |
| `POST /auth/logout` | Connecté | A-AUTH-02 | (aucune) ou `{"refresh_token"}` (natif) | 204, jeton de rafraîchissement révoqué | 401, 422 |
| `POST /auth/password/forgot` | Public | A-AUTH-04 | `ForgotPasswordIn` | 202, même réponse que le courriel existe ou non | 422, 429 |
| `POST /auth/password/reset` | Public | A-AUTH-03, A-AUTH-04 | `ResetPasswordIn` | 204 | 400, 422, 429 |

### 7.2 Catalogue et recherche

| Route | Accès | Exigences | Requête | Succès | Erreurs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| `GET /products` | Public | A-CAT-01 | `page`, `size`, `sort`, `category_id` | 200 `Page[ProductSummary]` | 422, 429 |
| `GET /products/{id}` | Public | A-CAT-02 | (aucune) | 200 `ProductDetail` | 404, 422, 429 |
| `GET /products/{id}/availability` | Public | A-CAT-02 | (aucune) | 200 liste de `StoreAvailability` | 404, 422, 429 |
| `GET /categories` | Public | A-CAT-01 | (aucune) | 200 liste de `CategoryNode` | 429 |
| `GET /search` | Public | A-CAT-03 | `q`, `page`, `size` | 200 `Page[ProductSummary]` | 422, 429 |
| `GET /stores` | Public | A-CAT-02 | (aucune) | 200 liste de `StoreOut` | 429 |

### 7.3 Administration des produits

| Route | Accès | Exigences | Requête | Succès | Erreurs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| `GET /admin/products` | Administrateur | A-ADM-01 | `page`, `size` | 200 `Page[ProductAdminOut]` | 401, 403, 422 |
| `POST /admin/products` | Administrateur | A-ADM-01 | `ProductCreate` | 201 `ProductAdminOut` | 401, 403, 409, 422 |
| `GET /admin/products/{id}` | Administrateur | A-ADM-01 | (aucune) | 200 `ProductAdminOut` | 401, 403, 404 |
| `PUT /admin/products/{id}` | Administrateur | A-ADM-01 | `ProductUpdate` | 200 `ProductAdminOut` | 401, 403, 404, 409, 422 |
| `DELETE /admin/products/{id}` | Administrateur | A-ADM-01 | (aucune) | 204, désactive le produit (`is_active`) | 401, 403, 404 |

### 7.4 Santé

| Route | Accès | Exigences | Succès |
| :---- | :---- | :---- | :---- |
| `GET /health` | Public | ENF-13 | 200 `HealthOut` |

### 7.5 Routes complémentaires proposées pour satisfaire une exigence de L1

La liste A.7 est indicative et doit être raffinée par l’équipe. Les opérations suivantes sont proposées pour couvrir des besoins L1 non détaillés dans la liste de routes ; leur implémentation n’est pas attestée :

| Route | Accès | Exigence | Requête | Succès | Erreurs |
| :---- | :---- | :---- | :---- | :---- | :---- |
| `POST /auth/verify-email` | Public | A-AUTH-01 | `VerifyEmailIn` | 204 | 400, 422, 429 |
| `POST /admin/products/{id}/images` | Administrateur | A-ADM-01 | fichier (multipart) | 201 `ImageOut` | 401, 403, 404, 413, 415 |
| `/admin/categories` (CRUD à préciser) | Administrateur | A-ADM-01 | Méthodes, schémas et statuts à définir | À définir | 401, 403, 404, 422 (prévisionnel) |

---

## 8\. Schémas et types

Types JSON : `string`, `integer`, `boolean`, `object`, `array`. Formats : `uuid`, `email`, `date-time`.

### 8.1 Schémas communs

| Schéma | Champ | Type | Obligatoire | Contraintes |
| :---- | :---- | :---- | :---- | :---- |
| `Page[T]` | `items` | array de `T` | Oui |  |
|  | `page` | integer | Oui | ≥ 1 |
|  | `size` | integer | Oui | de 1 à 50 |
|  | `total` | integer | Oui | ≥ 0 |
| `ErrorOut` | `code` | string | Oui |  |
|  | `message` | string | Oui |  |
|  | `details` | object ou null | Non |  |
|  | `request_id` | string | Oui |  |
| `ValidationErrorOut` | `code` | string | Oui | `validation_error` |
|  | `message` | string | Oui |  |
|  | `errors` | array de `FieldError` | Oui |  |
|  | `request_id` | string | Oui |  |
| `FieldError` | `field` | string | Oui |  |
|  | `message` | string | Oui |  |
|  | `type` | string | Oui |  |
| `HealthOut` | `status` | string | Oui | `ok` |

### 8.2 Authentification

| Schéma | Champ | Type | Obligatoire | Contraintes |
| :---- | :---- | :---- | :---- | :---- |
| `RegisterIn` | `email` | string (email) | Oui | courriel valide, unique sans tenir compte de la casse |
|  | `password` | string | Oui | 12 caractères minimum, absent des mots de passe courants |
|  | `first_name` | string | Oui | 1 à 100 caractères |
|  | `last_name` | string | Oui | 1 à 100 caractères |
|  | `language` | string | Non | `fr` (défaut) ou `en` |
|  | `privacy_consent` | boolean | Oui | doit être `true` |
| `UserOut` | `id` | string (uuid) | Oui |  |
|  | `email` | string (email) | Oui |  |
|  | `first_name` | string | Oui |  |
|  | `last_name` | string | Oui |  |
|  | `language` | string | Oui | `fr` ou `en` |
|  | `email_verified` | boolean | Oui |  |
| `VerifyEmailIn` | `token` | string | Oui |  |
| `LoginIn` | `email` | string (email) | Oui |  |
|  | `password` | string | Oui |  |
| `TokenOut` | `access_token` | string (JWT) | Oui |  |
|  | `token_type` | string | Oui | `bearer` |
|  | `expires_in` | integer | Oui | secondes, 900 au maximum |
| `ForgotPasswordIn` | `email` | string (email) | Oui |  |
| `ResetPasswordIn` | `token` | string | Oui | usage unique, valable 30 minutes |
|  | `new_password` | string | Oui | 12 caractères minimum |

### 8.3 Catalogue

| Schéma | Champ | Type | Obligatoire | Contraintes |
| :---- | :---- | :---- | :---- | :---- |
| `ProductSummary` | `id` | string (uuid) | Oui |  |
|  | `sku` | string | Oui | unique |
|  | `name_fr`, `name_en` | string | Oui |  |
|  | `brand` | string ou null | Non |  |
|  | `price_cents` | integer | Oui | ≥ 0 |
|  | `main_image_url` | string ou null | Non |  |
|  | `category_id` | string (uuid) ou null | Non |  |
| `ProductDetail` | champs de `ProductSummary` |  |  |  |
|  | `description_fr`, `description_en` | string ou null | Non |  |
|  | `specs` | object | Oui | caractéristiques techniques (JSONB) |
|  | `images` | array de `ImageOut` | Oui |  |
|  | `availability` | array de `StoreAvailability` | Oui |  |
| `ImageOut` | `id` | string (uuid) | Oui |  |
|  | `url` | string | Oui |  |
|  | `alt_fr`, `alt_en` | string ou null | Non |  |
|  | `position` | integer | Oui |  |
| `StoreAvailability` | `store_id` | string (uuid) | Oui |  |
|  | `store_name` | string | Oui |  |
|  | `status` | string | Oui | `in_stock`, `low_stock`, `out_of_stock` |
| `CategoryNode` | `id` | string (uuid) | Oui |  |
|  | `slug` | string | Oui |  |
|  | `name_fr`, `name_en` | string | Oui |  |
|  | `children` | array de `CategoryNode` | Oui |  |
| `StoreOut` | `id` | string (uuid) | Oui |  |
|  | `name`, `address` | string | Oui |  |
|  | `phone` | string ou null | Non |  |
|  | `opening_hours` | object | Oui |  |

La disponibilité est calculée à partir des stocks réels; la réponse publique ne donne que le statut, jamais les quantités (A-CAT-02).

### 8.4 Administration

| Schéma | Champ | Type | Obligatoire | Contraintes |
| :---- | :---- | :---- | :---- | :---- |
| `ProductCreate` | `sku` | string | Oui | 1 à 64 caractères, unique |
|  | `name_fr`, `name_en` | string | Oui | non vide |
|  | `description_fr`, `description_en` | string ou null | Non |  |
|  | `brand` | string ou null | Non |  |
|  | `price_cents` | integer | Oui | ≥ 0 |
|  | `specs` | object | Non | `{}` par défaut |
|  | `category_id` | string (uuid) ou null | Non |  |
|  | `is_active` | boolean | Non | `true` par défaut |
| `ProductUpdate` | mêmes champs que `ProductCreate` |  | Non | tous facultatifs |
| `ProductAdminOut` | champs de `ProductDetail` |  |  |  |
|  | `is_active` | boolean | Oui |  |

Aucun schéma de réponse **ne doit** contenir `password_hash`, `mfa_secret` ni `pickup_token_hash`. La conformité des modèles de sortie réels reste à vérifier. Pour `ProductUpdate`, le document conserve le `PUT` proposé, mais des champs tous facultatifs correspondent à une sémantique de modification partielle : **décision ouverte** entre `PUT` complet (champs obligatoires) et `PATCH` partiel. Ne pas changer la méthode sans validation.

---

## 9\. Exemples contractuels — à comparer aux réponses réelles

### 9.1 Inscription

Requête : `POST /api/v1/auth/register`

```json
{
  "email": "marie.tremblay@example.com",
  "password": "un-mot-de-passe-solide-2026",
  "first_name": "Marie",
  "last_name": "Tremblay",
  "language": "fr",
  "privacy_consent": true
}
```

Réponse : `201 Created`

```json
{
  "id": "3f1c2e4a-8b5d-4c7e-9a10-2d6f5b8c1e34",
  "email": "marie.tremblay@example.com",
  "first_name": "Marie",
  "last_name": "Tremblay",
  "language": "fr",
  "email_verified": false
}
```

### 9.2 Connexion

Requête : `POST /api/v1/auth/login`

```json
{ "email": "marie.tremblay@example.com", "password": "un-mot-de-passe-solide-2026" }
```

Réponse : `200 OK`, avec l'en-tête `Set-Cookie: refresh_token=...; HttpOnly; Secure; ...`

```json
{ "access_token": "<jwt>", "token_type": "bearer", "expires_in": 900 }
```

### 9.3 Liste de produits

Requête : `GET /api/v1/products?page=1&size=20&sort=price_asc`

Réponse : `200 OK`

```json
{
  "items": [
    {
      "id": "b7a9c1d2-4e3f-4a5b-8c6d-7e8f9a0b1c2d",
      "sku": "PERC-18V-001",
      "name_fr": "Perceuse sans fil 18 V",
      "name_en": "18 V cordless drill",
      "brand": "ExempleMarque",
      "price_cents": 8999,
      "main_image_url": "https://exemple.invalid/images/perc-18v-001.jpg",
      "category_id": "c0d1e2f3-a4b5-4c6d-9e7f-8a9b0c1d2e3f"
    }
  ],
  "page": 1,
  "size": 20,
  "total": 152
}
```

### 9.4 Disponibilité d'un produit

Requête : `GET /api/v1/products/b7a9c1d2-4e3f-4a5b-8c6d-7e8f9a0b1c2d/availability`

Réponse : `200 OK`

```json
[
  { "store_id": "11111111-1111-4111-8111-111111111111", "store_name": "Saint-Jérôme", "status": "in_stock" },
  { "store_id": "22222222-2222-4222-8222-222222222222", "store_name": "Sainte-Agathe-des-Monts", "status": "low_stock" },
  { "store_id": "33333333-3333-4333-8333-333333333333", "store_name": "Mont-Tremblant", "status": "out_of_stock" }
]
```

### 9.5 Erreur de validation

Réponse : `422 Unprocessable Entity`

```json
{
  "code": "validation_error",
  "message": "Les données envoyées sont invalides.",
  "errors": [
    { "field": "body.password", "message": "Le mot de passe doit contenir au moins 12 caractères.", "type": "string_too_short" }
  ],
  "request_id": "9d2f6c1a-7b3e-4f8a-a1c5-0e4d3b2a1f90"
}
```

### 9.6 Ressource introuvable

Réponse : `404 Not Found`

```json
{
  "code": "not_found",
  "message": "Ressource introuvable.",
  "details": null,
  "request_id": "5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"
}
```

### 9.7 Trop de requêtes

Réponse : `429 Too Many Requests`, avec `Retry-After: 900`

```json
{
  "code": "rate_limited",
  "message": "Trop de tentatives. Réessayez plus tard.",
  "details": { "retry_after_seconds": 900 },
  "request_id": "7c8d9e0f-1a2b-4c3d-9e4f-5a6b7c8d9e0f"
}
```

---

## 10\. Routes contractuelles cibles (L2 et L3)

Elles proviennent de la liste A.7. Les jalons suivent la portée de L2 et de L3 de A.11. **Ces routes font partie du contrat cible global et sont prévisionnelles : elles ne doivent pas être présentées comme disponibles.**

### 10.1 Prévues pour L2 (transactions et RAG)

| Route | Accès | Exigences | Objet |
| :---- | :---- | :---- | :---- |
| `GET/PUT /cart` | Client | A-ORD-01, A-ORD-02 | Panier côté serveur et magasin de cueillette — **implémenté** (#70) |
| `POST /cart/items`, `DELETE /cart/items/{id}` | Client | A-ORD-01, RA-A-07 | Ajouter ou retirer un article (quantité de 1 à 20\) — **implémenté**, plus `PATCH /cart/items/{id}` (#70) |
| `POST /cart/merge` | Client | A-ORD-01 | Fusion du panier invité à la connexion — **implémenté** (#71) |
| `POST /checkout` | Client | A-ORD-03, A-ORD-04 | Recalcul des prix, réservation du stock, intention de paiement — **implémenté** (#73) : aucun corps, 201 `CheckoutOut` (montants, `client_secret`, `expires_at` = +15 min), 403 courriel non vérifié, 409 `insufficient_stock`, 422 `empty_cart`/`store_required`/`product_inactive`, 503 |
| `POST /webhooks/stripe` | Stripe seulement | A-ORD-05, A-ORD-06 | Confirmation de paiement; en-tête `Stripe-Signature` vérifié; traitement idempotent — **implémenté** (#73, partie 1; ADR-012) : 400 `invalid_signature`, 413, 503 si non configuré; réponse `{received, outcome}` |
| `GET /orders`, `GET /orders/{id}` | Client (propriétaire) | A-ORD-07 | Historique et détail des commandes — **implémenté** (#74) ; autre client → 404 |


## Routes du clavardage L2

| Route | Acces | Exigence | Objet |
| --- | --- | --- | --- |
| `POST /chat/messages` (L2) | 20 requêtes par minute | Adresse IP | Proposé |
| `POST /chat/messages`, `POST /chat/feedback` | Public (débit limité) | section 7, A.9 | Agent « Conseiller Laurentien » et rétroaction |
| `POST /chat/messages` | `ChatMessageIn` | 200 `ChatMessageOut` | 422, 429, 503 | Réponse fondée sur la base documentaire; absence de réponse fiable signalée — **implémenté** (#96), public, 10 par minute |
| `POST /chat/feedback` | `ChatFeedbackIn` | **204** (sans corps) | 404, **409**, 422, 429 | Retour utilisateur, aucune donnée personnelle superflue — **implémenté** (#96) : une seule rétroaction par message |
