# Preuve de la suite API consolidée L2

## Relance du 4 décembre 2026 sur `d009242`

Révision complète `d00924248e10c377830b6685bbe94a1591791374`, sources API et RAG sans modification locale. Windows, Python 3.12.10, PostgreSQL 16 et pgvector sur une nouvelle base de test dédiée. La première invocation n’a lancé aucun test à cause d’un chemin de cache pytest relatif sous Windows. La relance a désactivé le cache pytest et utilisé un chemin temporaire absolu.

```text
TOTAL                                             4339    225    95%
Required test coverage of 60% reached. Total coverage: 94.81%
867 passed, 2 warnings in 1693.55s (0:28:13)
```

Commande depuis `api/` avec `TEST_DATABASE_URL` pointant vers la base jetable.

```powershell
python -m pytest --cov=app --cov-fail-under=60 --cov-report=term -q -p no:cacheprovider
```

Les avertissements concernent l’adaptateur Starlette/httpx et la clé courte volontaire du test de signature invalide. Le journal complet est conservé localement dans `.codex-l2-outils/pytest-20261204-rerun.log`. La suite inclut le test HTTP A-D1. Il vérifie cinq réponses 201, 45 refus 409 `insufficient_stock`, cinq commandes en attente de paiement, cinq unités réservées et aucun écart du grand livre. Stripe est simulé dans ce banc.

## Relevé historique du 3 décembre 2026

- Commande : `python -m pytest -x --cov=app --cov-report=term -q` avec Python 3.12.10 et PostgreSQL 16/pgvector sur la base locale jetable `ql_l2_consolidee`.
- Base Git au lancement : `9e26852`. Les résolutions API et la jointure Alembic étaient alors dans le worktree. Elles sont enregistrées dans `3cd77d0`, qui ajoute également le test d’expiration périodique et extrait l’intervalle de 30 secondes dans une constante.
- Pour reproduire exactement les sources API de la suite complète : prendre `3cd77d0`, restaurer `api/tests/test_checkout.py` depuis `9e26852`, puis retirer la définition de `CHECKOUT_EXPIRY_INTERVAL` et remplacer son usage par le littéral `30` dans `api/app/main.py`. La relance ciblée de 284 tests a couvert séparément la nouvelle constante et le test périodique.
- Le test PyJWT emploie volontairement une clé HMAC de 9 octets pour fabriquer une mauvaise signature. Le résultat attendu est le rejet. L’autre avertissement vient de l’adaptateur TestClient de Starlette et signale la migration future vers httpx2. Les avertissements sont conservés ci-dessous.

## Sortie pytest conservée

```text
.......................... [ 99%]
..                                                                       [100%]
============================== warnings summary ===============================
..\..\.codex-checkout-work\.test-venv\Lib\site-packages\fastapi\testclient.py:1
  <workspace>\.codex-checkout-work\.test-venv\Lib\site-packages\fastapi\testclient.py:1: StarletteDeprecationWarning: Using `httpx` with `starlette.testclient` is deprecated; install `httpx2` instead.
    from starlette.testclient import TestClient as TestClient  # noqa

tests/test_tokens.py::test_tampered_or_wrongly_signed_token_is_401
  <workspace>\.codex-checkout-work\.test-venv\Lib\site-packages\jwt\api_jwt.py:149: InsecureKeyLengthWarning: The HMAC key is 9 bytes long, which is below the minimum recommended length of 32 bytes for SHA256. See RFC 7518 Section 3.2.
    return self._jws.encode(

-- Docs: https://docs.pytest.org/en/stable/how-to/capture-warnings.html
=============================== tests coverage ================================
______________ coverage: platform win32, python 3.12.10-final-0 _______________

Name                                             Stmts   Miss  Cover
--------------------------------------------------------------------
app\__init__.py                                      0      0   100%
app\api\__init__.py                                  0      0   100%
app\api\deps.py                                     52      0   100%
app\api\v1\__init__.py                               0      0   100%
app\api\v1\routers\__init__.py                       0      0   100%
app\api\v1\routers\admin_catalog.py                 83      1    99%
app\api\v1\routers\auth.py                         103      0   100%
app\api\v1\routers\cart.py                          31      0   100%
app\api\v1\routers\catalog.py                       46      0   100%
app\api\v1\routers\chat.py                          31      4    87%
app\api\v1\routers\checkout.py                      26      1    96%
app\api\v1\routers\orders.py                        50      1    98%
app\api\v1\routers\staff_inventory.py               30      0   100%
app\api\v1\routers\webhooks.py                      42      6    86%
app\core\__init__.py                                 0      0   100%
app\core\config.py                                 154      3    98%
app\core\errors.py                                  27      0   100%
app\core\rate_limit.py                              25      0   100%
app\core\security.py                                76      0   100%
app\core\security_log.py                            15      0   100%
app\db\__init__.py                                   0      0   100%
app\db\base.py                                       5      0   100%
app\db\session.py                                   12      0   100%
app\main.py                                         88     42    52%
app\models\__init__.py                              11      0   100%
app\models\auth_token.py                            28      0   100%
app\models\catalog.py                               57      0   100%
app\models\chat.py                                  28      0   100%
app\models\consent.py                               17      0   100%
app\models\inventory.py                             42      1    98%
app\models\order.py                                 76      0   100%
app\models\promotion.py                             15      0   100%
app\models\rag.py                                   56      3    95%
app\models\store.py                                 19      0   100%
app\models\user.py                                  42      0   100%
app\payments\__init__.py                             0      0   100%
app\payments\stripe_client.py                       60     15    75%
app\rag\__init__.py                                  0      0   100%
app\rag\chat_providers.py                           55     15    73%
app\rag\chunking.py                                 63      3    95%
app\rag\embeddings.py                               81      7    91%
app\rag\evaluate.py                                114     61    46%
app\rag\guardrails.py                               36      0   100%
app\rag\ingest.py                                   45     10    78%
app\rag\ingestion.py                                64      0   100%
app\rag\prompts.py                                  12      0   100%
app\rag\retrieval.py                                41      1    98%
app\rag\sources.py                                  70      6    91%
app\repositories\__init__.py                         0      0   100%
app\repositories\cart_repository.py                 36      0   100%
app\repositories\inventory_repository.py            21      1    95%
app\repositories\order_repository.py                14      0   100%
app\repositories\staff_inventory_repository.py      40      3    92%
app\repositories\token_repository.py                21      0   100%
app\repositories\user_repository.py                 24      0   100%
app\schemas\__init__.py                              0      0   100%
app\schemas\auth.py                                 83      0   100%
app\schemas\cart.py                                 52      0   100%
app\schemas\catalog.py                             172      3    98%
app\schemas\chat.py                                 24      0   100%
app\schemas\checkout.py                             16      0   100%
app\schemas\common.py                               10      0   100%
app\schemas\orders.py                               61      0   100%
app\schemas\staff_inventory.py                      56      0   100%
app\seed\__init__.py                                 0      0   100%
app\seed\data_l1.py                                  5      0   100%
app\seed\demo_accounts.py                           84      4    95%
app\seed\seed_l1.py                                113      8    93%
app\services\__init__.py                             0      0   100%
app\services\auth_service.py                       188     10    95%
app\services\cart_service.py                        93      0   100%
app\services\catalog_admin_service.py              167      3    98%
app\services\catalog_service.py                     65      0   100%
app\services\chat_service.py                        92      0   100%
app\services\checkout_service.py                   116      9    92%
app\services\email_service.py                       59      2    97%
app\services\image_storage.py                      113      3    97%
app\services\image_validation.py                    78     14    82%
app\services\inventory_service.py                  104      1    99%
app\services\mfa_service.py                         65      7    89%
app\services\order_service.py                       41      1    98%
app\services\order_state.py                         48      1    98%
app\services\password_policy.py                     27      0   100%
app\services\payment_service.py                     62      3    95%
app\services\pickup_token.py                        51      4    92%
app\services\pricing.py                             29      0   100%
app\services\profile_service.py                     22      0   100%
app\services\promotions.py                          27      2    93%
app\services\staff_inventory_service.py             54      0   100%
app\services\staff_order_service.py                 78      5    94%
--------------------------------------------------------------------
TOTAL                                             4339    264    94%
866 passed, 2 warnings in 1556.25s (0:25:56)
```
