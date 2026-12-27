import type { PublieurEvenements } from "../../application/ports";
import type { CommandeReservee, Evenement } from "../../application/evenement";

// Publieur en mémoire : garde les événements publiés, pour les tests sans RabbitMQ.
export class PublieurEvenementsMemoire<E extends Evenement = CommandeReservee> implements PublieurEvenements<E> {
    readonly publies: E[] = [];

    async publier(evenement: E): Promise<void> {
        this.publies.push(evenement);
    }
}