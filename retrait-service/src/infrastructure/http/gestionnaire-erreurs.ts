import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ErreurDomaine } from "../../domain/Exception/ExceptionList";
import { ErreurApplication } from "../../application/erreurs";
import { EntreeInvalideError, ErreurHttp, RouteInconnueError } from "./erreurs-http";

/*
 * Gestionnaire d'erreurs unique de l'API (Problem Details, RFC 9457).
 *
 * Enregistré une seule fois au démarrage, dans construireApp, avant toute route :
 * toutes les routes (et le 404 des routes inconnues) passent par lui.
 * Les routes ne choisissent jamais de statut d'erreur : elles laissent remonter
 * l'erreur, et c'est la table STATUTS ci-dessous qui décide.
 */

export const TYPE_BASE = "https://commande-de-repas.example/problemes/";
export const TYPE_PROBLEME = "application/problem+json";

const ROYAUME = "retrait-service";

interface Traduction {
    statut: number;
    titre: string;
}

// LA table de correspondance : code stable de l'erreur -> statut HTTP et titre.
// C'est le seul endroit du service où une erreur devient un statut.
const STATUTS: Record<string, Traduction> = {
    // 400 : la requête ne respecte pas la FORME attendue par le contrat
    "entree-invalide": { statut: 400, titre: "Requête invalide" },
    "json-mal-forme": { statut: 400, titre: "Corps JSON mal formé" },
    "corps-vide": { statut: 400, titre: "Corps de requête vide" },
    // 401 : le client n'est pas authentifié (jeton absent ou invalide)
    "jeton-absent": { statut: 401, titre: "Authentification requise" },
    "jeton-invalide": { statut: 401, titre: "Jeton d'accès invalide" },
    // 403 : le client est authentifié mais n'a pas le droit d'accéder à la ressource
    "acces-refuse": { statut: 403, titre: "Accès refusé" },
    // 404 : la ressource (ou la route) n'existe pas
    "route-inconnue": { statut: 404, titre: "Route inconnue" },
    "creneau-introuvable": { statut: 404, titre: "Créneau introuvable" },
    // 409 : requête valide, mais en conflit avec l'état actuel de la ressource
    "creneau-complet": { statut: 409, titre: "Créneau complet" },
    "transition-statut-interdite": { statut: 409, titre: "Transition de statut interdite" },
    "modification-commande-interdite": { statut: 409, titre: "Modification de commande interdite" },
    // 413 / 415 : limites du transport HTTP
    "corps-trop-volumineux": { statut: 413, titre: "Corps de requête trop volumineux" },
    "type-contenu-non-supporte": { statut: 415, titre: "Type de contenu non supporté" },
    // 422 : requête bien formée, mais refusée par une règle métier, quel que soit l'état
    "horaire-invalide": { statut: 422, titre: "Horaire invalide" },
    "capacite-invalide": { statut: 422, titre: "Capacité invalide" },
    "identifiant-invalide": { statut: 422, titre: "Identifiant invalide" },
    "champ-obligatoire": { statut: 422, titre: "Champ obligatoire" },
    "prix-invalide": { statut: 422, titre: "Prix invalide" },
    "email-invalide": { statut: 422, titre: "Email invalide" },
    "commande-vide": { statut: 422, titre: "Commande vide" },
};

// Les erreurs levées par Fastify lui-même (lecture du corps) ont leur propre code :
// on les renomme en codes stables du service. Ce n'est qu'un renommage, pas un statut.
const CODES_FASTIFY: Record<string, string> = {
    FST_ERR_CTP_INVALID_JSON_BODY: "json-mal-forme",
    FST_ERR_CTP_EMPTY_JSON_BODY: "corps-vide",
    FST_ERR_CTP_BODY_TOO_LARGE: "corps-trop-volumineux",
    FST_ERR_CTP_INVALID_MEDIA_TYPE: "type-contenu-non-supporte",
};

// Détail renvoyé pour les erreurs de Fastify, dont le message (en anglais) n'aide pas le client.
const DETAILS_FASTIFY: Record<string, string> = {
    "json-mal-forme": "Le corps de la requête n'est pas un JSON valide.",
    "corps-vide": "Le corps de la requête est vide alors que Content-Type annonce du JSON.",
    "corps-trop-volumineux": "Le corps de la requête dépasse la taille maximale acceptée.",
    "type-contenu-non-supporte": "Seul Content-Type: application/json est accepté.",
};

// Code stable d'une erreur connue, ou undefined pour une erreur inattendue.
function codeConnu(erreur: unknown): string | undefined {
    if (erreur instanceof ErreurDomaine || erreur instanceof ErreurApplication || erreur instanceof ErreurHttp) {
        return erreur.code;
    }
    const codeFastify = (erreur as Partial<FastifyError> | null)?.code;
    return typeof codeFastify === "string" ? CODES_FASTIFY[codeFastify] : undefined;
}

function detailDe(erreur: unknown, code: string): string | undefined {
    if (erreur instanceof ErreurDomaine || erreur instanceof ErreurApplication || erreur instanceof ErreurHttp) {
        return erreur.message;
    }
    return DETAILS_FASTIFY[code];
}

function repondre(requete: FastifyRequest, reponse: FastifyReply, erreur: unknown) {
    const code = codeConnu(erreur);
    const traduction = code ? STATUTS[code] : undefined;

    if (!code || !traduction) {
        // Erreur inattendue : la trace complète va dans les logs du service,
        // la réponse ne contient ni message ni trace.
        requete.log.error({ err: erreur }, "Erreur inattendue");
        return reponse
            .code(500)
            .type(TYPE_PROBLEME)
            .send({
                type: `${TYPE_BASE}erreur-interne`,
                title: "Erreur interne du serveur",
                status: 500,
                instance: requete.url,
            });
    }

    if (traduction.statut === 401) {
        reponse.header(
            "WWW-Authenticate",
            code === "jeton-invalide" ? `Bearer realm="${ROYAUME}", error="invalid_token"` : `Bearer realm="${ROYAUME}"`,
        );
    }
    return reponse
        .code(traduction.statut)
        .type(TYPE_PROBLEME)
        .send({
            type: TYPE_BASE + code,
            title: traduction.titre,
            status: traduction.statut,
            detail: detailDe(erreur, code),
            instance: requete.url,
            // Détail par champ, uniquement pour une entrée non conforme au schéma (400)
            ...(erreur instanceof EntreeInvalideError ? { erreurs: erreur.erreurs } : {}),
        });
}

export function enregistrerGestionnaireErreurs(app: FastifyInstance): void {
    app.setErrorHandler((erreur, requete, reponse) => repondre(requete, reponse, erreur));

    // Route inconnue : on lève une erreur typée pour qu'elle suive le même chemin que les autres.
    app.setNotFoundHandler(async (requete) => {
        throw new RouteInconnueError(requete.method, requete.url.split("?")[0]);
    });
}