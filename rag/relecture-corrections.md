# Relecture des corrections du corpus (L2, #95)

Base documentaire 0298b7c. Recommandations lues dans les deux documents bureautiques remis par l’équipe. Les 34 empreintes initiales correspondaient aux sources Markdown. Les champs titre, langue, catégorie, version, date et statut ont été conservés. Les documents restent des brouillons.

## Corrections appliquées

- 17 paires FR/EN. Les consignes sur la charge des ancrages et tablettes, l’isolation des échelles, le choix de protections électriques, le dégagement des souffleuses et l’orientation des cartouches ont été précisées. La documentation du fabricant et l’intervention d’un professionnel priment dans les situations à risque.
- 46 SKU cités existent dans les données d’amorçage. Examiner les notices des produits et les spécifications qui ne figurent pas dans l’amorçage avant d’en faire des engagements. Les adresses, numéros fictifs et plages horaires des trois magasins concordent avec `api/app/seed/data_l1.py` et entre FR et EN.
- Les descriptions de cueillette distinguent le QR de recette et la garde des marchandises. La cueillette par tiers, les courriels opérationnels, l’annulation autonome, les remboursements commerciaux et les services ou horaires spéciaux ne sont pas présentés comme des fonctions vérifiées.
- Le cahier prévoit 30 jours pour les retours avec numéro de commande et remboursement sur le mode de paiement d’origine. Le point de départ et les modalités d’application restent à confirmer. Les dispositions d’égalisation des prix sont des propositions. Les conditions commerciales ne permettent pas d’écarter les garanties ni les droits applicables. [Office de la protection du consommateur](https://www.opc.gouv.qc.ca/commercant/pratique-commerce/garanties/legale)
- Les renvois entre documents et les sources attendues des questions ont été résolus. Le contrôle statique n’a détecté ni adresse courriel dans les sources ni montant monétaire figé. Les coordonnées de démonstration sont celles des magasins fictifs. Aucun niveau de stock courant n’est donné.

## Contrôles et décisions

Le parseur d’ingestion exécuté avec `--check` sur le dossier corrigé compte 34 documents et 17 553 mots, en français et en anglais. La base et le prestataire d’embeddings n’ont pas été sollicités. Les 20 questions et les 5 secondes lectures restent à exécuter après validation.

Le responsable commercial confirme la politique de retour, les modalités d’égalisation, les garanties commerciales, les horaires spéciaux, les responsabilités de cueillette et les canaux de contact. Le responsable de la confidentialité confirme les finalités, la conservation, les droits et le processus de traitement des demandes. Les personnes qualifiées relisent les conseils de sécurité et la documentation fabricant. Nom, date, décision et observations sont à renseigner par document après relecture FR/EN.

La correction ne vaut pas approbation. Avant l’ingestion, vérifier le lot nominativement approuvé et charger l’accès OpenAI fourni dans l’environnement isolé. Exécuter ensuite l’évaluation réelle et la notation indépendante de cinq réponses selon §7.2.
