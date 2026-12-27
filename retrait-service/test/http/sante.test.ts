
import { describe, expect, it } from "vitest";
import { construireApp } from "../../src/infrastructure/http/app";
import { verificateurDeTest } from "./jetons-test";
import { OuvrirCreneau, ReserverCommande, ConsulterCreneau, ListerCreneaux } from "../../src/application/cas-usage";
import { CreneauRepositoryMemoire } from "../../src/infrastructure/memoire/creneau-repository-memoire";
import { PublieurEvenementsMemoire } from "../../src/infrastructure/memoire/publieur-evenements-memoire";
import { HorlogeFixe, IdsSequentiels } from "../unit/doublures";
import type { CreneauOuvert } from "../../src/application/evenement";

const repo = new CreneauRepositoryMemoire();
const ouvrirCreneau = new OuvrirCreneau(repo, { nouveau: () => "cr-1" }, new PublieurEvenementsMemoire<CreneauOuvert>(), { nouveau: () => "evt-1" }, { maintenant: () => new Date() });
const reserverCommande = new ReserverCommande(repo, new PublieurEvenementsMemoire(), new IdsSequentiels("evt"), new HorlogeFixe(new Date("2026-12-22T15:00:00Z")));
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
