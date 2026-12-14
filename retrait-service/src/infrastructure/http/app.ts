
import Fastify, { type FastifyInstance } from "fastify";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { fileURLToPath } from "node:url";
import type {
  OuvrirCreneau,
  ReserverCommande,
  ConsulterCreneau,
  ListerCreneaux,
} from "../../application/cas-usage";
import type { CreneauRetrait } from "../../domain/Entities/CreneauRetrait";

export type CasUsage = {
  ouvrirCreneau: OuvrirCreneau;
  reserverCommande: ReserverCommande;
  consulterCreneau: ConsulterCreneau;
  listerCreneaux: ListerCreneaux;
};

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

  app.post<{ Params: { creneauId: string }; Body: { commandeId: string } }>(
    "/creneaux/:creneauId/reservations",
    async (requete, reponse) => {
      const { creneauId } = requete.params;
      const { commandeId } = requete.body;

      const creneau = await casUsage.reserverCommande.executer(
        creneauId,
        commandeId,
      );

      return versRepresentation(creneau);
    },
  );

  // Consulter un créneau
  app.get<{ Params: { creneauId: string } }>(
    "/creneaux/:creneauId",
    async (requete) => {
      const { creneauId } = requete.params;

      const creneau = await casUsage.consulterCreneau.executer(creneauId);

      return versRepresentation(creneau);
    },
  );

  // Lister les créneaux avec pagination
  app.get<{ Querystring: { limite?: string; decalage?: string } }>(
    "/creneaux",
    async (requete) => {
      const limite = Number(requete.query.limite ?? 20);
      const decalage = Number(requete.query.decalage ?? 0);

      const { elements, total } = await casUsage.listerCreneaux.executer(
        limite,
        decalage,
      );

      return {
        elements: elements.map(versRepresentation),
        pagination: { limite, decalage, total },
      };
    },
  );

  return app;
}
