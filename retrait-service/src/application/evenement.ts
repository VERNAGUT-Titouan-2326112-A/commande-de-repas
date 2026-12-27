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


export interface CreneauOuvert {
    type: "creneau.ouvert";
    version: 1;
    idEvenement: string;
    dateEvenement: string;
    adminId: string;
    creneau: {
        id: string;
        debut: string;
        fin: string;
        capaciteMax: number;
    };
}

export type Evenement = CommandeReservee | CreneauOuvert;

export function creneauOuvert(
    creneau: CreneauRetrait,
    adminId: string,
    idEvenement: string,
    date: Date,
): CreneauOuvert {
    return {
        type: "creneau.ouvert",
        version: 1,
        idEvenement,
        dateEvenement: date.toISOString(),
        adminId,
        creneau: {
            id: creneau.id,
            debut: creneau.horaire.debut.toISOString(),
            fin: creneau.horaire.fin.toISOString(),
            capaciteMax: creneau.capaciteMax,
        },
    };
}
