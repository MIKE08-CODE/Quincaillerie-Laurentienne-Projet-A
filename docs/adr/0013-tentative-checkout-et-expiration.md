# ADR-013 — Tentative de checkout et expiration

**Statut :** proposé dans #108 pour la L2.

Une réponse HTTP peut être perdue après la réservation. Un même client peut aussi lancer le paiement sur deux appareils. Le checkout associe la tentative UUID au client, sérialise les changements liés à ce client et conserve une seule réservation en attente pour le panier inchangé. Stripe reçoit une clé dérivée de l’identifiant immuable de commande. L’accès à une tentative est borné à son compte et à la durée de la réservation.

Le webhook est l’autorité de confirmation. Il déduit un règlement tardif de la date de l’événement signé et utilise une clé de remboursement stable. La commande garde un instantané des lignes pour que le paiement ne supprime pas un produit ajouté ou une quantité modifiée. Le stock d’une commande payée reste réservé jusqu’à la cueillette.

Le traitement périodique utilise l’API en fonctionnement et le verrouillage par ligne, avec passage opportuniste lors du checkout. Vérifier en recette le comportement de l’hébergeur lors de la mise en veille et de la reprise. La réservation de remplacement est vérifiée avant l’annulation de l’intention Stripe précédente. Les scénarios avec Stripe réel restent requis pour confirmer la récupération après erreur réseau.

## Fin de réservation au retrait

La proposition de cueillette #107 lie le jeton signé à la commande et au magasin, conserve son empreinte et exige l’état `ready_for_pickup`. Le personnel doit disposer d’un rôle et d’une affectation autorisés. La transaction verrouille la commande, libère la réservation, inscrit la vente et conserve l’acteur de la transition. La valeur de ces contrôles repose sur leur exécution côté API, y compris lorsque la recherche du retrait utilise le numéro et le nom.

La recette Sandbox de `d009242` a vérifié l’expiration naturelle et le remboursement tardif. La cueillette par jeton a également été observée au Bureau sur `a00e1e6`. Les décisions restent proposées dans leurs PR jusqu’à revue. [Preuves L2](../livraison/L2-PREUVES.md)

Consulter l’[export OpenAPI des routes de paiement](../api/openapi-l2-checkout.json) et la [matrice de recette](../gestion-projet/matrice-tracabilite-l2.md).
