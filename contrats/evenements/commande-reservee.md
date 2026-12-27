# Événement `commande.reservee`

Publié par `retrait-service` après l'enregistrement d'une réservation.
Consommé par `worker`, qui notifie l'utilisateur.

Corps du message : JSON en UTF-8, décrit par [commande-reservee.schema.json](commande-reservee.schema.json).
Un champ ajouté plus tard ne casse pas le consommateur : les champs inconnus sont acceptés.

## RabbitMQ

| Élément | Valeur |
|---|---|
| Exchange | `retrait.evenements`, type `topic`, durable |
| Clé de routage | `commande.reservee` |
| File du consommateur | `notifications.reservations`, durable |
| Files de retry | `notifications.reservations.retry.1` à `.retry.4` |
| File de rejet | `notifications.reservations.rejets`, durable |

Le producteur déclare l'exchange. Le worker déclare l'exchange, ses files et le lien entre les deux.

## Propriétés et en-têtes

| Nom | Rôle |
|---|---|
| `message_id` | identifiant de l'événement (`idEvenement`) |
| `content_type` | `application/json` |
| `delivery_mode` | `2` : message persistant |
| en-tête `x-essai` | numéro de l'essai, de 1 à 5 ; absent au premier essai |
| en-tête `x-motif` | raison du rejet, seulement dans la file de rejet |

## Retry

5 essais au plus. Après un échec, le message attend dans une file de retry, puis revient seul
dans la file principale quand son délai (TTL) expire.

| Échec de l'essai | File d'attente | Délai |
|---|---|---|
| 1 | `.retry.1` | 1 s |
| 2 | `.retry.2` | 2 s |
| 3 | `.retry.3` | 4 s |
| 4 | `.retry.4` | 8 s |
| 5 | `.rejets` | aucun retour automatique |

Un message non conforme au schéma part directement dans la file de rejet, sans nouvel essai.