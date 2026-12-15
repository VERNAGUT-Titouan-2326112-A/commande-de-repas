import type { FastifyReply, FastifyRequest } from "fastify";
import { ErreurDomaine } from "../../domain/Exception/ExceptionList";
import { ErreurApplication } from "../../application/erreurs";
import { EntreeInvalideError } from "./Validation";

// L'unique table de correspondance entre un code d'erreur et un statut HTTP.
const STATUTS: Record<string, number> = {
    "entree-invalide": 400,
    "json-mal-forme": 400,
    "creneau-introuvable": 404,
    "route-inconnue": 404,
    "creneau-complet": 409,
    "modification-commande-interdite": 409,
    "transition-statut-interdite": 409,
    "capacite-invalide": 422,
    "champ-obligatoire": 422,
    "commande-vide": 422,
    "email-invalide": 422,
    "horaire-invalide": 422,
    "identifiant-invalide": 422,
    "prix-invalide": 422,
    "erreur-interne": 500,
};

// Construit une réponse Problem Details (RFC 9457).
function repondreProbleme(
    requete: FastifyRequest,
    reponse: FastifyReply,
    code: string,
    title: string,
    extra: object = {},
    status: number = STATUTS[code] ?? 500,
) {
    return reponse
        .code(status)
        .type("application/problem+json")
        .send({ type: `/problemes/${code}`, title, status, instance: requete.url, ...extra });
}

// Statut que Fastify a posé lui-même (JSON illisible, corps trop gros, type non géré...).
function statutFastify(erreur: unknown): number | undefined {
    if (erreur instanceof Error && "code" in erreur && String(erreur.code).startsWith("FST_")) {
        const { statusCode } = erreur as Error & { statusCode?: number };
        return statusCode !== undefined && statusCode < 500 ? statusCode : undefined;
    }
    return undefined;
}

export function gestionnaireErreurs(erreur: unknown, requete: FastifyRequest, reponse: FastifyReply) {
    if (erreur instanceof EntreeInvalideError) {
        return repondreProbleme(requete, reponse, erreur.code, erreur.message, { erreurs: erreur.erreurs });
    }

    if ((erreur instanceof ErreurDomaine || erreur instanceof ErreurApplication) && erreur.code in STATUTS) {
        return repondreProbleme(requete, reponse, erreur.code, erreur.message);
    }

    const statut = statutFastify(erreur);
    if (statut === 400) {
        return repondreProbleme(requete, reponse, "json-mal-forme", "Le corps de la requête n'est pas un JSON valide.");
    }
    if (statut !== undefined) {
        return repondreProbleme(requete, reponse, "requete-refusee", "Requête refusée.", {}, statut);
    }

    // Erreur inattendue : la trace va dans les logs, jamais dans la réponse.
    requete.log.error(erreur);
    return repondreProbleme(requete, reponse, "erreur-interne", "Erreur interne.");
}

export function gestionnaireRouteInconnue(requete: FastifyRequest, reponse: FastifyReply) {
    return repondreProbleme(requete, reponse, "route-inconnue", "Route inconnue.");
}
