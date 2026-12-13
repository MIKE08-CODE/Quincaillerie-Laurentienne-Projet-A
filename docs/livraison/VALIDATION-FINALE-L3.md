# Validation technique finale L3

## Resultats

| Controle | Resultat | Statut |
|---|---|---|
| API | 1031 tests valides cumulativement | Avec reserve |
| Couverture API | 94,37 % | Objectif atteint |
| Web | 176 reussis, 1 ignore | Technique |
| Desktop | 66 reussis, 0 echec | Technique |
| Mobile | 64 reussis, 1 ignore | Technique |
| Audit npm Web | 0 vulnerabilite | Conforme |
| Audit npm Mobile | 0 vulnerabilite | Conforme |
| Audit NuGet | 0 paquet vulnerable detecte | Conforme |
| OWASP ZAP apres correction | 0 haute, 0 moyenne, 1 basse, 4 informatives | Avec reserve |
| Corpus RAG | 34 documents, 42 fragments indexes | Realise |
| References RAG | 39 references presentes | Conforme |
| Evaluation RAG | 30/40 comportements attendus | Partielle |
| A-D5 | 5 tests specifiques reussis | Isolation structurelle |

## Performance API locale

| Route | Requetes | Succes | Mediane | P95 |
|---|---:|---:|---:|---:|
| Produits | 20 | 20 | 45,72 ms | 48,90 ms |
| Categories | 20 | 20 | 38,55 ms | 48,94 ms |
| Magasins | 20 | 20 | 36,80 ms | 39,63 ms |

Objectif de 300 ms atteint sur les trois routes mesurees.

## Reserves

- Les 1031 tests API sont valides sur plusieurs executions.
- La couverture provient de la suite API initiale.
- Deux tests clients d'integration restent ignores.
- Le formatage a ete controle avec adaptation des fins de ligne Windows.
- Les performances de production ne sont pas mesurees.
- Le scan OWASP local ne couvre pas tous les parcours authentifies.
- Le RAG a rencontre des indisponibilites et limites du fournisseur.
- La pertinence humaine et la comparaison historique V1/V2 restent a terminer.
- L'objectif de premiere reponse IA sous 8 secondes n'est pas demontre.
- Les recettes metier Web, Desktop et Mobile restent partielles.
- La conformite Loi 25 ne constitue pas une certification juridique.
- Les anciens artefacts Desktop et Android ne sont pas les artefacts finaux.
- Les seuils Must/Should doivent etre confirmes par la recette et la matrice.
- La livraison publique et les approbations restent a effectuer.

## Conclusion

Le candidat est techniquement teste et pret pour la phase de revue
et de preparation de livraison. La conformite integrale L3
n'est pas encore prononcee.
