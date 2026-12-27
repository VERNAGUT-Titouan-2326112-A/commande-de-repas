import { describe, expect, it } from "vitest";
import { construireApp } from "../../src/infrastructure/http/app";
import { OuvrirCreneau, ReserverCommande, ConsulterCreneau, ListerCreneaux } from "../../src/application/cas-usage";
import { CreneauRepositoryMemoire } from "../../src/infrastructure/memoire/creneau-repository-memoire";
import { PublieurEvenementsMemoire } from "../../src/infrastructure/memoire/publieur-evenements-memoire";
import { HorlogeFixe, IdsSequentiels, UuidsSequentiels } from "../unit/doublures";
import { ADMIN, verificateurDeTest } from "./jetons-test";
import type { CreneauOuvert } from "../../src/application/evenement";

// Les routes valident le format UUID des identifiants (TP-03, partie B) :
// les tests utilisent donc des UUID prévisibles.
const CRENEAU_1 = "cccccccc-0000-4000-8000-000000000001";
const COMMANDE_1 = "dddddddd-0000-4000-8000-000000000001";

describe("API créneaux", () => {
  it("POST /creneaux crée un créneau", async () => {
    const repo = new CreneauRepositoryMemoire();
    const ouvrirCreneau = new OuvrirCreneau(repo, new UuidsSequentiels("c"), new PublieurEvenementsMemoire<CreneauOuvert>(), { nouveau: () => "evt-1" }, { maintenant: () => new Date() });
    const reserverCommande = new ReserverCommande(repo, new PublieurEvenementsMemoire(), new IdsSequentiels("evt"), new HorlogeFixe(new Date("2026-12-22T15:00:00Z")));
    const consulterCreneau = new ConsulterCreneau(repo);
    const listerCreneaux = new ListerCreneaux(repo);
    const app = await construireApp({ ouvrirCreneau, reserverCommande, consulterCreneau, listerCreneaux }, verificateurDeTest);

    const r = await app.inject({
      headers: ADMIN,
      method: "POST",
      url: "/creneaux",
      payload: {
        debut: "2026-12-15T11:30:00Z",
        fin: "2026-12-15T12:00:00Z",
        capaciteMax: 10,
      },
    });

    expect(r.statusCode).toBe(201);
    expect(r.headers.location).toBe(`/creneaux/${CRENEAU_1}`);
    expect(r.json().placesRestantes).toBe(10);

    await app.close();
  });

  it("POST /creneaux/:creneauId/reservations réserve une commande", async () => {
    const repo = new CreneauRepositoryMemoire();
    const ouvrirCreneau = new OuvrirCreneau(repo, new UuidsSequentiels("c"), new PublieurEvenementsMemoire<CreneauOuvert>(), { nouveau: () => "evt-1" }, { maintenant: () => new Date() });
    const reserverCommande = new ReserverCommande(repo, new PublieurEvenementsMemoire(), new IdsSequentiels("evt"), new HorlogeFixe(new Date("2026-12-22T15:00:00Z")));
    const consulterCreneau = new ConsulterCreneau(repo);
    const listerCreneaux = new ListerCreneaux(repo);
    const app = await construireApp({ ouvrirCreneau, reserverCommande, consulterCreneau, listerCreneaux }, verificateurDeTest);

    await app.inject({
      headers: ADMIN,
      method: "POST",
      url: "/creneaux",
      payload: {
        debut: "2026-12-15T11:30:00Z",
        fin: "2026-12-15T12:00:00Z",
        capaciteMax: 10,
      },
    });

    const r = await app.inject({
      headers: ADMIN,
      method: "POST",
      url: `/creneaux/${CRENEAU_1}/reservations`,
      payload: { commandeId: COMMANDE_1 },
    });

    expect(r.statusCode).toBe(200);
    expect(r.json().commandeIds).toEqual([COMMANDE_1]);
    expect(r.json().placesRestantes).toBe(9);

    await app.close();
  });

  it("GET /creneaux/:creneauId consulte un créneau", async () => {
    const repo = new CreneauRepositoryMemoire();
    const ouvrirCreneau = new OuvrirCreneau(repo, new UuidsSequentiels("c"), new PublieurEvenementsMemoire<CreneauOuvert>(), { nouveau: () => "evt-1" }, { maintenant: () => new Date() });
    const reserverCommande = new ReserverCommande(repo, new PublieurEvenementsMemoire(), new IdsSequentiels("evt"), new HorlogeFixe(new Date("2026-12-22T15:00:00Z")));
    const consulterCreneau = new ConsulterCreneau(repo);
    const listerCreneaux = new ListerCreneaux(repo);
    const app = await construireApp({ ouvrirCreneau, reserverCommande, consulterCreneau, listerCreneaux }, verificateurDeTest);

    await ouvrirCreneau.executer(
        { id: "admin-1", role: "admin" },
        new Date("2026-12-15T11:30:00Z"),
        new Date("2026-12-15T12:00:00Z"),
        10
    );

    const r = await app.inject({ headers: ADMIN, method: "GET", url: `/creneaux/${CRENEAU_1}` });

    expect(r.statusCode).toBe(200);
    expect(r.json().id).toBe(CRENEAU_1);

    await app.close();
  });

  it("GET /creneaux liste les créneaux", async () => {
    const repo = new CreneauRepositoryMemoire();
    const ouvrirCreneau = new OuvrirCreneau(repo, new UuidsSequentiels("c"), new PublieurEvenementsMemoire<CreneauOuvert>(), { nouveau: () => "evt-1" }, { maintenant: () => new Date() });
    const reserverCommande = new ReserverCommande(repo, new PublieurEvenementsMemoire(), new IdsSequentiels("evt"), new HorlogeFixe(new Date("2026-12-22T15:00:00Z")));
    const consulterCreneau = new ConsulterCreneau(repo);
    const listerCreneaux = new ListerCreneaux(repo);
    const app = await construireApp({ ouvrirCreneau, reserverCommande, consulterCreneau, listerCreneaux }, verificateurDeTest);

    await ouvrirCreneau.executer(
        { id: "admin-1", role: "admin" },
        new Date("2026-12-15T11:30:00Z"),
        new Date("2026-12-15T12:00:00Z"),
        10
    );

    const r = await app.inject({ headers: ADMIN, method: "GET", url: "/creneaux" });

    expect(r.statusCode).toBe(200);
    expect(r.json().pagination.total).toBe(1);

    await app.close();
  });

  it("sans jeton : 401, et aucun cas d'usage n'est appelé", async () => {
    const repo = new CreneauRepositoryMemoire();
    const ouvrirCreneau = new OuvrirCreneau(repo, new UuidsSequentiels("c"), new PublieurEvenementsMemoire<CreneauOuvert>(), { nouveau: () => "evt-1" }, { maintenant: () => new Date() });
    const reserverCommande = new ReserverCommande(repo, new PublieurEvenementsMemoire(), new IdsSequentiels("evt"), new HorlogeFixe(new Date("2026-12-22T15:00:00Z")));
    const consulterCreneau = new ConsulterCreneau(repo);
    const listerCreneaux = new ListerCreneaux(repo);
    const app = await construireApp({ ouvrirCreneau, reserverCommande, consulterCreneau, listerCreneaux }, verificateurDeTest);

    const r = await app.inject({
      method: "POST",
      url: "/creneaux",
      payload: {
        debut: "2026-12-15T11:30:00Z",
        fin: "2026-12-15T12:00:00Z",
        capaciteMax: 10,
      },
    });

    expect(r.statusCode).toBe(401);
    expect((await repo.listerCreneaux(10, 0)).total).toBe(0);

    await app.close();
  });
});