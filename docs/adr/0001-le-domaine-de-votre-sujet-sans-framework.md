# ADR 0001 - le domaine de votre sujet, sans framework (TP-01)

- Statut : accepté
- Date : 2026-11-24

## Contexte

Le service de retrait porte une règle métier centrale : un créneau n'accepte jamais plus de
commandes que sa capacité. Cette règle doit pouvoir être testée vite, sans base de données ni
framework, et ne pas dépendre des choix techniques faits plus tard (Fastify, PostgreSQL, RabbitMQ).

Contraintes :
- aucun import de framework, d'ORM ou de client réseau dans `domain/` ni dans `application/` ;
- les cas d'usage doivent pouvoir être testés avec des doublures (repository en mémoire, ids
  prévisibles, horloge fixe).

## Options envisagées

1. **Logique métier dans les routes HTTP ou dans le repository.**
    - Avantages : moins de fichiers au départ.
    - Inconvénients : la règle est mélangée au transport et au SQL ; impossible de la tester sans
      lancer Fastify ou PostgreSQL ; tout changement technique touche le métier.

2. **Domaine riche + cas d'usage qui dépendent d'interfaces (ports), implémentations injectées.**
    - Avantages : le domaine (`CreneauRetrait`, `CreneauHoraire`) protège seul ses invariants ; les
      cas d'usage ne connaissent que `CreneauRepository` et `GenerateurId` ; on remplace PostgreSQL
      par un repository en mémoire dans les tests.
    - Inconvénients : plus de fichiers et d'indirection ; il faut un endroit qui assemble le tout.

3. **Conteneur d'injection de dépendances (bibliothèque).**
    - Avantages : assemblage automatique.
    - Inconvénients : une dépendance de plus, inutile pour quatre cas
      d'usage.

## Décision

Nous retenons l'**option 2** : un domaine sans aucun import technique, des cas d'usage qui reçoivent
leurs ports **par le constructeur**, et un seul composition root (`src/main.ts`) qui crée les
adapters concrets et les injecte. Le value object `CreneauHoraire` est immuable (copies des dates) ;
le repository en mémoire stocke des **copies**, pour se comporter comme une vraie base.

## Conséquences

- Plus facile : tester l'invariant et les cas d'usage en quelques millisecondes
  (`test/unit/`, avec `test/unit/doublures.ts`) ; brancher PostgreSQL au TP-02 sans toucher au
  domaine ni aux cas d'usage.
- Vérifié : `npm run test:architecture` (dependency-cruiser) ne signale aucune dépendance de
  `domain/` ou `application/` vers `infrastructure/`.
- Plus difficile : plus de fichiers à parcourir pour suivre une requête de bout en bout.