import { describe, expect, it } from "vitest";
import { commandeReservee } from "../../src/application/evenement";
import { CreneauRetrait } from "../../src/domain/Entities/CreneauRetrait";
import { CreneauHoraire } from "../../src/domain/ValueObject/CreneauHoraire";

describe("CommandeReservee", () => {
    it("contient l'identifiant, la date ISO 8601 et tout ce dont le consommateur a besoin", () => {
        const creneau = new CreneauRetrait(
            "cr-1",
            new CreneauHoraire(new Date("2026-12-23T11:30:00Z"), new Date("2026-12-23T12:00:00Z")),
            10,
        );
        creneau.reserverCommande("cmd-1");

        const evenement = commandeReservee(
            creneau,
            "cmd-1",
            "user-1",
            "evt-1",
            new Date("2026-12-22T15:00:00Z"),
        );

        expect(evenement).toEqual({
            type: "commande.reservee",
            version: 1,
            idEvenement: "evt-1",
            dateEvenement: "2026-12-22T15:00:00.000Z",
            commandeId: "cmd-1",
            utilisateurId: "user-1",
            creneau: {
                id: "cr-1",
                debut: "2026-12-23T11:30:00.000Z",
                fin: "2026-12-23T12:00:00.000Z",
                capaciteMax: 10,
                placesRestantes: 9,
            },
        });
    });

    it("est un objet JSON pur : il survit à un aller-retour par JSON sans perte", () => {
        const creneau = new CreneauRetrait(
            "cr-1",
            new CreneauHoraire(new Date("2026-12-23T11:30:00Z"), new Date("2026-12-23T12:00:00Z")),
            1,
        );
        const evenement = commandeReservee(creneau, "cmd-1", "user-1", "evt-1", new Date());
        expect(JSON.parse(JSON.stringify(evenement))).toEqual(evenement);
    });
});