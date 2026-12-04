# Conformité et preuves — L2

## Grille A.11 par exigence

La référence de code est l’assemblage `d009242`, sauf révision indiquée dans la ligne. Les identifiants P01 à P13 relient les résultats à leurs sources testées. La mise en ligne sur une révision L2 reste à établir. [Index des preuves](../livraison/L2-PREUVES.md)

| ID | Critère officiel synthétisé | Priorité | Composants | Issues | PR | Tests | Preuves | Statut observé | Action restante |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A-ORD-01 | Panier persistant serveur et fusion invité à la connexion | Must | API/Web/Mobile | 70, 71, 14, 15 | 76, 91, 109, 110 | test_cart, test_cart_merge | P01 | Testé automatiquement | Rejouer la synchronisation Web/Mobile |
| A-ORD-02 | Choix du magasin et validation de la disponibilité | Must | API/Web/Mobile | 70, 14, 15 | 76, 109, 110 | test_cart, test_checkout | P01/P03 | Validé en Web local | Vérifier les ruptures sur Mobile |
| A-ORD-03 | Prix, promotions et taxes recalculés côté serveur | Must | API/Stripe | 73 | 106, 108 | test_pricing, test_checkout | P01/P03 | Validé en Sandbox | Rejouer sur le SHA de remise |
| A-ORD-04 | Réservation transactionnelle et expiration à 15 min | Must | API/PostgreSQL | 72, 73 | 90, 108, 115 | test_inventory_reservations, test_checkout | P01/P02/P03 | Charge automatisée et expiration Sandbox | Contrôler l’expiration après déploiement |
| A-ORD-05 | Paiement test confirmé par webhook signé | Must | API/Web/Stripe | 73, 14 | 106, 108, 109 | test_stripe_webhook | P03 | Validé en Sandbox Web | Recette Mobile et déploiement |
| A-ORD-06 | Webhooks idempotents, identifiants enregistrés | Must | API/Stripe | 73 | 106 | test_stripe_webhook | P01/P03 | Validé en Sandbox | Rejouer sur le SHA de remise |
| A-ORD-07 | Machine à états et transitions horodatées avec auteur | Must | API/clients | 75, 74 | 77, 107 | test_order_state, test_orders_pickup | P01/P04 | Testé et parcours principal observé | Valider la chronologie Mobile |
| A-PCK-01 | Jeton signé à l’état prêt, QR Web et Mobile | Must | API/Web/Mobile | 74, 14, 15 | 107, 109, 110 | test_orders_pickup | P01/P04 | Testé et QR Web observé | Valider le QR Mobile hors ligne |
| A-PCK-02 | Lecture QR ou numéro et nom, refus intermagasin et rejeu | Must | API/Bureau | 74, 19 | 107, 112 | test_orders_pickup | P01/P04/P07 | Jeton saisi et validé | Tester le lecteur, la voie manuelle et le refus intermagasin au Bureau |
| A-PCK-03 | Retrait horodaté avec auteur et jeton à usage unique | Must | API/Bureau | 74, 19 | 107, 112 | test_orders_pickup | P04 | Validé manuellement en recette locale | Rejouer sur la distribution finale |
| A-INV-01 | Stock par produit et magasin, rapproché du grand livre | Must | API/Bureau | 99 | 101, 112 | test_inventory, test_staff_inventory | P01/P03/P04 | Testé, rapprochement observé | Valider les autorisations Bureau |
| A-INV-02 | Réception par gérant pour une liste de produits | Must | API/Bureau | 99, 19 | 101, 112 | test_staff_inventory, StaffDashboardTests | P01/P07/P09 | API multi-ligne testée. Écart sur `d009242`, corrigé et testé sur `c7285a7`, revue requise | Valider le bordereau avec l’API isolée et le nouveau paquet Windows |
| A-INV-05 | Préparation en magasin, checklist et statut prêt | Must | API/Bureau | 74, 19 | 107, 112 | test_orders_pickup | P01/P04 | Préparation confirmée | Rejouer sur la distribution finale |
| A-PRV-01 | Profil, langue et préférences de communication | Must | API/Web | 68, 14 | 89, 109 | test_profile | P01 | Testé, revue requise | Confirmer le parcours de bout en bout |
| A.8.2 | Suivi Mobile, QR et hors ligne après chargement | Obligatoire | Mobile | 15, 118 | 110, 117, 119 | Jest | P05/P10 | Recette partielle, correctifs #118 proposés sur `b9426b4` | Rejouer #118 et le parcours intégral |
| A.9/§7 | RAG Web avec citations, feedback et mesures sur 20 questions | Obligatoire | API/Web/RAG | 94–98 | 100, 102–105 | test_chat, test_rag_pipeline, test_rag_evaluation | P06 | Testé localement, mesures bloquées | Valider le corpus et exécuter OpenAI |
| ENF-12 | Couverture API minimale de 60 % | Obligatoire | API | 73 | 108 | pytest-cov | P01/P02/P13 | 94,81 % sur `d009242`, 867 tests réussis | Consigner sur le SHA de remise |
| A-D1 | Éviter la survente pour 50 acheteurs et cinq unités | Obligatoire | API/PostgreSQL | 72, 73 | 90, 108 | test_checkout | P01/P02 | Testé automatiquement | Rejouer sur le SHA de remise |
| A-D2 | Ignorer le prix client et appliquer les taxes serveur | Obligatoire | API/Stripe | 73 | 106, 108 | test_pricing, test_checkout | P01/P03 | Testé et rapproché en Sandbox | Conserver la preuve sur le SHA de remise |
| A-D3 | Refuser les webhooks falsifiés et traiter une seule fois | Obligatoire | API/Stripe | 73 | 106 | test_stripe_webhook | P01/P03 | Testé et rejeu Sandbox observé | Rejouer sur le SHA de remise |
| A-D4 | Empêcher l’IDOR et l’accès intermagasin | Obligatoire | API/Bureau | 74, 99 | 101, 107 | test_orders_pickup, test_staff_inventory | P01/P04 | Refus API testés, recette Bureau partielle | Consigner le refus intermagasin sur le poste |

Relevé de reprise du 3 décembre 2026. La L2 est en intégration. La L1 et ses preuves sont suivies dans la [matrice L1](matrice-tracabilite-l1.md).

| Exigence | Code et preuve disponible | Réception restante |
|---|---|---|
| A-ORD-01/02 | Panier serveur et magasin dans #76. Fusion du panier invité dans #91. Test web de fusion avec API simulée sur la branche #14. | Fusion et vérification du panier partagé par web et mobile. |
| A-ORD-03 à 06 | #90, #106 et #108. Verrouillage, prix et promotions serveur, taxes, signature et déduplication Stripe, expiration et remboursement tardif. | [Recette Stripe sur d009242](rapport-recette-technique-l2.md#recette-stripe-sandbox-exécutée-sur-d009242). Paiement API et navigateur, remboursement, taxes, relivraison HTTP et expiration naturelle de 900 secondes vérifiés en bac à sable isolé. Contrôler le traitement périodique après déploiement autorisé sur l’environnement de recette. |
| A-ORD-07, A-PCK-01 à 03 | #77 et #107. Historique, QR, validation manuelle et concurrence de cueillette. Les écrans web, mobile et bureau sont sur leurs branches dédiées. | Parcours client et personnel sur Android, web et Windows, et contrôle intermagasins. |
| A-INV-01, 02 et 05 | Grand livre L1, réservation #90, inventaire #101, préparation #107. Le bureau utilise les contrats #101 et #107. | Vérifier les rôles du personnel, la réception et les mouvements dans une version d’API intégrée. |
| Compte client | #89 et édition du profil web. #88 pour les sessions natives. | Approbation indépendante et vérification des parcours avec les routes intégrées. |
| RAG v1, §7.1 et §7.2 | #100, #102 à #105. Contrôle automatique de 34 documents et 18 370 mots FR/EN. Jeu de 20 questions préparé. | Validation humaine de chaque document, ingestion réelle, évaluation, seconde revue de cinq réponses et publication des métriques mesurées. |
| Couverture API | La CI initiale de #108 a publié 97 % et 665 tests. Après les correctifs, 69 tests ciblés ont réussi sur PostgreSQL isolé et Stripe simulé, avec 63 % sur l’API entière et 93 % sur le service checkout. | Attacher le rapport complet sur le dernier commit et une version intégrée. |
| §9.2 · Déploiement et gestion du projet | Branches de travail web, Expo et bureau. Statuts suivis dans GitHub Projects. | CI verte et preuve de distribution des trois clients, rapports de sprints 4 à 6, feuilles de temps, avancement, risques et actions de rétrospective authentiques. |

## Défis et vérifications

- **A-D1** — le test HTTP envoie 50 tentatives simultanées pour 5 unités. Il vérifie 5 acceptations, 45 refus, 5 unités réservées et aucun écart du grand livre. Rejouer sur PostgreSQL isolé à la révision intégrée. Le test simule Stripe.
- **A-D2** — le test falsifie les prix de la requête, puis vérifie que les prix sont relus en base. Le test de promotion vérifie la remise avant les taxes et le montant exact envoyé à Stripe.
- **A-D3** — les tests couvrent une signature invalide, le rejeu, les livraisons simultanées et le remboursement tardif. La déduplication s’appuie sur l’identifiant d’événement et la clé Stripe de remboursement dérivée de l’intention de paiement. En bac à sable, Stripe a relivré le même événement signé et la route a répondu HTTP 200. Le statut, les mouvements et le nombre de lignes de cet événement sont restés identiques.
- **A-D4** — #101 et #107 couvrent l’accès aux commandes et la séparation entre magasins. La concurrence de cueillette doit conserver une seule transition et un seul mouvement de vente pour une commande.
- **A-D6** — `compute_totals` utilise des cents entiers et `Decimal` pour les deux taxes, arrondies séparément au cent.

Rapport de référence des défis dans `docs/challenges.md` sur #107 et #108. Les journaux de CI et les preuves de parcours réel doivent pointer vers le SHA effectivement testé.

## Mesures RAG à publier après l’exécution

| Mesure §7.2 | Méthode | Résultat |
|---|---|---|
| Récupération @k | Source attendue parmi les k premiers fragments | À mesurer |
| Exactitude des réponses | Grille correcte, partielle ou incorrecte, deuxième évaluateur sur 5 questions | À mesurer |
| Exactitude des citations | Source citée qui étaye la réponse | À mesurer |
| Exactitude des refus | Questions hors périmètre ou malveillantes refusées selon le comportement attendu | À mesurer |
| Latence | Médiane et 95e centile | À mesurer |

Pour la version finale du rapport, consigner l’environnement, le commit, les versions du corpus et du jeu d’évaluation, le modèle, le nombre de questions valides et les résultats bruts. Les données d’équipe manquantes seront ajoutées à partir des relevés réels. La version `v0.2.0` sera préparée sur autorisation.
## Vérification du 3 décembre 2026

- Checkout #108, commit 83e4c41 : 670 tests et 96 % de couverture API. CodeQL, Gitleaks et démarrage en mode production sont passés. Le test A-D1 et les tests de checkout utilisent Stripe simulé. [Journal CI API](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/actions/runs/47090995646).
- Web #109 : Vite et 66 tests locaux réussis. Les contrôles de sécurité de la branche dépendent des correctifs #89 et #93.
- Mobile #110 : TypeScript, 13 tests locaux et export Android réussis. La recette de distribution et le parcours sur appareil sont à produire.
- Bureau #112 : 21 tests et build .NET sur le runner Windows. Le contrôle d’applications de la machine locale bloque l’assembly de test. [Journal CI bureau](https://github.com/MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A/actions/runs/47090609954).
- L’[export OpenAPI checkout](../api/openapi-l2-checkout.json) est généré par FastAPI sur la tête vérifiée de #108. Le contrat global sera régénéré après intégration des routes des autres PR.

## Recette d’intégration

Voir le [rapport de recette consolidée](rapport-recette-technique-l2.md), le [contrat OpenAPI des 47 chemins](../api/openapi-l2.json) et le [parcours de démonstration et de livraison](integration-recette-l2.md). La couverture et la preuve unitaire ne se substituent pas à la réception Stripe et à l’évaluation RAG demandées en §9.2.
