# Validation technique finale L3

Candidat : a6f8e1f261471f3ce7808f4c6fe9a5a0b0fc678d

PR : https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/pull/211

## Resultats techniques

| Controle | Resultat | Statut |
|---|---|---|
| API | 1031 tests reussis en CI | Valide techniquement |
| Couverture API | Environ 94,38 % | Objectif de 70 % atteint |
| Web | 176 reussis, 1 ignore | Valide techniquement |
| Desktop | 66 reussis | Valide techniquement |
| Mobile | 64 reussis, 1 ignore | Valide techniquement |
| CI du candidat | 25/25 controles reussis | Valide techniquement |
| Audit npm Web | 0 vulnerabilite detectee | Conforme au controle |
| Audit npm Mobile | 0 vulnerabilite detectee | Conforme au controle |
| Audit NuGet | 0 paquet vulnerable detecte | Conforme au controle |
| OWASP ZAP apres correction | 0 haute, 0 moyenne, 1 basse, 4 informatives | Avec reserves |
| RAG V2 | 30/40 comportements attendus | Partiel |
| A-D5 | 5 tests specifiques reussis | Isolation structurelle |
| Installateur Windows | RC3 genere | Artefact candidat |
| APK Android | Genere, installation et catalogue testes | Validation technique |

## Performance API locale

| Route | Requetes | Succes | Mediane | P95 |
|---|---:|---:|---:|---:|
| Produits | 20 | 20 | 45,72 ms | 48,90 ms |
| Categories | 20 | 20 | 38,55 ms | 48,94 ms |
| Magasins | 20 | 20 | 36,80 ms | 39,63 ms |

Objectif de 300 ms atteint sur les routes locales mesurees.

## Cloture des recettes manuelles

La campagne de recettes manuelles a ete interrompue
par decision du testeur afin de privilegier la livraison.

Les declarations recentes de succes ne sont pas retenues
comme preuves de validation fonctionnelle complete.

La verification de la base Stripe/Desktop a retourne
zero commande. Les scenarios correspondants restent
non corroborés.

Les preuves historiques W3, W4 et W5 sont conservees
avec leurs reserves et leur commit source respectif.

Les recettes Mobile completes ne sont pas executees.

## Reserves restantes

- Couverture fonctionnelle Must/Should non certifiee.
- Scan OWASP local non exhaustif des parcours authentifies.
- Performance de production non mesuree.
- Evaluation humaine RAG et comparaison V1/V2 incompletes.
- Conformite Loi 25 non certifiee juridiquement.
- Installateur Windows non signe.
- APK de recette, version applicative 0.1.0.
- Fusion PR 211, deploiement et release finale en attente.

## Conclusion

Le candidat est valide sur le plan des controles techniques
effectues. La conformite integrale L3 reste partielle.

La cloture documentaire ne constitue pas une autorisation
de mise en production.
