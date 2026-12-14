
import { describe, expect, it } from "vitest";
import { construireApp } from "../../src/infrastructure/http/app";
import { OuvrirCreneau, ReserverCommande } from "../../src/application/cas-usage";
import { CreneauRepositoryMemoire } from "../../src/infrastructure/memoire/creneau-repository-memoire";

describe("API créneaux", () => {
  it("POST /creneaux crée un créneau", async () => {
    // préparer : faux générateur d'identifiants, toujours le même
    const repo = new CreneauRepositoryMemoire();
    const ouvrirCreneau = new OuvrirCreneau(repo, {
      nouveau: () => "cr-1",
    });
    const reserverCommande = new ReserverCommande(repo);
    const app = await construireApp({ ouvrirCreneau, reserverCommande });

    // agir : envoyer la requête
    const r = await app.inject({
      method: "POST",
      url: "/creneaux",
      payload: {
        debut: "2026-12-15T11:30:00Z",
        fin: "2026-12-15T12:00:00Z",
        capaciteMax: 10,
      },
    });

    // vérifier
    expect(r.statusCode).toBe(201);
    expect(r.headers.location).toBe("/creneaux/cr-1");
    expect(r.json().placesRestantes).toBe(10);

    await app.close();
  });

  it("POST /creneaux/:creneauId/reservations réserve une commande", async () => {
    const repo = new CreneauRepositoryMemoire();
    const ouvrirCreneau = new OuvrirCreneau(repo, {
      nouveau: () => "cr-1",
    });
    const reserverCommande = new ReserverCommande(repo);
    const app = await construireApp({ ouvrirCreneau, reserverCommande });

    // créer un créneau
    await app.inject({
      method: "POST",
      url: "/creneaux",
      payload: {
        debut: "2026-12-15T11:30:00Z",
        fin: "2026-12-15T12:00:00Z",
        capaciteMax: 10,
      },
    });

    // réserver une commande
    const r = await app.inject({
      method: "POST",
      url: "/creneaux/cr-1/reservations",
      payload: {
        commandeId: "cmd-1",
      },
    });

    // vérifier
    expect(r.statusCode).toBe(200);
    expect(r.json().commandeIds).toEqual(["cmd-1"]);
    expect(r.json().placesRestantes).toBe(9);

    await app.close();
  });
});

