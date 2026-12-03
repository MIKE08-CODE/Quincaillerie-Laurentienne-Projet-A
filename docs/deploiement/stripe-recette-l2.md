# Stripe test en environnement isolé — L2

## Préparer le bac à sable

1. Ouvrir le [sélecteur de bacs à sable Stripe](https://dashboard.stripe.com/sandboxes). Sélectionner un bac dédié ou en créer un avec le compte autorisé. Vérifier que les objets et les clés sont de test. [Clés Stripe](https://docs.stripe.com/keys)
2. Préparer une base PostgreSQL 16 avec pgvector dédiée et une API de recette. Vérifier l’hôte et le nom de base de `DATABASE_URL`. Appliquer `alembic upgrade head` dans `api/`, puis amorcer les magasins, produits et stocks de recette. Préparer deux comptes clients vérifiés et un membre du personnel lié au magasin. Consigner la révision et le stock initial.
3. Dans l’environnement privé de l’API, renseigner `STRIPE_SECRET_KEY` (préfixe `sk_test_`), `STRIPE_PUBLISHABLE_KEY` (préfixe `pk_test_`) et `STRIPE_WEBHOOK_SECRET` (préfixe `whsec_`). Le secret webhook dépend du récepteur choisi. Garder les valeurs hors de Git, des commandes partagées, de la conversation et des captures. Après configuration, vérifier `/health` et le proxy du web de recette vers l’API.

## Webhook

En local, authentifier la CLI au bac autorisé puis lancer :

```text
stripe listen --events payment_intent.succeeded,payment_intent.payment_failed --forward-to http://127.0.0.1:8000/api/v1/webhooks/stripe
```

Saisir le secret du listener dans l’environnement privé, puis démarrer ou redémarrer l’API. Garder la CLI active. Pour une recette joignable en HTTPS, créer une destination snapshot dans [Workbench](https://dashboard.stripe.com/webhooks), sélectionner les deux événements et indiquer `https://<hôte-recette>/api/v1/webhooks/stripe`. Utiliser le secret de cette destination. Vérifier une livraison 2xx et garder uniquement les identifiants de preuve expurgés. [Webhooks Stripe](https://docs.stripe.com/webhooks)

## Paiement et stock

1. Dans le web de recette, choisir un magasin et un article. Avec le compte vérifié, lancer le checkout et relever numéro, montant en CAD, scénario et heure de réservation. L’API doit indiquer `pending_payment` et réserver le stock sans vente.
2. Saisir la [carte de test Stripe](https://docs.stripe.com/testing#cards) de succès 4242, avec date future et CVC de test. Attendre la livraison de `payment_intent.succeeded`. Relever le passage unique à `paid` et la concordance du total. Vérifier que le stock reste réservé jusqu’à la cueillette.
3. Sur le bureau, préparer et marquer prête la commande. Présenter le QR puis valider au magasin affecté. Vérifier une vente et la diminution du stock physique, même si le QR est lu à nouveau. Contrôler `GET /api/v1/staff/inventory/reconciliation?store_id=<magasin>` avec le rôle autorisé.
4. Rejouer le même événement dans Workbench avec **Resend**, ou exécuter `stripe events resend <event_id> --webhook-endpoint=<endpoint_id>` sur la destination HTTPS de recette. Vérifier l’issue de déduplication et l’absence de mouvement en double. Avec le listener local actif, exécuter `stripe events resend <event_id> --confirm` sans identifiant de destination. En Docker, exécuter cette commande dans le conteneur du listener. Comparer le même identifiant dans la livraison HTTP 200 et dans les preuves applicatives de déduplication. Vérifier les mouvements et le nombre d’enregistrements avant et après. [Rejeu Stripe](https://docs.stripe.com/webhooks#manual-retries)

## Expiration et paiement tardif

- Abandonner un checkout et laisser l’API de recette en fonctionnement. Sans ouvrir de nouveau checkout, attendre au moins 15 minutes et un passage du traitement périodique. Contrôler `expired` et la libération du stock, puis vérifier la réconciliation. Une tentative de règlement sur un PaymentIntent annulé doit échouer côté Stripe.
- Tester séparément la livraison retardée. Effectuer un paiement dans la fenêtre avec la destination de recette temporairement indisponible, puis rétablir et renvoyer l’événement signé. La date de paiement Stripe, et non l’heure de livraison, détermine le traitement. Conserver les heures du paiement, de livraison et de transition.
- Pour prouver le chemin de remboursement d’un paiement effectivement postérieur à l’échéance, utiliser le test déterministe de #108 avec Stripe simulé. Un succès Stripe après annulation n’est pas un scénario reproductible à volonté en bac à sable. Consigner séparément la preuve automatisée du remboursement, l’essai d’annulation en bac et tout cas réel de paiement tardif observé.

Chaque preuve indique l’identifiant de commande, l’événement expurgé, le commit, l’environnement, le résultat de réconciliation et le verdict. Les paiements, webhooks et remboursements de recette restent dans le bac à sable.
