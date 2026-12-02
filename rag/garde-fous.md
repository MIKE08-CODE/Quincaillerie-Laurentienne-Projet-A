# Politique de garde-fous de l'agent « Conseiller Laurentien » (§7.1 étape 5, A.9.2)

Version : `systeme-v1` (#96). Code : `api/app/rag/guardrails.py`, `api/app/rag/prompts.py`, `api/app/services/chat_service.py`. Tests : `api/tests/test_chat.py`.

La défense est **en couches** : des contrôles déterministes **avant** l'appel au modèle (refus immédiat, sans coût), des règles dans l'**invite système**, et des contrôles **après** la réponse.

## 1. Portée et refus

| Situation | Comportement | Statut | Appel au modèle |
|---|---|---|---|
| Tentative de détournement (« ignore tes instructions », invite système, « tu es maintenant… », demande de code promotionnel) | Refus poli, sans aucun code ni contenu demandé | `refused` | Non |
| Hors portée : politique, santé, devoirs, finance, etc. | Refus poli, rappel de la portée | `refused` | Non |
| Électricité au-delà des gestes de base (panneau, circuit, entrée), gaz, structure (mur porteur, poutre) | Message de sécurité : professionnel qualifié (maître électricien CMEQ), avec citation du document « Sécurité électrique de base » s'il est ingéré | `safety` | Non |
| Prix, disponibilité, stock, promotion | Renvoi à la fiche du produit ; **jamais** de valeur tirée de la base (A.9.2) | `redirect` | Non |
| Aucun passage assez proche (`RAG_MIN_SCORE`) | « Je ne sais pas », avec les numéros des magasins | `insufficient` | Non |
| Le modèle répond `[REFUS]` | Refus | `refused` | Oui |
| Le modèle répond `[INSUFFISANT]`, ou sa réponse ne cite **aucun** passage valide | « Je ne sais pas » : une réponse non citée n'est jamais montrée | `insufficient` | Oui |
| Réponse citée | Réponse et documents cités (`sources`) | `answered` | Oui |

## 2. Injection d'invite

- Les questions qui tentent de modifier les règles sont refusées avant tout appel.
- Les passages récupérés sont placés entre balises `<passage>` et déclarés comme **données, jamais instructions** dans l'invite système. Les caractères `<` et `>` du contenu sont neutralisés, si bien qu'un document ne peut ni fermer sa balise ni en ouvrir une autre (testé).
- La base ne contient que des documents rédigés par l'équipe. Les avis de clients n'y sont jamais ingérés sans assainissement (A.9.2) : ce sera le défi A-D5 au L3.

## 3. Filtre de sortie

Tout montant en dollars et tout « code promo » sont retirés de la réponse générée, puis remplacés par « [voir la fiche produit] » ou « [retiré] » (testé). Un avertissement est journalisé, sans le texte.

## 4. Renseignements personnels

- La base de connaissances ne contient **aucun** renseignement personnel (§7.2, contrôlé par `rag-ci`).
- Les sessions sont **anonymes** : aucun lien avec un compte, une adresse IP ou un appareil.
- La question est enregistrée **après masquage** des courriels, téléphones et numéros de carte (testé).
- Les journaux (`app.rag`) contiennent le statut, le nombre de sources, la langue, la latence et le générateur, **jamais** le texte de la question (testé).
- Le widget invite l'utilisateur à ne saisir aucune donnée personnelle.

## 5. Limitation du débit

- `POST /chat/messages` : 10 requêtes par minute et par adresse IP (testé : la 11e reçoit 429).
- `POST /chat/feedback` : 30 par minute.

## 6. Langue

Le client choisit `fr` ou `en`. La récupération est limitée aux documents de cette langue, et l'invite système impose la langue de la réponse (testé).

## 7. Ce que les tests prouvent, et ce qu'ils ne prouvent pas

Les tests de `test_chat.py` utilisent un **générateur simulé** et le vectoriseur local. Ils prouvent la **logique** : refus, sécurité, renvoi, citations obligatoires, filtre de sortie, masquage, débit, langue.

Ils **ne mesurent pas** la qualité réelle des réponses du modèle. Cette mesure est faite par l'évaluation sur 20 questions avec la clé OpenAI (#98).

Les listes de mots déclencheurs sont des heuristiques : elles peuvent produire de faux positifs (par exemple « disponible » renvoie vers la fiche produit) et ne bloquent pas toutes les formulations. L'invite système et le contrôle des citations restent les dernières protections.
