import pg from "pg";
import { randomUUID } from "node:crypto";
import { construireApp } from "./infrastructure/http/app";
import {
  OuvrirCreneau,
  ReserverCommande,
  ConsulterCreneau,
  ListerCreneaux,
} from "./application/cas-usage";
import { CreneauRepositoryPostgres } from "./infrastructure/postgres/creneau-repository-postgres";
import { VerificateurJwt } from "./infrastructure/auth/verificateur-jwt";
import { PublieurEvenementsRabbitMQ } from "./infrastructure/rabbitmq/publieur-evenements-rabbitmq";
import type { PublieurEvenements } from "./application/ports";

// Composition root : le seul endroit qui crée les implémentations concrètes
// (connexion PostgreSQL, adapters) et les injecte dans les cas d'usage, puis dans l'adapter HTTP.
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
// Une connexion inactive du pool peut tomber (PostgreSQL redémarré, réseau coupé).
// Sans écouteur, l'événement "error" arrête tout le processus. Il est branché dès la création
// du pool, avant le démarrage du serveur, pour couvrir aussi la phase de démarrage.
pool.on("error", (erreur) => console.error("Connexion PostgreSQL perdue", erreur));

const creneaux = new CreneauRepositoryPostgres(pool);

const verificateur = VerificateurJwt.depuisUrl(
    process.env.JWKS_URL ?? "http://auth-service:3001/.well-known/jwks.json",
    {
      issuer: process.env.JWT_ISSUER ?? "http://auth-service:3001",
      audience: process.env.JWT_AUDIENCE ?? "retrait-service",
    },
);

const rabbitmq = new PublieurEvenementsRabbitMQ();
await rabbitmq.connecter(process.env.AMQP_URL ?? "amqp://guest:guest@localhost:5672/");

// La réservation est déjà enregistrée quand on publie : si RabbitMQ est indisponible, la requête
// réussit quand même et l'événement perdu est journalisé. Une outbox comblerait ce trou.
const publieur: PublieurEvenements = {
  publier: async (evenement) => {
    try {
      await rabbitmq.publier(evenement);
    } catch (erreur) {
      console.error("Événement non publié", JSON.stringify(evenement), erreur);
    }
  },
};

const app = await construireApp({
  ouvrirCreneau: new OuvrirCreneau(
      creneaux,
      { nouveau: () => randomUUID() },
      publieur,
      { nouveau: () => randomUUID() },
      { maintenant: () => new Date() },
  ),
  reserverCommande: new ReserverCommande(
      creneaux,
      publieur,
      { nouveau: () => randomUUID() },
      { maintenant: () => new Date() },
  ),
  consulterCreneau: new ConsulterCreneau(creneaux),
  listerCreneaux: new ListerCreneaux(creneaux),
}, verificateur);

// Arrêt propre (docker compose stop/restart) : on ferme le serveur puis les connexions.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, async () => {
    await app.close();
    await rabbitmq.fermer();
    await pool.end();
    process.exit(0);
  });
}

await app.listen({
  host: "0.0.0.0",
  port: Number(process.env.PORT ?? 3000),
});