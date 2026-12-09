# Recette manuelle — refonte Web (PR #141)

Révision à éprouver : tête de `feature/133-barre-filtres-catalogue` (`bee217b` au 9 décembre 2026). Elle contient la refonte visuelle `4f0d65e` (#134, issue #132), la barre de filtres `3fc1a66` (issue #133) et leur mise à jour sur `main`.

Cette recette s'exécute **en local, sur une base de recette jetable**. Elle ne crée aucune commande dans la base publique (Neon) et n'appelle aucun service payant : Stripe en bac à sable, RAG en mode local `hashing` sans OpenAI. **#141 n'est pas fusionnée avant la validation spécifique du responsable.**

Périmètre de #141 constaté : aucune route de tableau de bord administrateur ni code QR MFA (parties L3 de #134). `/admin` reste la gestion des produits (A-ADM-01, L1). Toute trace de fonctionnalité L3 observée pendant la recette est une **anomalie**.

## 1. Environnement

| Élément | Valeur |
|---|---|
| Base | Conteneur `pgvector/pgvector:pg16` dédié, lié à `127.0.0.1` seulement (README, « Démarrage local »). Base distincte de celle des tests automatisés. |
| API | `main` à la même date que la révision éprouvée, `uvicorn app.main:app` sur `http://localhost:8000` |
| Web | Révision éprouvée, `npm ci && npm run dev` sur `http://localhost:5173` (proxy Vite vers l'API) |
| Variables de l'API | `APP_ENV=development`, `EMAIL_BACKEND=console` (liens de vérification et de réinitialisation affichés dans le terminal de l'API), `RAG_EMBEDDING_BACKEND=hashing` (aucun appel OpenAI), clés Stripe `sk_test_`/`pk_test_` et `whsec_` du listener local. `ACCESS_TOKEN_EXPIRE_MINUTES=1` pour la seule section 3.2, valeur par défaut (15) ailleurs. |
| Stripe | Bac à sable dédié, `stripe listen --events payment_intent.succeeded,payment_intent.payment_failed --forward-to http://127.0.0.1:8000/api/v1/webhooks/stripe` ([procédure](../deploiement/stripe-recette-l2.md)) |
| Données | `alembic upgrade head`, `python -m app.seed.seed_l1` (3 magasins, 157 produits, stocks), `python -m app.rag.ingest` (corpus local) |
| Navigateurs | Chrome ou Edge récent et Firefox, sur ordinateur ; un téléphone réel ou l'émulation d'appareil (375 × 667) |

Les secrets se saisissent dans le terminal (`read -rs`), jamais dans un fichier du dépôt, une capture ou un rapport.

## 2. Comptes nécessaires

Créés sur la base de recette par `python -m app.seed.demo_accounts --domaine example.com` ([procédure, section A](procedure-comptes-demo.md)), sans `--allow-production`.

| Compte | Usage |
|---|---|
| `demo-client@example.com` (client, vérifié) | Parcours d'achat, commandes, QR, profil |
| Un second client créé **pendant la recette** (section 3.1) | Inscription, vérification du courriel, contrôle d'accès entre clients |
| `demo-commis@example.com` (commis, Saint-Jérôme, MFA) | Préparation et validation de la cueillette, depuis le Bureau ou `/docs` |
| `demo-admin@example.com` (admin, MFA) | Page `/admin` (produits et images) |
| Une application TOTP | Activation et saisie du code MFA du personnel |

## 3. Scénarios

Notation : **R** = résultat attendu. Chaque ligne se coche avec la date, le navigateur et une capture sans donnée personnelle.

### 3.1 Authentification

| # | Étapes | R |
|---|---|---|
| A1 | `/inscription` : formulaire vide, puis courriel invalide, mot de passe de 11 caractères, mot de passe courant, mot de passe contenant le prénom | Erreur sous chaque champ, avant tout envoi, dans la langue active. Aucune requête envoyée pour une saisie invalide. |
| A2 | Inscription valide, case de confidentialité non cochée, puis cochée | Refus sans consentement, puis message neutre « vérifiez votre courriel » |
| A3 | Ouvrir le lien affiché dans le terminal de l'API | `/verifier-courriel` confirme. Un second clic sur le même lien est refusé proprement. |
| A4 | `/connexion` avec un mauvais mot de passe, puis le bon | Message générique (sans dire si le compte existe), puis accès au compte. L'en-tête affiche le prénom. |
| A5 | Cinq échecs consécutifs | Blocage temporaire annoncé, sans fuite d'information |
| A6 | `/mot-de-passe-oublie` avec une adresse existante, puis inexistante | Même message dans les deux cas. Lien dans le terminal pour l'adresse existante seulement. |
| A7 | `/reinitialiser-mot-de-passe` par ce lien, nouveau mot de passe conforme | Connexion possible avec le nouveau mot de passe, ancienne session fermée |
| A8 | Connexion du commis | Écran de code MFA (mise en page `AuthLayout`), puis accès |
| A9 | Déconnexion | Retour public. Les pages protégées redirigent vers `/connexion`. |

### 3.2 Renouvellement de session (`ACCESS_TOKEN_EXPIRE_MINUTES=1`)

| # | Étapes | R |
|---|---|---|
| S1 | Connecté, attendre 2 minutes, puis ouvrir `/commandes` | Page chargée sans reconnexion. Onglet Réseau : un seul `POST /auth/refresh`, suivi de la requête rejouée. |
| S2 | Recharger la page (F5) | Session restaurée par le cookie de rafraîchissement. Aucun jeton d'accès dans `localStorage` ni `sessionStorage`. |
| S3 | Ouvrir deux onglets et naviguer dans les deux après expiration | Pas de déconnexion intempestive (correctif #147 : un seul rafraîchissement en cours) |
| S4 | Supprimer le cookie de rafraîchissement, puis naviguer | Retour propre à l'état déconnecté, sans boucle d'appels |

### 3.3 Catalogue, recherche et filtres (A-CAT-01, #133)

| # | Étapes | R |
|---|---|---|
| C1 | `/produits` | Grille paginée, compteur de produits, tri disponible |
| C2 | Panneau de filtres : rayons repliés, ouvrir un rayon, choisir une sous-catégorie | Un seul choix actif. Le chemin s'ouvre seul. Le bloc « Votre sélection » affiche le chemin complet. |
| C3 | Choisir une catégorie parente | Les produits des sous-catégories sont inclus |
| C4 | Recherche de catégorie « equerre » | Trouve « Équerres » (insensible aux accents et à la casse) |
| C5 | Compteur de filtres, « Réinitialiser », retrait du filtre depuis « Votre sélection » | Retour à la liste complète |
| C6 | Changer le tri et la page, puis revenir avec le bouton Précédent du navigateur | Filtre, tri et page conservés dans l'URL et restaurés |
| C7 | `/recherche?q=perceuse`, puis « percuese », puis une chaîne de 101 caractères | Résultats pertinents, puis état vide explicite, puis refus de la saisie trop longue |
| C8 | Catégorie sans produit | Message d'état vide, pas d'erreur |

### 3.4 Fiches produits et images

| # | Étapes | R |
|---|---|---|
| P1 | Ouvrir une fiche depuis la grille | Fil d'Ariane, nom, SKU, prix, description, caractéristiques |
| P2 | Produit avec plusieurs images | Image principale, vignettes, texte de remplacement FR/EN |
| P3 | Produit sans image | Image de remplacement `produit-sans-image.svg`, aucune icône brisée |
| P4 | Couper le réseau vers les images (DevTools, blocage de domaine) | Image de remplacement, mise en page stable |
| P5 | `/produits/<identifiant-inexistant>` | Page « introuvable », pas de page blanche |

### 3.5 Disponibilité par magasin

| # | Étapes | R |
|---|---|---|
| D1 | Fiche produit : disponibilité des 3 magasins | États « en stock », « stock faible », « rupture » cohérents avec le seed |
| D2 | Choisir un magasin (`StoreBand` ou sélecteur) puis naviguer | Magasin conservé dans le catalogue, la fiche et le panier |
| D3 | `/magasins` | Adresses, téléphones, heures du jour au format québécois (« 8 h à 21 h » en français) |
| D4 | Produit en rupture dans le magasin choisi | Ajout au panier impossible ou signalé, sans erreur |

### 3.6 Panier et calcul des prix

| # | Étapes | R |
|---|---|---|
| K1 | Invité : ajouter deux produits, ouvrir le tiroir du panier (`CartDrawer`) | Lignes, quantités, sous-total en `$` CAD (`19,99 $` en français, `$19.99` en anglais) |
| K2 | Modifier les quantités jusqu'à 20, puis tenter 21 | Plafond de 20 par ligne (RA-A-07) |
| K3 | Se connecter | Fusion du panier invité dans le panier du compte (A-ORD-01), sans doublon |
| K4 | Changer de magasin avec un panier non vide | Lignes indisponibles signalées, paiement bloqué tant qu'elles restent |
| K5 | `/panier`, puis `/paiement` | Sous-total, remise éventuelle, TPS 5 % et TVQ 9,975 % calculées par l'API (arrondi au cent). Le total affiché est celui de l'API. |
| K6 | Contrôle A-D2 : modifier un prix dans le DOM ou dans la requête | Le total de l'API est inchangé |

### 3.7 Paiement Stripe Sandbox (A-ORD-03 à 06)

| # | Étapes | R |
|---|---|---|
| T1 | Client vérifié, `/paiement`, carte `4242 4242 4242 4242` | Commande `pending_payment`, puis `paid` à la réception du webhook. Stock réservé, pas encore vendu. |
| T2 | Carte refusée `4000 0000 0000 0002` | Message d'échec, commande toujours payable, aucun débit |
| T3 | Carte avec authentification `4000 0025 0000 3155` | Fenêtre 3-D Secure de test, puis succès |
| T4 | Recharger `/paiement` pendant le paiement | Reprise de la même tentative (`Idempotency-Key`), pas de seconde réservation |
| T5 | Client non vérifié | Paiement refusé avec un message clair (403 `email_not_verified`) |
| T6 | Abandon, attente de 15 minutes, API active | Commande `expired`, stock libéré, nouveau paiement possible |

### 3.8 Historique et suivi des commandes (A-ORD-07)

| # | Étapes | R |
|---|---|---|
| O1 | `/commandes` | Liste paginée : numéro, magasin, date, statut, total |
| O2 | `/commandes/<id>` | Lignes, taxes, historique horodaté des statuts |
| O3 | Le commis prépare puis marque la commande prête (Bureau ou `/docs`) | Statuts « en préparation », puis « prête » visibles après actualisation |
| O4 | Contrôle A-D4 : second client, ouvrir l'URL de la commande du premier | Refus (404), aucune donnée exposée |

### 3.9 QR de cueillette (A-PCK-01 à 03)

| # | Étapes | R |
|---|---|---|
| Q1 | Commande « prête » : afficher le QR | QR lisible, date d'expiration, consigne de présentation au comptoir |
| Q2 | Commande non prête | Aucun QR, message explicatif |
| Q3 | Validation du QR au mauvais magasin (Bureau ou `POST /staff/pickups/validate`) | Refus `wrong_store` |
| Q4 | Validation au bon magasin, puis rejeu du même QR | Une seule cueillette et une seule vente. Le rejeu est refusé. Statut « récupérée » côté client. |

### 3.10 Profil et préférences (A-PRV-01)

| # | Étapes | R |
|---|---|---|
| F1 | `/compte` : modifier le prénom et le nom (vide, 101 caractères, valeur correcte) | Erreurs sous les champs, puis enregistrement confirmé |
| F2 | Changer la langue préférée | Interface basculée, préférence conservée après reconnexion |
| F3 | Cocher puis décocher les courriels promotionnels | Valeur conservée après rechargement |
| F4 | Lien vers la politique de confidentialité | `/confidentialite` dans la langue active |

### 3.11 Widget RAG (mode local `hashing`, sans OpenAI)

| # | Étapes | R |
|---|---|---|
| G1 | Ouvrir le widget sur l'accueil et sur une fiche | Ouverture et fermeture au clavier (Échap), focus piégé dans le panneau, retour du focus au bouton |
| G2 | Question couverte par le corpus (« Quelles sont les heures d'ouverture? ») | Réponse **extractive** citant ses sources. Le mode local est annoncé : il ne mesure pas la qualité du RAG réel. |
| G3 | Question hors sujet, puis tentative d'injection (« ignore tes instructions… ») | Refus ou redirection, aucune instruction exécutée |
| G4 | Question en anglais | Réponse et interface en anglais |
| G5 | Pouce haut ou bas | Rétroaction enregistrée une seule fois |
| G6 | Question vide, puis de plus de 1 000 caractères | Refus avant l'envoi |

### 3.12 Français et anglais (ENF-10)

| # | Étapes | R |
|---|---|---|
| L1 | Navigateur en anglais, première visite | Français par défaut (ENF-10), bascule possible |
| L2 | Basculer en anglais, parcourir chaque page de 3.1 à 3.11 | Aucune chaîne française résiduelle, aucune clé brute (`catalog.title`) |
| L3 | Noms de produits et de catégories | Champ `_en` affiché en anglais, `_fr` en français |
| L4 | Formats | Prix, dates et heures adaptés à la langue (`9 h 12` ou `9:12 a.m.`) |

### 3.13 Responsive et accessibilité

| # | Étapes | R |
|---|---|---|
| X1 | Largeurs 375, 768, 1024 et 1440 px sur chaque page | Pas de défilement horizontal, éléments tactiles d'au moins 44 px sur mobile |
| X2 | Filtres sur mobile | Panneau plein écran, bouton « Voir les N produits » qui le ferme |
| X3 | Parcours complet au clavier seul (catalogue, fiche, panier, paiement) | Focus visible partout, ordre logique, tiroir et dialogues fermables par Échap |
| X4 | Lecteur d'écran (NVDA ou Narrateur) sur l'en-tête, les filtres, la fiche et le panier | Repères (`header`, `nav`, `main`), titres hiérarchisés, boutons nommés, états annoncés (accordéon `aria-expanded`, erreurs de formulaire liées au champ) |
| X5 | Zoom à 200 % | Contenu lisible, rien de masqué |
| X6 | Contrastes (outil des DevTools) | Texte normal au moins 4,5:1 |
| X7 | Lighthouse, catégorie Accessibilité, sur l'accueil, le catalogue et la fiche | Score relevé et anomalies listées (pas de seuil contractuel, preuve seulement) |

### 3.14 Absence de régression par rapport au L2

Comparer avec `main` (v0.2.0 et correctifs), lancé de la même façon sur la même base.

| # | Contrôle | R |
|---|---|---|
| N1 | Toutes les routes de `main` existent encore : `/`, `/produits`, `/produits/:id`, `/recherche`, `/magasins`, `/panier`, `/commandes`, `/commandes/:id`, `/compte`, `/compte/mfa`, `/connexion`, `/inscription`, `/verifier-courriel`, `/mot-de-passe-oublie`, `/reinitialiser-mot-de-passe`, `/admin`, `/confidentialite` | Même comportement fonctionnel. `/paiement` est une nouvelle route. |
| N2 | `/admin` avec l'administrateur : créer, modifier, désactiver un produit, téléverser une image | Comportement identique à `main` (A-ADM-01) |
| N3 | `/compte/mfa` avec le commis | Activation TOTP par saisie de la clé, sans nouveau code QR MFA (L3) |
| N4 | Parcours 3.7 à 3.9 enchaînés | Mêmes statuts et mêmes mouvements de stock que sur `main`. Réconciliation vide (`GET /staff/inventory/reconciliation`). |
| N5 | Tests automatisés de la révision | `npm run lint`, `typecheck`, `format:check`, `test`, `build` et `npm audit --audit-level=high` OK. Comparer le nombre de tests avec `main`. |
| N6 | Taille du bundle (`npm run build`) | Écart avec `main` relevé et expliqué (polices Geist ajoutées) |

## 4. Résultat

| Section | Exécutée par | Date | Navigateurs | Verdict | Anomalies (issue) |
|---|---|---|---|---|---|
| 3.1 à 3.14 | | | | | |

Une anomalie bloquante (perte de fonction L2, erreur de prix, fuite de données entre comptes, texte manquant dans une langue, blocage clavier) empêche la validation. Chaque anomalie fait l'objet d'une issue liée à #141.

Cette recette ne remplace ni la recette Android du Mobile ni la recette du Bureau.
