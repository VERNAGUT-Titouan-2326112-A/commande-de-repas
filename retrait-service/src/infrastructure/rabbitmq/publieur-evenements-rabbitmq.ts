import { connect, type ChannelModel, type ConfirmChannel, type RecoveringChannelModel } from "amqplib";
import type { CommandeReservee } from "../../application/evenement";
import type { PublieurEvenements } from "../../application/ports";

// Nom fixé par le contrat : contrats/evenements/commande-reservee.md
export const EXCHANGE = "retrait.evenements";

// Adapter RabbitMQ du port PublieurEvenements.
export class PublieurEvenementsRabbitMQ implements PublieurEvenements {
    private connexion?: RecoveringChannelModel;
    private canal?: ConfirmChannel;

    async connecter(url: string): Promise<void> {
        this.connexion = await connect(url, {
            recovery: {
                waitForConnect: false, // l'API démarre même si RabbitMQ est arrêté
                // Rejoué à chaque connexion réussie, donc aussi après une coupure.
                setup: async (modele: ChannelModel) => {
                    const canal = await modele.createConfirmChannel();
                    // Sans écouteur, un événement "error" arrêterait le processus.
                    canal.on("error", (erreur) => console.error("Canal RabbitMQ en erreur", erreur.message));
                    await canal.assertExchange(EXCHANGE, "topic", { durable: true });
                    this.canal = canal;
                },
            },
        });
        this.connexion.on("error", (erreur) => console.error("Connexion RabbitMQ en erreur", erreur.message));
        this.connexion.on("disconnect", () => {
            this.canal = undefined;
            console.error("Connexion RabbitMQ perdue, reconnexion en cours");
        });
    }

    async publier(evenement: CommandeReservee): Promise<void> {
        const canal = this.canal;
        if (!canal) throw new Error("RabbitMQ indisponible");

        // Publisher confirm : la promesse se termine quand le broker répond qu'il a bien le message.
        await new Promise<void>((resolve, reject) => {
            canal.publish(
                EXCHANGE,
                evenement.type, // clé de routage : "commande.reservee"
                Buffer.from(JSON.stringify(evenement)),
                { persistent: true, messageId: evenement.idEvenement, contentType: "application/json" },
                (erreur) => (erreur ? reject(erreur) : resolve()),
            );
        });
    }

    async fermer(): Promise<void> {
        await this.connexion?.close();
    }
}