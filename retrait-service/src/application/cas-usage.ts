import { CreneauRetrait } from "../domain/Entities/CreneauRetrait";
import { CreneauHoraire } from "../domain/ValueObject/CreneauHoraire";
import { AccesRefuseError, CreneauIntrouvableError } from "./erreurs";
import { commandeReservee, creneauOuvert, type CommandeReservee, type CreneauOuvert } from "./evenement";
import type { CreneauRepository, Demandeur, GenerateurId, Horloge, PublieurEvenements } from "./ports";

// Cas d'usage 1 : ouvrir un créneau de retrait (crée la ressource principale).
export class OuvrirCreneau {
    constructor(
        private creneaux: CreneauRepository,
        private ids: GenerateurId,
        private publieur: PublieurEvenements<CreneauOuvert>,
        private idsEvenements: GenerateurId,
        private horloge: Horloge,
    ) {}

    async executer(demandeur: Demandeur, debut: Date, fin: Date, capaciteMax: number): Promise<CreneauRetrait> {
        if (demandeur.role !== "admin") {
            throw new AccesRefuseError("ouvrir un créneau de retrait");
        }

        const creneau = new CreneauRetrait(this.ids.nouveau(), new CreneauHoraire(debut, fin), capaciteMax);
        await this.creneaux.enregistrerCreneau(creneau);
        // Publié APRÈS l'enregistrement : un créneau refusé ne publie rien.
        await this.publieur.publier(
            creneauOuvert(creneau, demandeur.id, this.idsEvenements.nouveau(), this.horloge.maintenant()),
        );
        return creneau;
    }
}

// Cas d'usage 2 : réserver une commande sur un créneau (met l'invariant de capacité à l'épreuve).
export class ReserverCommande {
    constructor(
        private creneaux: CreneauRepository,
        private publieur: PublieurEvenements<CommandeReservee>,
        private ids: GenerateurId,
        private horloge: Horloge,
    ) {}

    // modifierCreneau lit, modifie et enregistre sous verrou : deux réservations simultanées
    // sur la dernière place ne peuvent pas passer toutes les deux. La seconde relit le créneau
    // déjà plein et le domaine lève CapaciteCreneauDepasseeError (code "creneau-complet").
    async executer(demandeur: Demandeur, creneauId: string, commandeId: string): Promise<CreneauRetrait> {
        let nouvelleReservation = false;
        const creneau = await this.creneaux.modifierCreneau(creneauId, (c) => {
            nouvelleReservation = !c.commandeIds.includes(commandeId);
            c.reserverCommande(commandeId);
        });
        if (!creneau) {
            throw new CreneauIntrouvableError(creneauId);
        }

        // Publié APRÈS l'enregistrement réussi : modifierCreneau a validé sa transaction.
        // Si le domaine refuse (créneau complet) ou si le créneau n'existe pas, on n'arrive pas ici.
        // Une commande déjà réservée sur ce créneau (requête rejouée) ne republie rien.
        if (nouvelleReservation) {
            await this.publieur.publier(
                commandeReservee(creneau, commandeId, demandeur.id, this.ids.nouveau(), this.horloge.maintenant()),
            );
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