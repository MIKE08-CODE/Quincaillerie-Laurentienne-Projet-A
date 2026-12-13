# Notes de version v1.0.0 - Projet

Statut : brouillon de release, non publie.

## Perimetre

- Catalogue, recherche et disponibilite par magasin.
- Authentification, sessions et MFA du personnel.
- Panier, commandes et paiements Stripe en mode test.
- Preparation et retrait des commandes.
- Gestion des stocks et administration.
- Protection des renseignements personnels.
- Interfaces Web, Desktop et Mobile bilingues.
- Assistant RAG et corpus de connaissances bilingue.

## Correctifs du candidat

- Renouvellement des sessions Web.
- Reinitialisation du mot de passe.
- Correctifs d'affichage WPF.
- Durcissement API et corrections OWASP.
- Isolation des avis clients du corpus RAG.
- Alignement des references documentaires.
- Preparation de la compilation APK et de la recette Android.

## Artefacts attendus

- Application Web deployee.
- API deployee.
- Installateur Windows.
- APK Android.
- Documentation et preuves L3.

## Limitations

Voir docs/livraison/VALIDATION-FINALE-L3.md.
Les liens et empreintes des artefacts finaux seront ajoutes
apres leur generation et validation.

## Artefacts candidats disponibles

| Artefact | Version | Etat |
|---|---|---|
| Installateur Windows | 1.0.0-rc.3 | Genere, non signe |
| Archive Windows | 1.0.0-rc.3 | Generee |
| APK Android | 0.1.0 | Genere, recette technique validee |

### Empreintes SHA256

Installateur Windows :

BE12054D20ED57F79355CCEFCF886EADAD61CEDCEE9B98EC8CC2A897A1936500

Archive Windows :

3A6B2F195058967FFD3C3079E602876E8C327330058E0BC85E6F9980312E61EE

APK Android :

21853F2E48DF5F62F64A76593231CA1AC51149E61B3A42761F59FD8CBCECE398

## Resultats de validation

- API : 1031 tests reussis.
- Web : 176 tests reussis.
- Desktop : 66 tests reussis.
- Mobile : 64 tests reussis.
- Couverture API : environ 94,38 %.
- CI du candidat applicatif : 25/25 controles reussis.

## Limitations de livraison

- Recettes metier non integralement executees.
- Evaluation RAG partielle.
- Services externes dependants de leur configuration.
- Fusion et deploiement final en attente.
- Artefacts candidats non publies dans une release v1.0.0.

Ces notes ne constituent pas une annonce de publication.
