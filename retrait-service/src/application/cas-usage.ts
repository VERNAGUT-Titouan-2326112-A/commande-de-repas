import { CreneauRetrait } from "../domain/Entities/CreneauRetrait";
import { CreneauHoraire } from "../domain/ValueObject/CreneauHoraire";
import { AccesRefuseError, CreneauIntrouvableError } from "./erreurs";
import type { CreneauRepository, Demandeur, GenerateurId } from "./ports";

// Cas d'usage 1 : ouvrir un créneau de retrait (crée la ressource principale).
export class OuvrirCreneau {
    constructor(
        private creneaux: CreneauRepository,
        private ids: GenerateurId,
    ) {}

    async executer(demandeur: Demandeur, debut: Date, fin: Date, capaciteMax: number): Promise<CreneauRetrait> {
        if (demandeur.role !== "admin") {
            throw new AccesRefuseError("ouvrir un créneau de retrait");
        }

        const creneau = new CreneauRetrait(this.ids.nouveau(), new CreneauHoraire(debut, fin), capaciteMax);
        await this.creneaux.enregistrerCreneau(creneau);
        return creneau;
    }
}

// Cas d'usage 2 : réserver une commande sur un créneau (met l'invariant de capacité à l'épreuve).
export class ReserverCommande {
    constructor(private creneaux: CreneauRepository) {}

    // modifierCreneau lit, modifie et enregistre sous verrou : deux réservations simultanées
    // sur la dernière place ne peuvent pas passer toutes les deux. La seconde relit le créneau
    // déjà plein et le domaine lève CapaciteCreneauDepasseeError (code "creneau-complet").
    async executer(demandeur: Demandeur, creneauId: string, commandeId: string): Promise<CreneauRetrait> {
        const creneau = await this.creneaux.modifierCreneau(creneauId, (c) => c.reserverCommande(commandeId));
        if (!creneau) {
            throw new CreneauIntrouvableError(creneauId);
        }
        return creneau;
    }
}


// Cas d'usage 3 : consulter un créneau de retrait.
export class ConsulterCreneau {
    constructor(private creneaux: CreneauRepository) {}

    async executer(creneauId: string): Promise<CreneauRetrait> {
        const creneau = await this.creneaux.trouverCreneau(creneauId);
        if (!creneau) {
            throw new CreneauIntrouvableError(creneauId);
        }
        return creneau;
    }
}

// Cas d'usage 4 : lister les créneaux de retrait, page par page.
export class ListerCreneaux {
    constructor(private creneaux: CreneauRepository) {}

    async executer(limite: number, decalage: number): Promise<{ elements: CreneauRetrait[]; total: number }> {
        return this.creneaux.listerCreneaux(limite, decalage);
    }
}