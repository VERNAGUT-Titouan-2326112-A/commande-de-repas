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

// Messages en français, qui aident le client à corriger sa requête sans rien révéler
// de l'état interne. Un champ absent reçoit "Champ obligatoire." plutôt que l'erreur de type.
function message(attendu: string) {
    return (issue: { input?: unknown }) => (issue.input === undefined ? "Champ obligatoire." : attendu);
}

// Date-heure ISO 8601 avec fuseau obligatoire (ex : 2026-12-20T10:00:00Z ou +01:00)
const dateHeure = z.iso.datetime({
    offset: true,
    error: message("Date-heure ISO 8601 avec fuseau attendue (ex : 2026-12-15T11:30:00Z)."),
});

const identifiant = z.uuid({ error: message("UUID attendu (ex : 3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b).") });

// Entier optionnel transmis en query string (toujours une chaîne en HTTP).
// Accepte uniquement des chiffres : refuse "", "abc", "1.5", "-3" au lieu de
// les convertir silencieusement. Absent → valeur par défaut.
function entierQuery(min: number, max: number, parDefaut: number) {
    return z
        .string()
        .regex(/^\d+$/, "Doit être un entier positif ou nul.")
        .optional()
        .transform((valeur) => (valeur === undefined ? parDefaut : Number(valeur)))
        .pipe(z.number().int().min(min, `Doit être au moins ${min}.`).max(max, `Doit être au plus ${max}.`));
}

// ---------- Corps de requête ----------

// POST /creneaux
export const OuvrirCreneauCorps = z
    .object({
        debut: dateHeure,
        fin: dateHeure,
        // Forme seulement : un entier JSON (le contrat dit `type: integer`).
        // z.number() refuse "10" (chaîne) et .int() refuse 2.5.
        // "Strictement positif" est une règle métier garantie par le domaine
        // (CreneauRetrait -> CapaciteInvalideError, 422) : on ne la recopie pas ici.
        capaciteMax: z.number({ error: message("Nombre entier attendu (pas une chaîne).") }).int("Nombre entier attendu."),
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