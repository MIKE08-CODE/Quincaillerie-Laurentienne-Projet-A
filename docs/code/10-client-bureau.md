# 10. Application de bureau (personnel)

Exigences couvertes : A-AUTH-06 (MFA du personnel, configuration comprise), A-INV-05 (préparation des
commandes), A-PCK-02 et A-PCK-03 (validation de la cueillette), A-PCK-04 (commandes non récupérées),
A-INV-01 (consultation du stock), A-INV-02 (réception, gérant), A-AUTH-05 (isolation par magasin).

> État décrit : branche `feature/refonte-desktop` (modifications **non encore commitées** au moment de la
> rédaction). Les chemins sont relatifs à `desktop/`. L'interface suit `maquette/desktop.pdf`.

**Pile :** C# .NET 8, **Avalonia 12** (vues `.axaml`, liaisons compilées), MVVM avec CommunityToolkit.Mvvm,
`HttpClient`. Bibliothèques : QRCoder (code QR de la MFA), ZXing.Net (lecture du QR de cueillette),
FlashCap (webcam). Tests : xUnit.

> **Écart à faire approuver (ADR-014) :** le cahier demande WPF ou .NET MAUI. WPF ne fonctionne que
> sous Windows, et MAUI n'a pas de cible Linux. Avalonia garde le C#, le XAML et le MVVM, et fonctionne
> sous Windows, macOS et Linux. Les ViewModels, les services et leurs tests n'ont pas changé.

## 10.1 Organisation (MVVM)

| Couche | Fichiers | Rôle |
|---|---|---|
| Entrée | [`Program.cs`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Program.cs), [`App.axaml.cs`](../../desktop/src/QuincaillerieLaurentienne.Desktop/App.axaml.cs) | Lit la configuration, crée le `HttpClient`, ouvre la fenêtre. Si la configuration est invalide, une fenêtre l'explique |
| Configuration | [`SettingsLoader.cs`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Services/SettingsLoader.cs), [`appsettings.json`](../../desktop/src/QuincaillerieLaurentienne.Desktop/appsettings.json) | URL de l'API. La variable `QL_API_BASE_URL` a priorité. URL http(s) absolue obligatoire. Aucun secret |
| Accès à l'API | [`StaffApiClient.cs`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Services/StaffApiClient.cs) | Connexion, MFA, rafraîchissement, commandes, stock, cueillette, réception |
| Modèles | [`StaffModels.cs`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Models/StaffModels.cs) | Commandes, lignes, stock, magasin, identité, avec les textes d'affichage (« 10 h 02 », « 4 jours »…) |
| ViewModel | [`StaffDashboardViewModel.cs`](../../desktop/src/QuincaillerieLaurentienne.Desktop/ViewModels/StaffDashboardViewModel.cs) | Tout l'état du poste et ses commandes (`[RelayCommand]`). Aucune dépendance à Avalonia, donc testable sans interface |
| Vues | [`Views/`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Views/) | `LoginView`, `MainWindow`, `OrdersView`, `PickupView`, `StockView`, `ReceiveView`, plus `QrCodeView` (dessin du QR) |
| Thème | [`Themes/Theme.axaml`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Themes/Theme.axaml) | Couleurs de la maquette, Geist intégrée, classes `card`, `pill ok/warn/danger`, `primary`, `secondary`, `nav`, `segment` |

Le code des vues (`.axaml.cs`) ne gère que ce qui relève de la vue : raccourcis clavier, focus, impression,
webcam et durée d'affichage des confirmations. La logique métier est dans le ViewModel, et les règles
d'affaires sont dans l'API.

## 10.2 Connexion et MFA (A-AUTH-06)

Le parcours est celui de `docs/architecture/authentification.md` (§2.3). Tout se fait **dans le poste**,
sans passer par le site web.

```mermaid
sequenceDiagram
    actor E as Employé
    participant B as Bureau
    participant API
    E->>B: courriel + mot de passe
    B->>API: POST /auth/login {client: "native"}
    alt première connexion (MFA pas encore configurée)
        API-->>B: jeton limité, mfa_setup_required
        B->>API: POST /auth/mfa/setup (jeton limité)
        API-->>B: secret + otpauth://
        B->>E: code QR + clé en groupes de 4
        E->>B: premier code à 6 chiffres
        B->>API: POST /auth/mfa/enable {code, client: "native"}
    else connexions suivantes
        API-->>B: mfa_token (valide 5 min)
        E->>B: code à 6 chiffres
        B->>API: POST /auth/mfa/verify {mfa_token, code, client: "native"}
    end
    API-->>B: access_token + refresh_token
    B->>API: GET /auth/me → rôle et magasins
```

- **`BeginLoginAsync`** renvoie l'étape suivante (`LoginStep`) : `SignedIn`, `MfaRequired` ou `MfaSetupRequired`.
- **Jeton limité :** il est gardé à part (`setupToken`). Il n'ouvre **aucune** route du magasin (l'API répond 403 `mfa_required`) et ne sert qu'à `setup` et `enable`.
- **Écran d'activation** ([`LoginView.axaml`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Views/LoginView.axaml)) :
  - le code QR est dessiné en vecteurs, avec sa marge blanche réglementaire ([`QrCodeView.cs`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Views/QrCodeView.cs), QRCoder) ;
  - la clé est affichée pour une saisie manuelle si le scan échoue ;
  - trois étapes numérotées guident l'employé ;
  - le 6ᵉ chiffre envoie le code automatiquement.
- **Effacement :** la clé et le jeton limité sont effacés dès l'activation, ou dès « Utiliser un autre compte » (`AbandonLogin`).
- **Messages d'erreur :**
  - code faux : vérifier l'heure automatique du téléphone ;
  - délai dépassé : se reconnecter ;
  - compte bloqué : 423, après 5 essais.
- **Rôle :** seuls `clerk`, `manager` et `admin` entrent. Sinon, le poste déconnecte la session.

**Stockage des jetons (A.8.3) :** le jeton d'accès et le jeton de rafraîchissement restent **en mémoire**.
Rien n'est écrit sur le disque, et fermer l'application ferme la session. Sur un 401, le jeton est
rafraîchi une fois, puis la requête est rejouée (`ProtectedAsync`).

## 10.3 Le poste de travail

[`MainWindow.axaml`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Views/MainWindow.axaml) reproduit la maquette :
- en haut, une barre verte : logo, « API connectée » ou « API injoignable », magasin, nom et rôle ;
- à gauche, la navigation et l'encadré des raccourcis ;
- au centre, l'espace de travail clair.

| Menu | Écran | Accès |
|---|---|---|
| Commandes | `OrdersView` | Personnel |
| Cueillette | `PickupView` | Personnel |
| Stocks | `StockView` | Personnel |
| Réception | `ReceiveView` | **Gérant** et administrateur (A-INV-02). Un commis voit l'entrée, mais l'écran lui explique de passer par son gérant |
| Ajustements | Écran d'information | En attente de l'API (A-INV-03) |
| Retours | Écran d'information | En attente de l'API (A-INV-06) |

| Raccourci | Action |
|---|---|
| F2 | Cueillette, avec le focus dans le champ de lecture |
| F3 | Stocks, avec le focus dans la recherche |
| F5 | Actualiser |
| Ctrl+P | Imprimer le bon de la commande ouverte |

- **Écrans :** chaque écran est un enfant d'un `Panel`, et sa visibilité est liée à `Section`. Le conteneur doit garder le `DataContext` du poste, sinon la liaison ne trouve pas `Section` et l'écran reste affiché par-dessus les autres.
- **Messages :** une confirmation s'efface après 4 s. Une erreur reste affichée jusqu'à ce qu'on la ferme.
- **Isolation (A-AUTH-05) :** le poste ne liste que les magasins affectés à l'employé (tous pour un administrateur). Chaque appel passe le `store_id`, que l'API vérifie de son côté.

## 10.4 Commandes et préparation (A-INV-05)

[`OrdersView.axaml`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Views/OrdersView.axaml) :

1. **Indicateurs cliquables :** À préparer, Prêtes à récupérer, Non récupérées depuis plus de 7 jours (en rouge), Stock faible (en ambre). Chacun ouvre l'écran où l'on agit.
2. **Onglets** À préparer, En cours et Prêtes, puis la liste des commandes par heure.
3. **Commande ouverte :**
   - « Commencer la préparation » appelle `POST /staff/orders/{id}/prepare` ;
   - pendant la préparation, les articles se cochent, les lignes cochées sont barrées, et **le prochain article à prélever est surligné** ;
   - « Marquer prête · N articles restants » ne s'active que quand tout est coché, puis appelle `POST /staff/orders/{id}/ready`.
4. **Conflit :** sur un 409 (commande déjà modifiée sur un autre poste), la liste est rechargée. Les cases déjà cochées d'une même commande sont conservées.
5. **Bon de préparation** ([`PreparationSlip.cs`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Services/PreparationSlip.cs)) : une page HTML autonome, ouverte dans le navigateur, qui lance l'impression. Le rendu est le même sur les trois systèmes.

## 10.5 Cueillette (A-PCK-02, A-PCK-03, A-PCK-04)

Trois façons d'identifier la commande, prévues par le cahier :

| Moyen | Fonctionnement |
|---|---|
| Lecteur USB 2D (douchette) | Il agit comme un clavier : il « tape » le jeton puis Entrée dans le champ, qui reste toujours actif |
| **Webcam** | Bouton « Webcam » : aperçu en miroir avec cadre de visée. Le code lu suit **le même chemin** qu'un code tapé |
| Saisie manuelle | Numéro `QL-…` : le poste demande alors le **nom de famille** du client |

- [`PickupCode.cs`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Services/PickupCode.cs) lit l'identifiant de commande dans le jeton (`charge.signature`), **sans vérifier la signature**, seulement pour afficher la commande avant la remise. La signature, l'expiration, le magasin et la remise unique sont vérifiés par l'API à la confirmation (`POST /staff/pickups/validate`).
- **Enchaînement :**
  1. Première Entrée : la commande s'affiche, avec « Code valide · commande prête » après un scan ;
  2. le commis vérifie le nom du client ;
  3. deuxième Entrée : la remise est confirmée ;
  4. Échap annule.
- **Liste « Prêtes à récupérer » :** de la plus récente à la plus ancienne, avec une pastille d'ancienneté (Aujourd'hui, N jours, puis « À signaler » au-delà de 7 jours). L'ancienneté est calculée à partir de la **date de la commande**, car l'API ne fournit pas encore l'heure à laquelle elle est devenue prête.

### Lecture par webcam

| Fichier | Rôle |
|---|---|
| [`WebcamScanner.cs`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Services/WebcamScanner.cs) | Choisit la caméra **couleur** (les caméras infrarouges de reconnaissance faciale sont écartées) et le format non compressé le plus proche de 640 × 480. Analyse une image à la fois en arrière-plan, et s'arrête dès qu'un code est lu |
| [`QrFrameDecoder.cs`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Services/QrFrameDecoder.cs) | Convertit l'image BMP (24 ou 32 bits, dans les deux sens) en niveaux de gris, puis la décode avec ZXing.Net. Les codes clairs sur fond sombre sont lus aussi |
| [`PickupView.axaml.cs`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Views/PickupView.axaml.cs) | Aperçu : seule la dernière image est affichée, sans file d'attente. Il gère aussi l'arrêt de la caméra |

- **Arrêt de la caméra :**
  - dès qu'un code est lu ;
  - avec « Arrêter la caméra » ou Échap ;
  - en quittant l'écran ou à la déconnexion ;
  - à la fermeture de la fenêtre.
- **Vie privée (Loi 25) :** aucune image n'est enregistrée ni envoyée.
- **Erreurs :** une caméra absente, occupée ou refusée produit un message clair. La douchette et la saisie manuelle restent disponibles.
- **Plateformes :** FlashCap fonctionne sous Windows (DirectShow) et Linux (V4L2). macOS n'a pas été vérifié.

## 10.6 Stocks et réception (A-INV-01, A-INV-02)

- **Stocks** ([`StockView.axaml`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Views/StockView.axaml)) :
  - recherche par nom ou SKU (Entrée) ;
  - filtres Tous, Stock faible, Rupture ;
  - colonnes : en main, réservé, disponible, seuil, état. L'état est calculé par l'API.
- **Réception** ([`ReceiveView.axaml`](../../desktop/src/QuincaillerieLaurentienne.Desktop/Views/ReceiveView.axaml)), réservée au gérant :
  1. rechercher le produit, puis choisir la ligne (le focus passe à la quantité) ;
  2. saisir la quantité (1 à 10 000), puis Entrée pour l'ajouter au bordereau (100 produits au plus) ;
  3. ajouter une référence de livraison si besoin ;
  4. un seul envoi `POST /staff/inventory/receive`.

  L'API écrit un mouvement de type `receipt` par ligne dans le grand livre (chapitre 5).

## 10.7 Distribution et CI

- **Paquet** ([`scripts/package.ps1`](../../desktop/scripts/package.ps1)) :
  - exécutable Windows autonome (aucun runtime .NET à installer) ;
  - `appsettings.json` pointant vers l'API publique, en **https obligatoire** ;
  - archive ZIP et son empreinte SHA-256.
- **Workflows :**

  | Workflow | Ce qu'il fait |
  |---|---|
  | `desktop-ci` | Tests (hors intégration) |
  | `desktop-release`, lancement manuel | Vérifie seulement le paquet |
  | `desktop-release`, étiquette `v*` | Crée une version GitHub **en brouillon**, que le responsable relit et publie |
- **Lancer en local :**

  ```bash
  QL_API_BASE_URL=http://localhost:8010/api/v1 dotnet run --project desktop/src/QuincaillerieLaurentienne.Desktop
  ```

## 10.8 Tests

`dotnet test desktop/QuincaillerieLaurentienne.Desktop.sln --filter "Category!=Integration"` : 42 tests
xUnit, avec une API simulée par un `HttpMessageHandler`.

| Fichier | Ce qui est vérifié |
|---|---|
| `StaffDashboardTests.cs` | MFA puis magasin affecté seulement (aucun appel vers un autre magasin). Première connexion avec QR et activation native. Abandon qui efface la clé et le jeton limité. « Prête » impossible avant tout coché. Bordereau de plusieurs produits. Cueillette par jeton, puis par numéro et nom. Codes illisibles refusés |
| `WebcamTests.cs` | QR lu dans des images de webcam simulées (24 bits de bas en haut, 32 bits de haut en bas). Images vides ou tronquées. Exclusion des caméras infrarouges |
| `ApiClientTests.cs`, `SettingsLoaderTests.cs` | Correspondance des champs `snake_case`, erreurs, validation de l'URL |
| `ApiIntegrationTests.cs` | Contre une API réelle (`QL_API_INTEGRATION_URL`), exclu de la CI |

## 10.9 Limites connues

| Écart avec la maquette ou le cahier | Cause | Ce qu'il faut |
|---|---|---|
| Colonne « Allée » et SKU sous chaque article de commande | Les lignes de commande de l'API n'ont que `product_id`, `name` et `quantity` | Ajouter `sku` et l'allée aux lignes de `GET /staff/orders` |
| « Emplacement : Bac C-07 » à la cueillette | Aucun emplacement de commande dans le modèle | Champ d'emplacement à la mise en « prête » |
| « Prête depuis… » | Seule la date de création est fournie | Exposer l'heure du passage à `ready_for_pickup` |
| Ajustements (A-INV-03), Retours (A-INV-06) | Routes absentes de l'API | Routes `staff/inventory/adjust` et retours |
| Exportation CSV du stock (cahier, section Bureau) | Pas encore développée | Bouton « Exporter CSV » sur Stocks |
| Après un scan, le champ montre le jeton et non le numéro | Le jeton sert à la confirmation | Garder le jeton à part et afficher le numéro |
| `CatalogView` et `ProductListViewModel` | Retirés du menu (absents de la maquette) mais encore dans le projet | Supprimer, ou réintégrer, sur décision de l'équipe |
