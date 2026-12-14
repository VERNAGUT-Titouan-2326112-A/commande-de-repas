import { describe, expect, it } from "vitest";
import { construireApp } from "../../src/infrastructure/http/app";
import { OuvrirCreneau } from "../../src/application/cas-usage";
import { CreneauRepositoryMemoire } from "../../src/infrastructure/memoire/creneau-repository-memoire";

describe("API créneaux", () => {
  it("POST /creneaux crée un créneau", async () => {
    // préparer : faux générateur d'identifiants, toujours le même
    const repo = new CreneauRepositoryMemoire();
    const ouvrirCreneau = new OuvrirCreneau(repo, {
      nouveau: () => "cr-1",
    });
    const app = await construireApp({ ouvrirCreneau });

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
});