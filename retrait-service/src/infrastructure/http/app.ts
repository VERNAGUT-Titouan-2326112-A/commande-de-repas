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
import {
    OuvrirCreneauCorps,
    ReserverCommandeCorps,
    CreneauParams,
    ListerCreneauxQuery,
} from "./Schema";
import { validerRequete } from "./Validation";
import { gestionnaireErreurs, gestionnaireRouteInconnue } from "./gestionnaire-erreurs";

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

    // Enregistrés une seule fois, avant les routes.
    app.setErrorHandler(gestionnaireErreurs);
    app.setNotFoundHandler(gestionnaireRouteInconnue);

    await app.register(swagger, {
        mode: "static",
        specification: { path: CONTRAT, baseDir: "" },
    });

    await app.register(swaggerUi, { routePrefix: "/docs" });

    app.get("/sante", async () => ({ statut: "ok" }));

    // Chaque route valide ses entrées avec validerRequete : en cas d'entrée invalide,
    // une EntreeInvalideError unique (détail par champ) est levée AVANT tout appel
    // de cas d'usage. Les erreurs sont traduites par gestionnaire-erreurs.ts.

    // Ouvrir un créneau
    app.post("/creneaux", async (requete, reponse) => {
        const { corps } = validerRequete(requete, { corps: OuvrirCreneauCorps });
        const { debut, fin, capaciteMax } = corps;

        const creneau = await casUsage.ouvrirCreneau.executer(
            new Date(debut),
            new Date(fin),
            capaciteMax,
        );

        reponse.code(201).header("Location", `/creneaux/${creneau.id}`);

        return versRepresentation(creneau);
    });

    // Réserver une commande sur un créneau
    app.post("/creneaux/:creneauId/reservations", async (requete) => {
        const { chemin, corps } = validerRequete(requete, {
            chemin: CreneauParams,
            corps: ReserverCommandeCorps,
        });

        const creneau = await casUsage.reserverCommande.executer(
            chemin.creneauId,
            corps.commandeId,
        );

        return versRepresentation(creneau);
    });

    // Consulter un créneau
    app.get("/creneaux/:creneauId", async (requete) => {
        const { chemin } = validerRequete(requete, { chemin: CreneauParams });

        const creneau = await casUsage.consulterCreneau.executer(chemin.creneauId);

        return versRepresentation(creneau);
    });

    // Lister les créneaux avec pagination
    app.get("/creneaux", async (requete) => {
        const { query } = validerRequete(requete, { query: ListerCreneauxQuery });
        const { limite, decalage } = query;

        const { elements, total } = await casUsage.listerCreneaux.executer(limite, decalage);

        return {
            elements: elements.map(versRepresentation),
            pagination: { limite, decalage, total },
        };
    });

    return app;
}