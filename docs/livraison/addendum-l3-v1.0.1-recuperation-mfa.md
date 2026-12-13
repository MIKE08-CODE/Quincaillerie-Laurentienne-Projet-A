# Addendum L3 — Correctif v1.0.1 : récupération MFA autorisée

Statut : **préparé, NON VALIDÉ — non fusionné, non déployé, aucune intervention sur Neon.** La
validation exige la réussite des contrôles CI (`api-ci` complet avec couverture, `security`) et une revue
indépendante (voir section 6).
Branche : `fix/mfa-recovery`. La release v1.0.0 et ses artefacts ne sont pas modifiés.

Cet addendum complète les livrables L3 sans les remplacer. Les campagnes de tests, les rapports OWASP,
les installateurs, l'APK et les preuves RAG de la v1.0.0 restent valides : la v1.0.1 ne touche ni le Web,
ni le Bureau, ni le Mobile, ni le RAG, ni les paiements, ni aucune fonctionnalité métier.

## 1. Incident

Le compte `demo-admin@example.com` (seul administrateur) ne peut plus se connecter en production :
mot de passe accepté (`/auth/login` 200), code TOTP refusé (`/auth/mfa/verify` 401, événement
`mfa_failed step=verify`).

**Diagnostic.** Le code est vérifié avec le secret de production, qui se déchiffre correctement (une
autre `MFA_ENCRYPTION_KEY` produirait une erreur 500, pas un 401) ; le défi n'était pas expiré (sinon
`invalid_mfa_token` sans `mfa_failed`) et le compte n'était pas verrouillé (sinon `account_locked`).
Le secret de l'application d'authentification n'est donc pas celui de la production. Cause aggravante :
l'émetteur TOTP était identique dans tous les environnements (« Quincaillerie Laurentienne »), si bien
que les entrées locale et de production étaient indiscernables dans Google Authenticator.

Aucune procédure de récupération n'existait (documentée comme « pas encore fait » dans
`docs/architecture/authentification.md`), et aucun autre administrateur ne peut intervenir.

## 2. Changements de la v1.0.1

| Fichier | Changement |
|---|---|
| `api/app/core/security.py` | `totp_issuer()` : « Quincaillerie Laurentienne » en production (inchangé), « Quincaillerie Laurentienne (development) » / « (test) » ailleurs. |
| `api/app/ops/mfa_recovery.py` (nouveau) | Procédure d'exploitation de récupération MFA, avec autorisation indépendante. |
| `api/app/core/security_log.py` | Événements `mfa_recovery_refused` (WARNING) et `mfa_recovery_completed`. |
| `api/app/services/audit_service.py` | Action d'audit `mfa_recovered`. |
| `api/tests/test_mfa_recovery.py` (nouveau) | Tests de la procédure et du libellé. |

Aucune migration, aucune nouvelle route, aucun changement de contrat d'API : les clients Web, Bureau et
Mobile existants restent compatibles. Les enrôlements de production existants restent valides (seul le
libellé des **nouveaux** codes QR hors production change).

## 3. Mécanisme d'autorisation indépendante

La procédure est un outil d'opérateur (`python -m app.ops.mfa_recovery`), jamais exposé par l'API. Elle
ne s'exécute que si une **approbation d'une seconde personne** est vérifiée en direct auprès de GitHub :

1. Une issue **ouverte**, étiquetée `change-request`, décrit la demande (compte, motif, sauvegarde faite).
2. Un approbateur publie dans cette issue, **sur une ligne seule**, la phrase exacte affichée par l'outil :
   `APPROUVE RECUPERATION-MFA utilisateur=<UUID du compte> issue=#<numéro>`
   ainsi que la façon dont il a vérifié l'identité du demandeur (appel vidéo, en personne…).
3. L'outil refuse si l'approbateur :
   - n'est pas dans `AUTHORIZED_APPROVERS` (liste versionnée dans le code : la modifier exige une PR
     relue sur `main`) ;
   - est l'opérateur (titulaire du `GITHUB_TOKEN`) ou l'auteur de l'issue (pas d'auto-approbation) ;
   - est un robot, a perdu son droit d'écriture sur le dépôt, ou a modifié son commentaire ;
   - a approuvé il y a plus de 24 h, ou pour un autre compte, ou pour une autre issue.
4. **Désignation des approbateurs.** La v1.0.1 est livrée avec une liste **vide** : tant qu'aucun
   approbateur n'est désigné, la procédure est refusée (`no_approver_designated`). Un approbateur n'est
   ajouté, par une PR distincte relue sur `main`, qu'après confirmation écrite (dans l'issue
   `change-request`) de son **indépendance** (ce n'est pas le demandeur ni une personne sous son
   autorité pour cette décision) et de son **habilitation** (rôle reconnu dans le projet, droit
   d'écriture sur le dépôt, compte GitHub protégé par 2FA).
5. Une approbation ne sert qu'**une fois** : l'identifiant du commentaire est consigné dans
   `audit_events`, une seconde utilisation est refusée.

## 4. Effets (une seule transaction, tout ou rien)

- Secret MFA effacé **sans être lu** (la clé de chiffrement n'est pas utilisée), MFA désactivée.
- Mot de passe remplacé (variable `MFA_RECOVERY_NEW_PASSWORD`, politique A-AUTH-03, différent de l'ancien) :
  seule la personne qui le reçoit peut faire le nouvel enrôlement.
- Toutes les sessions révoquées, jetons d'accès et défis MFA déjà émis refusés (`tokens_valid_after`),
  liens de réinitialisation en attente annulés, verrouillage remis à zéro.
- Trace : `audit_events` (issue, commentaire, approbateur, demandeur, date d'approbation) et
  `app.security` (UUID seulement). Aucun secret, mot de passe ou courriel journalisé.
- **Inchangés** : rôle, magasins, statut actif, courriel vérifié.

À la connexion suivante, l'API renvoie `mfa_setup_required` avec un jeton limité ; toute route du
personnel ou d'administration répond **403 `mfa_required`** tant que `/mfa/setup` puis `/mfa/enable`
ne sont pas faits. La MFA reste obligatoire ; la procédure n'ouvre aucune session.

## 5. Procédure d'intervention en production (à n'exécuter qu'avec autorisation explicite)

1. Vérifier d'abord si l'entrée TOTP de production existe encore (autres appareils, autres membres).
   Lire en lecture seule `failed_login_count` et `locked_until` avant tout essai.
2. Fusionner la v1.0.1 sur `main` (PR relue, CI verte) — le script doit venir de `main`. Confirmer
   l'indépendance et l'habilitation de l'approbateur, puis le désigner par une PR distincte fusionnée.
3. Sauvegarde Neon : `pg_dump --format=custom --no-owner "$DATABASE_URL" > ql-AAAAMMJJ.dump`.
4. Créer l'issue `change-request` ; exécuter la **vérification seule** pour obtenir la phrase attendue :
   Terminal sans historique partagé, poste de confiance, depuis `api/` (même règles que
   `procedure-comptes-demo.md`, section B) :
   ```bash
   read -rs DATABASE_URL && export DATABASE_URL                 # chaîne Neon saisie, jamais écrite
   read -rs GITHUB_TOKEN && export GITHUB_TOKEN                 # jeton à lecture seule du dépôt
   read -rs MFA_RECOVERY_NEW_PASSWORD && export MFA_RECOVERY_NEW_PASSWORD   # gestionnaire de mots de passe
   export APP_ENV=production EMAIL_BACKEND=disabled
   export SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')"
   export MFA_ENCRYPTION_KEY="$(python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())')"
   python -m app.ops.mfa_recovery --courriel demo-admin@example.com --issue <n> --allow-production
   ```
   (Les clés `SECRET_KEY`/`MFA_ENCRYPTION_KEY` temporaires ne servent qu'à satisfaire la configuration :
   l'outil ne signe aucun jeton et ne déchiffre aucun secret.)
5. L'approbateur vérifie l'identité du demandeur hors bande, puis publie la phrase dans l'issue.
6. Relancer la vérification (doit afficher « VÉRIFICATION SEULE : tout est conforme »), puis la même
   commande avec `--executer`.
7. `unset` toutes les variables. Se connecter sur le Web avec le nouveau mot de passe, vérifier le 403
   `mfa_required` sur `/admin`, s'enrôler (entrée « Quincaillerie Laurentienne » sans suffixe),
   vérifier l'accès administratif, se déconnecter puis se reconnecter avec un code.
8. Consigner dans l'issue : sortie de l'outil (sans secret), contrôle de `audit_events`, résultat.
   Fermer l'issue.

## 6. Résultats des tests

Local (13 déc. 2026, base `127.0.0.1:5433`, Python 3.12.10) :

| Contrôle | Résultat |
|---|---|
| `pytest tests/test_mfa.py tests/test_mfa_recovery.py` | **45 réussis**, 0 échec (100 s) |
| `ruff check .` / `ruff format --check .` | Aucun constat / 177 fichiers conformes |
| `bandit -r app` | Aucun constat |
| Suite API complète avec couverture | **Campagne locale INACHEVÉE** : interrompue sans résultat exploitable ; aucune conclusion n'en est tirée |

`tests/test_mfa_recovery.py` couvre la révocation des sessions, le refus de l'ancien mot de passe et des
anciens jetons, le 403 `mfa_required` avant enrôlement, 14 cas de refus d'autorisation, l'usage unique,
l'absence de secrets dans les traces et la garde production.

La suite API complète, la couverture et les contrôles de sécurité sont confiés à GitHub Actions
(`api-ci`, `security`) sur la PR v1.0.1 ; leurs résultats y sont consignés. Le correctif n'est
considéré comme validé qu'après leur réussite **et** une revue indépendante.

## 7. Risques résiduels

| Risque | Traitement |
|---|---|
| Une personne détenant directement l'URL Neon peut modifier la base hors de toute procédure | Inhérent ; la procédure est la seule voie sanctionnée. Accès Neon limité au responsable ; la trace GitHub + `audit_events` rend tout écart visible. |
| Le propriétaire du dépôt pourrait ajouter un faux approbateur | La liste `AUTHORIZED_APPROVERS` est dans le code : la modifier exige une PR relue et fusionnée sur `main` protégée. |
| Fenêtre entre la récupération et le nouvel enrôlement | Pas d'accès privilégié possible (403) ; seul le détenteur du nouveau mot de passe peut s'enrôler. Faire l'enrôlement immédiatement. |
| Indisponibilité de GitHub | La procédure refuse (aucun mode dégradé) : reporter l'intervention. |
| Aucun approbateur désigné à la livraison | Procédure refusée tant qu'une PR de désignation n'est pas fusionnée ; prévoir deux approbateurs pour éviter un point de blocage. |
