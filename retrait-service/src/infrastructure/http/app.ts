import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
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
import type { Demandeur } from "../../application/ports";
import {
    OuvrirCreneauCorps,
    ReserverCommandeCorps,
    CreneauParams,
    ListerCreneauxQuery,
} from "./Schema";
import { validerRequete } from "./Validation";
import { enregistrerGestionnaireErreurs } from "./gestionnaire-erreurs";
import { JetonAbsentError } from "./erreurs-http";

export interface VerificateurJeton {
    verifier(jeton: string): Promise<Demandeur>;
}

declare module "fastify" {
    interface FastifyRequest {
        demandeur: Demandeur;
    }
}

function jetonDe(entete: string | undefined): string {
    const [schema, jeton, ...reste] = (entete ?? "").trim().split(/\s+/);
    if (schema?.toLowerCase() !== "bearer" || !jeton || reste.length > 0) {
        throw new JetonAbsentError();
    }
    return jeton;
}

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

// Taille maximale d'un corps de requête : nos corps font quelques dizaines d'octets.
// Au-delà, Fastify refuse la requête et le gestionnaire répond 413.
export const TAILLE_MAX_CORPS = 16 * 1024;

export interface OptionsApp {
    // Configuration du logger Fastify (les tests peuvent y brancher un flux pour lire les logs).
    journal?: FastifyServerOptions["logger"];
}

export async function construireApp(
    casUsage: CasUsage,
    verificateur: VerificateurJeton,
    options: OptionsApp = {},
): Promise<FastifyInstance> {
    const app = Fastify({
        logger: options.journal ?? process.env.NODE_ENV !== "test",
        bodyLimit: TAILLE_MAX_CORPS,
    });

    // Gestionnaire d'erreurs unique, enregistré une seule fois, avant les plugins et les routes
    // pour qu'ils en héritent tous.
    enregistrerGestionnaireErreurs(app);

    await app.register(swagger, {
        mode: "static",
        specification: { path: CONTRAT, baseDir: "" },
    });

    await app.register(swaggerUi, { routePrefix: "/docs" });

    app.get("/sante", async () => ({ statut: "ok" }));

    await app.register(async (protege) => {
        protege.addHook("onRequest", async (requete) => {
            requete.demandeur = await verificateur.verifier(jetonDe(requete.headers.authorization));
        });

        // Chaque route valide ses entrées avec validerRequete : en cas d'entrée invalide,
        // une EntreeInvalideError unique (détail par champ) est levée AVANT tout appel
        // de cas d'usage. Les routes n'interceptent aucune erreur et ne choisissent aucun
        // statut d'erreur : tout remonte au gestionnaire unique (gestionnaire-erreurs.ts).

        // Ouvrir un créneau
        protege.post("/creneaux", async (requete, reponse) => {
            const { corps } = validerRequete(requete, { corps: OuvrirCreneauCorps });
            const { debut, fin, capaciteMax } = corps;

            const creneau = await casUsage.ouvrirCreneau.executer(
                requete.demandeur,
                new Date(debut),
                new Date(fin),
                capaciteMax,
            );

            reponse.code(201).header("Location", `/creneaux/${creneau.id}`);

            return versRepresentation(creneau);
        });

        // Réserver une commande sur un créneau
        protege.post("/creneaux/:creneauId/reservations", async (requete) => {
            const { chemin, corps } = validerRequete(requete, {
                chemin: CreneauParams,
                corps: ReserverCommandeCorps,
            });

            const creneau = await casUsage.reserverCommande.executer(
                requete.demandeur,
                chemin.creneauId,
                corps.commandeId,
            );

            return versRepresentation(creneau);
        });

        // Consulter un créneau
        protege.get("/creneaux/:creneauId", async (requete) => {
            const { chemin } = validerRequete(requete, { chemin: CreneauParams });

            const creneau = await casUsage.consulterCreneau.executer(chemin.creneauId);

            return versRepresentation(creneau);
        });

        // Lister les créneaux avec pagination
        protege.get("/creneaux", async (requete) => {
            const { query } = validerRequete(requete, { query: ListerCreneauxQuery });
            const { limite, decalage } = query;

            const { elements, total } = await casUsage.listerCreneaux.executer(limite, decalage);

            return {
                elements: elements.map(versRepresentation),
                pagination: { limite, decalage, total },
            };
        });
    });

    return app;
}