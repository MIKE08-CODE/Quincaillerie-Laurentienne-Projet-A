# Guide de l'utilisateur / User guide

Captures d'écran et vidéo de démonstration (3 à 5 min) : **à produire par l'équipe** lors de la recette
finale (`docs/livraison/recettes-manuelles-l3.md`). / *Screenshots and demo video: to be produced by the team.*

## Client (Web et Mobile) — FR

1. **Compte** : inscription avec consentement, confirmation du courriel. Connexion par mot de passe (ou Google lorsqu'il sera activé).
2. **Catalogue** : recherche, filtres (catégorie, prix, magasin), fiche avec disponibilité par magasin et avis.
3. **Panier et paiement** : choisir le magasin, appliquer un code promotionnel, payer (Stripe, mode test).
4. **Suivi** : statut de la commande ; annulation possible tant que la préparation n'a pas commencé ; code QR à présenter au comptoir (disponible hors ligne sur le Mobile).
5. **Avis** : après la cueillette, donner un avis (publié après modération).
6. **Mes données** : télécharger une copie ou supprimer le compte (Mon compte).
7. **Conseiller** : questions sur les produits et les politiques, réponses avec sources (lorsque l'assistant est activé).

## Customer (Web and Mobile) — EN

1. **Account**: sign up with consent, confirm your email; sign in with your password (or Google once enabled).
2. **Catalogue**: search, filters (category, price, store), product page with per-store availability and reviews.
3. **Cart and payment**: choose the store, apply a promo code, pay (Stripe test mode).
4. **Tracking**: order status; cancel before preparation starts; show the QR code at the counter (offline on Mobile).
5. **Reviews**: after pickup, write a review (published after moderation).
6. **My data**: download a copy or delete the account (My account).
7. **Advisor**: product and policy questions, answers with sources (once the assistant is enabled).

## Personnel du magasin (Bureau) — FR / Store staff (Desktop) — EN

| Écran / Screen | Commis / Clerk | Gérant / Manager |
|---|---|---|
| Commandes / Orders | Préparer, cocher, marquer prête, imprimer / Prepare, check, mark ready, print | Idem |
| Cueillette / Pickup | Webcam QR ou numéro + nom / Webcam QR or number + name | Idem |
| Stocks / Stock | Consulter, exporter CSV / View, export CSV | Idem |
| Réception / Receiving | — | Bordereau / Receiving slip |
| Opérations / Operations | Ajustement (≤ 20 u. ou 500 $), retour / Adjustment, return | Approbations, transferts, annulation des commandes non récupérées / Approvals, transfers, cancel unclaimed orders |

Raccourcis / Shortcuts : F2 cueillette/pickup, F3 stocks/stock, F5 actualiser/refresh.

## Administrateur (Web) — FR / Administrator (Web) — EN

Tableau de bord, produits, personnel (création, rôle, magasins, désactivation), journal d'audit, avis à
modérer, outils (import CSV, codes promotionnels, documents de l'assistant). MFA obligatoire.
*Dashboard, products, staff, audit log, review moderation, tools (CSV import, promo codes, assistant documents). MFA required.*

## Installation et acces / Installation and access

### Web

FR : ouvrir l'adresse Web communiquee par l'equipe.
Utiliser un navigateur recent.

EN: Open the Web address provided by the team.
Use a recent browser.

### Desktop - Windows

FR :

1. Recuperer l'installateur Windows autorise.
2. Verifier son empreinte SHA256.
3. Executer l'installation.
4. Ouvrir Quincaillerie Laurentienne.
5. Choisir FR ou EN.
6. Se connecter avec un compte personnel autorise.
7. Configurer le MFA si demande.

EN:

1. Obtain the authorized Windows installer.
2. Verify its SHA256 checksum.
3. Run the installer.
4. Launch Quincaillerie Laurentienne.
5. Select FR or EN.
6. Sign in with an authorized staff account.
7. Configure MFA when requested.

L'installateur candidat RC3 n'est pas signe.
The RC3 candidate installer is unsigned.

### Mobile - Android

FR : recuperer l'APK de recette autorise, verifier
son empreinte, installer sur un appareil compatible
puis ouvrir l'application.

EN: Obtain the authorized test APK, verify its
checksum, install on a compatible device and
launch the application.

L'APK actuel est un artefact de recette.
The current APK is a test artifact.

## Depannage / Troubleshooting

| Probleme / Issue | Solution |
|---|---|
| Connexion impossible / Login failed | Verifier compte et mot de passe / Check credentials |
| MFA refuse / MFA rejected | Verifier l'heure de l'appareil / Check device time |
| Catalogue indisponible / Catalogue unavailable | Verifier la connexion / Check connectivity |
| Paiement en attente / Pending payment | Consulter le statut avant de repayer / Check order status before paying again |
| QR illisible / Unreadable QR | Utiliser numero et nom / Use order number and name |
| Assistant indisponible / Advisor unavailable | Reessayer plus tard / Try again later |

## Protection des donnees / Data protection

Ne jamais partager son mot de passe ou son code MFA.
Se deconnecter apres utilisation d'un poste partage.

Never share passwords or MFA codes.
Sign out after using a shared workstation.

## Etat de validation

Ce guide decrit les fonctionnalites implementees.
Les recettes metier incompletes sont documentees
dans le rapport de validation finale L3.
