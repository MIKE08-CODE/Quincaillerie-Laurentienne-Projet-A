# 1. Socle de l'API

Le socle est tout ce qui ne dépend d'aucune fonctionnalité précise : démarrage de l'application,
configuration, format des erreurs, connexion à la base, limitation de débit, journal de sécurité et
dépendances d'autorisation.

| Fichier | Rôle |
|---|---|
| [`app/main.py`](../../api/app/main.py) | Assemble l'application (middlewares, gestionnaires d'erreurs, routeurs) |
| [`app/core/config.py`](../../api/app/core/config.py) | Lit et valide la configuration (variables d'environnement, `.env`) |
| [`app/core/errors.py`](../../api/app/core/errors.py) | Exceptions métier et leur code HTTP |
| [`app/db/base.py`](../../api/app/db/base.py), [`app/db/session.py`](../../api/app/db/session.py) | Classe de base des modèles, connexion PostgreSQL, session par requête |
| [`app/core/rate_limit.py`](../../api/app/core/rate_limit.py) | Limitation de débit par adresse IP |
| [`app/core/security_log.py`](../../api/app/core/security_log.py) | Journal des événements de sécurité |
| [`app/api/deps.py`](../../api/app/api/deps.py) | Dépendances d'authentification et d'autorisation (voir [chapitre 2](02-authentification.md#8-autorisation--rôles-mfa-et-magasins)) |

## 1.1 Démarrage : `create_app()`

[`create_app()`](../../api/app/main.py#L122) construit l'application FastAPI, dans cet ordre :

1. **Charge la configuration** (`get_settings()`). Si une variable obligatoire manque ou est dangereuse,
   l'application refuse de démarrer (voir 1.2).
2. **Configure la journalisation** pour que les journaux `app.security` et `app.email` s'affichent.
3. **Crée l'application** avec `debug=False` : jamais de trace Python renvoyée au client.
4. **CORS** : seules les origines de `CORS_ORIGINS` peuvent appeler l'API depuis un navigateur.
   `allow_credentials=True` est indispensable pour que le navigateur joigne le cookie `ql_refresh`.
5. **Middleware `security_headers`** : ajoute à chaque réponse
   - `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`;
   - `Cache-Control: no-store` sur `/api/*` (les réponses contiennent des jetons et des données
     personnelles). `setdefault` permet à une route de fixer sa propre politique de cache;
   - `Strict-Transport-Security` (HSTS) **en production seulement** (en local on est en HTTP).
6. **Route `/health`** : renvoie `{"status": "ok"}`; l'hébergeur s'en sert pour savoir si l'API vit.
7. **Gestionnaires d'erreurs** (voir 1.3) et **limiteur de débit**.
8. **Routeurs** `auth`, `catalog`, `admin_catalog`, tous sous le préfixe `/api/v1`.

La variable `app = create_app()` en bas du fichier est ce que lance `uvicorn app.main:app`.

Les constantes `API_DESCRIPTION` et `TAGS_METADATA` ne servent qu'à la page Swagger (`/docs`) : elles
expliquent aux développeurs des clients comment tester une route protégée.

## 1.2 Configuration : `Settings`

[`Settings`](../../api/app/core/config.py#L22) est une classe **pydantic-settings** : chaque attribut
correspond à une variable d'environnement de même nom en majuscules (`secret_key` ↔ `SECRET_KEY`).
Les valeurs viennent de l'environnement, sinon du fichier `.env` à la racine du dépôt.

### Variables par thème

| Thème | Variables | Remarques |
|---|---|---|
| Obligatoires | `SECRET_KEY`, `DATABASE_URL`, `MFA_ENCRYPTION_KEY` | Sans valeur par défaut : démarrage refusé si absentes |
| Environnement | `APP_ENV` (`development`, `test`, `production`) | Change plusieurs valeurs par défaut |
| Jetons | `ACCESS_TOKEN_EXPIRE_MINUTES` (≤ 15), `REFRESH_TOKEN_EXPIRE_DAYS` (≤ 30), `SESSION_MAX_DAYS`, `REFRESH_COOKIE_SAMESITE` | `Field(le=15)` rend **impossible** un jeton d'accès de plus de 15 min |
| Liens à usage unique | `EMAIL_VERIFICATION_EXPIRE_HOURS`, `PASSWORD_RESET_EXPIRE_MINUTES` (≤ 30), `MFA_CHALLENGE_EXPIRE_MINUTES` | |
| Verrouillage | `LOGIN_MAX_FAILURES` (5), `LOGIN_LOCKOUT_MINUTES` (15) | |
| Courriels | `EMAIL_BACKEND`, `EMAIL_FROM_ADDRESS`, `BREVO_API_KEY` | Voir [chapitre 2](02-authentification.md#9-envoi-des-courriels) |
| Images | `IMAGE_STORAGE_BACKEND`, `CLOUDINARY_*`, `IMAGE_MAX_BYTES`, `IMAGE_MAX_DIMENSION` | Voir [chapitre 4](04-administration-catalogue.md) |
| Réseau | `CORS_ORIGINS`, `WEB_BASE_URL`, `CLIENT_IP_HEADER`, `RATE_LIMIT_ENABLED` | |

Les secrets sont des **`SecretStr`** : `print(settings)` affiche `**********`. Pour lire la vraie
valeur, il faut appeler explicitement `.get_secret_value()`, ce qui rend les fuites accidentelles
dans les journaux très improbables.

### Valeurs « effectives »

Deux propriétés choisissent un comportement par défaut selon l'environnement quand rien n'est précisé :

| Propriété | development | test | production |
|---|---|---|---|
| `effective_email_backend` | `console` | `memory` | `disabled` |
| `effective_image_storage_backend` | `disabled` | `memory` | `disabled` |

### Validateurs : la configuration se défend elle-même

Les méthodes `@model_validator` s'exécutent après la lecture. Chacune lève une `ValueError` qui
**empêche le démarrage** :

- `_check_client_ip_header` : `CLIENT_IP_HEADER` doit être un nom d'en-tête simple, et **ni**
  `X-Forwarded-For` **ni** `Forwarded` (un client peut y écrire n'importe quoi).
- `_check_email_settings` : avec `EMAIL_BACKEND=brevo`, la clé et l'expéditeur sont obligatoires.
- `_check_image_storage_settings` : avec Cloudinary, le nom du compte, la clé et le secret sont
  obligatoires et bien formés.
- `_check_production_safety` : en production, refuse `console`/`memory` pour les courriels (les
  jetons finiraient dans les journaux), le stockage d'images en mémoire, une `SECRET_KEY` de moins de
  32 caractères ou égale à `change-me`, `*` dans CORS et la désactivation de la limitation de débit.

[`get_settings()`](../../api/app/core/config.py#L180) est décorée de `@lru_cache` : la configuration est
lue une seule fois, puis la même instance est réutilisée partout.

## 1.3 Format unique des erreurs

### Les exceptions métier

[`AppError`](../../api/app/core/errors.py#L13) porte un `code` stable, un `message` français et un
`status_code`. Chaque sous-classe fixe seulement le code HTTP :

| Classe | HTTP | Exemple de `code` |
|---|---|---|
| `AppError` | 400 | `invalid_or_expired_token` |
| `Unauthorized` | 401 | `invalid_credentials`, `invalid_token` (ajoute `WWW-Authenticate: Bearer`) |
| `Forbidden` | 403 | `mfa_required`, `insufficient_role` |
| `NotFound` | 404 | `product_not_found` |
| `Conflict` | 409 | `sku_taken`, `category_in_use` |
| `PayloadTooLarge` | 413 | `image_too_large` |
| `UnsupportedMediaType` | 415 | `unsupported_image_type` |
| `ValidationFailed` | 422 | `password_too_short`, `category_cycle` |
| `AccountLocked` | 423 | `account_locked` (avec `Retry-After`) |
| `ServiceUnavailable` | 503 | `image_storage_not_configured` |

Les services lèvent ces exceptions **sans rien savoir de HTTP**. Exemple :

```python
raise NotFound("product_not_found", "Produit introuvable.")
```

### Les trois gestionnaires de `main.py`

| Gestionnaire | Intercepte | Produit |
|---|---|---|
| `_app_error_handler` | toute `AppError` | `{"detail": {"code", "message"}}` + en-têtes éventuels |
| `_validation_error_handler` | erreurs Pydantic (422) | `code: validation_error` + liste `errors` (`field`, `reason`) |
| `_rate_limit_handler` | `RateLimitExceeded` | 429, `code: rate_limited`, `Retry-After: 60` |

Point important du gestionnaire de validation : FastAPI renvoie normalement **la valeur fautive**
dans la réponse. Un mot de passe de 2000 caractères serait alors renvoyé en clair. Le gestionnaire
ne garde donc que le chemin du champ (`body.password`) et la raison.

## 1.4 Base de données

- [`Base`](../../api/app/db/base.py) est la classe mère de tous les modèles. Elle impose une
  **convention de nommage** des contraintes (`uq_users_email`, `fk_products_brand_id_brands`…).
  Sans elle, PostgreSQL invente des noms et Alembic ne peut plus les modifier de façon fiable. Ces
  noms servent aussi à traduire une violation en erreur claire (voir `_commit` au
  [chapitre 4](04-administration-catalogue.md#41-le-point-commun--_commit)).
- [`session.py`](../../api/app/db/session.py) crée le moteur (`pool_pre_ping=True` : vérifie qu'une
  connexion est encore vivante avant de la réutiliser, utile avec Neon qui coupe les connexions
  inactives) et la fabrique `SessionLocal`.
- `get_db()` est une **dépendance FastAPI** : elle ouvre une session au début de la requête et la
  ferme toujours à la fin (`finally`), même en cas d'erreur.
- `expire_on_commit=False` : après un `commit`, les objets restent lisibles sans nouvelle requête,
  ce qui permet au routeur de sérialiser la réponse.

Les services décident eux-mêmes du `commit`; les dépôts ne font que `flush()` (obtenir un `id` sans
valider la transaction).

## 1.5 Limitation de débit par IP

[`rate_limit.py`](../../api/app/core/rate_limit.py) configure **slowapi**. Une route est limitée par
un simple décorateur :

```python
@router.post("/login")
@limiter.limit(rate_limit.LOGIN_LIMIT)   # "10/minute"
def login(request: Request, ...):        # le paramètre `request` est exigé par slowapi
```

| Constante | Limite | Routes |
|---|---|---|
| `LOGIN_LIMIT` | 10/min | `/auth/login` |
| `REGISTER_LIMIT` | 5/min | `/auth/register` |
| `PASSWORD_FORGOT_LIMIT` | 5/min | `/auth/password/forgot`, `/auth/verify-email/resend` |
| `TOKEN_SUBMIT_LIMIT` | 10/min | vérification du courriel, réinitialisation, MFA |
| `REFRESH_LIMIT` | 30/min | `/auth/refresh` |
| `PUBLIC_READ_LIMIT` | 120/min | tout le catalogue public |

**Quelle adresse IP ?** [`client_ip()`](../../api/app/core/rate_limit.py#L25) prend par défaut l'adresse
de la connexion TCP. Derrière Cloudflare (production), toutes les requêtes arrivent de Cloudflare :
on configure alors `CLIENT_IP_HEADER=cf-connecting-ip`, un en-tête que Cloudflare **écrase**. La
valeur n'est retenue que si c'est une adresse IP valide. `X-Forwarded-For` est refusé parce que les
relais y **ajoutent** des adresses : la première peut être inventée par le client pour obtenir un
nouveau compteur à chaque requête.

Limite connue : les compteurs sont en mémoire, propres à chaque processus. Avec plusieurs instances,
il faudra un stockage partagé (Redis).

Cette limite par IP est complémentaire du **verrouillage par compte** (chapitre 2) : la première
freine un robot qui essaie beaucoup de comptes, la seconde protège un compte précis.

## 1.6 Journal de sécurité

[`security_event(event, user_id, **details)`](../../api/app/core/security_log.py#L30) écrit une ligne
dans le journal `app.security` :

```
WARNING app.security event=account_locked user_id=5e32…  lock_minutes=15
```

- Niveau **WARNING** pour ce qui peut signaler une attaque : `login_failed`, `account_locked`,
  `refresh_token_reuse_detected`, `mfa_failed`.
- Niveau **INFO** pour les actions sensibles normales : `password_reset_requested`,
  `password_reset_completed`, `mfa_enabled`.
- **Jamais** de courriel, de nom, de mot de passe ni de jeton : seulement l'UUID, qui permet
  d'enquêter sans exposer la personne (Loi 25).
