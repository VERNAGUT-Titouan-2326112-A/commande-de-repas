import type { PublieurEvenements } from "../../application/ports";
import type { CommandeReservee } from "../../application/evenement";

// Publieur en mémoire : garde les événements publiés, pour les tests sans RabbitMQ.
export class PublieurEvenementsMemoire implements PublieurEvenements {
    readonly publies: CommandeReservee[] = [];

    async publier(evenement: CommandeReservee): Promise<void> {
        this.publies.push(evenement);
    }
}