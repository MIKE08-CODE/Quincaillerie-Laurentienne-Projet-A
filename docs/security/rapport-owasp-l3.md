# Rapport de sécurité L3 — OWASP Top 10 (2021)

Artéfact 2 du L3 (cahier des charges §9.3) : liste de contrôle OWASP Top 10 avec preuves, analyse ZAP
(avant/après), audit des dépendances, risques résiduels et acceptés. Issue #208. État au 2026-12-11.

**Statut des preuves.** « Testé » = test automatisé qui s'exécute dans la CI (`api-ci`, `web-ci`,
`mobile-ci`, `desktop-ci`) ; « PR » = livré dans une PR pas encore fusionnée (voir
`docs/livraison/ordre-integration-v1.md`). Aucune valeur n'est inventée : ce qui n'est pas mesuré est
marqué « à faire ».

## 1. Liste de contrôle

| Catégorie | Mesures | Preuves |
|---|---|---|
| **A01 Contrôle d'accès défaillant** | Rôles par dépendance (`require_roles`), isolation des magasins (`ensure_store_access`, défi A-D4), IDOR → 404, MFA exigée du personnel, actions sur soi-même refusées (admin) | `test_rbac.py`, `test_staff_inventory.py`, `test_orders_pickup.py` (testé) ; `test_stock_ops.py`, `test_admin_staff.py` (PR #188, #189) |
| **A02 Défaillances cryptographiques** | Argon2id, jetons opaques stockés par empreinte, secret MFA chiffré (Fernet), cookies `HttpOnly; Secure; SameSite`, HSTS vérifié au déploiement | `test_tokens.py`, `test_mfa.py`, étape HSTS d'`api-ci` |
| **A03 Injection** | SQLAlchemy paramétré, `LIKE` échappé, validation Pydantic stricte (`extra="forbid"`), CSV exporté sans formule, avis affichés en texte brut, garde-fous du RAG contre l'injection d'invite | `test_security_hardening.py`, `test_rag_v2.py` (40 questions dont 10 adverses, PR #197), `test_stock_ops.py` (CSV) |
| **A04 Conception non sécurisée** | Machine à états unique, réservation transactionnelle (A-D1), prix recalculés côté serveur (A-D2), codes promo réservés atomiquement | `test_checkout.py` (50 achats simultanés), `test_promo_codes.py` (PR #203) |
| **A05 Mauvaise configuration** | En-têtes de sécurité, CORS par liste, aucune valeur sensible par défaut en production, RAG et Google désactivés sans clé | `test_health_and_config.py`, `test_rag_gemini.py` (PR #197), `test_google_auth.py` (PR #207) |
| **A06 Composants vulnérables** | `pip-audit`, `npm audit` (Web), audit strict sans exception (Mobile), `dotnet list --vulnerable`, Dependabot | CI ; `css-what` corrigé (PR #201) ; `minimatch` 11.0.12 : correction locale, CI finale attendue |
| **A07 Identification et authentification** | Politique de mot de passe, verrouillage progressif, limitation de débit, rotation et révocation des jetons, MFA du personnel, Google OIDC vérifié (PKCE, state, nonce, JWKS) | `test_lockout.py`, `test_password_policy.py`, `test_native_session.py`, `test_google_auth.py` (PR #207) |
| **A08 Intégrité des logiciels et des données** | Webhooks Stripe signés et idempotents, actions GitHub épinglées par SHA, archives Bureau avec SHA-256 | `test_stripe_webhook.py`, flux CI |
| **A09 Journalisation et surveillance** | Événements de sécurité sans secret ni courriel, journal d'audit des prix, rôles et stocks | `test_security_hardening.py` ; `test_admin_staff.py` (PR #189) |
| **A10 SSRF** | Aucune URL fournie par l'utilisateur n'est appelée ; fournisseurs (Stripe, Brevo, Gemini, Google) sur des hôtes https fixes | Revue du code (`app/payments`, `app/rag/gemini.py`, `app/services/google_auth.py`) |

## 2. Analyse ZAP

| Étape | État |
|---|---|
| Avant corrections | **À exécuter.** Le 2026-12-11, le téléchargement de l'image ZAP a été interrompu par le système (mémoire insuffisante sur le poste). |
| Après corrections | À exécuter sur le candidat intégré. |

Procédure (environnement isolé, jamais la production) :

1. `docker pull ghcr.io/zaproxy/zaproxy:stable` (gratuit).
2. API locale sur une base dédiée `ql_zap` (migrations + `python -m app.seed.seed_l1`), `uvicorn app.main:app --host 0.0.0.0 --port 8766`.
3. `docker run --rm -v "${PWD}:/zap/wrk" ghcr.io/zaproxy/zaproxy:stable zap-api-scan.py -t http://host.docker.internal:8766/openapi.json -f openapi -r zap-avant.html -J zap-avant.json`
4. Corriger, relancer (`zap-apres.*`), joindre les deux rapports ici.

## 3. Audit des dépendances

| Client | Outil | État |
|---|---|---|
| API | `pip-audit` (CI) | Vert sur les PR API |
| Web | `npm audit --audit-level=high` (CI) | Vert sur les PR Web |
| Mobile | `scripts/audit-check.mjs` (CI) | Correction locale : zéro vulnérabilité npm (audit complet et production) ; exceptions retirées ; 15/15 scénarios de contrôle strict réussis ; CI Linux finale et intégration attendues |
| Bureau | `dotnet list package --vulnerable` (CI) | Aucun paquet vulnérable |

## 4. Risques résiduels et acceptés

| Risque | Décision |
|---|---|
| Offre gratuite Gemini : quotas non garantis, contenus pouvant servir à Google | Accepté (ADR-015) : statut `unavailable` honnête ; audit du corpus et masquage avant tout envoi |
| Overrides `minimatch` 11.0.12 (Mobile) | Correction locale validée ; CI finale et intégration attendues. Compatibilité à réévaluer lors des mises à jour Expo/Jest |
| `css-what` 8 forcé (module ESM sous `css-select` 5) | À valider par le responsable (#201) ; recette des codes QR Android |
| Démarrages à froid et limites de l'hébergement gratuit | Accepté (§6.3) |
| Analyse ZAP non encore exécutée | Ouvert : à faire avant la remise |


---

## Recette ZAP du 13 decembre 2026

### Environnement

- Candidat initial : 3d4ccc8843f6e03567aa3b026b331b31e3d8f14f.
- OWASP ZAP : version 2.17.1.
- Scan actif OpenAPI non authentifie.
- API locale et bases PostgreSQL isolees.
- Stripe, Google OAuth et RAG desactives.
- Meme image Docker et memes parametres de scan.
- Restauration de la sauvegarde avant scan dans une nouvelle base.

### Resultats avant et apres correction

| Indicateur | Avant | Apres |
|---|---:|---:|
| URL recensees | 269 | 269 |
| Regles signalees PASS | 119 | 120 |
| Alertes elevees | 0 | 0 |
| Alertes moyennes | 0 | 0 |
| Alertes faibles | 2 | 1 |
| Alertes informatives | 4 | 4 |
| Occurrences HTTP 500 signalees | 1 | 0 |
| Occurrences CORP absent | 5 | 0 |
| Occurrences HTTP 503 signalees | 7 | 7 |
| Duree du scan en secondes | 657.37 | 656.35 |

### Corrections realisees

1. Validation du parametre q de la recherche catalogue :
   rejet du caractere NUL avant execution SQL.
   Reponse HTTP 422 au lieu de HTTP 500.

2. Ajout de Cross-Origin-Resource-Policy: same-origin
   dans le middleware de securite.
   Configuration CORS existante conservee.

### Tests de non-regression

- 88 tests reussis, aucun echec.
- 7 avertissements non bloquants lies aux dependances
  et aux routes du dispositif de test.
- Ruff et compilation Python reussis.
- 5 verifications HTTP reelles reussies.
- Recherche normale FR et EN fonctionnelle.
- Validation NUL et en-tetes CORP/CORS confirmes.

### Risques residuels et limites

L'unique alerte faible restante concerne sept reponses
HTTP 503 attendues :

- Google OAuth : 3 occurrences.
- Stripe : 2 occurrences.
- RAG : 2 occurrences.

Ces services ont ete volontairement desactives dans
l'environnement de recette.

Les quatre alertes informatives subsistent.

Le scan ne couvre pas integralement les parcours
authentifies, les autorisations metier, le frontend
et les services externes actifs.

Les limitations de requetes, les limites de duree
et les mises a jour automatiques des extensions ZAP
peuvent affecter la couverture et la comparabilite.

La compatibilite CORP avec les clients reels reste
a verifier dans les recettes d'integration.

L'absence d'alerte elevee ou moyenne ne constitue
pas une certification de securite.

### References des preuves locales

- OWASP-ZAP-ACTIF-REPRISE-20261213-004114
- OWASP-FIX-20261213005758
- OWASP-ZAP-ACTIF-APRES-20261213010532

Les archives contiennent les rapports HTML et JSON,
les journaux, les resultats pytest, les comparaisons,
les empreintes SHA256 et les references du code teste.

Le code retour ZAP 2 correspond aux avertissements
restants et non a un echec technique.

### Conclusion

Les deux anomalies ciblees sont corrigees et les
tests de non-regression sont reussis.

La comparaison ZAP avant/apres est disponible.
La conformite globale reste soumise aux recettes
complementaires et a la validation du candidat integre.
