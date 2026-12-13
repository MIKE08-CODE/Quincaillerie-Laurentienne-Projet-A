# Notes de version v1.0.1 - Correctif

Statut : brouillon, non publie. La release v1.0.0 n'est pas modifiee.

## Correctifs

- Procedure d'exploitation de recuperation MFA du personnel (`python -m app.ops.mfa_recovery`) :
  approbation independante verifiee sur GitHub, usage unique, revocation des sessions, nouveau mot de
  passe et nouvel enrolement MFA obligatoires, trace dans `audit_events`.
- Libelle TOTP distinct hors production (« Quincaillerie Laurentienne (development) », « (test) ») ;
  libelle de production inchange.

## Compatibilite

- Aucune migration, aucune nouvelle route, contrat d'API inchange.
- Web, Bureau, Mobile, RAG et paiements inchanges : les artefacts v1.0.0 (installateurs, APK) restent valides.
- Enrolements MFA de production existants inchanges.

## References

- [Addendum L3 v1.0.1](../livraison/addendum-l3-v1.0.1-recuperation-mfa.md)
