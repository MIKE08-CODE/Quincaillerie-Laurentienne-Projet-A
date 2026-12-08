# 2. Authentification et autorisation

Exigences couvertes : A-AUTH-01 (inscription, courriel), A-AUTH-02 (jetons), A-AUTH-03 (mots de
passe), A-AUTH-04 (réinitialisation), A-AUTH-05 (rôles), A-AUTH-06 (MFA), A-AUTH-07 (verrouillage).
Décisions détaillées : [`../architecture/authentification.md`](../architecture/authentification.md).

| Fichier | Rôle |
|---|---|
| [`app/api/v1/routers/auth.py`](../../api/app/api/v1/routers/auth.py) | Routes `/api/v1/auth/*`, cookie `ql_refresh` |
| [`app/services/auth_service.py`](../../api/app/services/auth_service.py) | Inscription, connexion, verrouillage, sessions, réinitialisation |
| [`app/services/mfa_service.py`](../../api/app/services/mfa_service.py) | MFA TOTP : configuration, activation, deuxième étape |
| [`app/services/password_policy.py`](../../api/app/services/password_policy.py) | Règles du mot de passe |
| [`app/services/email_service.py`](../../api/app/services/email_service.py) | Envoi des courriels |
| [`app/core/security.py`](../../api/app/core/security.py) | Cryptographie : Argon2id, JWT, SHA-256, Fernet, TOTP |
| [`app/api/deps.py`](../../api/app/api/deps.py) | Contrôle d'accès des routes |
| [`app/repositories/user_repository.py`](../../api/app/repositories/user_repository.py), [`token_repository.py`](../../api/app/repositories/token_repository.py) | Requêtes SQL |
| [`app/models/user.py`](../../api/app/models/user.py), [`auth_token.py`](../../api/app/models/auth_token.py), [`consent.py`](../../api/app/models/consent.py), [`store.py`](../../api/app/models/store.py) | Tables |
| [`app/schemas/auth.py`](../../api/app/schemas/auth.py) | Entrées et sorties |

## 1. Les données

| Table | Contenu important |
|---|---|
| `users` | `email` (unique sans tenir compte de la casse : index sur `lower(email)`), `password_hash` (Argon2id), `role`, `email_verified_at`, `is_active`, colonnes MFA (`mfa_secret_encrypted`, `mfa_enabled`, `mfa_last_used_step`), colonnes de verrouillage (`failed_login_count`, `locked_until`), `tokens_valid_after` |
| `refresh_tokens` | `token_hash` (SHA-256), `mfa_verified`, `expires_at` (7 j), `session_expires_at` (30 j, fin absolue), `revoked_at` |
| `one_time_tokens` | Liens envoyés par courriel : `purpose` (`email_verification` ou `password_reset`), `token_hash`, `expires_at`, `used_at` |
| `consents` | Preuve horodatée du consentement (`privacy`, `marketing`), `version`; jamais modifiée, un retrait remplit `revoked_at` |
| `stores`, `staff_assignments` | Magasins et affectation commis/gérant ↔ magasin |

**Rôles** ([`UserRole`](../../api/app/models/user.py)) : `client`, `clerk` (commis), `manager` (gérant),
`admin`. Le « visiteur » n'est pas stocké : c'est l'absence de jeton. `STAFF_ROLES` regroupe les trois
rôles du personnel, qui doivent utiliser la MFA. Les propriétés `is_staff`, `is_email_verified` et
`store_ids` du modèle simplifient les tests dans le reste du code.

## 2. Primitives cryptographiques (`core/security.py`)

Ce fichier ne connaît ni HTTP ni la base : il ne fait que de la cryptographie.

| Fonction | Ce qu'elle fait | Pourquoi |
|---|---|---|
| `normalize_password` | Normalisation Unicode NFKC | Un « é » tapé sur macOS et sur Windows donne les mêmes octets, donc la même empreinte |
| `hash_password` / `verify_password` | Argon2id (paramètres RFC 9106) | Hachage lent et résistant aux GPU |
| `verify_password(pwd, None)` | Vérifie contre `_DUMMY_HASH` puis renvoie `False` | Même durée qu'un vrai compte : on ne devine pas les comptes au chronomètre |
| `password_needs_rehash` | Vrai si les paramètres Argon2 ont été renforcés | L'empreinte est mise à jour à la prochaine connexion réussie |
| `generate_opaque_token` / `hash_token` | 256 bits aléatoires / SHA-256 | Jetons de rafraîchissement et liens; SHA-256 suffit pour un secret aléatoire de 256 bits |
| `create_access_token` | JWT HS256 de 15 min, avec `mfa: true/false` | **Le rôle n'est pas dans le jeton** : il est relu en base à chaque requête |
| `create_mfa_challenge_token` | JWT de 5 min, type `mfa_challenge` | Prouve que le mot de passe est bon, en attendant le code |
| `decode_jwt(token, type)` | Vérifie signature, expiration, champs requis **et type** | `algorithms=["HS256"]` refuse l'attaque `alg: none`; le type empêche d'utiliser un jeton de défi comme jeton d'accès |
| `issued_before(payload, moment)` | Compare `iat` à `tokens_valid_after`, à la seconde | Invalide d'un coup tous les jetons émis avant une réinitialisation |
| `encrypt_secret` / `decrypt_secret` | Fernet avec `MFA_ENCRYPTION_KEY` | Le secret TOTP est chiffré en base, la clé est hors de la base |
| `verify_totp(secret, code, last_step)` | Accepte le pas courant ± 1 (±30 s), refuse tout pas ≤ `last_step` | Tolère un léger décalage d'horloge; un code intercepté ne peut pas être rejoué |

## 3. Inscription et vérification du courriel

### Parcours

```mermaid
sequenceDiagram
    participant W as Web
    participant R as POST /auth/register
    participant S as auth_service.register
    participant DB as PostgreSQL
    participant E as email_service (arrière-plan)

    W->>R: email, password, noms, accept_privacy_policy: true
    R->>S: register(db, background.add_task, …)
    S->>S: validate_password (avant tout)
    S->>S: hash_password (toujours, ~100 ms)
    S->>DB: courriel déjà utilisé ?
    alt déjà utilisé
        S-->>E: planifie « tentative d'inscription » au propriétaire
    else nouveau
        S->>DB: INSERT users (role=client) + consents + one_time_token
        S->>DB: COMMIT
        S-->>E: planifie le lien de vérification
    end
    R-->>W: 202 « Si l'inscription est valide… » (même réponse dans les deux cas)
    E->>E: envoi après la réponse HTTP
```

### Points clés de [`register()`](../../api/app/services/auth_service.py#L170)

- **Le rôle est imposé à `CLIENT`** dans le code. Le schéma `RegisterRequest` a `extra="forbid"` :
  envoyer `"role": "admin"` donne une erreur 422. Le personnel est créé par un administrateur.
- **`accept_privacy_policy: Literal[True]`** : la valeur `false` est refusée par Pydantic. Le
  consentement est enregistré avec la version de la politique (`PRIVACY_POLICY_VERSION`). Le
  consentement marketing est facultatif et enregistré à part.
- **Aucune énumération des comptes.** Si le courriel existe, la réponse est identique; le propriétaire
  reçoit un courriel « Quelqu'un a essayé de créer un compte ». Pour que le **temps** de réponse ne
  trahisse rien non plus : le mot de passe est validé et haché **avant** la recherche du compte, et
  les courriels partent en **arrière-plan** (`BackgroundTasks`) après la réponse.
- **Inscriptions simultanées** avec le même courriel : l'index unique refuse la seconde
  (`IntegrityError`), qui est annulée silencieusement.
- Le paramètre `schedule` est `background.add_task` en production et une simple fonction dans les
  tests : le service reste indépendant de FastAPI.

### Jetons à usage unique

[`_create_one_time_token()`](../../api/app/services/auth_service.py#L144) invalide d'abord les anciens
jetons du même usage (un nouveau lien annule le précédent), puis stocke l'empreinte du nouveau.
[`_consume_one_time_token()`](../../api/app/services/auth_service.py#L160) le verrouille
(`SELECT … FOR UPDATE`), vérifie qu'il n'est ni utilisé ni expiré, puis remplit `used_at`.

[`verify_email()`](../../api/app/services/auth_service.py#L236) consomme le jeton et remplit
`email_verified_at`. [`resend_verification()`](../../api/app/services/auth_service.py#L245) renvoie un
lien, avec la même réponse que le compte existe ou non.

Le lien a la forme `…/verifier-courriel#token=XYZ`. Le jeton est **après le `#`** : le navigateur ne
l'envoie jamais au serveur web, il n'apparaît donc ni dans les journaux du serveur ni dans l'en-tête
`Referer`. La page web le lit dans `location.hash` (voir [chapitre 8](08-client-web.md)).

Un compte non vérifié peut se connecter mais **pas commander** : la dépendance
`require_verified_email` est prête pour la route de paiement du L2.

## 4. Politique de mot de passe

[`validate_password()`](../../api/app/services/password_policy.py#L30) applique, sur le mot de passe
**normalisé** (ce qui sera réellement haché) :

| Règle | Code d'erreur |
|---|---|
| Au moins 12 caractères | `password_too_short` |
| Au plus 128 caractères | `password_too_long` |
| Absent de la liste des mots de passe courants (`core/data/common_passwords.txt`, chargée une fois) | `password_too_common` |
| Plus de deux caractères différents (`aaaa…`, `abab…` refusés) | `password_too_simple` |
| Ne contient ni la partie locale du courriel, ni le prénom, ni le nom (≥ 3 lettres), ni « quincaillerie », ni « laurentienne » | `password_contains_personal_info` |

On n'impose **pas** de mélange majuscules/chiffres/symboles : le NIST (SP 800-63B) recommande la
longueur et le refus des mots de passe connus. Les espaces d'un mot de passe ne sont jamais retirés.

## 5. Connexion et verrouillage progressif

### Les trois résultats possibles de [`login()`](../../api/app/services/auth_service.py#L295)

```mermaid
flowchart TD
    A[POST /auth/login] --> B{Compte trouvé ?}
    B -- oui --> L{Bloqué ?}
    L -- oui --> X423[423 account_locked + Retry-After]
    L -- non --> P
    B -- non --> P[verify_password<br/>toujours exécuté]
    P --> OK{Mot de passe bon<br/>et compte actif ?}
    OK -- non --> F[Échec compté si le compte existe<br/>401 invalid_credentials]
    OK -- oui --> R[Compteur remis à 0<br/>rehash si nécessaire]
    R --> M{MFA activée ?}
    M -- oui --> C[MfaChallengeResponse<br/>mfa_token 5 min, pas de cookie]
    M -- non --> S{Personnel ?}
    S -- oui --> LIM[Session limitée 15 min<br/>mfa_setup_required: true, pas de cookie]
    S -- non --> FULL[Session complète<br/>access_token + cookie ql_refresh]
```

- La ligne de l'utilisateur est **verrouillée** (`for_update=True`) : deux tentatives simultanées ne
  peuvent pas perdre un échec du compteur.
- Pendant un blocage, **même le bon mot de passe est refusé** et il n'est même pas vérifié.
- Mauvais mot de passe, compte inexistant et compte désactivé donnent **le même message**.

### Verrouillage progressif

[`register_failed_attempt()`](../../api/app/services/auth_service.py#L275) incrémente
`failed_login_count`. Tous les 5 échecs, le compte est bloqué, et la durée double à chaque palier :

| Échecs | Blocage |
|---|---|
| 5 | 15 min |
| 10 | 30 min |
| 15 | 60 min |
| … | … jusqu'à 24 h au maximum |

Calcul : `over = échecs − 5`; si `over` est un multiple de 5, `niveau = over // 5` et
`durée = 15 min × 2^niveau`. [`ensure_not_locked()`](../../api/app/services/auth_service.py#L263) lève
`AccountLocked` (423) avec `Retry-After` en secondes. Les **codes MFA erronés comptent aussi** :
sans cela, on pourrait essayer le million de codes possibles.

## 6. Sessions : jeton d'accès et jeton de rafraîchissement

| Jeton | Durée | Où il voyage | Stockage serveur |
|---|---|---|---|
| Accès (JWT) | 15 min | `Authorization: Bearer …`, gardé **en mémoire** par le client | Aucun (signé) |
| Rafraîchissement (opaque) | 7 j, et 30 j au plus par session | Cookie `ql_refresh` : `HttpOnly`, `Secure`, `SameSite`, `Path=/api/v1/auth` | Empreinte SHA-256 |

Le cookie est posé par [`_set_refresh_cookie()`](../../api/app/api/v1/routers/auth.py#L63). `HttpOnly`
le rend illisible par JavaScript (un script injecté ne peut pas le voler). `Path=/api/v1/auth` fait
qu'il n'est envoyé qu'aux routes d'authentification.

### [`open_session()`](../../api/app/services/auth_service.py#L63)

Crée le jeton de rafraîchissement, en enregistre l'empreinte, et émet le jeton d'accès. Deux dates :
`expires_at` (7 j, repoussée à chaque rafraîchissement) et `session_expires_at` (30 j après la
connexion, **recopiée** d'un jeton au suivant). `expires_at` ne dépasse jamais `session_expires_at` :
il faut se reconnecter au moins une fois par mois.

### Rotation et détection de vol : [`refresh_session()`](../../api/app/services/auth_service.py#L95)

À chaque `POST /auth/refresh` :

1. le jeton présenté est cherché par son empreinte et **verrouillé** (deux rafraîchissements
   simultanés ne peuvent pas réussir tous les deux);
2. **s'il est déjà révoqué**, c'est qu'il a été réutilisé : quelqu'un d'autre l'a déjà échangé. Toutes
   les sessions de l'utilisateur sont alors fermées et l'événement `refresh_token_reuse_detected` est
   journalisé;
3. s'il est expiré, ou si l'utilisateur est désactivé : 401;
4. sinon, l'ancien est révoqué et une nouvelle session est ouverte avec la même fin absolue et le
   même statut `mfa_verified`.

### Déconnexion

[`logout()`](../../api/app/services/auth_service.py#L131) révoque le jeton du cookie s'il existe, et la
route efface le cookie. Elle répond toujours 204. Le jeton d'accès reste techniquement valide jusqu'à
son expiration (15 min au plus); le client doit l'oublier.

## 7. Réinitialisation du mot de passe

1. [`forgot_password()`](../../api/app/services/auth_service.py#L351) : même réponse que le courriel
   existe ou non; sinon crée un lien de 30 min (l'ancien est annulé) et l'envoie en arrière-plan.
2. [`reset_password()`](../../api/app/services/auth_service.py#L367) :
   - vérifie le jeton (verrouillé, non utilisé, non expiré) et l'utilisateur;
   - valide le nouveau mot de passe **avant** de consommer le jeton : si le mot de passe est trop
     faible (422), le lien reste utilisable pour réessayer;
   - change l'empreinte, remet le compteur d'échecs à zéro (lève le blocage);
   - marque le courriel vérifié s'il ne l'était pas (recevoir le lien le prouve);
   - **ferme toutes les sessions** : révoque tous les jetons de rafraîchissement et remplit
     `tokens_valid_after = maintenant`. `deps.py` refuse alors tout jeton d'accès émis avant, même
     s'il lui reste des minutes de validité.

## 8. Autorisation : rôles, MFA et magasins

### MFA TOTP du personnel (`mfa_service.py`)

**Première connexion** d'un commis, gérant ou administrateur :

1. `POST /auth/login` → session limitée (`mfa_setup_required: true`, jeton avec `mfa: false`, sans
   cookie).
2. `POST /auth/mfa/setup` (avec ce jeton) → [`setup()`](../../api/app/services/mfa_service.py#L29)
   génère un secret, le stocke chiffré, et renvoie le secret et l'URI `otpauth://` à afficher en code
   QR. La MFA n'est **pas encore active**.
3. `POST /auth/mfa/enable` avec un premier code → [`enable()`](../../api/app/services/mfa_service.py#L53)
   vérifie le code, active la MFA et ouvre une **session complète** (`mfa: true` + cookie).

**Connexions suivantes** :

1. `POST /auth/login` → `{"mfa_required": true, "mfa_token": …}` (5 min).
2. `POST /auth/mfa/verify` avec `mfa_token` et le code → [`verify_challenge()`](../../api/app/services/mfa_service.py#L75)
   décode le jeton de défi, refuse s'il a été émis avant une réinitialisation, vérifie le code et
   ouvre une session complète.

[`_check_code()`](../../api/app/services/mfa_service.py#L40) enregistre le pas de temps accepté dans
`mfa_last_used_step` : le même code ne peut servir qu'une fois.

### Dépendances de `deps.py`

Une route déclare ce qu'elle exige; FastAPI exécute la dépendance avant la route.

| Dépendance | Accepte | Refuse |
|---|---|---|
| *(aucune)* | Tout le monde | — |
| [`get_principal`](../../api/app/api/deps.py#L43) | Tout jeton d'accès valide, MFA faite ou non | 401 si jeton absent, invalide, expiré, utilisateur désactivé ou jeton émis avant `tokens_valid_after` |
| [`get_current_user`](../../api/app/api/deps.py#L64) | Clients; personnel **avec** MFA | 403 `mfa_required` pour le personnel sans MFA |
| [`require_roles(…)`](../../api/app/api/deps.py#L71) | Les rôles listés | 403 `insufficient_role` |
| [`require_verified_email`](../../api/app/api/deps.py#L83) | Courriel confirmé | 403 `email_not_verified` |
| [`require_store_access`](../../api/app/api/deps.py#L99) | Admin; commis/gérant affecté au `store_id` du chemin | 403 `store_access_denied` |

`get_principal` n'est utilisée que par `/mfa/setup` et `/mfa/enable`, qui doivent accepter le jeton
limité. Toutes les autres routes protégées passent par `get_current_user`.

`require_roles` est une **fabrique** : elle renvoie une nouvelle dépendance pour la liste de rôles
donnée. Exemple réel, posé sur tout un routeur :

```python
router = APIRouter(prefix="/admin", dependencies=[Depends(require_roles(UserRole.ADMIN))])
```

Ces dépendances vérifient le **rôle**. La **propriété** (« cette commande est-elle la sienne ? »)
reste à vérifier dans chaque service.

## 9. Envoi des courriels

[`email_service.py`](../../api/app/services/email_service.py) propose trois courriels (`verify`,
`already_registered`, `reset`) en FR et EN; la langue est celle du compte.

[`_deliver()`](../../api/app/services/email_service.py#L103) choisit selon `EMAIL_BACKEND` :

| Mode | Effet | Usage |
|---|---|---|
| `console` | Affiche le message (et le lien) dans le terminal | Développement : c'est là qu'on récupère les liens |
| `memory` | Ajoute à la liste `outbox` | Tests |
| `brevo` | `POST` HTTPS vers l'API de Brevo (`urllib`, délai 10 s) | Production (le SMTP sortant est bloqué sur l'offre gratuite de Render) |
| `disabled` | N'envoie rien, journalise un avertissement | Production sans fournisseur |

**Un envoi raté ne lève jamais d'exception** : ces fonctions tournent en tâche d'arrière-plan, après
la réponse, et une exception y couperait la connexion. L'échec est journalisé **sans** le lien, le
jeton, le corps ni l'adresse du destinataire.

## 10. Les routes en résumé

| Méthode et chemin | Accès | Service | Limite |
|---|---|---|---|
| `POST /auth/register` | Public | `register` | 5/min |
| `POST /auth/verify-email` | Public (jeton) | `verify_email` | 10/min |
| `POST /auth/verify-email/resend` | Public | `resend_verification` | 5/min |
| `POST /auth/login` | Public | `login` | 10/min |
| `POST /auth/refresh` | Cookie | `refresh_session` | 30/min |
| `POST /auth/logout` | Cookie | `logout` | — |
| `GET /auth/me` | `get_current_user` | — (renvoie l'utilisateur, sérialisé par `UserResponse`) | — |
| `POST /auth/password/forgot` | Public | `forgot_password` | 5/min |
| `POST /auth/password/reset` | Public (jeton) | `reset_password` | 10/min |
| `POST /auth/mfa/setup` | `get_principal` | `mfa_service.setup` | 10/min |
| `POST /auth/mfa/enable` | `get_principal` | `mfa_service.enable` | 10/min |
| `POST /auth/mfa/verify` | Public (`mfa_token`) | `mfa_service.verify_challenge` | 10/min |

[`_token_response()`](../../api/app/api/v1/routers/auth.py#L86) est le point commun des routes qui
ouvrent une session : il pose le cookie si un jeton de rafraîchissement existe, puis renvoie
`TokenResponse` (le jeton de rafraîchissement n'est **jamais** dans le corps JSON).

`UserResponse` ne contient aucun champ sensible (ni empreinte, ni secret MFA, ni compteurs).
