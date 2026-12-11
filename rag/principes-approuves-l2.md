# Registre des 31 principes approuvés — corpus RAG L2

Le responsable du projet a confirmé ces principes dans sa demande de finalisation. Ils s’appliquent à l’entreprise fictive et au périmètre académique. Les noms de sources sans suffixe désignent leurs deux versions FR/EN. Les champs de validation individuelle sont conservés dans un registre distinct. Cette décision générale ne constitue ni une relecture des 34 sources ni une certification juridique.

| ID | Principe approuvé | Sources ou manifestation technique |
| --- | --- | --- |
| C01 | Retour dans les 30 jours suivant la réception ou le retrait. | `retours-echanges`, Q01. RA-A-08 prescrit 30 jours et la règle de preuve. Le point de départ est la décision du responsable. |
| C02 | Rembourser sur le moyen de paiement d’origine. | `retours-echanges`, Q01. RA-A-08. Le remboursement Stripe vérifié est celui du scénario tardif de recette. |
| C03 | Respecter les garanties légales et celles du fabricant applicables. | `garantie`, `retours-echanges`, Q08. Les conditions du fabricant restent à vérifier sur la notice applicable. |
| C04 | Ne promettre aucune égalisation de prix non approuvée. | `egalisation-prix`, Q09. Les anciennes propositions de conditions sont retirées du texte indexable. |
| C05 | Permettre le retrait par QR ou identification manuelle selon les fonctions vérifiées. | `cueillette-commandes`. API commandes, contrôle du magasin et du statut prêt, RA-A-06. |
| C06 | Ne pas garantir le retrait par un tiers avant validation de ses modalités. | `cueillette-commandes`. Le magasin doit préciser les modalités. |
| C07 | Utiliser les horaires fictifs enregistrés dans la base. | `magasins-heures`, Q10. Comparaison avec `api/app/seed/data_l1.py`. |
| C08 | Pour un jour férié ou des heures spéciales, inviter à contacter le magasin. | `magasins-heures`, `cueillette-commandes`. Aucun horaire spécial promis. |
| C09 | Ne pas inventer de procédure ni de durée de conservation des données personnelles. | `confidentialite-resume`. Aucun calendrier ni canal non vérifié. |
| C10 | Privilégier la notice du fabricant et un professionnel qualifié en matière de sécurité. | Les quatre guides `installation-securite`, les deux fiches `fiches-techniques` et les guides d’achat concernés. |
| P01 | Ne collecter que les renseignements nécessaires. | `confidentialite-resume`; principe, nécessité des champs à documenter. |
| P02 | Utiliser les renseignements pour les comptes, commandes et services associés. | `confidentialite-resume`; parcours compte et commandes. |
| P03 | Confier le paiement à Stripe. | `confidentialite-resume`, `cueillette-commandes`; checkout et preuves Sandbox. |
| P04 | Ne pas stocker le numéro complet des cartes dans l’application. | `confidentialite-resume`; saisie Stripe Elements et intention Stripe, sans champ carte dans le checkout. |
| P05 | Exiger le consentement préalable aux promotions. | `confidentialite-resume`; préférence et retrait dans le profil, sans promesse sur un processus d’envoi. |
| P06 | Obtenir le consentement avant les témoins non essentiels. | `confidentialite-resume`; politique approuvée. Le témoin de session est connu, un gestionnaire de préférences n’est pas attesté. |
| P07 | Respecter l’accès, la rectification et la suppression selon les obligations applicables. | `confidentialite-resume`; mise à jour du profil vérifiable, procédure complète et canal à confirmer. |
| P08 | Définir et justifier les durées selon les finalités et obligations applicables. | `confidentialite-resume`; calendrier à établir. |
| P09 | Exclure les renseignements personnels de clients du corpus. | Tous les documents; mention dans `confidentialite-resume`, Q20. |
| P10 | Protéger les renseignements et limiter les accès selon les rôles. | `confidentialite-resume`; rôle, propriété de commande et affectation magasin côté API. |
| P11 | Limiter le partage aux prestataires nécessaires et obligations légales. | `confidentialite-resume`; inventaire, conditions des prestataires et lieux à documenter. |
| T01 | Respecter les charges et conditions du fabricant pour les ancrages. | `choisir-ancrages-muraux`, `maison-jardin`, Q02. |
| T02 | Adapter les fixations de tablette au support et à la charge. | `installer-tablette`, `maison-jardin`, Q16. |
| T03 | Respecter la stabilité des échelles et la sécurité électrique. | `echelles`, `maison-jardin`, Q17. |
| T04 | Orienter vers un professionnel qualifié pour les travaux électriques lorsque nécessaire. | `securite-electrique`, `maison-jardin`, Q05. |
| T05 | Respecter la notice et prévenir brûlures et fuites en plomberie. | `cartouche-robinet`, `maison-jardin`, Q15. |
| T06 | Arrêter la souffleuse et isoler sa source d’énergie conformément à la notice. | `choisir-pelle-souffleuse`, `maison-jardin`, Q12. |
| T07 | Respecter les consignes d’utilisation et de protection individuelle des outils électriques. | `outils`, `choisir-perceuse`, `choisir-pelle-souffleuse`. |
| T08 | Ne pas inventer de caractéristiques produit. | Les deux fiches techniques et les cinq guides d’achat. Les 46 SKU existent dans l’amorçage, les notices restent à relire. |
| T09 | Utiliser les données actuelles de l’application pour les prix et stocks. | `egalisation-prix`, fiches techniques, guides d’achat, `cueillette-commandes`, Q03. |
| T10 | S’abstenir en cas d’incertitude et orienter vers un professionnel si nécessaire. | Ensemble du corpus pour la génération; guides de sécurité et Q04/Q05/Q18/Q19. |

## Conciliation avec le code et les obligations

Les règles ci-dessus sont comparées aux exigences A-PRV-01 à A-PRV-04, A.9, §7 et RA-A-06/08/09. Le parcours Stripe Sandbox et les contrôles d’accès de recette attestent les comportements techniques mentionnés. Les obligations de transparence, de nécessité, de consentement, de conservation et de communication doivent être vérifiées selon les usages et prestataires effectivement retenus. [Collecte](https://www.cai.gouv.qc.ca/protection-renseignements-personnels/information-entreprises-privees/collecte-renseignements-personnels_entreprises) · [Consentement](https://www.cai.gouv.qc.ca/protection-renseignements-personnels/information-entreprises-privees/consentement-personnes-entreprises) · [Conservation](https://www.cai.gouv.qc.ca/protection-renseignements-personnels/information-entreprises-privees/conservation-destruction-renseignements-personnels) · [Communication](https://www.cai.gouv.qc.ca/protection-renseignements-personnels/information-entreprises-privees/utilisation-communication-renseignements-personnels)

Reste à documenter le canal des demandes, les durées justifiées, les catégories de données par prestataire, le lieu de traitement et l’usage éventuel de témoins non essentiels. Restent également à décider les modalités des articles ouverts, exclusions et échanges, le processus de retour et de remboursement commercial, la garde des commandes, le retrait par tiers et les services locaux. Les notices et les recommandations de sécurité demandent une relecture qualifiée.

## Préparation de la recette réelle

Exécuter sur une révision isolée qui réunit la tête de corpus approuvée et le jeu de questions actualisé de #105. Vérifier les empreintes contre les 34 décisions individuelles avant tout appel externe. Employer la base `ql_l2_openai_recette`, le fichier privé `.env.openai-recette.local` et le fournisseur autorisé par le cahier des charges. Ne pas réutiliser une base sur laquelle des embeddings de contrôle local ont été stockés.

1. Depuis le dossier API, charger la configuration de recette et exécuter `python -m app.rag.ingest --check --sources <corpus-approuvé>`. Vérifier les 34 documents, leurs langues et la signature du lot de validation.
2. Avec l’accès API fourni, exécuter `python -m app.rag.ingest --sources <corpus-approuvé>` deux fois. Vérifier le modèle, l’index HNSW, les empreintes et l’absence de duplication à la seconde exécution.
3. Sur le même assemblage de recette, démarrer l’API isolée sur le port 8013. Exécuter `python -m app.rag.evaluate retrieval --k 5` et `python -m app.rag.evaluate api --base-url http://localhost:8013 --pause 6.5`.
4. Conserver les sorties JSON et CSV horodatées avec réponses, citations et latences. Calculer success@k, refus et latences médiane et p95. Faire noter la justesse et les citations sur 20 réponses, puis transmettre Q02, Q06, Q11, Q15 et Q20 au second évaluateur sans les premières notes. Rapprocher les deux grilles dans le rapport réel.

Aucun appel OpenAI ou Azure OpenAI n’est prévu avant confirmation du lot et de l’accès.
