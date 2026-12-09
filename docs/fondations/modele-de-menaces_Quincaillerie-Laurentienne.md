# Modèle de menaces — Quincaillerie Laurentienne (Projet A)

|  |  |
| :---- | :---- |
| **Livrable** | L1 — Fondations (`v0.1.0`) |
| **Version documentaire** | 1.2 |
| **Statut** | Révisé — validations en attente |
| **Auteur** | \[à compléter\] |
| **Flux analysés** | Paiement et cueillette en magasin |

**But :** identifier comment quelqu'un pourrait abuser du paiement ou de la cueillette, et relier chaque protection à une exigence du cahier des charges.

**Contenu :** 1\. Frontières de confiance · 2\. Analyse STRIDE du paiement · 3\. Analyse STRIDE de la cueillette · 4\. Mesures d'atténuation reliées aux exigences.

**STRIDE, en bref**

| Lettre | Menace | Question |
| :---- | :---- | :---- |
| **S** | Usurpation | Quelqu'un peut-il se faire passer pour un autre ? |
| **T** | Altération | Quelqu'un peut-il modifier une donnée qu'il ne devrait pas ? |
| **R** | Répudiation | Quelqu'un peut-il nier une action sans qu'on puisse le prouver ? |
| **I** | Divulgation | Quelqu'un peut-il voir ce qu'il ne devrait pas ? |
| **D** | Déni de service | Quelqu'un peut-il bloquer les autres utilisateurs ? |
| **E** | Élévation de privilèges | Quelqu'un peut-il obtenir plus de droits que prévu ? |

---

## 1. Frontières de confiance

Une frontière de confiance est la ligne entre ce que le système contrôle et ce qu'il ne contrôle pas. Tout ce qui la traverse doit être vérifié.

```mermaid
flowchart TB
 subgraph U[Clients non fiables]
  W[Web]
  M[Mobile]
  B[Bureau]
 end
 subgraph S[Serveur]
  A[API FastAPI]
  T[Tâches en arrière-plan]
  D[(PostgreSQL et pgvector)]
 end
 subgraph X[Services externes]
  P[Stripe test]
  C[Courriel]
  L[LLM]
 end
 W -->|FT1 HTTPS| A
 M -->|FT1 HTTPS| A
 B -->|FT1 HTTPS| A
 A -->|FT3 SQL| D
 T -->|FT3 SQL| D
 A -->|FT2 API| P
 P -->|FT2 webhook signé| A
 T -->|FT4| C
 A -->|FT4| L
```

| Frontière | Passage | Règle |
| :---- | :---- | :---- |
| **FT1** | Clients → API | Aucune confiance dans le client : prix, rôle, propriété et état sont revalidés par le serveur |
| **FT2** | API ↔ Stripe | Un webhook n'est accepté qu'après vérification de sa signature |
| **FT3** | Serveur → base de données | Requêtes paramétrées; secrets hors du dépôt |
| **FT4** | Serveur → courriel et LLM | Aucun renseignement personnel inutile; clés d'API en variables d'environnement |

---

## 2. Flux 1 : paiement

```mermaid
sequenceDiagram
 actor Client
 participant API
 participant DB as PostgreSQL
 participant Stripe
 participant Courriel
 Client->>API: 1. Valider le panier
 API->>DB: 2. Réserver le stock
 API->>Stripe: 3. Créer le paiement
 Stripe-->>Client: 4. Payer
 Stripe->>API: 5. Webhook signé
 API->>API: Vérifier signature et idempotence
 API->>DB: 6. Confirmer commande
 API->>Courriel: 7. Envoyer confirmation
 Note over API,DB: Flux cible à vérifier
```

| ID | STRIDE | Menace | Mesure d'atténuation | Exigences |
| :---- | :---- | :---- | :---- | :---- |
| P-01 | S | Un pirate se fait passer pour un client | Jetons courts, cookie httpOnly, mots de passe hachés (Argon2id), verrouillage après échecs | A-AUTH-02, A-AUTH-03, A-AUTH-07, ENF-02, ENF-05 |
| P-02 | S | Faux webhook « paiement réussi » | Signature vérifiée sur le corps brut avec le secret du webhook; sinon rejet | A-ORD-05, A-D3† |
| P-03 | T | Le client modifie le prix, le total ou la quantité | Le serveur recalcule tout; montants en cents entiers; quantité maximale de 20 | A-ORD-03, RA-A-03, RA-A-04, RA-A-07, A-D2†, A-D6† |
| P-04 | T | Survente : 50 acheteurs pour 5 unités | Verrouillage transactionnel (`FOR UPDATE`), contraintes `CHECK` et test de concurrence | A-ORD-04, A-D1† |
| P-05 | T | Webhook rejoué : commande en double | Table `payment_events` avec identifiant d’événement unique et traitement atomique | A-ORD-06, A-D3† |
| P-06 | T | Changement d'état interdit (annuler après préparation) | Machine à états : transitions invalides refusées | A-ORD-07, RA-A-05 |
| P-07 | R | Quelqu'un nie avoir annulé ou remboursé une commande | Historique des statuts (auteur, heure) et journal d'audit | A-ORD-07, A-ADM-04 |
| P-08 | I | Un client lit la commande d'un autre (IDOR) | Vérification du rôle et de la propriété sur chaque route | ENF-04, A-D4† |
| P-09 | I | Fuite de données dans les journaux ou le dépôt | Aucune donnée de carte (Stripe); journaux sans renseignements personnels; secrets en variables d'environnement | ENF-02, ENF-13 |
| P-10 | D | Réserver le stock sans payer, ou saturer l'API | Réservation expirée après 15 min; limitation de débit | A-ORD-04, RA-A-02, ENF-05 |
| P-11 | E | Un client appelle une route du personnel | Contrôle du rôle sur chaque route; MFA du personnel | A-AUTH-05, A-AUTH-06, ENF-04 |

---

## 3. Flux 2 : cueillette en magasin

```mermaid
sequenceDiagram
 actor Client
 participant API
 participant DB as PostgreSQL
 actor Commis
 participant Bureau
 API->>DB: 1. Associer jeton à la commande
 API-->>Client: 2. Fournir QR
 Client->>Commis: 3. Présenter QR
 Commis->>Bureau: 4. Scanner QR
 Bureau->>API: 5. Valider jeton et identité
 API->>DB: 6. Contrôler magasin et usage unique
 DB-->>API: 7. Résultat atomique
 API-->>Bureau: 8. Accepter ou refuser
 Note over API,DB: Flux cible à vérifier
```

| ID | STRIDE | Menace | Mesure d'atténuation | Exigences |
| :---- | :---- | :---- | :---- | :---- |
| K-01 | S | Faux code QR fabriqué ou modifié | Jeton signé (HMAC ou JWT); seul son hash est stocké | A-PCK-01, RA-A-06 |
| K-02 | S | Quelqu'un utilise le QR d'un autre (capture d'écran) | Jeton expirant et vérification complémentaire lors de la remise; une capture valide peut être réutilisée avant consommation | A-PCK-01, A-PCK-02 |
| K-03 | T | Le même QR utilisé deux fois | Jeton à usage unique; contrôle et consommation atomiques, inutilisable après `picked_up` | A-PCK-03, RA-A-06 |
| K-04 | T | Commande d'un autre magasin remise | Jeton lié au magasin; refus avec message clair | A-PCK-02, RA-A-06, A-D4† |
| K-05 | R | Le commis nie avoir remis la commande | Commis et heure enregistrés; journal d'audit | A-PCK-03, A-ADM-04 |
| K-06 | I | La saisie manuelle sert à deviner des commandes | Messages d'erreur génériques; limitation de débit | ENF-05, A-D4† |
| K-07 | D | Validations répétées pour saturer l'API | Limitation de débit sur la route de validation | ENF-05 |
| K-08 | E | Un commis valide une cueillette d'un autre magasin | Contrôle du rôle et du magasin; MFA du personnel | A-AUTH-05, A-AUTH-06, A-D4† |

---

## 4. Mesures d'atténuation reliées aux exigences

| \# | Mesure | Exigences | Menaces couvertes |
| :---- | :---- | :---- | :---- |
| 1 | Authentification sécurisée (jetons courts, cookie httpOnly, Argon2id, verrouillage) | A-AUTH-02, A-AUTH-03, A-AUTH-07, ENF-02, ENF-05 | P-01 |
| 2 | Vérification de la signature des webhooks | A-ORD-05, A-D3† | P-02 |
| 3 | Prix et taxes calculés par le serveur, montants en cents | A-ORD-03, RA-A-03, RA-A-04, RA-A-07, A-D2†, A-D6† | P-03 |
| 4 | Verrouillage du stock (`FOR UPDATE` \+ `CHECK`) | A-ORD-04, A-D1† | P-04 |
| 5 | Traitement idempotent des webhooks | A-ORD-06, A-D3† | P-05 |
| 6 | Machine à états de la commande | A-ORD-07, RA-A-05 | P-06 |
| 7 | Historique des statuts et journal d'audit | A-ORD-07, A-PCK-03, A-ADM-04 | P-07, K-05 |
| 8 | Contrôle du rôle, de la propriété et du magasin sur chaque route | A-AUTH-05, ENF-04, A-D4† | P-08, P-11, K-04, K-08 |
| 9 | Journaux sans renseignements personnels, secrets hors du dépôt, aucune donnée de carte | ENF-02, ENF-13 | P-09 |
| 10 | Réservation expirée après 15 min et limitation de débit | A-ORD-04, RA-A-02, ENF-05 | P-10, K-07 |
| 11 | MFA du personnel (mesure cible, à vérifier) | A-AUTH-06 | P-11, K-08 |
| 12 | Jeton de cueillette signé, à usage unique, expirant et lié au magasin | A-PCK-01, A-PCK-02, A-PCK-03, RA-A-06 | K-01, K-02, K-03, K-04 |
| 13 | Messages d'erreur génériques sur la saisie manuelle | ENF-05, A-D4† | K-06 |



> **Références à confirmer :** `A-D1†`, `A-D2†`, `A-D3†`, `A-D4†`, `A-D6†` sont conservées du document initial; leur correspondance exacte au cahier des charges doit être vérifiée. La MFA du personnel est une mesure cible dont la réalisation n'est pas attestée ici.

---

## 5. Cotation des risques et risques résiduels

**Méthode proposée, à valider :** probabilité 1 à 3, impact 1 à 3, score = probabilité × impact. Faible : 1–2; moyen : 3–4; élevé : 6–9. Le risque initial est coté avant les protections; le risque résiduel uniquement après vérification des contrôles. Aucun score n'est inventé.

| Menace | Probabilité | Impact | Score initial | Contrôle vérifié | Risque résiduel | Responsable |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| P-01 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| P-02 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| P-03 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| P-04 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| P-05 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| P-06 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| P-07 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| P-08 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| P-09 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| P-10 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| P-11 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| K-01 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| K-02 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| K-03 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| K-04 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| K-05 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| K-06 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| K-07 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |
| K-08 | À évaluer | À évaluer | À calculer | À vérifier | À évaluer | À désigner |

## 6. Plan de vérification

| Menaces | Test ou preuve attendue | État |
| :-- | :-- | :-- |
| P-01, P-11 | Tests authentification, RBAC, MFA selon périmètre | À vérifier |
| P-02 | Webhook falsifié, signature incorrecte, corps modifié | À vérifier |
| P-03 | Prix et quantité modifiés côté client, recalcul serveur | À vérifier |
| P-04 | 50 achats simultanés pour 5 unités, aucune survente | À vérifier |
| P-05 | Webhook rejoué et reçu en parallèle, un seul effet métier | À vérifier |
| P-06, P-07 | Transitions interdites refusées et audit attribuable | À vérifier |
| P-08, K-04, K-08 | Accès IDOR et validation hors magasin refusés | À vérifier |
| P-09 | Contrôle de secrets et journaux sans données sensibles | À vérifier |
| P-10 | Expiration de réservation à 15 min et limitation de débit | À vérifier |
| K-01, K-02 | QR falsifié, expiré ou copié; procédure de remise | À vérifier |
| K-03 | Deux scans simultanés, une seule validation | À vérifier |
| K-05 | Auteur et heure de remise tracés | À vérifier |
| K-06, K-07 | Saisie manuelle et scans répétés, réponses génériques et limites | À vérifier |

**Preuves à renseigner ultérieurement :** chemins de tests, résultats CI, migrations, commits, issues et liens de déploiement. Aucune mesure n'est déclarée opérationnelle sans preuve.

## 7. Hypothèses, limites et suivi

- Le périmètre détaillé demeure **paiement et cueillette**, conformément au document d'origine. L'authentification, les secrets, la journalisation et le LLM restent des risques transversaux à approfondir ultérieurement.
- Les diagrammes présentent une **architecture cible**, pas une preuve de déploiement effectif.
- La frontière FT3 nécessite aussi une séparation de privilèges et un accès réseau restreint à PostgreSQL, à vérifier.
- Le cookie `httpOnly` concerne principalement le Web; le stockage des jetons Mobile et Bureau demande une validation adaptée.
- Un QR signé ne protège pas, à lui seul, contre la copie d'un jeton valide. La vérification de remise et l'invalidation atomique doivent être précisées.
- Réexaminer ce modèle lors de changements des flux, des rôles, des prestataires, après incident et avant la mise en production des parcours.
- À valider : responsable des risques, méthode de cotation, procédure de remise, MFA et acceptation des risques résiduels.

## 8. État des mesures au L1 (vérifié le 21 novembre 2026)

Les flux analysés (paiement, cueillette) relèvent du **L2** : leurs mesures propres ne sont pas encore
implémentées. Le tableau distingue ce qui existe réellement dans le code.

| \# | Mesure (§4) | État réel | Preuve |
| :-- | :-- | :-- | :-- |
| 1 | Authentification sécurisée | **Implémentée** (fusionnée) : JWT d'accès ≤ 15 min, rafraîchissement en cookie httpOnly/Secure/SameSite, Argon2id, verrouillage progressif | PR #21 ; tests `test_tokens`, `test_lockout`, `test_password_policy` |
| 2 | Signature des webhooks | Non implémentée (L2) | — |
| 3 | Prix et taxes côté serveur, cents | **Partielle** : prix en cents entiers (BIGINT, CHECK ≥ 0) ; calcul des taxes au L2 ; CHECK `total = sous-total − remise + TPS + TVQ` sur `orders` | PR #29 |
| 4 | Verrouillage du stock | **Partielle** : CHECK `0 ≤ reserved ≤ on_hand`, mouvements sous `SELECT … FOR UPDATE` ; réservations au L2 | PR #29 ; `test_inventory` |
| 5 | Idempotence des webhooks | **Partielle** : `payment_events.stripe_event_id` en clé primaire ; traitement au L2 | PR #29 |
| 6 | Machine à états de la commande | **Partielle** : statuts contrôlés par CHECK ; transitions au L2 | PR #29 |
| 7 | Historique et audit | **Partielle** : `order_status_history` créée ; grand livre `stock_movements` en ajout seulement (déclencheur) ; `audit_logs` non créée | PR #29 ; ADR-005 |
| 8 | Rôle, propriété, magasin | **Implémentée** pour les routes existantes : dépendances `require_roles`, `require_store_access` ; routes `/admin/*` réservées à l'administrateur avec MFA (matrice testée sur les 15 routes) | PR #21, PR #29 ; `test_rbac`, `test_admin_catalog` |
| 9 | Journaux sans données personnelles, secrets hors dépôt | **Implémentée** : journaux de sécurité sans courriel ni mot de passe ; Gitleaks, secret scanning et push protection actifs | `security` (CI) |
| 10 | Expiration des réservations, limitation de débit | **Partielle** : limitation de débit (connexion, inscription, catalogue public 120/min) ; réservations au L2 | `test_catalog_api` |
| 11 | MFA du personnel | **Implémentée** (en avance sur le L3) : TOTP, routes protégées refusées sans MFA | `test_mfa`, `test_admin_catalog` |
| 12 | Jeton de cueillette | **Partielle** : `orders.pickup_token_hash` (empreinte seulement, unique) ; génération et validation au L2 | PR #29 |
| 13 | Messages d'erreur génériques | **Implémentée** pour l'authentification (aucune énumération) ; format `ErrorOut` prévu (ADR-008) | `test_register`, `test_password_reset` |

**Nouvelle frontière exposée au L1** : l'administration du catalogue (`/api/v1/admin/*`). Menaces
traitées : élévation de privilège (rôle admin + MFA exigés, refus testé pour chaque autre rôle),
altération (validation stricte des entrées, champs inconnus refusés), injection (requêtes paramétrées,
recherche par `websearch_to_tsquery`), contenu malveillant d'image (URL `https://` seulement, sans
identifiants, hôte valide ; aucun fichier téléversé).

### Historique documentaire

| Version | Modification | Statut |
| :-- | :-- | :-- |
| 1.0 | Document initial : FT1–FT4, 19 menaces, 13 mesures | Source |
| 1.1 | Diagrammes Mermaid, précisions, cotation, plan de tests et limites | À valider |
| 1.2 | État réel des mesures au L1 (§8) et frontière de l'administration du catalogue | À valider |


## STRIDE — Flux introduits en L2

| Risque | Frontière de confiance | Mesure et preuve à rattacher |
|---|---|---|
| Usurpation du client ou de Stripe | App → API et Stripe → webhook | Session côté serveur, courriel vérifié pour payer, contrôle de rôle, signature et fenêtre temporelle. Tests #88 et #106. |
| Altération des prix et du stock | App → checkout → PostgreSQL | Prix et promotions relus en base, montants entiers, réservations sous verrou. Tests A-D1, A-D2 et A-D6 dans #108. |
| Répudiation d’une cueillette | Personnel → API → transaction | Historique horodaté et acteur, mouvement de stock associé à la commande. Tests de concurrence #107. |
| Divulgation ou élévation de privilège | Client A → commande B ou personnel → autre magasin | Propriété de l’objet, rôle et affectation contrôlés par l’API. Stockage sécurisé natif, aucun secret de carte dans l’application. Tests A-D4. |
| Déni de service ou rejeu | Checkout, webhook, chat | Limitation de débit, clés d’idempotence, expiration et verrouillage, taille bornée des entrées. |
| Injection via contenu RAG ou fuite de données | Corpus → récupération → modèle → widget | Corpus approuvé, aucune donnée personnelle dans les sources, fragments traités comme données, refus hors sujet, citations vérifiées. Évaluation réelle à produire sur le jeu de 20 questions. |

Distinguer l’heure effective du paiement et l’heure de livraison du webhook. Un paiement tardif est remboursé par le traitement idempotent. Vérifier les journaux expurgés et les preuves des tests sur le commit intégré avant réception.

## Contrôles et risques résiduels du RAG v1

| STRIDE | Frontière et menace | Mesure de recette | Preuve et reste |
| --- | --- | --- | --- |
| S / T | Navigateur → API → fournisseur. Texte utilisateur ou source qui s’attribue un rôle ou injecte des instructions. | Entrées et contexte délimités, règles de portée et de refus, citations limitées aux fragments retenus. | Tests chat et widget hors ligne. Rejouer les questions adverses avec le service réel. |
| I | Chat, journaux et fournisseurs. Divulgation de renseignements dans une question, un journal, une citation ou une réponse. | Corpus fictif sans données de clients, question masquée, contrôles de publication du corpus et secrets privés. | Relecture humaine avant ingestion; compléter finalités, conservation et prestataires. |
| D | API de chat et appels externes. Abus de débit ou indisponibilité du prestataire. | Débit limité, traitement des erreurs et refus lorsque le contexte est insuffisant. | Tests isolés; évaluation réelle des statuts et latences lorsque l’accès est fourni. |
| R | Évaluation. Confusion entre résultats hors ligne, mesures réelles et verdicts humains. | Journal des statuts, scores, citations et latences, grilles nommées indépendantes. | Conserver les sorties réelles avec la révision et l’identité des évaluateurs. |

La recette Stripe Sandbox a vérifié la signature, le rejeu d’un événement réel, la réservation et sa libération, les paiements tardifs et la cueillette. La preuve est rattachée à la révision référencée dans le [rapport L2](../gestion-projet/rapport-recette-technique-l2.md).

### Suivi des frontières L2

| Actif et frontière | Menace et impact | Atténuation | Exigence et preuve | Risque résiduel et statut |
| --- | --- | --- | --- | --- |
| Session, client → API | Vol de jeton et usurpation du client ou du personnel | Rotation, stockage adapté au client, contrôle des rôles et MFA du personnel | A.8, ENF-02/04, tests natifs et MFA | Rejouer renouvellement et déconnexion sur les distributions. Testé au niveau API. |
| Commandes, client → API → magasin | Accès à une commande tierce ou présentation intermagasin du QR | Propriétaire, magasin, état prêt, jeton signé et usage unique | A-PCK-01–03, A-D4, P01/P04 | Recette lecteur et refus intermagasin à terminer au Bureau. |
| Stock, API → base | Concurrence, écriture de réception hors affectation | Verrous transactionnels, expiration, autorisation et grand livre | RA-A-01/02, A-INV-01/02, P01–P04 | Déploiement et réception physique à confirmer. |
| Événement, Stripe → API | Événement falsifié ou répété, fausse confirmation ou double mouvement | Signature, unicité de l’identifiant et contrôle de la transaction | A-ORD-05/06, P03 | Recette en bac à sable disponible. Associer les paramètres au déploiement autorisé. |
| Corpus et requêtes, dépôt → API → OpenAI | Instruction injectée, fuite de données ou citation infondée | Sources contrôlées, masquage, séparation du contexte et refus | A.9, §7, P06 | Tests locaux disponibles. Validation des documents et mesure réelle en attente. |
| Secrets et dépendances, CI → hébergeurs | Fuite d’un secret ou dépendance compromise | Variables privées, Gitleaks, CodeQL, Dependabot et audits | §6, P08, PR #93 | Contrôles de branche à relancer après intégration. |
