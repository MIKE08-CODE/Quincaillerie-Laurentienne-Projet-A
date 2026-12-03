# Défis techniques — Projet A (cahier des charges, A.10)

Pour chaque défi, le cahier exige : (1) démontrer le problème par un test ou un script, (2) implémenter
la correction, (3) prouver la correction par un test automatisé, (4) l'expliquer ici. Le livrable L2
(§9.2, artéfact 2) demande au minimum le défi de concurrence (A-D1) et le défi de contrôle d'accès (A-D4).

| Défi | Sujet | État |
|---|---|---|
| A-D1 | Survente des dernières unités (condition de course) | **Résolu** : service (#72) et test de charge HTTP de 50 paiements simultanés (#73) |
| A-D2 | Falsification de prix | **Résolu** : le panier (#70) refuse tout prix ; `/checkout` (#73) ignore un total forgé et relit les prix en base (tests `test_a_d2_*`) |
| A-D3 | Webhooks Stripe en double et falsifiés | **Résolu** (#73) : signature HMAC vérifiée (400), rejeu et livraisons simultanées traités une fois (`test_stripe_webhook.py`) |
| A-D4 | IDOR sur `/orders/{id}` et routes du personnel | **Résolu** (#74 commandes et cueillette, #99 stock du personnel) ; aussi dans le panier (#70) et la machine à états (#75) |
