# 9. Application mobile (client)

Exigences couvertes : A-CAT-01 à 03, A-AUTH-01 à 04, A-ORD-01 à 03 et 07, A-PCK-01 (code QR hors
ligne), A-PRV-01, ENF-10. L'application est **réservée aux clients** : un compte du personnel est
déconnecté aussitôt.

> État décrit : refonte mobile en cours sur la branche `feature/refonte-mobile` (modifications **non
> encore commitées** au moment de la rédaction). Les chemins sont relatifs à `mobile/`.

**Pile :** React Native 0.88 et Expo SDK 58 (React 19.3), TypeScript. Modules natifs : `expo-secure-store`,
`expo-crypto`, `expo-brightness`, `expo-font` (police Geist), `@stripe/stripe-react-native`,
`react-native-qrcode-svg`. Tests : Jest (`jest-expo`) et React Native Testing Library.

> **Écart consigné (ADR-007) :** Expo SDK 58 impose React 19, alors que le web reste en React 18 comme le
> demande le cahier. Les deux applications ne partagent pas de code React. Seul le contrat de l'API est commun.

## 9.1 Organisation

| Dossier ou fichier | Rôle |
|---|---|
| [`App.tsx`](../../mobile/App.tsx) | Chargement des polices et de la langue enregistrée, puis fournisseurs d'état |
| [`src/AppShell.tsx`](../../mobile/src/AppShell.tsx) | Écran de l'onglet actif, barre d'onglets, écrans plein écran, message éphémère |
| [`src/state/Navigation.tsx`](../../mobile/src/state/Navigation.tsx) | Navigation maison : 4 onglets avec leur propre historique, plus des écrans superposés |
| [`src/state/AppContext.tsx`](../../mobile/src/state/AppContext.tsx) | État partagé : langue, session, magasin, panier, code QR en cache, messages |
| [`src/api/`](../../mobile/src/api/) | `client` (HTTP), `session` (jetons natifs), `catalog`, `commerce` (panier, paiement, commandes) |
| [`src/screens/`](../../mobile/src/screens/) | Un fichier par écran |
| [`src/components/`](../../mobile/src/components/) | `ui` (boutons, champs, puces), `layout` (en-tête, onglets, message), `ProductGrid`, `ProductTile`, `Filters`, `Sheet`, `Icon` |
| [`src/validation/`](../../mobile/src/validation/) | Règles de saisie identiques à l'API et au web |
| [`src/i18n/`](../../mobile/src/i18n/) | Textes FR/EN typés, formatage des prix, dates et heures |
| [`src/theme/tokens.ts`](../../mobile/src/theme/tokens.ts) | Jetons de design repris du web (vert `#1E4D3B`, encre `#16191A`) |
| [`src/config.ts`](../../mobile/src/config.ts) | URL de l'API et du site web, selon l'environnement |

## 9.2 Navigation

Il n'y a pas de bibliothèque de navigation : [`Navigation.tsx`](../../mobile/src/state/Navigation.tsx) suffit.

| Onglet | Écran racine | Écrans empilés |
|---|---|---|
| Accueil | `HomeScreen` | `catalog`, `search`, `product`, `profile` |
| Panier | `CartScreen` | |
| Commandes | `OrdersScreen` | `order` |
| Conseiller | `AdvisorScreen` | |

- **Écrans superposés (`Overlay`) :**
  - `auth` (connexion ou inscription, avec la **raison** affichée : payer, suivre ses commandes…) ;
  - `forgot` ;
  - `pickup` (code QR) ;
  - `checkout` ;
  - `stores` (feuille de choix du magasin).
- **Défilement conservé :** les écrans précédents d'un onglet **restent montés**, simplement masqués. Au retour, la position de défilement est conservée.
- **Android :** le bouton Retour remonte l'historique de l'onglet avant de quitter l'application.
- **Fiche produit :** la barre d'onglets se retire pour laisser la place à la barre d'achat fixe.

## 9.3 Appels à l'API et configuration

- `EXPO_PUBLIC_API_BASE_URL` est inscrite dans le bundle par Expo ([`config.ts`](../../mobile/src/config.ts)). Sans elle, l'adresse par défaut est `http://localhost:8000/api/v1`. Sur l'émulateur Android, il faut utiliser `http://10.0.2.2:8000/api/v1`. Les variables `EXPO_PUBLIC_*` sont publiques : elles ne doivent contenir aucun secret.
- [`api/client.ts`](../../mobile/src/api/client.ts) applique un délai maximal de **60 s** (`API_TIMEOUT_MS`). L'offre gratuite de Render met l'API en veille, et son réveil prend environ une minute. Comme sur le web, les erreurs deviennent des `ApiError(status, code)`.
- [`hooks/useAsync.ts`](../../mobile/src/hooks/useAsync.ts) ignore une réponse arrivée après un changement de paramètres ou le démontage de l'écran.

## 9.4 Session native (A-AUTH-02, ADR-010)

[`api/session.ts`](../../mobile/src/api/session.ts) utilise le mode `client: "native"` de l'API : le jeton
de rafraîchissement circule dans le corps JSON, jamais dans un cookie.

| Jeton | Où il vit |
|---|---|
| Accès (15 min) | Variable en mémoire du module |
| Rafraîchissement | `expo-secure-store` (Keychain sous iOS, Keystore sous Android), clé `ql-customer-refresh`. **Jamais** dans `AsyncStorage` ni dans un journal |

```mermaid
sequenceDiagram
    participant E as Écran
    participant S as session.ts
    participant API
    E->>S: signedRequest("/cart")
    S->>API: GET /cart (Bearer accès)
    API-->>S: 401 (jeton d'accès expiré)
    S->>API: POST /auth/refresh {refresh_token}
    API-->>S: nouveaux jetons (rotation)
    S->>S: remplace le jeton stocké
    S->>API: GET /cart (nouveau jeton) — rejouée une seule fois
```

- **Un seul rafraîchissement à la fois** (`refreshing` est partagé). Deux rafraîchissements simultanés seraient pris pour un vol de jeton, et l'API fermerait toutes les sessions.
- **Au lancement**, `nativeSession.restore()` retrouve la session à partir du jeton stocké.
- **Rôle :** `customer()` refuse tout rôle autre que `client`. Un compte du personnel est déconnecté avec `insufficient_role`.
- **Sans stockage sécurisé** sur l'appareil, aucune session n'est enregistrée (`secure_storage_unavailable`).

## 9.5 Panier, magasin et paiement

- **Panier unique** ([`AppContext.tsx`](../../mobile/src/state/AppContext.tsx)) :
  - client connecté : panier serveur (`/cart`) ;
  - invité : panier **en mémoire**, perdu à la fermeture de l'application, puis fusionné à la connexion (`/cart/merge`).
- **Limites :** les mêmes que l'API (`MAX_ITEM_QUANTITY = 20`, `MAX_CART_LINES = 50`).
- **Magasin de cueillette :** choisi dans la feuille [`StorePicker`](../../mobile/src/screens/StorePicker.tsx), qui affiche l'adresse et les heures du jour. Il est mémorisé (`ql-store`).
- **Paiement** ([`CheckoutScreen.tsx`](../../mobile/src/screens/CheckoutScreen.tsx)) :
  1. `POST /checkout` avec une clé d'idempotence (`expo-crypto` `randomUUID`), **réutilisée tant que le panier ne change pas**. Un double appui ou un retour arrière ne crée donc jamais deux commandes.
  2. La feuille de paiement Stripe (`initPaymentSheet`, puis `presentPaymentSheet`) encaisse la commande. L'application refuse toute clé publique qui ne commence pas par `pk_test_` : mode test seulement (ADR-012).

## 9.6 Commandes et code QR hors ligne (A-ORD-07, A-PCK-01)

- **Suivi :** `OrdersScreen` affiche une liste paginée, de la plus récente à la plus ancienne. `OrderScreen` affiche le statut, les étapes horodatées, les articles et les montants.
- **Code QR** ([`PickupScreen.tsx`](../../mobile/src/screens/PickupScreen.tsx)), montré au comptoir :
  - une fois chargé, il est **conservé dans le stockage sécurisé** (`ql-last-pickup`), avec le propriétaire, le numéro, le magasin et l'échéance. Il s'affiche donc **même sans réseau**, jusqu'à son expiration. Un test le vérifie quand l'API est injoignable ;
  - la **luminosité** de l'écran passe au maximum le temps de l'affichage, puis revient à sa valeur, pour que le lecteur du comptoir lise le code facilement ;
  - un raccourci vers le code apparaît sur l'accueil quand une commande est prête.

## 9.7 Catalogue, recherche, conseiller, compte

| Écran | Points clés |
|---|---|
| `HomeScreen` | En-tête vert : magasin, compte, langue et recherche. Raccourci vers le code QR. Barre collante de filtres et catégories. Sélection de saison avec la disponibilité dans le magasin choisi |
| `CatalogScreen` et [`Filters.tsx`](../../mobile/src/components/Filters.tsx) | Barre collante (filtres, tri, puces de catégories). Le panneau complet montre le nombre de résultats en direct (« Voir les 42 produits ») avant de valider. Seuls les filtres offerts par l'API sont proposés |
| `ProductGrid` | Deux colonnes, chargement progressif en fin de liste |
| `ProductScreen` | Grande image, disponibilité par magasin, prix et « Ajouter au panier » fixés en bas |
| `SearchScreen` | Recherche lancée après une courte pause dans la saisie |
| `AdvisorScreen` | Conseiller Laurentien : réponses avec leurs sources, question de 1 à 1000 caractères |
| `AuthScreen` | Connexion et inscription. Une seule sortie, toujours au même endroit. Le courriel saisi est conservé d'un onglet à l'autre. Au code MFA, Retour ramène au formulaire, et le 6ᵉ chiffre valide seul |
| `ProfileScreen` (A-PRV-01) | Nom, langue, consentement aux promotions, déconnexion. La politique de confidentialité s'ouvre sur le site web (`PRIVACY_URL`) |

## 9.8 Validation, langue et design

- [`validation/rules.ts`](../../mobile/src/validation/rules.ts) applique les mêmes règles que le web et l'API (§8.5) : courriel, nom, mot de passe en NFKC avec la liste des mots de passe courants de l'API, code MFA, recherche, question au conseiller. Chaque erreur est un code traduit dans les deux langues.
- **Langue :** celle de l'appareil au premier lancement, sinon le français ([`deviceLanguage`](../../mobile/src/i18n/index.ts)). Le choix est ensuite mémorisé (`ql-language`). Les textes sont typés : une clé manquante ne compile pas.
- **Design :** jetons partagés avec le web ([`tokens.ts`](../../mobile/src/theme/tokens.ts)), police Geist chargée par graisse (4 fichiers seulement). Si la police ne se charge pas, la police du système prend le relais.

## 9.9 Tests et contrôles

| Fichier | Ce qui est vérifié |
|---|---|
| `flows.test.tsx` | Validation avant tout envoi. Connexion avec fusion du panier invité. Inscription. Quantité plafonnée à 20. Code QR affiché sans réseau. Parcours de connexion (Retour, courriel conservé, MFA) |
| `nativeSession.test.ts` | Session native : seul le jeton de rafraîchissement est conservé |
| `validation.test.ts` | Parité avec l'API : NFKC, liste identique, longueurs, code MFA |
| `i18n.test.ts` | Mêmes clés en FR et en EN, aucun texte vide, formats de prix et d'heure |
| `AppLanguage.test.tsx` | Langue restaurée et changée, sélection de saison, ajout au panier depuis l'accueil |
| `config.test.ts` | URL par défaut et délai couvrant le réveil de Render |
| `api.integration.test.ts` | Appels contre une API réelle (`API_INTEGRATION_URL`), exclus par défaut |

Commandes : `npm run typecheck`, `npm test`, `npx expo export --platform android` (bundle). Le workflow
`mobile-ci` les exécute avec l'audit des dépendances (`npm run audit:check`). Les exceptions de cet audit
sont **nommées et datées** dans le README mobile.

**Non vérifié :** l'exécution sur un appareil réel ou un émulateur. Le bundle Android et les appels à
l'API, eux, sont vérifiés.
