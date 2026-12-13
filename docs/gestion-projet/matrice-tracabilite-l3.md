# Matrice de traçabilité L3 — projet A (candidat v1.0.0-rc)

Candidat de contrôle : branche `integration/v1.0.0-final-candidate` (PR #211, fusion en attente). « Code et
tests » = livré avec tests automatisés ; « recette » = vérification manuelle à faire sur le SHA final ;
« clé » = dépend d'identifiants externes en attente (fonction désactivée proprement sans eux).

| Exigence | Priorité | PR | Tests automatisés | État |
|---|---|---|---|---|
| A-AUTH-01 à 05, 07 | Must | L1/L2 (main) | `test_register`, `test_tokens`, `test_password_*`, `test_rbac`, `test_lockout` | Livré (main) |
| A-AUTH-06 MFA du personnel | Should | main, #137, #184, #178 | `test_mfa` | Code et tests ; recette QR Web/Bureau |
| A-AUTH-08 Google | Could | #207, #191 | `test_google_auth` (Google simulé) | Code et tests ; **clé OAuth en attente** |
| A-CAT-01 à 03 | Must | L1 (main), #141 | `test_catalog_api` | Livré |
| A-CAT-04 filtres | Should | #190, #191 | `test_catalog_l3` | Code et tests ; recette Web |
| A-CAT-05 avis modérés | Could | #190, #191, #195 | `test_catalog_l3` | Code et tests ; recette |
| A-CAT-06 achetés ensemble | Could | #190, #191, #195 | `test_catalog_l3` | Code et tests |
| A-ORD-01 à 07 | Must | L2 (main) | `test_cart*`, `test_checkout`, `test_stripe_webhook`, `test_order_state` | Livré |
| A-ORD-08 courriels | Should | #187, #137 | `test_order_cancel`, `test_stripe_webhook`, `test_email_delivery` | Code et tests ; envoi réel selon fournisseur de courriel |
| A-ORD-09 annulation client | Should | #187, #191, #195 | `test_order_cancel` | Code et tests ; recette Stripe test |
| A-ORD-10 promotions et codes | Could | #203, #191 | `test_promo_codes` (concurrence) | Code et tests |
| A-PCK-01 à 03 | Must | L2, #178 | `test_orders_pickup`, Bureau `StaffDashboardTests` | Livré ; recette webcam |
| A-PCK-04 non récupérées | Should | #187, #193 | `test_order_cancel`, `OperationsTests` | Code et tests |
| A-INV-01, 02, 05 | Must | L2, #178 | `test_staff_inventory`, Bureau | Livré |
| A-INV-03 ajustements | Should | #188, #193 | `test_stock_ops`, `OperationsTests` | Code et tests |
| A-INV-04 stock faible CSV | Should | #188, #193 | `test_stock_ops` | Code et tests |
| A-INV-06 retours | Could | #188, #193 | `test_stock_ops` | Code et tests |
| A-INV-07 transferts | Could | #188, #193 | `test_stock_ops`, `OperationsTests` | Code et tests |
| A-ADM-01 catalogue | Must | L1 | `test_admin_catalog` | Livré |
| A-ADM-02 personnel | Must | #189, #191 | `test_admin_staff`, Web `L3.test` | Code et tests ; recette |
| A-ADM-03 tableau de bord | Should | #137, #184 | `test_admin_dashboard`, Web `AdminDashboard.test` | Code et tests |
| A-ADM-04 journal d'audit | Should | #189, #191 | `test_admin_staff` | Code et tests |
| A-ADM-05 documents de l'assistant | Should | #205, #191 | `test_admin_rag` | Code et tests |
| A-ADM-06 import CSV | Could | #199, #191 | `test_product_import`, Web `L3.test` | Code et tests |
| A-PRV-01 profil | Must | L2 | `test_profile` | Livré |
| A-PRV-02 export | Should | #180, #191, #195 | `test_privacy` | Code et tests |
| A-PRV-03 suppression | Should | #180, #191, #195 | `test_privacy`, Web `L3.test` | Code et tests |
| A-PRV-04 témoins | Should | #184 | Web `CookieNotice.test` | Code et tests |
| RAG v1/v2 (§7, §9.3 art. 5) | Obligatoire | L2, #197, #205 | `test_rag_*`, `test_corpus_audit`, `test_rag_gemini` (simulé) | Code et tests ; Corpus approuve et indexe ; evaluation reelle partielle |
| A.8.2 Mobile | Obligatoire | #179, #195, #201 | Jest | Code et tests ; recette APK |
| A.8.3 Bureau | Obligatoire | #178, #193 | xUnit | Code et tests ; recette Windows |
| ENF-10 FR/EN | Obligatoire | tous clients | tests i18n | Livré |
| Défis A-D1 à A-D4 | Obligatoire | L2, #188 | `test_checkout` (50 achats), `test_stripe_webhook`, `test_orders_pickup`, `test_stock_ops` | Livré |

Couverture des priorités sur le candidat : **Must 100 %** ; **Should 100 %** du code (dont A-ORD-08 et RAG
dépendants de fournisseurs externes) ; **Could 100 %** du code (A-AUTH-08 inactif sans clé).

## Addendum final - 13 decembre 2026

Candidat : a6f8e1f261471f3ce7808f4c6fe9a5a0b0fc678d

Les pourcentages Must, Should et Could ci-dessus
representent la couverture declaree du code,
et non une conformite fonctionnelle certifiee.

| Domaine | Etat final |
|---|---|
| Exigences Must | Code et tests disponibles ; recettes incompletes |
| Exigences Should | Code et tests disponibles ; seuil fonctionnel non certifie |
| Exigences Could | Implementations disponibles ; services externes partiels |
| Couverture API | Objectif atteint |
| Performance API locale | Objectif atteint sur trois routes |
| Securite OWASP | Conforme aux controles effectues, avec reserves |
| Loi 25 | Mesures techniques implementees, validation partielle |
| RAG V2 | Evaluation executee, conformite partielle |
| A-D5 | Isolation structurelle testee |
| Desktop | Artefact RC3 et tests techniques disponibles |
| Mobile | APK et recette technique sur emulateur disponibles |
| Recettes metier | Campagne interrompue, non integralement validee |
| Livraison publique | En attente |

Les declarations de recettes non corroborees ne sont pas
comptabilisees comme des validations fonctionnelles acquises.

Voir aussi : ../livraison/VALIDATION-FINALE-L3.md
