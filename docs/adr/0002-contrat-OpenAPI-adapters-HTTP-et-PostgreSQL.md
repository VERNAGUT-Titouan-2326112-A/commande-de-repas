# ADR 0001 - contrat OpenAPI, adapters HTTP et PostgreSQL (TP-02)

- Statut : accepté
- Date : 2026-11-26

## Contexte

Le service expose des collections qui grandissent avec le temps : `GET /creneaux` (et, dans le
contrat, `/produits`, `/utilisateurs`, `/commandes`). Renvoyer toute la collection d'un coup n'est
pas acceptable : réponses lourdes, temps de réponse qui augmente avec les données.

Il faut choisir une stratégie de pagination, la décrire dans `openapi.yaml`, et l'implémenter dans
l'adapter PostgreSQL sans que le domaine en dépende.

Contraintes :
- les collections restent de taille modeste (quelques centaines de créneaux par semaine) ;
- un client doit pouvoir afficher « page 3 sur 8 » ;
- l'ordre des éléments doit être stable d'une page à l'autre.

## Options envisagées

1. **Offset** (`limite` et `decalage`, `LIMIT $1 OFFSET $2`).
    - Avantages : simple à comprendre et à tester ; accès direct à n'importe quelle page ; le
      `total` permet d'afficher un nombre de pages.
    - Inconvénients : PostgreSQL parcourt et jette les `decalage` premières lignes, donc les pages
      lointaines coûtent plus cher ; si un élément est inséré ou supprimé entre deux appels, un
      élément peut être vu deux fois ou sauté.

2. **Curseur** (`apres=<identifiant opaque>`, `WHERE (debut, id) > ($1, $2) LIMIT $3`).
    - Avantages : coût constant quelle que soit la page ; pas de doublon ni de saut quand la
      collection change pendant la lecture.
    - Inconvénients : pas d'accès direct à la page N, pas de numéro de page ; curseur à encoder et
      à valider ; plus de code pour un gain invisible à notre volume.

## Décision

Nous retenons la **pagination par offset** : paramètres de requête `limite` (1 à 100, 20 par
défaut) et `decalage` (0 par défaut, entier positif). La réponse contient `elements` et un objet
`pagination` qui rappelle `limite` et `decalage` et donne `total`.

Pour que l'ordre soit stable, chaque collection est triée sur un critère métier suivi de
l'identifiant, qui départage les égalités : les créneaux par `debut` puis `id`.

## Conséquences

- Plus facile : contrat et implémentation simples (`ORDER BY c.debut, c.id LIMIT $1 OFFSET $2` et
  un `count(*)`) ; le client peut sauter directement à une page.
- Performance : l'index `idx_creneaux_retrait_debut_id (debut, id)` de `db/schema.sql` sert le tri.
- Validation : `limite` et `decalage` sont vérifiés à la frontière (schéma Zod strict) ; une valeur
  hors bornes ou un paramètre inconnu (`?page=2`) est refusé par un 400 plutôt qu'ignoré.
- À surveiller : si une collection devient très grande ou très modifiée pendant la lecture, il
  faudra passer au curseur ; ce changement de contrat ferait l'objet d'un nouvel ADR qui
  remplacerait celui-ci.