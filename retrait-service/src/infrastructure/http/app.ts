import Fastify, { type FastifyInstance } from "fastify";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { fileURLToPath } from "node:url";

import type { OuvrirCreneau } from "../../application/cas-usage";
import type { CreneauRetrait } from "../../domain/Entities/CreneauRetrait";

export type CasUsage = { ouvrirCreneau: OuvrirCreneau };

function versRepresentation(creneau: CreneauRetrait) {
  return {
    id: creneau.id,
    debut: creneau.horaire.debut.toISOString(),
    fin: creneau.horaire.fin.toISOString(),
    capaciteMax: creneau.capaciteMax,
    commandeIds: creneau.commandeIds,
    placesRestantes: creneau.capaciteMax - creneau.commandeIds.length,
  };
}

const CONTRAT = fileURLToPath(new URL("../../../openapi.yaml", import.meta.url));

export async function construireApp(casUsage: CasUsage): Promise<FastifyInstance> {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });

  await app.register(swagger, {
    mode: "static",
    specification: { path: CONTRAT, baseDir: "" },
  });

  await app.register(swaggerUi, { routePrefix: "/docs" });

  app.get("/sante", async () => ({ statut: "ok" }));

  app.post<{ Body: { debut: string; fin: string; capaciteMax: number } }>(
    "/creneaux",
    async (requete, reponse) => {
      const { debut, fin, capaciteMax } = requete.body;

      const creneau = await casUsage.ouvrirCreneau.executer(
        new Date(debut),
        new Date(fin),
        capaciteMax,
      );

      reponse.code(201).header("Location", `/creneaux/${creneau.id}`);

      return versRepresentation(creneau);
    },
  );

  return app;
}