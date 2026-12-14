# Provisionnement individuel d'un administrateur (#215)

Outil d'exploitation `python -m app.ops.admin_provisioning` (`api/app/ops/admin_provisioning.py`).
Il crée **un** compte `admin` quand aucun administrateur ne peut le faire depuis l'application
(`POST /admin/staff` exige une session administrateur avec MFA et un fournisseur de courriel).

**Il n'est jamais lancé automatiquement.** Un usage en production exige une autorisation explicite,
consignée dans l'issue `change-request` qui porte l'approbation.

## Garanties

| Exigence | Mise en œuvre |
|---|---|
| Autorisation indépendante | Même contrôle que la récupération MFA (`check_approval`) : approbateur listé dans `AUTHORIZED_APPROVERS`, ni opérateur ni auteur de l'issue, humain, droit d'écriture, commentaire non modifié, moins de 24 h, issue ouverte étiquetée `change-request` |
| Phrase propre au mécanisme | `APPROUVE CREATION-ADMIN courriel-sha256=<16 caractères> issue=#<n>` : l'empreinte, jamais l'adresse |
| Usage unique | Commun avec la récupération MFA : une approbation consommée par l'un des deux mécanismes est refusée par l'autre |
| Concurrence | Verrous transactionnels sur l'approbation et sur l'adresse ; index unique `uq_users_email_lower` en dernier recours |
| Comptes existants | Adresse déjà utilisée, quel que soit le rôle : refus, aucune modification |
| MFA | Compte créé avec MFA désactivée : `mfa_setup_required` à la connexion, 403 `mfa_required` jusqu'à `/mfa/setup` puis `/mfa/enable` |
| Traçabilité | `audit_events` (`admin_provisioned` : rôle, empreinte du courriel, issue, commentaire, approbateur, demandeur, date) et `app.security` (UUID seulement) |
| Confidentialité | Ni mot de passe, ni jeton, ni courriel, ni nom affichés ou journalisés |
| Production | Refus sans `--allow-production` |

## Procédure

1. L'opérateur lance la **vérification seule**. En l'absence d'approbation, l'outil refuse et affiche la phrase attendue.
2. L'approbateur vérifie hors bande l'identité du demandeur et de la future personne administratrice. Il recalcule l'empreinte du courriel, puis publie la phrase **sur une ligne seule** dans l'issue, sans jamais modifier son commentaire.
3. L'opérateur relance la vérification seule, puis la même commande avec `--executer`, dans les 24 h.
4. La personne se connecte, s'enrôle à la MFA, puis vérifie son accès. La sortie de l'outil (sans secret) est consignée dans l'issue.

Variables, à saisir sans les écrire (`read -rs`) : `DATABASE_URL`, `GITHUB_TOKEN` (jeton à grain fin en lecture seule, ce dépôt, 7 jours au plus) et `ADMIN_PROVISION_PASSWORD` (politique A-AUTH-03).
Calcul de l'empreinte par l'approbateur :
`printf '%s' "adresse@domaine" | tr 'A-Z' 'a-z' | sha256sum | cut -c1-16`.

## Limites

- L'empreinte tronquée d'un courriel devinable peut être retrouvée par essais : c'est une pseudonymisation, pas un chiffrement.
- Les approbateurs sont ceux de la récupération MFA : tant que la liste est vide, l'outil refuse tout.
- Le client GitHub réel n'est pas couvert par les tests automatisés (source simulée).
