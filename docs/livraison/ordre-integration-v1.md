# Ordre d'intégration vers le candidat v1.0.0

État au 2026-12-11. **Aucune fusion sans approbation indépendante réelle.** Chaque fusion vers `main` peut
déclencher un déploiement automatique (Vercel, Render) : attendre le quota Vercel et l'accord du
responsable. Pas de force-push ; les PR empilées sont reciblées sur `main` (`gh pr edit --base main`)
avant leur approbation.

## 1. Prérequis indépendants (n'importe quel ordre)

| PR | Objet | Remarque |
|---|---|---|
| #201 | Mobile : `css-what` 8.1.0 | Débloque `mobile-ci` ; majeure forcée à valider |
| #187 | Commandes L3 (annulation, non récupérées, courriels) | Aucune migration |
| #199 | Import CSV des produits | Aucune migration |
| #207 | Connexion Google | Aucune migration ; conflit simple possible avec #180 (`auth.py`) |

## 2. Chaîne API (migrations linéaires — ordre OBLIGATOIRE)

| Ordre | PR | Migration (après) |
|---|---|---|
| 1 | #180 Loi 25 | `a7c3e1f9b2d4` (`e546af193527`) |
| 2 | #188 Inventaire L3 | `76ad12e8a662` (`a7c3e1f9b2d4`) |
| 3 | #189 Personnel et audit | `5e1f0c2a9b47` (`76ad12e8a662`) |
| 4 | #190 Catalogue L3 | `9c3d7a1e4f20` (`5e1f0c2a9b47`) |
| 5 | #197 RAG v2 + Gemini | `b4e8d2c6a1f3` (`9c3d7a1e4f20`) |
| 6 | #203 Codes promo | `c7a2e9f4b813` (`b4e8d2c6a1f3`) |
| 7 | #205 Documents de l'assistant | aucune (sur #197) |

Contrôle après chaque fusion : `alembic heads` → une seule tête.

## 3. Clients

| Ordre | PR | Dépend de |
|---|---|---|
| Web | #141 → #184 → #191 | API de la chaîne 2 et #187, #199, #207 |
| Bureau | #178 → #193 | #187, #188 |
| Mobile | #179 → #195 | #201 (CI), #180, #187, #190 |

## 4. Après les fusions (avec autorisation)

1. Recettes Web, Bureau, Android sur le SHA intégré.
2. Clé Gemini sur l'API de recette locale : `scripts/recette-gemini.ps1` (corpus #102 validé d'abord).
3. Analyse ZAP avant/après (`docs/security/rapport-owasp-l3.md`).
4. APK : flux GitHub Actions du L2 (`apk-recette-l2.yml`, branche `ci/73-apk-recette`) à adapter au SHA final ; paquet Bureau : `desktop/scripts/package.ps1`.
5. Brouillon de version v1.0.0 : publication seulement après validation du responsable.
