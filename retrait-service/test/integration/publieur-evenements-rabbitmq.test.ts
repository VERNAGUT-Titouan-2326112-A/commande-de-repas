import { randomUUID } from "node:crypto";
import { connect, type Channel, type ChannelModel, type GetMessage } from "amqplib";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { CommandeReservee } from "../../src/application/evenement";
import { EXCHANGE, PublieurEvenementsRabbitMQ } from "../../src/infrastructure/rabbitmq/publieur-evenements-rabbitmq";

// Prérequis : `docker compose up -d rabbitmq` à la racine du dépôt.
const URL = process.env.AMQP_URL ?? "amqp://guest:guest@localhost:5672/";

const evenement: CommandeReservee = {
    type: "commande.reservee",
    version: 1,
    idEvenement: randomUUID(),
    dateEvenement: "2026-12-22T15:00:00.000Z",
    commandeId: "cmd-1",
    utilisateurId: "user-1",
    creneau: {
        id: randomUUID(),
        debut: "2026-12-23T11:30:00.000Z",
        fin: "2026-12-23T12:00:00.000Z",
        capaciteMax: 10,
        placesRestantes: 9,
    },
};

const publieur = new PublieurEvenementsRabbitMQ();
let connexion: ChannelModel;
let canal: Channel;
let file: string;

beforeAll(async () => {
    connexion = await connect(URL);
    canal = await connexion.createChannel();
    await canal.assertExchange(EXCHANGE, "topic", { durable: true });
    // File temporaire réservée au test : supprimée à la fermeture de la connexion.
    file = (await canal.assertQueue("", { exclusive: true })).queue;
    await canal.bindQueue(file, EXCHANGE, "commande.reservee");
    await publieur.connecter(URL);
});

afterAll(async () => {
    await publieur.fermer();
    await connexion.close();
});

it("publie un message persistant, identifié et conforme à l'événement", async () => {
    // La connexion du publieur s'ouvre en arrière-plan : on réessaie jusqu'à ce qu'elle soit prête.
    await vi.waitFor(() => publieur.publier(evenement), { timeout: 5000 });

    const message = await vi.waitFor(async () => {
        const recu = await canal.get(file, { noAck: true });
        expect(recu).not.toBe(false);
        return recu as GetMessage;
    });
    expect(message.fields.routingKey).toBe("commande.reservee");
    expect(message.properties.messageId).toBe(evenement.idEvenement);
    expect(message.properties.contentType).toBe("application/json");
    expect(message.properties.deliveryMode).toBe(2); // persistant
    expect(JSON.parse(message.content.toString())).toEqual(evenement);
});

it("signale une erreur si RabbitMQ n'est pas connecté", async () => {
    await expect(new PublieurEvenementsRabbitMQ().publier(evenement)).rejects.toThrow("RabbitMQ indisponible");
});