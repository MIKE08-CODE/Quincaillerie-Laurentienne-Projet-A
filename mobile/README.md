# mobile — Application mobile

Application mobile client bilingue (langue de l'appareil, français par défaut) de Quincaillerie
Laurentienne. Au L1, elle se connecte à l'API et affiche la liste des produits, avec navigation par
catégorie (A-CAT-01 : « navigation par catégorie fonctionnelle sur le web et le mobile »).

**Stack :** React Native 0.88 + Expo SDK 58 (React 19.3), TypeScript ; tests Jest (`jest-expo`) et
React Native Testing Library.

> **Écart à consigner (ADR-003)** : Expo SDK 58 impose React 19, alors que l'application web reste sur
> React 18 comme l'exige le cahier. Les deux applications ne partagent pas de code React; seul le
> contrat de l'API est commun.

## Fonctionnalités L1

| Élément | Détail |
|---|---|
| Liste des produits | `GET /products` (20 par page, tri par nom), bouton « Charger plus », rafraîchissement par glissement |
| Catégories | Puces des catégories de premier niveau (`GET /categories`), filtre `category_id` (sous-catégories incluses par l'API) |
| États | Indicateur de chargement, message d'erreur (réseau ou API) avec « Réessayer », liste vide |
| Prix | Cents → dollars canadiens localisés (`19,99 $` / `$19.99`) |

## Session (L2, ADR-010)

L'API propose un mode « client natif » : le jeton de rafraîchissement est échangé dans le corps JSON,
jamais en cookie ([ADR-010](../docs/adr/0010-session-clients-natifs.md)). Côté API : implémenté et
testé ; **intégration dans l'application à réaliser**.

| Étape | Appel | À faire dans l'application |
|---|---|---|
| Connexion | `POST /auth/login` avec `{"email", "password", "client": "native"}` | Garder `access_token` **en mémoire** ; enregistrer `refresh_token` avec `expo-secure-store` |
| Rafraîchissement | `POST /auth/refresh` avec `{"refresh_token": "…"}` | Sur une réponse 401 `invalid_token`, rafraîchir une fois puis rejouer la requête ; **remplacer** le jeton stocké (rotation : l'ancien ne fonctionne plus) |
| Lancement de l'app | `POST /auth/refresh` avec le jeton stocké | Restaurer la session ; si 401 `invalid_refresh_token`, effacer le jeton et afficher la connexion |
| Déconnexion | `POST /auth/logout` avec `{"refresh_token": "…"}` | Effacer le jeton du stockage sécurisé, puis oublier le jeton d'accès |

- Ne **jamais** écrire le jeton de rafraîchissement dans `AsyncStorage`, les journaux ou un message d'erreur.
- Une session dure au plus 30 jours ; une réinitialisation du mot de passe la ferme sur tous les appareils.
- Un jeton déjà utilisé qui revient est considéré comme volé : l'API ferme toutes les sessions du compte.

## Configuration de l'URL de l'API par environnement

L'URL est lue dans `EXPO_PUBLIC_API_BASE_URL` au moment du bundle (préfixe `/api/v1` inclus). Copier
`.env.example` en `.env.development` (utilisé par `expo start`) et `.env.production` (build de
production). Ces fichiers ne sont pas versionnés.

| Cible | Valeur |
|---|---|
| Émulateur Android | `http://10.0.2.2:8000/api/v1` |
| Appareil réel (même Wi-Fi) | `http://<IP-du-poste>:8000/api/v1` (lancer l'API avec `--host 0.0.0.0`) |
| API déployée | `https://<hôte-de-l-api>/api/v1` — **à compléter après le déploiement** |

Défaut sans configuration : `http://localhost:8000/api/v1`. Les variables `EXPO_PUBLIC_*` sont publiques :
n'y mettez jamais de secret.

## Lancer

```bash
cd mobile
npm ci
cp .env.example .env.development   # puis ajuster EXPO_PUBLIC_API_BASE_URL
npx expo start                     # QR code pour Expo Go, ou touche « a » pour l'émulateur Android
```

## Contrôles

```bash
npm run typecheck                                   # TypeScript
npm test                                            # Jest (fetch simulé)
API_INTEGRATION_URL=http://localhost:8000/api/v1 npm test -- api.integration   # contre une API réelle
npx expo export --platform android --output-dir /tmp/expo-export               # bundle de production
```

Le workflow `mobile-ci` exécute les types, les tests, le bundle Android et `npm run audit:check`.

**Audit ciblé, sans exception globale** (`scripts/audit-check.mjs`) : le contrôle échoue sur toute
vulnérabilité élevée ou critique et sur tout avis non documenté. Deux avis **modérés** sont tolérés
nommément, jusqu'au **2026-12-21** (date de réévaluation obligatoire) : `minimatch` GHSA-g3hv-75wg-m249
et `minimatch` GHSA-c859-jr93-m5j4, présents dans l'outillage en ligne de commande d'Expo et de Jest, qui
n'est pas embarqué dans l'application installée. Réévaluation du 2026-11-21 : aucune version d'Expo SDK
58 ne les corrige ; npm ne propose qu'une rétrogradation vers Expo 52 ou des montées majeures de `glob`
et `minimatch` dans les dépendances d'Expo, écartées sans validation.

Réévaluation du 2026-12-02 (avis publiés le 2026-12-01) :

- `cross-spawn` GHSA-ghv9-86vm-4v8m (**critique**, injection de commande sous Windows) : **corrigé**, 7.0.6 →
  7.1.2 dans la plage déjà déclarée par Expo et Jest (`^7.0.x`), sans montée majeure ni `npm audit fix --force`.
- `glob` GHSA-qxr8-q827-836c (modéré) : seule la version majeure 14.0.6 le corrige, et Jest 30.5.2 (dernière
  version) exige `glob ^13.0.6` ; ajouté aux exceptions nommées, avec la même date de réévaluation. Il ne
  touche que l'outillage de test (dépendance de développement).
- `node-forge` GHSA-w73w-hhm4-q25p (faible) : **corrigé**, 1.4.3 → 1.4.4 dans la plage déclarée par Expo
  (`^1.4.0`).
- `minimatch` GHSA-c859-jr93-m5j4 (modéré) : corrigé seulement en 11.0.8 (majeure) ; les versions installées
  (9.0.9, 10.2.6) sont les dernières de leur branche, exigées par Expo et Jest ; ajouté aux exceptions nommées.

Réévaluation du 2026-12-09 (issue #142, avis `glob` GHSA-c6wh-w8c3-cv3g publié le 2026-12-04, corrigé en
14.0.6) : **corrigé**. `overrides.glob: ^14.0.6` dans `package.json` impose glob 14 à tout l'outillage Jest
(`@jest/*`, `jest-config`, `jest-runtime`, `test-exclude` 6 et 7). Cela corrige aussi GHSA-3g3m-2fjr-6pw4 et
GHSA-qxr8-q827-836c, retirés des exceptions. Non-régression : ESLint, types, Jest (15 tests, avec et sans
couverture), bundle Android et audit. Seuls les deux avis `minimatch` restent tolérés.

Compatibilité de l'override (même date) : glob 14 n'a plus d'API à rappel. `test-exclude@6`, tiré par
`babel-jest@29` → `babel-plugin-istanbul@6` de `@react-native/jest-preset`, ne se chargeait plus
(`ERR_INVALID_ARG_TYPE`). Cette chaîne n'est pas utilisée aujourd'hui, car `jest-expo` la remplace par
`babel-jest` 30. `overrides.test-exclude: ^7.0.2` l'aligne quand même sur la version compatible : même
point d'entrée, instrumentation `babel-plugin-istanbul@6` vérifiée. glob 14 et minimatch 11 exigent
Node 20 ou plus récent, et la CI utilise Node 22. À réexaminer à chaque montée de Jest ou d'Expo.

**Non vérifié dans ce dépôt** : exécution sur un appareil ou un émulateur (aucun émulateur dans
l'environnement de développement utilisé) ; la compilation du bundle Android et l'appel de l'API réelle
par le client HTTP de l'application sont, eux, vérifiés.

| Dossier | Rôle |
|---|---|
| `src/api/` | Client HTTP (délai maximal de 10 s) et appels du catalogue |
| `src/config.ts` | URL de l'API par environnement |
| `src/i18n/` | Textes FR/EN et formatage des prix |
| `src/screens/` | Écrans |
| `src/__tests__/` | Tests |
| `assets/` | Icônes, splash |
