# Preuves du 9 décembre 2026 — déploiement de l'API, exposition minimatch mobile, Node et jsdom

Relevés en lecture seule (issue #162). Aucune modification de l'API, des secrets ou de la production. Les réserves L2 restent ouvertes tant qu'elles ne sont pas démontrées.

## 1. Dernier déploiement Render réussi

Source : API GitHub Deployments (`GET /repos/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/deployments`), environnement `main - quincaillerie-laurentienne-api`, alimenté par l'intégration Render. Render ne déploie que les commits qui modifient `api/` (`render.yaml`, `autoDeploy: true`).

| Déploiement GitHub | SHA | Créé (UTC) | Statut |
|---|---|---|---|
| 8417945618 | `4c2b7b63d66f4a071ab3595f04c6cab0c7e25d4a` (#149) | 2026-12-09 17:50:28 | `in_progress` à 17:50:28, puis **`success` à 17:51:56** |
| 8416849746 | `7aa911100bce12c34f3e2a37edef9184a4cdb9c7` (#150) | 2026-12-09 17:08:27 | `success` |
| 8416506007 | `2c9a220f51ac436dc9ccb5a14a53e6b581f58351` (#130) | 2026-12-09 16:55:42 | `success` |

Contrôle à 18:45:58 UTC : `GET /health` a répondu 200 `{"status":"ok"}`.

### Comparaison du contrat OpenAPI

- **Méthode :** l'application est construite depuis `4c2b7b6` dans un worktree isolé, avec une configuration factice : `APP_ENV=development`, clé MFA éphémère générée sur place et jamais enregistrée, base injoignable non contactée. Son `openapi()` est comparé à `GET /openapi.json` en production, après sérialisation JSON canonique (clés triées).
- **Résultat :** empreintes SHA-256 canoniques **identiques** (`756f885e8d8ad031…`) ; 47 chemins et 72 schémas, sans aucune différence.
- **Limite :** entre `8022830` (v0.2.0) et `4c2b7b6`, `api/app` n'a changé que dans `rag/embeddings.py` et `seed/product_images.py`, ce qui ne modifie pas la surface de l'API. L'égalité prouve que l'instance sert le contrat de `4c2b7b6`. Elle **ne distingue pas** `4c2b7b6` d'un SHA antérieur depuis v0.2.0.

**Réserve maintenue :** l'identité exacte de l'instance servie n'est pas démontrée. `/health` n'expose pas la révision, et un retour arrière manuel dans Render ne serait pas visible ici. Une preuve complète demanderait de consulter l'onglet « Events » du service Render, ou d'ajouter l'exposition de la révision, ce qui serait une évolution de l'API soumise à autorisation.

## 2. Alertes minimatch mobiles #2 et #7

| Alerte | Avis | Gravité | Version installée | Correctif publié |
|---|---|---|---|---|
| #2 | GHSA-g3hv-75wg-m249 | modérée | 10.2.6 | 11.0.1 |
| #7 | GHSA-c859-jr93-m5j4 | modérée | 10.2.6 | 11.0.8 |

**Chaînes de dépendances** (`npm ls minimatch` sur `main` `e9f5814`) :
- `expo@58.1.1` → `@expo/fingerprint@0.22.0` → `minimatch@10.2.6` (outil en ligne de commande d'Expo, empreinte du projet natif, au moment du build) ;
- `jest-expo@58.0.16` → `babel-jest@30.5.2` → `babel-plugin-istanbul@8.0.0` → `test-exclude@7.0.2` → `minimatch@10.2.6` (couverture de tests).

**Absence du bundle distribué :** `npx expo export --platform android --source-maps` sur `e9f5814` produit 1 008 modules Metro. La carte des sources liste 990 fichiers issus de 39 paquets npm. Aucun ne provient de `minimatch`, `@expo/fingerprint`, `test-exclude`, `glob`, `brace-expansion`, `jest` ni `babel-plugin-istanbul`. minimatch est du JavaScript : il n'existe pas sous forme native dans l'APK.

**Aucune version compatible :** minimatch 10.2.6 est la dernière de la branche 10. `@expo/fingerprint` exige `^10.2.6` en 0.22.0 comme dans ses versions canaris 1.0, et `test-exclude@7` exige `^10.2.2`. Les correctifs n'existent qu'en 11.x.

**Options, à décider avant le 21 décembre 2026** (date d'expiration des exceptions de `mobile/scripts/audit-check.mjs`) :
1. **Accepter le risque et le documenter.** Les dépendances concernées servent au build et aux tests, sont absentes du bundle, et les deux avis concernent le traitement des motifs glob passés à minimatch (déni de service par amplification et `escape()` inexact). Le prolongement de l'exception demande une autorisation explicite.
2. **Surveiller Expo** : adopter la version d'Expo ou de `@expo/fingerprint` qui passera à minimatch 11. Il n'en existe aucune à ce jour.
3. **Forcer minimatch 11** par override : montée majeure, **écartée** par la décision du 9 décembre 2026.

## 3. Node et jsdom 31 (avant la fusion de #85)

| Élément | Exigence ou version |
|---|---|
| jsdom 31.0.1, `engines` | `^22.22.2 \|\| ^24.15.0 \|\| >=26.0.0` (jsdom 25 : `>=18`) |
| Vitest | `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0` |
| `web/package.json`, `engines` | `^22.13.0 \|\| >=24` |
| GitHub Actions (`web-ci`) | `NODE_VERSION: "22"`, résolu en **22.23.5** |
| Poste de préparation | 22.23.5 |
| Vercel | non vérifiable sans accès au tableau de bord |

- jsdom ne sert qu'à Vitest (`environment: "jsdom"`) et n'intervient pas dans le build Vercel (`npm ci` puis `npm run build`). En l'absence d'`engine-strict`, un Node en dessous de 22.22.2 ne provoquerait qu'un avertissement `EBADENGINE`, pas un échec.
- **Écart :** la plage de `web/package.json` admet des versions (22.13 à 22.22.1, et 24.0 à 24.14) sur lesquelles jsdom 31 n'est pas garanti.
- **Correction minimale proposée, soumise à décision :** aligner `engines` sur `^22.22.2 || ^24.15.0 || >=26`. Cette modification relève le Node minimal : elle demande une revue dédiée et n'est pas appliquée ici.
