# desktop — Application de bureau

Application du personnel de Quincaillerie Laurentienne (commis et gérants), conforme à la maquette
`maquette/desktop.pdf` : cadre vert, navigation à gauche, espace de travail clair (A.8.3).

Elle est écrite en C# .NET 8 + MVVM avec **Avalonia** et tourne sous **Windows, macOS et Linux**.
Le cahier des charges demande WPF ou .NET MAUI : cet écart est expliqué dans
[ADR-014](../docs/adr/0014-bureau-avalonia-multiplateforme.md) et doit être approuvé.

## Écrans

| Écran | Ce que l'employé y fait | API |
|---|---|---|
| Connexion | Courriel et mot de passe, puis code MFA à 6 chiffres (envoi automatique au 6ᵉ chiffre) | `POST /auth/login`, `/auth/mfa/verify` |
| Première connexion (A-AUTH-06) | Activation de la MFA dans le poste : code QR (ou clé à saisir), puis premier code; aucun passage par le site web | `POST /auth/mfa/setup`, `/auth/mfa/enable` |
| Commandes | Indicateurs du magasin (cliquables), onglets À préparer · En cours · Prêtes, liste de prélèvement à cocher, « Marquer prête » actif seulement quand tout est coché, bon imprimable | `GET /staff/orders`, `POST /staff/orders/{id}/prepare` et `/ready` |
| Cueillette | Champ de lecture toujours actif (lecteur USB ou saisie). Bouton « Webcam » : lecture du QR par la caméra (FlashCap + ZXing.Net), aperçu en direct, caméra éteinte dès le code lu ou en quittant l'écran, aucune image enregistrée. 1ʳᵉ Entrée : la commande s'affiche pour vérifier le client. 2ᵉ Entrée : remise confirmée. Sans code : numéro + nom de famille. Liste des commandes prêtes avec leur ancienneté (à signaler après 7 jours) | `POST /staff/pickups/validate` |
| Stocks | Recherche par nom ou SKU, filtres Tous · Stock faible · Rupture, en main, réservé, disponible et seuil | `GET /staff/inventory` |
| Réception (gérant) | Choix des produits reçus, quantités, bordereau enregistré en une fois avec sa référence | `POST /staff/inventory/receive` |
| Catalogue | Prix et marques pour répondre au comptoir ou au téléphone, recherche FR/EN | `GET /products`, `/search` |

Le code QR contient l'identifiant de la commande : le poste l'utilise seulement pour **afficher** la
commande avant la remise. La signature, l'expiration et le magasin sont vérifiés par l'API à la
confirmation.

**Raccourcis :** F2 cueillette (focus sur le champ de lecture), F3 recherche de stock, F5 actualiser,
Ctrl+P (⌘+P sur Mac) imprimer le bon de la commande ouverte, Échap annuler une remise.

**Pas encore d'écran faute de point de terminaison :** ajustements de stock (A-INV-03), retours
(A-INV-06). Ils seront ajoutés avec `POST /staff/inventory/adjust` et l'API des retours.

**Police :** Geist (SIL Open Font License 1.1, `Resources/Fonts/OFL.txt`), intégrée à l'exécutable.
Les numéros de commande et les SKU utilisent la police à chasse fixe du système (Cascadia Mono, Menlo
ou DejaVu Sans Mono).

**Impression :** le bon de préparation est un fichier HTML (`bon-QL-….html`, dossier temporaire) ouvert
dans le navigateur par défaut, qui affiche directement la boîte d'impression.

## Configuration de l'URL de l'API

`appsettings.json` (copié à côté de l'exécutable) :

```json
{ "Api": { "BaseUrl": "http://localhost:8000/api/v1", "TimeoutSeconds": 10 } }
```

La variable d'environnement `QL_API_BASE_URL` a priorité sur le fichier, par exemple pour viser l'API
déployée (`https://<hôte-de-l-api>/api/v1`, **à compléter après le déploiement**). L'URL doit être
absolue (`http` ou `https`) ; une URL invalide arrête l'application avec un message explicite. Aucun
secret n'est stocké dans ce fichier.

## Lancer

Prérequis : SDK .NET 8 ou plus récent (Windows, macOS ou Linux) et l'API lancée (voir `api/README.md`).
`RollForward=Major` permet d'utiliser un runtime plus récent si .NET 8 n'est pas installé.

Linux / macOS :

```bash
cd desktop
dotnet run --project src/QuincaillerieLaurentienne.Desktop
# ou, vers une autre API :
QL_API_BASE_URL=http://127.0.0.1:8011/api/v1 dotnet run --project src/QuincaillerieLaurentienne.Desktop
```

Windows (PowerShell) :

```powershell
cd desktop
$env:QL_API_BASE_URL = "https://<hôte-de-l-api>/api/v1"; dotnet run --project src/QuincaillerieLaurentienne.Desktop
```

## Contrôles

```powershell
dotnet build -c Release                                   # avertissements traités comme des erreurs
dotnet test -c Release --filter "Category!=Integration"   # tests unitaires (HTTP simulé)
$env:QL_API_INTEGRATION_URL = "http://localhost:8000/api/v1"
dotnet test -c Release --filter Category=Integration      # contre une API réelle
dotnet list package --vulnerable --include-transitive     # audit NuGet
```

Le workflow `desktop-ci` exécute la restauration, le build, les tests hors
intégration et l'audit NuGet.

| Dossier | Rôle |
|---|---|
| `src/QuincaillerieLaurentienne.Desktop/Models/` | Modèles de données (produit, page, paramètres) |
| `src/QuincaillerieLaurentienne.Desktop/ViewModels/` | `StaffDashboardViewModel`, `ProductListViewModel` (logique de présentation) |
| `src/QuincaillerieLaurentienne.Desktop/Views/` | Fenêtre principale et écrans (`.axaml`) |
| `src/QuincaillerieLaurentienne.Desktop/Themes/` | Couleurs, typographie et styles des contrôles |
| `src/QuincaillerieLaurentienne.Desktop/Services/` | Client HTTP de l'API, configuration, code de cueillette, bon de préparation |
| `src/QuincaillerieLaurentienne.Desktop/Resources/Fonts/` | Police Geist (OFL) |
| `tests/QuincaillerieLaurentienne.Desktop.Tests/` | Tests xUnit |
