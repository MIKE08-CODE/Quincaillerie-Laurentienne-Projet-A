# ADR-012 — Paiements Stripe en mode test : PaymentIntents, webhooks signés et idempotents

- **Statut :** Proposé (2 décembre 2026, #73). À accepter par le responsable.
- **Exigences :** A.2.2 (Stripe en mode test seulement), A-ORD-03 à A-ORD-06, RA-A-03, RA-A-04, défis A-D2, A-D3 et A-D6, décision de #73 (expiration à 15 minutes et paiements tardifs).

## Décision

1. **Payment Intents** (le cahier autorise Checkout ou Payment Intents). Le web et le mobile partagent le même `POST /checkout`, qui renvoie un `client_secret`. Le mobile s'en sert avec la PaymentSheet.
2. **Aucune bibliothèque Stripe :**
   - appels REST en HTTPS avec la bibliothèque standard, comme Brevo et Cloudinary ;
   - une **clé d'idempotence** à chaque écriture (création, annulation, remboursement) ;
   - vérification de signature selon le schéma publié par Stripe : HMAC-SHA256 de `"<t>.<corps brut>"`, comparaison à temps constant, tolérance de 5 minutes.
3. **Mode test imposé :**
   - toute clé `sk_live_` ou `pk_live_` empêche l'API de démarrer, et le client refuse toute clé qui n'est pas `sk_test_` ;
   - sans clé secrète ni secret de webhook, les paiements sont désactivés (503) et le reste de l'API fonctionne.
4. **Webhook `POST /api/v1/webhooks/stripe` :**
   - corps brut vérifié ;
   - `payment_events` (clé primaire = identifiant de l'événement, `INSERT … ON CONFLICT DO NOTHING`) : un événement rejoué n'est traité qu'une fois ;
   - `payment_intent.succeeded` fait passer la commande à `paid` par l'acteur SYSTÈME, seulement si le montant et la devise correspondent.
5. **Paiement tardif :** un `payment_intent.succeeded` pour une commande `expired` ou `cancelled` déclenche un remboursement automatique, avec une clé d'idempotence dérivée de l'événement ; l'état final ne change pas. À l'expiration (avec #72), le PaymentIntent sera aussi annulé.
6. **Montants :**
   - en cents entiers, calculés par `pricing.compute_totals` à partir des prix en base ;
   - TPS et TVQ calculées chacune sur le sous-total après rabais, arrondies au cent, la demie vers le haut (A-D6) ;
   - le total respecte la contrainte SQL `total_consistent`.
7. **Confidentialité :** `payment_events.payload` ne conserve qu'un résumé (identifiant, montant, devise, statut), jamais l'adresse courriel ni les données de carte du client.

## Conséquences

- Les tests signent les événements localement avec un secret de test et simulent les remboursements : aucun appel réseau, aucune vraie clé.
- **Livré ici (#73, partie 1) :** calcul des prix et taxes, webhook signé et idempotent, passage à `paid`, paiement tardif.
- **Reste, avec #72 (#90) :** `POST /checkout` (réservation du stock, création de la commande et du PaymentIntent), expiration à 15 minutes avec libération atomique du stock et annulation du PaymentIntent, test de charge A-D1 par HTTP, preuve de bout en bout de A-D2.
- **Mise en service par le responsable :** créer un compte Stripe gratuit en mode test, saisir `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` et `STRIPE_PUBLISHABLE_KEY` dans Render, puis déclarer l'URL du webhook dans le tableau de bord Stripe (mode test).

## Alternatives écartées

| Option | Raison |
|---|---|
| Stripe Checkout (page hébergée) | Simple pour le web, mais le mobile demande la PaymentSheet ; Payment Intents sert les deux clients avec une seule route |
| Bibliothèque `stripe` | Dépendance de plus, pour trois appels REST et une vérification HMAC documentée et testée ici |
| Confirmation au retour du navigateur | Interdite par A-ORD-05 : seul un webhook vérifié confirme un paiement |
