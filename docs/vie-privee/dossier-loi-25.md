# Dossier vie privée — Loi 25 (artéfact 3 du L3)

| Élément exigé | Où | Preuve |
|---|---|---|
| Politique de confidentialité FR/EN | Page Web `/confidentialite` (FR/EN), lien dans l'inscription et le Mobile | Composant `PrivacyPage`, textes i18n |
| Gestion du consentement | Consentement horodaté et versionné à l'inscription (A-AUTH-01) et à la création par Google ; promotions facultatives (A-PRV-01) | `test_register`, `test_google_auth`, table `consents` |
| Témoins | Bandeau : témoins essentiels seulement, aucun témoin de suivi (A-PRV-04) | `CookieNotice.test` |
| Exportation | `GET /auth/me/export` (JSON, sans secret) ; Web « Télécharger mes données », Mobile « Obtenir une copie » | `test_privacy` (#180) |
| Suppression | `POST /auth/me/delete-request` : mot de passe + confirmation, anonymisation, sessions révoquées, commandes conservées sans nom | `test_privacy` (#180) |
| Minimisation | Personnel : prénom + initiale du client seulement ; avis publiés avec prénom + initiale | `test_orders_pickup`, `test_catalog_l3` |
| Assistant IA | Questions masquées avant tout envoi ; corpus audité (aucune donnée personnelle ni confidentielle) et validé avant vectorisation externe | `test_rag_gemini`, `test_corpus_audit` (#197) |
| Journalisation | Aucun courriel, mot de passe, jeton ni contenu de courriel dans les journaux | `test_security_hardening` |

## Règles de conservation (proposées, à valider par le responsable)

| Donnée | Durée |
|---|---|
| Compte client | Jusqu'à la demande de suppression (anonymisation immédiate) |
| Commandes et paiements | 6 ans (obligations comptables), liées au compte anonymisé |
| Messages de l'assistant | 90 jours (cahier des charges, modèle de données) |
| Jetons de session et à usage unique | Jusqu'à expiration (révoqués à la suppression) |
| Journaux d'application | 30 jours chez l'hébergeur |

## Démonstration

Voir `docs/livraison/recettes-manuelles-l3.md`, scénario « Loi 25 ».
