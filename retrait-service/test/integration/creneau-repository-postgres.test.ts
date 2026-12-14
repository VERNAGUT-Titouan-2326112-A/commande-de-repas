import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { CreneauRetrait } from "../../src/domain/Entities/CreneauRetrait";
import { CapaciteCreneauDepasseeError } from "../../src/domain/Exception/ExceptionList";
import { CreneauHoraire } from "../../src/domain/ValueObject/CreneauHoraire";
import { CreneauRepositoryPostgres } from "../../src/infrastructure/postgres/creneau-repository-postgres";

// Prérequis : `docker compose up -d postgres` à la racine du dépôt (base "metier", schéma db/schema.sql).
const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL ?? "postgres://app:app@localhost:5432/metier",
    max: 5, // plusieurs connexions : il en faut au moins deux pour des écritures concurrentes
});
const repo = new CreneauRepositoryPostgres(pool);

const DEBUT = new Date("2026-12-15T11:30:00Z");
const FIN = new Date("2026-12-15T12:00:00Z");

function creneau(capaciteMax: number, commandeIds: string[] = []): CreneauRetrait {
    return new CreneauRetrait(randomUUID(), new CreneauHoraire(DEBUT, FIN), capaciteMax, commandeIds);
}

beforeEach(async () => {
    // CASCADE : la table commandes référence creneaux_retrait.
    await pool.query("TRUNCATE creneau_reservations, creneaux_retrait CASCADE");
});

afterAll(async () => {
    await pool.end();
});

describe("CreneauRepositoryPostgres", () => {
    it("enregistre puis relit un créneau à l'identique", async () => {
        const original = creneau(3, ["cmd-B", "cmd-A"]);
        await repo.enregistrerCreneau(original);

        const relu = await repo.trouverCreneau(original.id);

        expect(relu).not.toBeNull();
        expect(relu!.id).toBe(original.id);
        expect(relu!.horaire.debut.toISOString()).toBe(DEBUT.toISOString());
        expect(relu!.horaire.fin.toISOString()).toBe(FIN.toISOString());
        expect(relu!.capaciteMax).toBe(3);
        expect(relu!.commandeIds).toEqual(["cmd-B", "cmd-A"]); // ordre de réservation conservé
    });

    it("renvoie null pour un créneau inconnu", async () => {
        expect(await repo.trouverCreneau(randomUUID())).toBeNull();
        expect(await repo.modifierCreneau(randomUUID(), () => {})).toBeNull();
    });

    it("liste une page triée par heure de début avec le total", async () => {
        const tard = new CreneauRetrait(randomUUID(), new CreneauHoraire(FIN, new Date("2026-12-15T12:30:00Z")), 2);
        const tot = creneau(2);
        await repo.enregistrerCreneau(tard);
        await repo.enregistrerCreneau(tot);

        const page = await repo.listerCreneaux(1, 0);

        expect(page.total).toBe(2);
        expect(page.elements.map((c) => c.id)).toEqual([tot.id]);
    });

    it("refuse la deuxième de deux réservations concurrentes sur la dernière place", async () => {
        const c = creneau(1);
        await repo.enregistrerCreneau(c);

        const resultats = await Promise.allSettled([
            repo.modifierCreneau(c.id, (x) => x.reserverCommande("cmd-A")),
            repo.modifierCreneau(c.id, (x) => x.reserverCommande("cmd-B")),
        ]);

        const reussites = resultats.filter((r) => r.status === "fulfilled");
        const echecs = resultats.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        expect(reussites).toHaveLength(1);
        expect(echecs).toHaveLength(1);
        expect(echecs[0].reason).toBeInstanceOf(CapaciteCreneauDepasseeError);

        // Pas de surréservation en base.
        expect((await repo.trouverCreneau(c.id))!.commandeIds).toHaveLength(1);
    });

    it("garde les deux réservations concurrentes quand il reste assez de places", async () => {
        const c = creneau(2);
        await repo.enregistrerCreneau(c);

        await Promise.all([
            repo.modifierCreneau(c.id, (x) => x.reserverCommande("cmd-A")),
            repo.modifierCreneau(c.id, (x) => x.reserverCommande("cmd-B")),
        ]);

        // Sans verrou, la deuxième écriture effacerait la première (mise à jour perdue).
        const relu = await repo.trouverCreneau(c.id);
        expect([...relu!.commandeIds].sort()).toEqual(["cmd-A", "cmd-B"]);
    });
});