import { describe, expect, it } from "vitest";
import { ConsulterCreneau, ListerCreneaux, OuvrirCreneau, ReserverCommande } from "../../src/application/cas-usage";
import { construireApp } from "../../src/infrastructure/http/app";
import { CreneauRepositoryMemoire } from "../../src/infrastructure/memoire/creneau-repository-memoire";
import { UuidsSequentiels } from "../unit/doublures";
import { ADMIN, bearer, jeton, MEMBRE, verificateurDeTest } from "./jetons-test";
import { PublieurEvenementsMemoire } from "../../src/infrastructure/memoire/publieur-evenements-memoire";
import { HorlogeFixe, IdsSequentiels } from "../unit/doublures";
import type { CreneauOuvert } from "../../src/application/evenement";

const NOUVEAU_CRENEAU = { debut: "2026-12-15T11:30:00Z", fin: "2026-12-15T12:00:00Z", capaciteMax: 10 };
const TYPE = "https://commande-de-repas.example/problemes/";

async function app() {
    const repo = new CreneauRepositoryMemoire();
    return construireApp({
        ouvrirCreneau: new OuvrirCreneau(repo, new UuidsSequentiels("c"), new PublieurEvenementsMemoire<CreneauOuvert>(), { nouveau: () => "evt-1" }, { maintenant: () => new Date() }),
        reserverCommande: new ReserverCommande(
            repo,
            new PublieurEvenementsMemoire(),
            new IdsSequentiels("evt"),
            new HorlogeFixe(new Date("2026-12-22T15:00:00Z"))
),
        consulterCreneau: new ConsulterCreneau(repo),
        listerCreneaux: new ListerCreneaux(repo),
    }, verificateurDeTest);
}

const ouvrir = async (headers: Record<string, string>) =>
    (await app()).inject({ method: "POST", url: "/creneaux", headers, payload: NOUVEAU_CRENEAU });

function verifier401(r: Awaited<ReturnType<typeof ouvrir>>, code: string) {
    expect(r.statusCode).toBe(401);
    expect(r.headers["www-authenticate"]).toMatch(/^Bearer /);
    expect(r.headers["content-type"]).toMatch(/^application\/problem\+json/);
    expect(r.json()).toMatchObject({ type: TYPE + code, status: 401 });
}

describe("Protection du service métier", () => {
    it("sans jeton : 401 avec WWW-Authenticate: Bearer", async () => {
        verifier401(await ouvrir({}), "jeton-absent");
    });

    it("jeton expiré : 401", async () => {
        const r = await ouvrir(bearer(await jeton({ role: "admin", expireDansSecondes: -10 })));
        verifier401(r, "jeton-invalide");
        expect(r.headers["www-authenticate"]).toContain('error="invalid_token"');
    });

    it("mauvaise audience : 401", async () => {
        verifier401(await ouvrir(bearer(await jeton({ role: "admin", audience: "un-autre-service" }))), "jeton-invalide");
    });

    it("rôle insuffisant : 403 au format Problem Details, sans WWW-Authenticate", async () => {
        const r = await ouvrir(MEMBRE);
        expect(r.statusCode).toBe(403);
        expect(r.headers["www-authenticate"]).toBeUndefined();
        expect(r.headers["content-type"]).toMatch(/^application\/problem\+json/);
        expect(r.json()).toMatchObject({ type: `${TYPE}acces-refuse`, status: 403 });
    });

    it("succès : un admin ouvre un créneau", async () => {
        expect((await ouvrir(ADMIN)).statusCode).toBe(201);
    });
});