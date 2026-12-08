# Documentation du code, par fonctionnalité

Ce dossier explique **comment le code fonctionne**, fonctionnalité par fonctionnalité : quels fichiers
interviennent, dans quel ordre, et pourquoi chaque choix a été fait. Il complète les documents
existants, qui décrivent plutôt le **quoi** (exigences, architecture cible, contrat d'API) :

- [`../fondations/`](../fondations/) : vision, exigences, modèle de données, contrat d'API, menaces;
- [`../architecture/`](../architecture/) : architecture C4, authentification, catalogue L1;
- [`../adr/`](../adr/) : décisions d'architecture.

> État décrit : livrable **L1** (`v0.1.0`) pour les chapitres 1 à 6. Les chapitres 8 à 10 décrivent les
> clients refondus (branches `feature/133-barre-filtres-catalogue`, `feature/refonte-mobile` et
> `feature/refonte-desktop`), chacun indiquant son état en tête.
>
> État d'origine L1 : les tables des paniers et commandes existent déjà, mais
> aucune route ne les utilise encore (prévu au L2).

## Sommaire

| # | Fonctionnalité | Ce qu'on y apprend |
|---|---|---|
| 1 | [Socle de l'API](01-socle-api.md) | Démarrage, configuration, format des erreurs, base de données, limitation de débit, en-têtes de sécurité |
| 2 | [Authentification et autorisation](02-authentification.md) | Inscription, courriel, connexion, verrouillage, jetons, réinitialisation, MFA, rôles |
| 3 | [Catalogue public](03-catalogue-public.md) | Catégories, magasins, liste de produits, fiche, disponibilité, recherche FR/EN |
| 4 | [Administration du catalogue](04-administration-catalogue.md) | CRUD produits, catégories, marques; images (URL et téléversement) |
| 5 | [Stocks et grand livre](05-stocks.md) | Inventaire par magasin, mouvements, statut de disponibilité, réconciliation |
| 6 | [Paniers, commandes et paiements (schéma)](06-commandes-schema.md) | Tables prêtes pour le L2 et leurs règles |
| 7 | [Migrations et amorçage](07-migrations-amorcage.md) | Alembic, déclencheurs SQL, données de démonstration, comptes par rôle |
| 8 | [Application web](08-client-web.md) | React + Vite : routes, session en mémoire, validation identique à l'API, magasin, panier, paiement Stripe, code QR, assistant, i18n |
| 9 | [Application mobile](09-client-mobile.md) | React Native + Expo : navigation par onglets, session native sécurisée, panier, paiement, code QR hors ligne |
| 10 | [Application de bureau](10-client-bureau.md) | Avalonia + MVVM : connexion et MFA dans le poste, préparation, cueillette (douchette, webcam, saisie), stocks, réception |
| 11 | [Tests, CI et déploiement](11-tests-ci-deploiement.md) | Suites de tests, workflows GitHub Actions, Render, Vercel |

## Vue d'ensemble

```mermaid
flowchart LR
    web["Web<br/>React + Vite"] -->|"/api/v1 (relais Vercel)"| api
    mobile["Mobile<br/>Expo"] -->|HTTPS /api/v1| api
    desktop["Bureau<br/>Avalonia"] -->|HTTPS /api/v1| api
    subgraph api["API FastAPI"]
        routers["Routeurs<br/>app/api/v1/routers"] --> deps["Dépendances<br/>app/api/deps.py"]
        routers --> services["Services<br/>app/services"]
        services --> repos["Dépôts<br/>app/repositories"]
        services --> models["Modèles<br/>app/models"]
        repos --> models
    end
    models -->|SQLAlchemy| db[("PostgreSQL 16")]
    services -->|HTTPS| brevo["Brevo<br/>(courriels)"]
    services -->|HTTPS| cloud["Cloudinary<br/>(images)"]
```

**Règle d'or : aucun client n'est cru.** Les trois applications ne font qu'afficher et envoyer des
données. Toutes les règles d'affaires (prix, stocks, droits, MFA) sont appliquées par l'API.

## L'API en couches

Chaque requête traverse les mêmes couches. Chaque couche a une seule responsabilité, ce qui permet de
tester la logique métier sans HTTP et de changer la base sans toucher aux routes.

| Couche | Dossier | Rôle | Ne fait jamais |
|---|---|---|---|
| Routeur | [`api/app/api/v1/routers/`](../../api/app/api/v1/routers/) | Lire la requête, appeler le service, poser les cookies, renvoyer la réponse | De logique métier |
| Dépendances | [`api/app/api/deps.py`](../../api/app/api/deps.py) | Authentifier, vérifier le rôle, la MFA, le magasin | D'accès aux données métier |
| Schémas | [`api/app/schemas/`](../../api/app/schemas/) | Valider les entrées et décrire les sorties (Pydantic), documenter Swagger | De requête SQL |
| Services | [`api/app/services/`](../../api/app/services/) | Règles métier, transactions (`commit`) | Connaître HTTP (ils lèvent des `AppError`) |
| Dépôts | [`api/app/repositories/`](../../api/app/repositories/) | Requêtes SQL simples et réutilisables | De règle métier |
| Modèles | [`api/app/models/`](../../api/app/models/) | Tables, colonnes, contraintes SQL | De logique applicative |
| Noyau | [`api/app/core/`](../../api/app/core/) | Configuration, cryptographie, erreurs, journalisation | Accès à la base |

### Parcours d'une requête, de bout en bout

Exemple : `GET /api/v1/admin/products?page=2` envoyé par l'administrateur.

```mermaid
sequenceDiagram
    participant C as Client
    participant M as Middlewares (main.py)
    participant R as Routeur admin_catalog
    participant D as deps.require_roles(ADMIN)
    participant S as catalog_admin_service
    participant DB as PostgreSQL

    C->>M: GET /api/v1/admin/products?page=2<br/>Authorization: Bearer <JWT>
    M->>R: CORS vérifié
    R->>D: dépendance du routeur
    D->>D: decode_jwt → user_id, mfa
    D->>DB: relit l'utilisateur (rôle, actif)
    D-->>R: User (sinon 401 / 403)
    R->>R: Pydantic valide page et size
    R->>S: list_products(db, page=2, size=20)
    S->>DB: SELECT … ORDER BY sku OFFSET 20 LIMIT 20
    S-->>R: produits + total
    R-->>M: Page[ProductAdminOut]
    M-->>C: JSON + en-têtes de sécurité (no-store, nosniff…)
```

Si une étape échoue, elle **lève une exception** (`Unauthorized`, `NotFound`, `Conflict`…) et le
gestionnaire de [`main.py`](../../api/app/main.py) la transforme en JSON au format unique :

```json
{"detail": {"code": "product_not_found", "message": "Produit introuvable."}}
```

Le `code` est stable : les clients s'en servent pour afficher un message traduit.

## Conventions à connaître avant de lire le code

| Convention | Où | Pourquoi |
|---|---|---|
| Montants en **cents entiers** (`price_cents`, `total_cents`) | Modèles, schémas, clients | Jamais d'arrondi de nombres à virgule |
| Champs bilingues `*_fr` / `*_en` | Catalogue | L'interface choisit la langue; repli sur le français |
| Identifiants `UUID` | Toutes les tables | Impossibles à deviner, contrairement à 1, 2, 3… |
| **Désactivation** plutôt que suppression (`is_active`) | Produits, marques, utilisateurs | Les stocks et commandes y font référence |
| Seules les **empreintes** des jetons sont stockées | `refresh_tokens`, `one_time_tokens`, `orders.pickup_token_hash` | Une fuite de la base ne donne aucun jeton utilisable |
| `extra="forbid"` sur les schémas d'entrée | `app/schemas/` | Un champ inattendu (`"role": "admin"`) est refusé |
| Messages identiques que le compte existe ou non | Inscription, mot de passe oublié | Empêche de deviner qui a un compte |
| Codes d'exigences (`A-AUTH-02`, `ENF-05`…) dans les commentaires | Partout | Traçabilité vers le cahier des charges ([matrice](../gestion-projet/matrice-tracabilite-l1.md)) |
