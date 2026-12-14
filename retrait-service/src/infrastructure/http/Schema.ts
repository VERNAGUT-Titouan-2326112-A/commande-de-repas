import { z } from "zod";

/*
 * Schémas de la frontière HTTP.
 *
 * Ils ne vérifient que la FORME de la requête (types, formats, bornes, longueurs,
 * champs obligatoires). Les règles métier (fin après début, capacité du créneau...)
 * restent dans le domaine.
 *
 * Tous les schémas sont .strict() : un champ inconnu est refusé (400), pas ignoré.
 */

const LIMITE_MAX = 100;
const LIMITE_PAR_DEFAUT = 20;

// Date-heure ISO 8601 avec fuseau obligatoire (ex : 2026-12-20T10:00:00Z ou +01:00)
const dateHeure = z.string().datetime({ offset: true });

const identifiant = z.string().uuid();

// Entier optionnel transmis en query string (toujours une chaîne en HTTP).
// Accepte uniquement des chiffres : refuse "", "abc", "1.5", "-3" au lieu de
// les convertir silencieusement. Absent → valeur par défaut.
function entierQuery(min: number, max: number, parDefaut: number) {
    return z
        .string()
        .regex(/^\d+$/, "Doit être un entier positif ou nul.")
        .optional()
        .transform((valeur) => (valeur === undefined ? parDefaut : Number(valeur)))
        .pipe(z.number().int().min(min).max(max));
}

// ---------- Corps de requête ----------

// POST /creneaux
export const OuvrirCreneauCorps = z
    .object({
        debut: dateHeure,
        fin: dateHeure,
        // Forme seulement : un nombre JSON (z.number() refuse "10").
        // "Entier strictement positif" est garanti par le domaine (CreneauRetrait) :
        // on ne recopie pas cette règle ici.
        capaciteMax: z.number(),
    })
    .strict();

// POST /creneaux/{creneauId}/reservations
export const ReserverCommandeCorps = z
    .object({
        commandeId: identifiant,
    })
    .strict();

// ---------- Paramètres de chemin ----------

// /creneaux/{creneauId} et /creneaux/{creneauId}/reservations
export const CreneauParams = z
    .object({
        creneauId: identifiant,
    })
    .strict();

// ---------- Query string ----------

// GET /creneaux?limite=&decalage=
export const ListerCreneauxQuery = z
    .object({
        limite: entierQuery(1, LIMITE_MAX, LIMITE_PAR_DEFAUT),
        decalage: entierQuery(0, Number.MAX_SAFE_INTEGER, 0),
    })
    .strict();

export type OuvrirCreneauCorps = z.infer<typeof OuvrirCreneauCorps>;
export type ReserverCommandeCorps = z.infer<typeof ReserverCommandeCorps>;
export type CreneauParams = z.infer<typeof CreneauParams>;
export type ListerCreneauxQuery = z.infer<typeof ListerCreneauxQuery>;