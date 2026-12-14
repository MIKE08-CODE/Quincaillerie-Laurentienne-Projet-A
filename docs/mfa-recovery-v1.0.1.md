# Correctif v1.0.1 - Récupération MFA

## Périmètre réel

- **Outil d'exploitation en ligne de commande** côté API : `python -m app.ops.mfa_recovery`
  (vérification seule par défaut, `--executer` pour appliquer, `--allow-production` exigé en production).
  Il n'est exposé par aucune route.
- **Aucune modification Web**, Bureau, Mobile ni RAG : les clients et les artefacts v1.0.0 sont inchangés.
- **Aucune nouvelle route API** et aucun changement de contrat d'API.
- **Aucune migration** de base de données.
- Changements applicatifs limités à : `app/ops/mfa_recovery.py` (nouveau), `totp_issuer()` dans
  `app/core/security.py` (libellé TOTP suffixé hors production, inchangé en production), deux événements de
  `app/core/security_log.py` et une action de `app/services/audit_service.py`.
- La MFA reste obligatoire pour le personnel.

## Exigences de sécurité

- Approbation indépendante d'une seconde personne, vérifiée en direct sur GitHub (issue `change-request`
  ouverte, phrase exacte, approbateur désigné dans `AUTHORIZED_APPROVERS`, ni opérateur ni auteur de l'issue).
- Approbation valable 24 h et à usage unique (consignée dans `audit_events`).
- Liste d'approbateurs vide à la livraison : procédure refusée tant qu'une PR distincte n'en désigne pas.
- Révocation des anciennes sessions et des jetons déjà émis ; liens de réinitialisation annulés.
- Nouveau mot de passe et nouvel enrôlement MFA obligatoires avant tout accès du personnel (403 `mfa_required`).
- Journalisation sans exposition des secrets ; aucun changement de rôle, de magasins ni de statut.

## Tests

- `api/tests/test_mfa_recovery.py` : refus des demandes non autorisées, approbations expirées ou déjà
  utilisées, auto-approbation, robots, commentaires modifiés, garde production, absence de secrets dans les
  traces, 403 `mfa_required` avant enrôlement, non-régression de la connexion existante.
- Compatibilité Web, Bureau et Mobile : aucun code client modifié, contrat d'API inchangé.

## Livraison

- Release v1.0.0 conservée sans modification.
- Correctif séparé v1.0.1 (PR #213, issue #212).
- Addendum L3 : [addendum-l3-v1.0.1-recuperation-mfa.md](livraison/addendum-l3-v1.0.1-recuperation-mfa.md).
- Validation : CI complète verte et revue indépendante, avant toute fusion et tout déploiement.
