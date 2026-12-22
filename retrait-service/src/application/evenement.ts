import type { CreneauRetrait } from "../domain/Entities/CreneauRetrait";

export interface CommandeReservee {
    type: "commande.reservee";
    version: 1;
    idEvenement: string;
    dateEvenement: string;
    commandeId: string;
    utilisateurId: string;
    creneau: {
        id: string;
        debut: string;
        fin: string;
        capaciteMax: number;
        placesRestantes: number;
    };
}

export function commandeReservee(
    creneau: CreneauRetrait,
    commandeId: string,
    utilisateurId: string,
    idEvenement: string,
    date: Date,
): CommandeReservee {
    return {
        type: "commande.reservee",
        version: 1,
        idEvenement,
        dateEvenement: date.toISOString(),
        commandeId,
        utilisateurId,
        creneau: {
            id: creneau.id,
            debut: creneau.horaire.debut.toISOString(),
            fin: creneau.horaire.fin.toISOString(),
            capaciteMax: creneau.capaciteMax,
            placesRestantes: creneau.capaciteMax - creneau.commandeIds.length,
        },
    };
}