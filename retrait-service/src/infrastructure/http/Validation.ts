import { z } from "zod";

/*
 * Validation à la frontière HTTP.
 *
 * Toute entrée qui ne respecte pas son schéma produit UNE seule erreur,
 * EntreeInvalideError, qui porte le détail par champ (nom du champ, message).
 * Corps, paramètres de chemin et query string sont validés ensemble : le client
 * reçoit toutes ses erreurs d'un coup, pas seulement la première.
 *
 * Comme validerRequete est appelée en tête de chaque route, une entrée invalide
 * ne peut jamais atteindre un cas d'usage.
 */

export interface ErreurChamp {
    champ: string;
    message: string;
}

export class EntreeInvalideError extends Error {
    // Reconnu par Fastify : en attendant le gestionnaire unique, la réponse est déjà un 400
    readonly statusCode = 400;

    constructor(readonly erreurs: ErreurChamp[]) {
        super("La requête ne respecte pas le contrat de l'API.");
        this.name = "EntreeInvalideError";
    }
}

type Emplacement = "corps" | "chemin" | "query";

function versErreursChamps(erreur: z.ZodError, emplacement: Emplacement): ErreurChamp[] {
    return erreur.issues.flatMap((issue): ErreurChamp[] => {
        // .strict() : un champ inconnu est signalé par son propre nom
        if (issue.code === "unrecognized_keys") {
            return issue.keys.map((cle) => ({ champ: cle, message: "Champ inconnu." }));
        }

        const chemin = issue.path.map(String).join(".");
        // Chemin vide : c'est l'entrée entière qui est invalide (ex : corps absent)
        return [{ champ: chemin || emplacement, message: issue.message }];
    });
}

interface Schemas<C extends z.ZodType, P extends z.ZodType, Q extends z.ZodType> {
    corps?: C;
    chemin?: P;
    query?: Q;
}

interface RequeteBrute {
    body?: unknown;
    params?: unknown;
    query?: unknown;
}

export function validerRequete<
    C extends z.ZodType = z.ZodUndefined,
    P extends z.ZodType = z.ZodUndefined,
    Q extends z.ZodType = z.ZodUndefined,
>(
    requete: RequeteBrute,
    schemas: Schemas<C, P, Q>,
): { corps: z.output<C>; chemin: z.output<P>; query: z.output<Q> } {
    const erreurs: ErreurChamp[] = [];
    const resultat: Record<string, unknown> = {};

    const aValider: Array<[Emplacement, z.ZodType | undefined, unknown]> = [
        ["chemin", schemas.chemin, requete.params],
        ["query", schemas.query, requete.query],
        ["corps", schemas.corps, requete.body],
    ];

    for (const [emplacement, schema, valeur] of aValider) {
        if (!schema) {
            continue;
        }
        const analyse = schema.safeParse(valeur);
        if (analyse.success) {
            resultat[emplacement] = analyse.data;
        } else {
            erreurs.push(...versErreursChamps(analyse.error, emplacement));
        }
    }

    if (erreurs.length > 0) {
        throw new EntreeInvalideError(erreurs);
    }

    return resultat as { corps: z.output<C>; chemin: z.output<P>; query: z.output<Q> };
}