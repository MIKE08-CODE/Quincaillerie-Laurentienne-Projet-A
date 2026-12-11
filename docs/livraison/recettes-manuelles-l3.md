# Recettes manuelles L3 — commandes prêtes à exécuter

Environnement **local isolé** (jamais la production). Candidat : `integration/v1.0.0-rc`. Les fonctions
Gemini et Google sont **désactivées** sans clé : elles ne font pas partie de ces recettes (leurs tests
automatisés utilisent des services simulés et ne valent pas validation réelle).

## 0. Préparer la pile locale (PowerShell, depuis la racine du dépôt)

```powershell
git fetch origin; git switch --detach origin/integration/v1.0.0-rc
docker exec ql-test-db psql -U test -d postgres -c "CREATE DATABASE ql_recette_l3"
cd api
$env:APP_ENV="development"; $env:DATABASE_URL="postgresql+psycopg://test:test@127.0.0.1:5433/ql_recette_l3"
$env:SECRET_KEY=python -c "import secrets;print(secrets.token_urlsafe(48))"
$env:MFA_ENCRYPTION_KEY=python -c "from cryptography.fernet import Fernet;print(Fernet.generate_key().decode())"
python -m alembic upgrade head; python -m app.seed.seed_l1
python -m uvicorn app.main:app --port 8000
```

Web (second terminal) : `cd web; npm ci; npm run dev` → http://localhost:5173

## 1. Web

| # | Scénario | Résultat attendu |
|---|---|---|
| W1 | Catalogue : filtres prix 10–100 $ et magasin, liste/grille | Résultats filtrés, combinables |
| W2 | Fiche produit : avis publiés, « Souvent achetés ensemble » | Avis modérés seulement ; suggestions si ≥ 2 commandes |
| W3 | Client : commande payée (Stripe test 4242…), puis « Annuler la commande » | Statut « remboursée », stock libéré |
| W4 | Compte : « Télécharger mes données », puis suppression (mot de passe + case) | Fichier JSON ; déconnexion ; reconnexion impossible |
| W5 | Admin : Personnel (créer, changer le rôle, désactiver), Journal d'audit (filtre « Prix modifié ») | Invitation envoyée ; événements avec auteur |
| W6 | Admin : Outils → CSV (vérifier puis importer), code promo, document de l'assistant | Rapport par ligne ; code utilisable au paiement |
| W7 | Admin : Avis à modérer → Publier | Avis visible sur la fiche |
| W8 | Basculer FR/EN sur chaque écran | Tous les textes traduits |

## 2. Bureau (Windows)

```powershell
cd desktop; $env:QL_API_BASE_URL="http://localhost:8000/api/v1"
dotnet run --project src/QuincaillerieLaurentienne.Desktop
```

| # | Scénario | Résultat attendu |
|---|---|---|
| D1 | Connexion commis (MFA), Commandes : préparer, cocher, marquer prête, imprimer le bon | Statuts et bon conformes |
| D2 | Cueillette : code QR à la webcam et numéro + nom | Remise enregistrée ; refus d'un autre magasin |
| D3 | Opérations : ajustement -25 (commis) → approbation gérant | En attente puis appliqué |
| D4 | Opérations : transfert, retour, commande non récupérée (gérant) | Mouvements et remboursement |
| D5 | Stocks : « Exporter le stock faible (CSV) » | Fichier ouvert dans Excel (accents corrects) |
| D6 | Langue EN | Tous les écrans traduits |

## 3. Mobile (Android)

Installer l'APK de l'artéfact `quincaillerie-android-v1.0.0-rc` (flux `paquets-v1-rc`), API configurée
sur l'URL de recette, ou émulateur.

| # | Scénario | Résultat attendu |
|---|---|---|
| M1 | Catalogue, fiche, avis, suggestions | Affichage correct ; **codes QR rendus (validation `css-what` 8.1.0)** |
| M2 | Panier, paiement test, suivi, QR hors ligne | QR visible sans réseau |
| M3 | Commande payée → « Annuler la commande » | Remboursée |
| M4 | Mon compte → copie de mes données, suppression | Partage JSON ; déconnexion |
| M5 | Langue FR/EN | Tous les écrans traduits |

## 4. Loi 25 (démonstration)

Scénarios W4 et M4, puis vérifier en base : `SELECT email, anonymized_at FROM users WHERE anonymized_at IS NOT NULL;`
→ courriel `@anonyme.invalid`, commandes conservées.
