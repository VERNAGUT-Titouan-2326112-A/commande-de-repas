
import { describe, expect, it } from "vitest";
import { construireApp } from "../../src/infrastructure/http/app";
import { OuvrirCreneau, ReserverCommande, ConsulterCreneau, ListerCreneaux } from "../../src/application/cas-usage";
import { CreneauRepositoryMemoire } from "../../src/infrastructure/memoire/creneau-repository-memoire";

describe("API créneaux", () => {
  it("POST /creneaux crée un créneau", async () => {
    const repo = new CreneauRepositoryMemoire();
    const ouvrirCreneau = new OuvrirCreneau(repo, { nouveau: () => "cr-1" });
    const reserverCommande = new ReserverCommande(repo);
    const consulterCreneau = new ConsulterCreneau(repo);
    const listerCreneaux = new ListerCreneaux(repo);
    const app = await construireApp({ ouvrirCreneau, reserverCommande, consulterCreneau, listerCreneaux });

    const r = await app.inject({
      method: "POST",
      url: "/creneaux",
      payload: {
        debut: "2026-12-15T11:30:00Z",
        fin: "2026-12-15T12:00:00Z",
        capaciteMax: 10,
      },
    });

    expect(r.statusCode).toBe(201);
    expect(r.headers.location).toBe("/creneaux/cr-1");
    expect(r.json().placesRestantes).toBe(10);

    await app.close();
  });

  it("POST /creneaux/:creneauId/reservations réserve une commande", async () => {
    const repo = new CreneauRepositoryMemoire();
    const ouvrirCreneau = new OuvrirCreneau(repo, { nouveau: () => "cr-1" });
    const reserverCommande = new ReserverCommande(repo);
    const consulterCreneau = new ConsulterCreneau(repo);
    const listerCreneaux = new ListerCreneaux(repo);
    const app = await construireApp({ ouvrirCreneau, reserverCommande, consulterCreneau, listerCreneaux });

    await app.inject({
      method: "POST",
      url: "/creneaux",
      payload: {
        debut: "2026-12-15T11:30:00Z",
        fin: "2026-12-15T12:00:00Z",
        capaciteMax: 10,
      },
    });

    const r = await app.inject({
      method: "POST",
      url: "/creneaux/cr-1/reservations",
      payload: { commandeId: "cmd-1" },
    });

    expect(r.statusCode).toBe(200);
    expect(r.json().commandeIds).toEqual(["cmd-1"]);
    expect(r.json().placesRestantes).toBe(9);

    await app.close();
  });

  it("GET /creneaux/:creneauId consulte un créneau", async () => {
    const repo = new CreneauRepositoryMemoire();
    const ouvrirCreneau = new OuvrirCreneau(repo, { nouveau: () => "cr-1" });
    const reserverCommande = new ReserverCommande(repo);
    const consulterCreneau = new ConsulterCreneau(repo);
    const listerCreneaux = new ListerCreneaux(repo);
    const app = await construireApp({ ouvrirCreneau, reserverCommande, consulterCreneau, listerCreneaux });

    await ouvrirCreneau.executer(
      new Date("2026-12-15T11:30:00Z"),
      new Date("2026-12-15T12:00:00Z"),
      10
    );

    const r = await app.inject({ method: "GET", url: "/creneaux/cr-1" });

    expect(r.statusCode).toBe(200);
    expect(r.json().id).toBe("cr-1");

    await app.close();
  });

  it("GET /creneaux liste les créneaux", async () => {
    const repo = new CreneauRepositoryMemoire();
    const ouvrirCreneau = new OuvrirCreneau(repo, { nouveau: () => "cr-1" });
    const reserverCommande = new ReserverCommande(repo);
    const consulterCreneau = new ConsulterCreneau(repo);
    const listerCreneaux = new ListerCreneaux(repo);
    const app = await construireApp({ ouvrirCreneau, reserverCommande, consulterCreneau, listerCreneaux });

    await ouvrirCreneau.executer(
      new Date("2026-12-15T11:30:00Z"),
      new Date("2026-12-15T12:00:00Z"),
      10
    );

    const r = await app.inject({ method: "GET", url: "/creneaux" });

    expect(r.statusCode).toBe(200);
    expect(r.json().pagination.total).toBe(1);

    await app.close();
  });
});
