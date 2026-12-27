# Starter TypeScript - projet fil rouge

Point de départ du projet : deux microservices (`auth-service`, `retrait-service`), PostgreSQL,
RabbitMQ et Redis sous Docker Compose. Renommez `retrait-service` d'après votre sujet (dossier,
`package.json`, `compose.yaml`).

## Prérequis

Node.js 22, Docker et Docker Compose, Git ; la chaîne d'outils du langage de votre service métier.

## Démarrer

```bash
git init && git add -A && git commit -m "chore: starter"
(cd auth-service && npm install)
(cd retrait-service && npm install)
docker compose up -d --build
curl http://localhost:3000/sante          # {"statut":"ok"}
open http://localhost:3000/docs           # Swagger UI du contrat openapi.yaml
```

## Commandes (dans chaque service)

| Commande | Rôle |
|---|---|
| `npm test` | tests unitaires et HTTP (sans base de données) |
| `npm run test:integration` | tests des adapters contre PostgreSQL, RabbitMQ et Redis (`docker compose up -d postgres rabbitmq redis`) |
| `npm run test:architecture` | vérifie la règle de dépendance entre couches (dependency-cruiser) |
| `npm run lint:contrat` | vérifie le contrat OpenAPI (Redocly) |
| `npm run typecheck` | vérification des types TypeScript |
| `npm run dev` | lance le service en local avec rechargement automatique |

## Routes du service de retrait

| Méthode | Route | Rôle | Succès |
|---|---|---|---|
| `GET` | `/sante` | sonde de santé | `200` |
| `POST` | `/creneaux` | ouvrir un créneau de retrait | `201` + en-tête `Location` |
| `GET` | `/creneaux` | lister les créneaux, paginé (`limite`, `decalage`) | `200` |
| `GET` | `/creneaux/{creneauId}` | consulter un créneau | `200` |
| `POST` | `/creneaux/{creneauId}/reservations` | réserver une commande sur un créneau | `200` |

Le contrat complet est dans `retrait-service/openapi.yaml`, consultable sur `/docs`.

## Démo

La collection Bruno `retrait-service/bruno/` contient les requêtes dans l'ordre de la démo
(environnement `local`) :

1. `01-sante` : le service répond.
2. `02-ouvrir-un-creneau` : création d'un créneau (`201`).
3. `03-consulter-un-creneau` : relecture depuis PostgreSQL.
4. `04-reserver-une-commande` : réservation ; rejouée sur un créneau plein, elle donne `409 creneau-complet`.
5. `05-lister-les-creneaux` : liste paginée.


## Décisions d'architecture (ADR)

Les ADR sont dans `docs/adr/` (modèle : `docs/adr/gabarit.md`) :

- [0001-pagination](docs/adr/0001-pagination.md)(TP-02)
- [0002-stockage-et-transport-du-refresh-token](docs/adr/0002-stockage-et-transport-du-refresh-token.md)(TP-04)

# Architecture

Deux microservices sous Docker Compose, avec PostgreSQL :

- `retrait-service` (TypeScript, Fastify) : service métier, port `3000`.
- `auth-service` (TypeScript, Fastify) : inscription des utilisateurs (`POST /auth/inscription`),
  mots de passe hachés en Argon2id, port `3001`.

```
<service>/src/
  domain/          entités, value objects, erreurs métier : aucun import technique
  application/     cas d'usage et ports (interfaces) dont ils ont besoin
  infrastructure/  adapters : HTTP (Fastify, Zod), PostgreSQL
  main.ts          composition root : crée les adapters et les injecte
<service>/test/
  unit/            domaine et cas d'usage, avec doublures (unit/doublures.ts)
  http/            adapter HTTP via app.inject(), sans base
  integration/     adapters contre le vrai PostgreSQL
```

Les dépendances vont de `infrastructure` vers `application` vers `domain`, jamais l'inverse.
La règle est vérifiée par `npm run test:architecture` (dependency-cruiser).

## Système polyglotte et contrat d'intégration

Votre système compte **au moins deux langages**. `auth-service` reste en TypeScript (celui de ce
starter) ; le service métier et le worker sont dans le langage de votre choix, validé en
séance 1 ; si le service métier est aussi en TypeScript, le worker est dans un autre langage. Les services ne partagent que des contrats : HTTP décrit par OpenAPI, JWT (JSON Web
Token) vérifié par JWKS (JSON Web Key Set), événements RabbitMQ décrits par un schéma JSON.

Un service, quel que soit son langage, s'intègre au système s'il respecte ce contrat :

| Élément | Valeur dans `compose.yaml` | À partir de |
|---|---|---|
| Image | construite par le `Dockerfile` du dossier du service | TP-02 |
| Port | écoute sur `3000` dans le conteneur ; `GET /sante` répond `200` | TP-02 |
| `DATABASE_URL` | `postgres://app:app@postgres:5432/metier` (schéma : `db/schema.sql`) | TP-02 |
| `JWKS_URL`, `JWT_ISSUER`, `JWT_AUDIENCE` | `http://auth-service:3001/.well-known/jwks.json`, émetteur et audience choisis au TP-04 | TP-04 |
| `AMQP_URL` | `amqp://guest:guest@rabbitmq:5672/` | TP-05 |
| `REDIS_URL` | `redis://redis:6379` | TP-06 |

Pour écrire le service métier dans un autre langage : remplacez le contenu du dossier
`retrait-service` par votre projet (avec son `Dockerfile`), gardez les variables
ci-dessus (et le nom du service dans `compose.yaml`, s'il est renommé). Vous fournissez vous-mêmes l'outillage équivalent
de votre langage : tests unitaires, test automatisé de la règle de dépendance, validation
par schémas, bibliothèque JWT capable de lire un JWKS, client PostgreSQL, client RabbitMQ,
client Redis. Le lint du contrat OpenAPI reste celui de ce starter
(`npx @redocly/cli lint`, ou l'image Docker `redocly/cli`).

Le `retrait-service` de ce starter sert aux binômes dont le service métier est en TypeScript, avec
l'`auth-service` de ce starter ou de l'autre : les deux starters ont les mêmes services, les
mêmes variables et le même `compose.yaml`.

## État fourni

- `retrait-service` : couches vides, route `/sante`, contrat OpenAPI minimal, outillage complet.
- `auth-service` : inscription (`POST /auth/inscription`), mots de passe hachés en Argon2id,
  erreurs au format Problem Details. Connexion, jetons et refresh tokens sont à construire.
- `docs/adr/gabarit.md` : modèle pour vos ADR (Architecture Decision Records).
- `IA.md` : déclaration d'usage des assistants d'IA (intelligence artificielle), à tenir à jour.

Après toute modification d'un fichier `db/schema.sql` : `docker compose down -v && docker compose up -d`.

## Persistance et concurrence (TP-02)

Le schéma est dans `retrait-service/db/schema.sql`. Les requêtes sont toutes paramétrées.

Deux réservations simultanées sur la dernière place d'un créneau ne peuvent pas passer toutes les
deux : `modifierCreneau` verrouille la ligne du créneau (`SELECT ... FOR UPDATE`) dans une
transaction. La seconde réservation attend, relit le créneau plein, et le domaine la refuse.
Ce cas est testé dans `test/integration/creneau-repository-postgres.test.ts`.

## TP 3: 

### Partie 3:

#### Champs inconnus : refusés

Tous les schémas de la frontière sont stricts (`.strict()`) : un champ non prévu par le contrat est refusé avec un 400 qui le nomme.

- Une faute de frappe côté client (`capacite` au lieu de `capaciteMax`) est signalée immédiatement, au lieu d'être ignorée silencieusement et de produire une erreur « champ manquant » trompeuse, ou pire, un comportement inattendu.
- Le client ne peut pas croire qu'un champ est pris en compte alors qu'il ne l'est pas (par exemple envoyer `statut` ou `commandeIds` à la création d'un créneau).
- Le contrat OpenAPI reste la seule source de vérité : ce qui n'y figure pas n'est pas accepté.

La même règle s'applique à la query string, pour rester cohérent : `?page=2` au lieu de `?decalage=` est refusé plutôt qu'ignoré, ce qui évite qu'un client croie paginer alors qu'il reçoit toujours la première page.

#### Ce que vérifie la frontière, ce que garantit le domaine

La frontière vérifie la **forme** : types, formats (UUID, date ISO), bornes, champs obligatoires et inconnus. 
Le domaine garantit les **règles métier** : la fin d'un créneau après son début (`CreneauHoraire`),
la capacité jamais dépassée (`CreneauRetrait`). Certaines bornes sont vérifiées des deux côtés (capacité positive) :
la frontière pour répondre un 400 précis au client, le domaine pour rester valide quel que soit l'appelant.

## Événements et worker (TP-05)

Une réservation publie l'événement `commande.reservee` sur RabbitMQ
(contrat : [contrats/evenements/commande-reservee.md](contrats/evenements/commande-reservee.md)).
Le `worker`, écrit en Python, le consomme et notifie l'utilisateur (ligne de journal).
L'ouverture d'un créneau publie un second événement, `creneau.ouvert`
(contrat : [contrats/evenements/creneau-ouvert.md](contrats/evenements/creneau-ouvert.md)), qui a
sa propre file, `annonces.creneaux` : le worker annonce le nouveau créneau.
Un échec est rejoué après 1, 2, 4 puis 8 s ; après le 5e échec, le message part en file de rejet.
La variable `TAUX_PANNE` de `compose.yaml` simule la panne.

Extrait de `docker compose logs worker` :

```
worker-1  | 2026-12-22 17:27:57,647 WARNING worker | Événement 454b3a24-a5d1-4e47-8950-0688a4fbe888 : essai 1 échoué (panne simulée), nouvel essai dans 1 s
worker-1  | 2026-12-22 17:27:58,649 WARNING worker | Événement 454b3a24-a5d1-4e47-8950-0688a4fbe888 : essai 2 échoué (panne simulée), nouvel essai dans 2 s
worker-1  | 2026-12-22 17:28:00,653 INFO notification | Utilisateur 49cf9b29-54fa-4d9c-af02-63dcf0ff5c90 : commande 0b6f1c2e-4d6a-4f5b-8c7e-9e0a1b2c3d4e à retirer entre 2026-12-15T11:30:00.000Z et 2026-12-15T12:00:00.000Z
worker-1  | 2026-12-22 17:28:00,653 INFO worker | Événement 454b3a24-a5d1-4e47-8950-0688a4fbe888 traité à l'essai 3
```

### Idempotence

RabbitMQ peut livrer deux fois le même message (worker arrêté avant l'acquittement, par exemple).
Le worker note dans la table `traitements_idem_w5` l'identifiant de chaque événement traité, et
ignore un événement déjà noté. L'identifiant n'est noté qu'après le succès de la notification : un
échec reste rejouable. Il reste un cas limite : si le worker s'arrête entre la notification et le
marquage, la notification sera envoyée une seconde fois.

Le schéma SQL n'est exécuté qu'à la création de la base : après récupération de cette version,
lancer `docker compose down -v && docker compose up -d --build` (les données locales sont effacées).

### Si RabbitMQ est indisponible

La réservation est enregistrée, puis l'événement est publié : ce sont deux opérations séparées. Si
RabbitMQ est arrêté entre les deux, la requête HTTP réussit quand même, l'erreur est journalisée et
l'événement est perdu : l'utilisateur n'est jamais notifié.

Une outbox corrigerait ce trou : l'événement serait écrit dans une table, dans la même transaction
que la réservation. Un relais lirait cette table, publierait chaque événement et le marquerait envoyé
après la confirmation du broker. Rien ne serait perdu, et un éventuel doublon serait absorbé par
l'idempotence du worker.

### Les deux événements dans les logs

Extrait de `docker compose logs worker` (`TAUX_PANNE=0.5`) :

```
worker-1  | 2026-12-27 12:06:33,320 INFO notification | Nouveau créneau cdb43904-80d8-4de6-b6d1-025b982ed462 : de 2027-01-10T11:30:00.000Z à 2027-01-10T12:00:00.000Z, 10 places
worker-1  | 2026-12-27 12:06:33,324 INFO worker | Événement 0bb5929c-fbd3-49a4-82e1-b4c030971d4c traité à l'essai 1
worker-1  | 2026-12-27 12:06:33,491 WARNING worker | Événement 0f19fcc8-8cc3-46b3-ac67-078d603e046e : essai 1 échoué (panne simulée), nouvel essai dans 1 s
worker-1  | 2026-12-27 12:06:34,499 WARNING worker | Événement 0f19fcc8-8cc3-46b3-ac67-078d603e046e : essai 2 échoué (panne simulée), nouvel essai dans 2 s
worker-1  | 2026-12-27 12:06:36,505 WARNING worker | Événement 0f19fcc8-8cc3-46b3-ac67-078d603e046e : essai 3 échoué (panne simulée), nouvel essai dans 4 s
worker-1  | 2026-12-27 12:06:40,513 INFO notification | Utilisateur 5a232011-0814-4af3-8c8a-87205236eaf6 : commande 0b6f1c2e-4d6a-4f5b-8c7e-9e0a1b2c3d41 à retirer entre 2027-01-10T11:30:00.000Z et 2027-01-10T12:00:00.000Z
worker-1  | 2026-12-27 12:06:40,518 INFO worker | Événement 0f19fcc8-8cc3-46b3-ac67-078d603e046e traité à l'essai 4
```
