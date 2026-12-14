
import { construireApp } from "./infrastructure/http/app";
import { OuvrirCreneau, ReserverCommande } from "./application/cas-usage";
import { CreneauRepositoryMemoire } from "./infrastructure/memoire/creneau-repository-memoire";
import { randomUUID } from "node:crypto";

const repo = new CreneauRepositoryMemoire();
const ouvrirCreneau = new OuvrirCreneau(repo, { nouveau: () => randomUUID() });
const reserverCommande = new ReserverCommande(repo);

const app = await construireApp({ ouvrirCreneau, reserverCommande });

await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 3000) });
