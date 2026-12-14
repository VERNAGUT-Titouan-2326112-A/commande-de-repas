// Les clés primaires sont de type UUID : un identifiant d'un autre format ne peut désigner
// aucune ligne, et PostgreSQL refuserait la requête (erreur 22P02) au lieu de ne rien trouver.
const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function estUuid(valeur: string): boolean {
    return FORMAT_UUID.test(valeur);
}