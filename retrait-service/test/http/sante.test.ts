
import { describe, expect, it } from "vitest";
import { construireApp } from "../../src/infrastructure/http/app";
import { verificateurDeTest } from "./jetons-test";
import { OuvrirCreneau, ReserverCommande, ConsulterCreneau, ListerCreneaux } from "../../src/application/cas-usage";
import { CreneauRepositoryMemoire } from "../../src/infrastructure/memoire/creneau-repository-memoire";

const repo = new CreneauRepositoryMemoire();
const ouvrirCreneau = new OuvrirCreneau(repo, { nouveau: () => "cr-1" });
const reserverCommande = new ReserverCommande(repo);
const consulterCreneau = new ConsulterCreneau(repo);
const listerCreneaux = new ListerCreneaux(repo);

describe("API", () => {
  it("GET /sante répond 200", async () => {
    const app = await construireApp({ ouvrirCreneau, reserverCommande, consulterCreneau, listerCreneaux }, verificateurDeTest);    const r = await app.inject({ method: "GET", url: "/sante" });
    expect(r.json()).toEqual({ statut: "ok" });
    await app.close();
  });

  it("sert le contrat OpenAPI", async () => {
    const app = await construireApp({ ouvrirCreneau, reserverCommande, consulterCreneau, listerCreneaux }, verificateurDeTest);    expect((await app.inject({ method: "GET", url: "/docs/json" })).json().openapi).toBe("3.1.0");
    await app.close();
  });
});
