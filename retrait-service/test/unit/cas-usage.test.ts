import { describe, expect, it } from "vitest";
import { OuvrirCreneau, ReserverCommande } from "../../src/application/cas-usage";
import { AccesRefuseError, CreneauIntrouvableError } from "../../src/application/erreurs";
import type { CommandeReservee, CreneauOuvert } from "../../src/application/evenement";
import type { Demandeur, PublieurEvenements } from "../../src/application/ports";
import { ErreurDomaine } from "../../src/domain/Exception/ExceptionList";
import { CreneauRepositoryMemoire } from "../../src/infrastructure/memoire/creneau-repository-memoire";
import { PublieurEvenementsMemoire } from "../../src/infrastructure/memoire/publieur-evenements-memoire";
import { HorlogeFixe, IdsSequentiels } from "./doublures";

const DEBUT = new Date("2026-11-26T12:00:00Z");
const FIN = new Date("2026-11-26T12:30:00Z");
const ADMIN: Demandeur = { id: "admin-1", role: "admin" };
const MEMBRE: Demandeur = { id: "membre-1", role: "membre" };
const MAINTENANT = new Date("2026-11-25T09:00:00Z");

// Chaque test monte ses propres objets : aucun état partagé, l'ordre d'exécution ne compte pas.
function monter() {
    const repo = new CreneauRepositoryMemoire();
    const publieur = new PublieurEvenementsMemoire();
    const ouvertures = new PublieurEvenementsMemoire<CreneauOuvert>();
    return {
        repo,
        publieur,
        ouvertures,
        ouvrir: new OuvrirCreneau(
            repo, new IdsSequentiels("cr"), ouvertures, new IdsSequentiels("evt"), new HorlogeFixe(MAINTENANT),
        ),
        reserver: new ReserverCommande(repo, publieur, new IdsSequentiels("evt"), new HorlogeFixe(MAINTENANT)),
    };
}

describe("OuvrirCreneau", () => {
    it("crée un créneau vide et l'enregistre", async () => {
        const { repo, ouvrir } = monter();
        const creneau = await ouvrir.executer(ADMIN, DEBUT, FIN, 10);
        expect(creneau.id).toBe("cr-001");
        const relu = await repo.trouverCreneau("cr-001");
        expect(relu?.capaciteMax).toBe(10);
        expect(relu?.commandeIds).toEqual([]);
    });
    it("refuse un demandeur qui n'est pas admin, sans rien enregistrer", async () => {
        const { repo, ouvrir } = monter();
        await expect(ouvrir.executer(MEMBRE, DEBUT, FIN, 10)).rejects.toThrow(AccesRefuseError);
        expect((await repo.listerCreneaux(10, 0)).total).toBe(0);
    });
});

describe("ReserverCommande", () => {
    it("réserve la commande sur le créneau et l'enregistre", async () => {
        const { repo, ouvrir, reserver } = monter();
        await ouvrir.executer(ADMIN, DEBUT, FIN, 2);
        await reserver.executer(MEMBRE, "cr-001", "cmd-1");
        expect((await repo.trouverCreneau("cr-001"))?.commandeIds).toEqual(["cmd-1"]);
    });

    it("invariant : refuse une réservation sur un créneau plein, sans rien enregistrer", async () => {
        const { repo, ouvrir, reserver } = monter();
        await ouvrir.executer(ADMIN, DEBUT, FIN, 1);
        await reserver.executer(MEMBRE, "cr-001", "cmd-1");
        await expect(reserver.executer(MEMBRE, "cr-001", "cmd-2")).rejects.toThrow(ErreurDomaine);
        expect((await repo.trouverCreneau("cr-001"))?.commandeIds).toEqual(["cmd-1"]);
    });

    it("signale un créneau introuvable", async () => {
        const { reserver } = monter();
        await expect(reserver.executer(MEMBRE, "inconnu", "cmd-1")).rejects.toThrow(CreneauIntrouvableError);
    });
});

describe("ReserverCommande : publication de CommandeReservee", () => {
    it("publie un événement complet après l'enregistrement réussi", async () => {
        const { ouvrir, reserver, publieur } = monter();
        await ouvrir.executer(ADMIN, DEBUT, FIN, 2);
        await reserver.executer(MEMBRE, "cr-001", "cmd-1");

        expect(publieur.publies).toEqual([
            {
                type: "commande.reservee",
                version: 1,
                idEvenement: "evt-001",
                dateEvenement: "2026-11-25T09:00:00.000Z",
                commandeId: "cmd-1",
                utilisateurId: "membre-1",
                creneau: {
                    id: "cr-001",
                    debut: "2026-11-26T12:00:00.000Z",
                    fin: "2026-11-26T12:30:00.000Z",
                    capaciteMax: 2,
                    placesRestantes: 1,
                },
            },
        ]);
    });

    it("publie seulement une fois la réservation enregistrée", async () => {
        const repo = new CreneauRepositoryMemoire();
        const vuAuMomentDePublier: (readonly string[])[] = [];
        const publieurQuiRegarde: PublieurEvenements = {
            async publier(e: CommandeReservee) {
                vuAuMomentDePublier.push((await repo.trouverCreneau(e.creneau.id))!.commandeIds);
            },
        };
        await new OuvrirCreneau(
            repo, new IdsSequentiels("cr"), new PublieurEvenementsMemoire<CreneauOuvert>(),
            new IdsSequentiels("evt"), new HorlogeFixe(MAINTENANT),
        ).executer(ADMIN, DEBUT, FIN, 2);
        await new ReserverCommande(repo, publieurQuiRegarde, new IdsSequentiels("evt"), new HorlogeFixe(MAINTENANT))
            .executer(MEMBRE, "cr-001", "cmd-1");

        expect(vuAuMomentDePublier).toEqual([["cmd-1"]]);
    });

    it("ne publie rien si le créneau est complet", async () => {
        const { ouvrir, reserver, publieur } = monter();
        await ouvrir.executer(ADMIN, DEBUT, FIN, 1);
        await reserver.executer(MEMBRE, "cr-001", "cmd-1");
        await expect(reserver.executer(MEMBRE, "cr-001", "cmd-2")).rejects.toThrow(ErreurDomaine);
        expect(publieur.publies.map((e) => e.commandeId)).toEqual(["cmd-1"]);
    });

    it("ne publie rien si le créneau est introuvable", async () => {
        const { reserver, publieur } = monter();
        await expect(reserver.executer(MEMBRE, "inconnu", "cmd-1")).rejects.toThrow(CreneauIntrouvableError);
        expect(publieur.publies).toEqual([]);
    });

    it("ne republie pas une commande déjà réservée sur ce créneau (requête rejouée)", async () => {
        const { ouvrir, reserver, publieur } = monter();
        await ouvrir.executer(ADMIN, DEBUT, FIN, 2);
        await reserver.executer(MEMBRE, "cr-001", "cmd-1");
        await reserver.executer(MEMBRE, "cr-001", "cmd-1");
        expect(publieur.publies).toHaveLength(1);
    });
});

describe("OuvrirCreneau : publication de CreneauOuvert", () => {
    it("publie un seul événement complet", async () => {
        const { ouvrir, ouvertures } = monter();
        await ouvrir.executer(ADMIN, DEBUT, FIN, 2);

        expect(ouvertures.publies).toEqual([
            {
                type: "creneau.ouvert",
                version: 1,
                idEvenement: "evt-001",
                dateEvenement: MAINTENANT.toISOString(),
                adminId: "admin-1",
                creneau: {
                    id: "cr-001",
                    debut: "2026-11-26T12:00:00.000Z",
                    fin: "2026-11-26T12:30:00.000Z",
                    capaciteMax: 2,
                },
            },
        ]);
    });

    it("ne publie rien si le demandeur n'est pas admin", async () => {
        const { ouvrir, ouvertures } = monter();
        await expect(ouvrir.executer(MEMBRE, DEBUT, FIN, 2)).rejects.toThrow(AccesRefuseError);
        expect(ouvertures.publies).toEqual([]);
    });

    it("ne publie rien si le domaine refuse le créneau", async () => {
        const { ouvrir, ouvertures } = monter();
        await expect(ouvrir.executer(ADMIN, FIN, DEBUT, 2)).rejects.toThrow(ErreurDomaine);
        expect(ouvertures.publies).toEqual([]);
    });
});

describe("CreneauRepositoryMemoire", () => {
    it("stocke des copies : modifier un créneau chargé ne change rien avant l'enregistrement", async () => {
        const { repo, ouvrir } = monter();
        await ouvrir.executer(ADMIN, DEBUT, FIN, 3);
        const charge = await repo.trouverCreneau("cr-001");
        charge!.reserverCommande("cmd-x");
        expect((await repo.trouverCreneau("cr-001"))?.commandeIds).toEqual([]);
        await repo.enregistrerCreneau(charge!);
        expect((await repo.trouverCreneau("cr-001"))?.commandeIds).toEqual(["cmd-x"]);
    });
});