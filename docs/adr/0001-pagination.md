# ADR 0001 - Pagination (TP-02)

- Statut : accepté
- Date : 2026-11-24

## Contexte

Le service métier expose quatre collections : `GET /creneaux`, `GET /produits`, `GET /utilisateurs`
et `GET /commandes`. Elles grandissent avec le temps : les renvoyer en entier rendrait les réponses
de plus en plus lourdes et lentes. Le TP-02 demande au moins une collection paginée, avec une
stratégie décrite dans `openapi.yaml`.

Contraintes :
- volumes modestes (quelques centaines de créneaux par semaine, un catalogue de produits limité) ;
- un client doit pouvoir afficher un nombre de pages et aller directement à la page N ;
- l'ordre des éléments doit rester le même d'une page à l'autre ;
- la pagination est une affaire de l'adapter et du repository : le domaine n'en dépend pas.

## Options envisagées

1. **Offset** : paramètres `limite` et `decalage`, requête `LIMIT $1 OFFSET $2`.
    - Avantages : simple à expliquer, à implémenter et à tester ; accès direct à n'importe quelle
      page ; un `total` permet d'afficher le nombre de pages.
    - Inconvénients : PostgreSQL lit puis ignore les `decalage` premières lignes, donc une page
      lointaine coûte plus cher ; si un élément est ajouté ou supprimé entre deux appels, un élément
      peut apparaître deux fois ou être sauté ; il faut une requête `count(*)` en plus.

2. **Curseur** : paramètre `apres` (identifiant opaque du dernier élément vu), requête
   `WHERE (debut, id) > ($1, $2) ORDER BY debut, id LIMIT $3`.
    - Avantages : coût constant quelle que soit la page ; pas de doublon ni de saut quand la
      collection change pendant la lecture.
    - Inconvénients : pas d'accès direct à la page N ni de numéro de page ; un curseur à encoder,
      décoder et valider ; plus de code pour un gain invisible à notre volume.

## Décision

Nous retenons la **pagination par offset** pour les quatre collections : `limite` (de 1 à 100,
20 par défaut) et `decalage` (0 par défaut). La réponse contient `elements` et un objet `pagination`
qui rappelle `limite` et `decalage` et donne `total`. Chaque collection est triée sur un critère
métier puis sur l'identifiant, qui départage les égalités et rend l'ordre stable.

## Conséquences

- **Plus facile** : un contrat simple (paramètres `Limite` et `Decalage` et schéma `Pagination`
  réutilisés dans `components` d'`openapi.yaml`) ; le client peut sauter directement à une page.
- **Ordre stable**, appuyé sur un index dans `db/schema.sql` :

  | Collection | Tri | Index |
    |---|---|---|
  | `/creneaux` | `debut, id` | `idx_creneaux_retrait_debut_id` |
  | `/produits` | `nom, id` | `idx_produits_nom_id` |
  | `/utilisateurs` | `nom, prenom, id` | `idx_utilisateurs_nom_prenom_id` |
  | `/commandes` | `id` (filtres possibles : `statut`, `utilisateurId`, `creneauId`) | clé primaire |

- **Validation** : `limite` et `decalage` sont vérifiés à la frontière par un schéma Zod strict ;
  une valeur hors bornes ou un paramètre inconnu (`?page=2`) donne un 400 au lieu d'être ignoré.
- **Plus difficile** : deux requêtes par page (la page et le `count(*)`).
- **À surveiller** : si une collection devient très grande ou très modifiée pendant la lecture, il
  faudra passer au curseur. Ce changement de contrat fera l'objet d'un nouvel ADR qui remplacera
  celui-ci.