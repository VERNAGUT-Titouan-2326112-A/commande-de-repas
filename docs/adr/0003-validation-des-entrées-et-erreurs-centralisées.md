# ADR 0003 - validation des entrées et erreurs centralisées (TP-03)

- Statut : accepté
- Date : 2026-12-14

## Contexte

L'API doit refuser proprement les entrées invalides et renvoyer des erreurs cohérentes au format
Problem Details (RFC 9457), avec des statuts distincts : 400, 404, 409, 422, et 500 sans trace.

Deux questions se posent :
- que fait-on d'un champ que le contrat ne prévoit pas ?
- où décide-t-on qu'une erreur devient tel statut HTTP, alors que le domaine ne doit pas connaître
  HTTP ?

## Options envisagées

1. **Schémas permissifs** (les champs inconnus sont ignorés).
   - Avantages : tolérant envers les clients.
   - Inconvénients : une faute de frappe (`capacite` au lieu de `capaciteMax`) est ignorée en
     silence et produit une erreur trompeuse ; un client peut croire qu'un champ est pris en compte.

2. **Schémas stricts** (`.strict()` en Zod) sur le corps, le chemin et la query string.
   - Avantages : un champ inconnu est refusé par un 400 qui le nomme ; le contrat OpenAPI reste la
     seule source de vérité.
   - Inconvénients : faire évoluer le contrat demande de mettre à jour les schémas.

3. **Chaque route choisit son statut** (`try/catch` dans les routes, ou statut porté par l'erreur
   du domaine).
   - Avantages : direct.
   - Inconvénients : statuts incohérents d'une route à l'autre ; le domaine dépendrait de HTTP.

4. **Erreurs à code stable + gestionnaire unique** avec une table code -> statut.
   - Avantages : le domaine lève des erreurs typées avec un `code` (`creneau-complet`,
     `horaire-invalide`...) et aucun statut ; un seul endroit traduit le code en statut ; une
     erreur inconnue devient un 500 sans trace, la trace allant dans les logs.
   - Inconvénients : ajouter une erreur demande d'ajouter une ligne à la table.

## Décision

Nous retenons les **options 2 et 4** : des schémas Zod stricts validés par `validerRequete` avant
tout appel de cas d'usage, et un gestionnaire unique (`gestionnaire-erreurs.ts`) dont la table
`STATUTS` est le seul endroit où un code devient un statut.

Règle de partage : la frontière vérifie la **forme** (types, formats, bornes, champs inconnus,
400) ; le domaine garantit les **règles métier**. Une règle toujours fausse quelle que soit l'état
(fin avant le début) donne un 422 ; une requête valide refusée à cause de l'état actuel (créneau
plein) donne un 409.

## Conséquences

- Plus facile : des réponses d'erreur identiques pour toutes les routes, y compris les routes
  inconnues (404) et les erreurs de Fastify (JSON mal formé, 413, 415).
- Testé : `test/http/matrice-erreurs-k9.test.ts` couvre 400, 404, 409, 413, 415, 422 et vérifie
  que le 500 ne contient ni message ni trace.
- Plus difficile : un client qui envoie des champs en trop est refusé ; il faut que le contrat
  soit à jour.
- À surveiller : toute nouvelle erreur du domaine doit avoir son code dans la table, sinon elle
  part en 500.