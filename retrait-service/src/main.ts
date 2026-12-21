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

// Composition root : le seul endroit qui crée les implémentations concrètes
// (connexion PostgreSQL, adapters) et les injecte dans les cas d'usage, puis dans l'adapter HTTP.
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const creneaux = new CreneauRepositoryPostgres(pool);

const verificateur = VerificateurJwt.depuisUrl(
    process.env.JWKS_URL ?? "http://auth-service:3001/.well-known/jwks.json",
    {
      issuer: process.env.JWT_ISSUER ?? "http://auth-service:3001",
      audience: process.env.JWT_AUDIENCE ?? "retrait-service",
    },
);

const app = await construireApp({
  ouvrirCreneau: new OuvrirCreneau(creneaux, { nouveau: () => randomUUID() }),
  reserverCommande: new ReserverCommande(creneaux),
  consulterCreneau: new ConsulterCreneau(creneaux),
  listerCreneaux: new ListerCreneaux(creneaux),
}, verificateur);

// Arrêt propre (docker compose stop/restart) : on ferme le serveur puis les connexions.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  });
}

await app.listen({
  host: "0.0.0.0",
  port: Number(process.env.PORT ?? 3000),
});

// Une connexion inactive du pool peut tomber (PostgreSQL redémarré, réseau coupé).
// Sans ce gestionnaire, l'événement "error" non écouté arrête tout le processus.
// Avec lui, on journalise ; les requêtes suivantes échouent proprement en 500
// (gestionnaire d'erreurs unique) et le pool rouvre des connexions dès que la base revient.
pool.on("error", (erreur) => app.log.error({ err: erreur }, "Connexion PostgreSQL perdue"));