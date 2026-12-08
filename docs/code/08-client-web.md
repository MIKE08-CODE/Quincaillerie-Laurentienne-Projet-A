# 8. Application web

Exigences couvertes : A-CAT-01 à 03 (catalogue, fiche, recherche), A-AUTH-01 à 06 (compte, session,
MFA du personnel), A-ORD-01 à 07 (panier, paiement, suivi), A-PCK-01 (code QR de cueillette),
A-ADM-01 (produits), A-PRV-01 (profil, confidentialité), ENF-10 (bilinguisme).

> État décrit : refonte visuelle selon les maquettes v2, branche `feature/133-barre-filtres-catalogue`
> (commit `3fc1a66`, qui contient aussi `feature/132-refonte-visuelle-web`). Les chemins ci-dessous sont
> relatifs à `web/`.

**Pile :** React 18, Vite, TypeScript, React Router 7, i18next, Stripe.js, `qrcode`. Tests : Vitest et
Testing Library. Qualité : ESLint, Prettier, `tsc --noEmit`.

## 8.1 Organisation des dossiers

| Dossier | Rôle | Ne fait jamais |
|---|---|---|
| [`src/api/`](../../web/src/api/) | Un module par domaine de l'API (`auth`, `catalog`, `cart`, `orders`, `admin`, `chat`) et le client HTTP commun | Garder un jeton ou un état |
| [`src/auth/`](../../web/src/auth/) | Session : jeton d'accès en mémoire, restauration, déconnexion, MFA | Écrire un jeton dans `localStorage` |
| [`src/shop/`](../../web/src/shop/) | État partagé de la boutique : magasins, panier, sélecteur de magasin, messages éphémères | Appeler `fetch` directement |
| [`src/layouts/`](../../web/src/layouts/) | Gabarits : boutique, authentification, paiement, administration | Charger des données métier |
| [`src/pages/`](../../web/src/pages/) | Une page par route | Dupliquer une règle de validation |
| [`src/components/`](../../web/src/components/) | Briques réutilisables (champs, carte produit, tiroir du panier, fil d'Ariane, assistant) | Connaître une route précise |
| [`src/validation/`](../../web/src/validation/) | Règles de saisie, copies exactes de celles de l'API | Accepter ce que l'API refuserait |
| [`src/i18n/`](../../web/src/i18n/) | Textes FR/EN, formatage des prix | Contenir du texte dans le code des pages |
| [`src/styles/`](../../web/src/styles/) | Jetons de design, base, gabarits, composants, pages | Utiliser une couleur hors des jetons |
| [`src/routes/`](../../web/src/routes/) | Table des routes et effets de navigation | |

## 8.2 Démarrage et routes

[`main.tsx`](../../web/src/main.tsx) charge les polices Geist, les styles et i18next, puis monte
[`AppRoutes`](../../web/src/routes/AppRoutes.tsx). Les fournisseurs d'état sont imbriqués dans cet ordre,
car chacun dépend du précédent :

```
AuthProvider → StoresProvider → CartProvider → ShopUiProvider → RouteEffects + Routes
```

| Gabarit | Routes |
|---|---|
| `MainLayout` (en-tête, pied de page, assistant) | `/`, `/produits`, `/produits/:id`, `/recherche`, `/magasins`, `/panier`, `/commandes`, `/commandes/:id`, `/compte`, `/confidentialite`, `*` (page 404) |
| `AuthLayout` (carte centrée sur fond vert) | `/connexion`, `/inscription`, `/verifier-courriel`, `/mot-de-passe-oublie`, `/reinitialiser-mot-de-passe`, `/compte/mfa` |
| `CheckoutLayout` (en-tête réduit, « Retour au panier ») | `/paiement` |
| `AdminLayout` (navigation latérale ; l'API réserve les données à l'administrateur avec MFA) | `/admin` |

[`RouteEffects`](../../web/src/routes/RouteEffects.tsx) s'exécute à chaque changement de page :
- il remonte en haut de la page ;
- il donne le focus à `<main id="contenu">`, pour que le lecteur d'écran reparte du contenu ;
- il annonce le titre de la page dans une zone `aria-live` ;
- il met à jour `document.title` grâce à la table `TITLES`.

## 8.3 Appels à l'API

[`api/client.ts`](../../web/src/api/client.ts) est le seul module qui appelle `fetch`.

- **URL de base :** `VITE_API_BASE_URL`, par défaut `/api/v1`. Le site et l'API sont sur la **même origine** :
  - en développement, Vite relaie `/api` vers l'API locale (`VITE_API_PROXY_TARGET`, voir [`vite.config.ts`](../../web/vite.config.ts)) ;
  - en production, [`vercel.json`](../../web/vercel.json) relaie `/api/*` vers Render.

  Il n'y a donc ni CORS ni cookie tiers.
- **Erreurs :** l'API répond `{"detail": {"code", "message"}}`. Le client lève une `ApiError(status, code)`, et les pages traduisent le `code` stable, pas le message. Une panne réseau devient `ApiError(0, "network_error")`.
- **Fonctions :**

  | Fonction | Usage |
  |---|---|
  | `getJson` | Lectures publiques ; elles peuvent être annulées par `AbortSignal` |
  | `getJsonAuth` | Lectures authentifiées |
  | `sendJson` | Écritures, avec l'en-tête optionnel `Idempotency-Key` |
  | `sendFile` | Téléversement d'image brute |

[`hooks/useApi.ts`](../../web/src/hooks/useApi.ts) relance la requête quand ses dépendances changent et
**annule la précédente**. Une réponse tardive ne remplace donc jamais une réponse plus récente. Par
exemple, quand on change vite de catégorie, seule la dernière liste s'affiche.

## 8.4 Session (A-AUTH-02)

[`auth/AuthContext.tsx`](../../web/src/auth/AuthContext.tsx) :

| Élément | Où il vit | Pourquoi |
|---|---|---|
| Jeton d'accès (15 min) | **En mémoire seulement** (état React) | Un script injecté ne peut pas le relire après un rechargement |
| Jeton de rafraîchissement | Cookie `httpOnly` posé par l'API | Le JavaScript ne le voit jamais |
| Jeton limité du personnel sans MFA | `setupToken`, en mémoire | Il ne sert qu'à `/auth/mfa/setup` et `/auth/mfa/enable` |

- **Restauration au chargement :** un seul appel à `/auth/refresh`, mémorisé dans `restoring`. Deux appels simultanés avec le même cookie seraient pris par l'API pour une réutilisation de jeton volé, et elle fermerait toutes les sessions.
- **Connexion d'un client :** `signIn` fusionne le panier invité dans le panier du compte (`/cart/merge`). Les articles refusés restent dans le panier local.
- **Personnel :** si la connexion répond `mfa_setup_required`, la page de connexion appelle `startMfaSetup` puis redirige vers `/compte/mfa`. Si elle répond `mfa_required`, la page demande le code à 6 chiffres (`/auth/mfa/verify`).

```mermaid
sequenceDiagram
    participant P as Page de connexion
    participant A as AuthContext
    participant API
    P->>API: POST /auth/login
    alt client
        API-->>P: access_token (+ cookie httpOnly)
        P->>A: signIn(token) → /auth/me, fusion du panier invité
    else personnel avec MFA
        API-->>P: mfa_required + mfa_token
        P->>API: POST /auth/mfa/verify {code}
        API-->>P: access_token (+ cookie)
    else personnel sans MFA
        API-->>P: jeton limité, mfa_setup_required
        P->>A: startMfaSetup(jeton) → /compte/mfa
    end
```

## 8.5 Validation des saisies

[`validation/rules.ts`](../../web/src/validation/rules.ts) reprend **une à une** les règles de l'API. Le
site refuse donc avant l'envoi exactement ce que l'API refuserait.

| Champ | Règle (identique à l'API) |
|---|---|
| Courriel | Règles d'`email-validator` : partie locale ≤ 64, total ≤ 254, extension en lettres, domaines réservés refusés (`localhost`, `test`, `invalid`, `local`, `onion`, `arpa`) |
| Prénom, nom | 1 à 100 caractères après retrait des espaces ; nom de produit : 1 à 200 |
| Mot de passe | Normalisation NFKC, 12 à 128 caractères, refus des mots de passe courants, d'au plus 2 caractères distincts et des mots personnels (nom, courriel, « quincaillerie », « laurentienne ») |
| Code MFA | Exactement 6 chiffres |
| Prix (admin) | 0 à 1 000 000 $, deux décimales, converti en cents |
| Image (admin) | JPEG, PNG ou WebP, 5 Mio et 6000 px au plus |

- La liste des mots de passe courants, [`common-passwords.txt`](../../web/src/validation/common-passwords.txt), est une copie exacte de celle de l'API. Un test vérifie qu'elles sont identiques. Elle est chargée seulement sur les pages qui en ont besoin (fichier séparé, environ 9,5 Ko compressé).
- [`useForm.ts`](../../web/src/validation/useForm.ts) affiche l'erreur après la sortie du champ ou à l'envoi, et donne le focus au premier champ invalide.
- [`components/Field.tsx`](../../web/src/components/Field.tsx) fournit `TextField`, `PasswordField` et `PasswordRules` (la liste des règles cochées en direct). Les erreurs sont reliées au champ par `aria-describedby`.

## 8.6 Catalogue, fiche produit, recherche

| Page | Fichier | Points clés |
|---|---|---|
| Accueil | [`HomePage.tsx`](../../web/src/pages/HomePage.tsx) | Bandeau du magasin, catégories, sélection |
| Catalogue (A-CAT-01) | [`CatalogPage.tsx`](../../web/src/pages/CatalogPage.tsx) | Filtres dans l'URL (`?categorie=`, `?tri=`, `?page=`) : un lien partagé ou le bouton Retour redonne la même liste. Arbre des catégories en accordéon avec recherche sans accents ([`CategoryTree.tsx`](../../web/src/components/CategoryTree.tsx)) |
| Fiche (A-CAT-02) | [`ProductPage.tsx`](../../web/src/pages/ProductPage.tsx) | Galerie, disponibilité par magasin, ajout au panier, question à l'assistant |
| Recherche (A-CAT-03) | [`SearchPage.tsx`](../../web/src/pages/SearchPage.tsx) | Plein texte FR/EN côté API |
| Magasins | [`StoresPage.tsx`](../../web/src/pages/StoresPage.tsx) | Adresse, heures, état d'ouverture |

Les prix arrivent **en cents entiers**. [`i18n/format.ts`](../../web/src/i18n/format.ts) les affiche en
dollars canadiens selon la langue (`19,99 $` ou `$19.99`). Le site ne calcule jamais un prix en virgule
flottante.

## 8.7 Magasin de cueillette

- [`shop/StoresContext.tsx`](../../web/src/shop/StoresContext.tsx) charge `/stores` une fois et mémorise le magasin préféré sur l'appareil (`ql.store`). Ce n'est pas un renseignement personnel.
- [`shop/ShopUi.tsx`](../../web/src/shop/ShopUi.tsx) expose `openStoreChooser()` et `notify()`.
  - Le **sélecteur de magasin** est une feuille accessible (piège du focus, Échap, retour du focus). Les magasins ouverts sont listés en premier, et chacun affiche son adresse et ses heures.
  - Après un changement, un message indique si des articles du panier ne sont pas offerts dans le nouveau magasin, avec un lien « Voir le panier ».
- [`StoreSummary.tsx`](../../web/src/components/StoreSummary.tsx) (panier, paiement) et [`StoreBand.tsx`](../../web/src/components/StoreBand.tsx) (bandeau) ouvrent ce même sélecteur. Le site n'a qu'**une** façon de changer de magasin.

## 8.8 Panier (A-ORD-01, A-ORD-02)

[`shop/CartContext.tsx`](../../web/src/shop/CartContext.tsx) fournit **un seul panier** à tout le site
(en-tête, tiroir, fiche, page panier, paiement) :

| Utilisateur | Panier | Montants |
|---|---|---|
| Client connecté | Serveur (`/cart`) | Calculés par l'API |
| Visiteur, personnel | Local ([`guestCart.ts`](../../web/src/pages/cart/guestCart.ts), `localStorage` `ql.guestCart`), synchronisé entre onglets | Indicatifs ; l'API recalcule |

- Les limites sont les mêmes que celles de l'API (RA-A-07) : 20 unités par produit, 50 lignes.
- `setStore` renvoie `true` quand des articles ne sont pas offerts dans le nouveau magasin.
- Le tiroir ([`CartDrawer.tsx`](../../web/src/components/CartDrawer.tsx)) utilise [`useDialog`](../../web/src/hooks/useDialog.ts) : piège du focus, Échap, défilement bloqué, focus rendu à l'élément d'origine.

## 8.9 Paiement (A-ORD-03) et suivi (A-ORD-07, A-PCK-01)

```mermaid
sequenceDiagram
    participant C as CheckoutPage
    participant API
    participant S as Stripe.js
    C->>API: POST /checkout (Idempotency-Key)
    API-->>C: commande pending_payment, client_secret, taxes, expires_at
    C->>S: confirmCardPayment(client_secret, carte)
    S-->>C: paiement accepté
    C->>C: navigate(/commandes/:id)
    Note over API: webhook Stripe signé → commande « paid »
    C->>API: GET /orders/:id toutes les 2 s (60 s au plus)
```

- **Idempotence :** la clé de tentative est gardée pour l'onglet (`sessionStorage` `ql.checkout.<client>`). Un double clic ou un rechargement réutilise la même clé, donc la même commande côté API.
- **Réservation :** l'API réserve le stock pour une durée limitée. La page affiche un **compte à rebours** jusqu'à `expires_at`.
- **Carte :** [`PaymentForm.tsx`](../../web/src/pages/cart/PaymentForm.tsx) utilise le champ carte de Stripe. Le numéro de carte ne passe jamais par notre code ni par notre API. Mode **test** seulement (ADR-012).
- **Confirmation :** [`useOrderConfirmation.ts`](../../web/src/pages/orders/useOrderConfirmation.ts) interroge la commande toutes les 2 s, pendant 60 s au plus, jusqu'à ce que le webhook l'ait passée à `paid`.
- **Code QR :** [`OrdersPages.tsx`](../../web/src/pages/orders/OrdersPages.tsx) affiche la liste, le détail et la chronologie des statuts. Une fois la commande **prête**, le code QR est **produit dans le navigateur** à partir du jeton signé (`/orders/:id/pickup-qr`). Aucun service tiers ne le voit, et il n'est ni stocké ni journalisé.
- **Sécurité (CSP) :** `vercel.json` autorise seulement Stripe (`js.stripe.com`, `api.stripe.com`) comme origine externe pour les scripts, les cadres et les connexions.

## 8.10 Compte, MFA et administration

| Page | Fichier | Rôle |
|---|---|---|
| Inscription (A-AUTH-01) | [`RegisterPage.tsx`](../../web/src/pages/auth/RegisterPage.tsx) | Validation stricte, consentement obligatoire, puis écran « courriel envoyé » avec les 3 étapes suivantes et un lien pour renvoyer le courriel. La réponse est identique que le courriel existe ou non |
| Vérification du courriel | [`VerifyEmailPage.tsx`](../../web/src/pages/auth/VerifyEmailPage.tsx) | Lien reçu par courriel (Brevo) |
| Mot de passe (A-AUTH-04) | [`PasswordPages.tsx`](../../web/src/pages/auth/PasswordPages.tsx) | Demande (réponse neutre) et réinitialisation |
| Compte (A-PRV-01) | [`AccountPage.tsx`](../../web/src/pages/auth/AccountPage.tsx), [`ProfileForm.tsx`](../../web/src/pages/auth/ProfileForm.tsx) | Le bouton Enregistrer reste inactif tant que rien n'a changé, et un avertissement signale les modifications non enregistrées |
| MFA du personnel (A-AUTH-06) | [`MfaSetupPage.tsx`](../../web/src/pages/auth/MfaSetupPage.tsx) | Clé TOTP, puis premier code. La page n'affiche **pas encore de code QR** : la clé se saisit à la main. Le bureau, lui, affiche un QR (chapitre 10) |
| Administration (A-ADM-01) | [`AdminProductsPage.tsx`](../../web/src/pages/admin/AdminProductsPage.tsx) | Noms, prix (aperçu formaté avant l'envoi), activation, images (URL ou téléversement validé). L'API exige un administrateur avec MFA ; sinon la page affiche le refus traduit (`mfa_required`, `insufficient_role`) |

## 8.11 Assistant « Conseiller Laurentien »

[`ChatWidget.tsx`](../../web/src/components/ChatWidget.tsx), monté par `MainLayout`, utilise
[`api/chat.ts`](../../web/src/api/chat.ts) :
- l'historique dure le temps de la session de l'onglet (`sessionStorage`) et n'est lié à aucun compte ;
- chaque réponse affiche ses sources, plus deux boutons de rétroaction (`/chat/feedback`) ;
- un rappel visible demande de ne saisir aucun renseignement personnel ;
- la fiche produit peut poser une question directement (`askAdvisor`).

## 8.12 Langue, design et accessibilité

- **Langue (ENF-10) :** français par défaut, choix mémorisé (`ql.language`), attribut `lang` mis à jour ([`i18n/index.ts`](../../web/src/i18n/index.ts)). Les fichiers `fr/common.json` et `en/common.json` ont exactement les mêmes clés.
- **Design :** les jetons sont dans [`styles/tokens.css`](../../web/src/styles/tokens.css) : le vert du logo `#1E4D3B`, l'encre `#16191A` et un fond papier chaud. L'effet verre est réservé aux surfaces posées sur le vert. Les styles sont rangés en `base`, `layout`, `components` et `pages`.
- **Responsive :** sur mobile, la recherche et le magasin passent sur leurs propres lignes dans l'en-tête, et le nom de la marque est masqué sous 480 px.
- **Accessibilité :**
  - fil d'Ariane sur toutes les pages internes, avec `aria-current` ([`Breadcrumb.tsx`](../../web/src/components/Breadcrumb.tsx)) ;
  - messages d'état en `role="status"` ;
  - focus visible ;
  - fenêtres modales accessibles au clavier.

## 8.13 Tests et qualité

| Commande | Contrôle |
|---|---|
| `npm run lint` | ESLint (règles React Hooks comprises) |
| `npm run typecheck` | TypeScript strict |
| `npm test` | Vitest et Testing Library, sous jsdom (`src/test/setup.ts` : français, `scrollTo` simulé) |
| `npm run build` | `tsc` puis `vite build` |

Les tests visent le comportement visible :
- les erreurs sont reliées à leur champ (`toHaveAccessibleDescription`) et le focus va au premier champ invalide ;
- la fusion du panier à la connexion ;
- l'idempotence du paiement ;
- l'attente de confirmation de la commande ;
- le sélecteur de magasin ;
- la **parité des règles de validation** avec l'API (cas de courriel et de mot de passe recoupés avec la politique Python).
