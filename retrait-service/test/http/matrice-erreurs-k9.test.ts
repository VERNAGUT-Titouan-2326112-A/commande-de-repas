import { describe, expect, it, vi } from "vitest";
import type { LightMyRequestResponse } from "fastify";
import { construireApp, TAILLE_MAX_CORPS, type CasUsage } from "../../src/infrastructure/http/app";
import { ADMIN, verificateurDeTest } from "./jetons-test";
import { TYPE_BASE } from "../../src/infrastructure/http/gestionnaire-erreurs";
import { OuvrirCreneau, ReserverCommande, ConsulterCreneau, ListerCreneaux } from "../../src/application/cas-usage";
import type { CreneauRepository } from "../../src/application/ports";
import { CreneauRepositoryMemoire } from "../../src/infrastructure/memoire/creneau-repository-memoire";
import { PublieurEvenementsMemoire } from "../../src/infrastructure/memoire/publieur-evenements-memoire";
import { HorlogeFixe, IdsSequentiels, UuidsSequentiels } from "../unit/doublures";
import type { CreneauOuvert } from "../../src/application/evenement";

/*
 * Matrice des erreurs HTTP (TP-03, partie D), sans base de données.
 * Chaque cas vérifie le statut, le Content-Type application/problem+json et le `type` du problème.
 */

const CRENEAU_1 = "cccccccc-0000-4000-8000-000000000001";
const INCONNU = "eeeeeeee-0000-4000-8000-000000000000";
const COMMANDE_1 = "dddddddd-0000-4000-8000-000000000001";
const COMMANDE_2 = "dddddddd-0000-4000-8000-000000000002";

const CRENEAU_VALIDE = {
    debut: "2026-12-15T11:30:00Z",
    fin: "2026-12-15T12:00:00Z",
    capaciteMax: 1,
};

function casUsageSur(repo: CreneauRepository): CasUsage {
    return {
        ouvrirCreneau: new OuvrirCreneau(
            repo,
            new UuidsSequentiels("c"), new PublieurEvenementsMemoire<CreneauOuvert>(), { nouveau: () => "evt-1" }, { maintenant: () => new Date() }),
        reserverCommande: new ReserverCommande(
            repo,
            new PublieurEvenementsMemoire(),
            new IdsSequentiels("evt"),
            new HorlogeFixe(new Date("2026-12-22T15:00:00Z")),
        ),        consulterCreneau: new ConsulterCreneau(repo),
        listerCreneaux: new ListerCreneaux(repo),
    };
}

async function monter() {
    return construireApp(casUsageSur(new CreneauRepositoryMemoire()), verificateurDeTest);
}

// Vérifications communes à toute réponse d'erreur (RFC 9457).
function verifierProbleme(r: LightMyRequestResponse, statut: number, code: string) {
    expect(r.statusCode).toBe(statut);
    expect(r.headers["content-type"]).toMatch(/^application\/problem\+json/);
    const corps = r.json();
    expect(corps.type).toBe(TYPE_BASE + code);
    expect(corps.status).toBe(statut);
    expect(typeof corps.title).toBe("string");
    expect(typeof corps.instance).toBe("string");
    return corps;
}

describe("400 : entrée mal formée, refusée avant tout cas d'usage", () => {
    it("POST /creneaux : nombre en chaîne et texte vide, avec le détail par champ", async () => {
        const app = await monter();
        const r = await app.inject({
            headers: ADMIN,
            method: "POST",
            url: "/creneaux",
            payload: { debut: "", fin: "2026-12-15T12:00:00Z", capaciteMax: "10" },
        });

        const probleme = verifierProbleme(r, 400, "entree-invalide");
        expect(probleme.instance).toBe("/creneaux");
        const champs = probleme.erreurs.map((e: { champ: string }) => e.champ);
        expect(champs).toEqual(expect.arrayContaining(["debut", "capaciteMax"]));
        for (const e of probleme.erreurs) {
            expect(typeof e.message).toBe("string");
        }
        await app.close();
    });

    it("POST /creneaux/{id}/reservations : identifiants qui ne sont pas des UUID", async () => {
        const app = await monter();
        const r = await app.inject({
            headers: ADMIN,
            method: "POST",
            url: "/creneaux/pas-un-uuid/reservations",
            payload: { commandeId: "pas-un-uuid" },
        });

        const probleme = verifierProbleme(r, 400, "entree-invalide");
        const champs = probleme.erreurs.map((e: { champ: string }) => e.champ);
        expect(champs).toEqual(expect.arrayContaining(["creneauId", "commandeId"]));
        await app.close();
    });

    it("champ obligatoire absent : refusé, pas remplacé par une valeur par défaut", async () => {
        const app = await monter();
        const r = await app.inject({
            headers: ADMIN,
            method: "POST",
            url: "/creneaux",
            payload: { debut: CRENEAU_VALIDE.debut, fin: CRENEAU_VALIDE.fin },
        });

        const probleme = verifierProbleme(r, 400, "entree-invalide");
        expect(probleme.erreurs).toEqual([{ champ: "capaciteMax", message: "Champ obligatoire." }]);
        await app.close();
    });

    it("champ inconnu : refusé et nommé", async () => {
        const app = await monter();
        const r = await app.inject({
            headers: ADMIN,
            method: "POST",
            url: "/creneaux",
            payload: { ...CRENEAU_VALIDE, capacite: 3 },
        });

        const probleme = verifierProbleme(r, 400, "entree-invalide");
        expect(probleme.erreurs).toEqual([{ champ: "capacite", message: "Champ inconnu." }]);
        await app.close();
    });

    it("query string invalide : limite non numérique", async () => {
        const app = await monter();
        const r = await app.inject({ headers: ADMIN, method: "GET", url: "/creneaux?limite=abc" });

        const probleme = verifierProbleme(r, 400, "entree-invalide");
        expect(probleme.erreurs[0].champ).toBe("limite");
        await app.close();
    });

    it("aucun cas d'usage n'est appelé quand l'entrée est invalide", async () => {
        const casUsage = casUsageSur(new CreneauRepositoryMemoire());
        const ouvrir = vi.spyOn(casUsage.ouvrirCreneau, "executer");
        const reserver = vi.spyOn(casUsage.reserverCommande, "executer");
        const app = await construireApp(casUsage, verificateurDeTest);

        await app.inject({ headers: ADMIN, method: "POST", url: "/creneaux", payload: { ...CRENEAU_VALIDE, capaciteMax: "10" } });
        await app.inject({
            headers: ADMIN,
            method: "POST",
            url: `/creneaux/${CRENEAU_1}/reservations`,
            payload: { commandeId: "pas-un-uuid" },
        });

        expect(ouvrir).not.toHaveBeenCalled();
        expect(reserver).not.toHaveBeenCalled();
        await app.close();
    });

    it("JSON mal formé", async () => {
        const app = await monter();
        const r = await app.inject({
            method: "POST",
            url: "/creneaux",
            headers: { ...ADMIN, "content-type": "application/json" },
            payload: '{"debut": "2026-12-15T11:30:00Z",',
        });

        const probleme = verifierProbleme(r, 400, "json-mal-forme");
        expect(probleme.detail).toBe("Le corps de la requête n'est pas un JSON valide.");
        await app.close();
    });
});

describe("404 : ressource ou route absente", () => {
    it("GET /creneaux/{id} d'un créneau inconnu", async () => {
        const app = await monter();
        const r = await app.inject({ headers: ADMIN, method: "GET", url: `/creneaux/${INCONNU}` });

        const probleme = verifierProbleme(r, 404, "creneau-introuvable");
        expect(probleme.instance).toBe(`/creneaux/${INCONNU}`);
        await app.close();
    });

    it("POST sur les réservations d'un créneau inconnu", async () => {
        const app = await monter();
        const r = await app.inject({
            headers: ADMIN,
            method: "POST",
            url: `/creneaux/${INCONNU}/reservations`,
            payload: { commandeId: COMMANDE_1 },
        });

        verifierProbleme(r, 404, "creneau-introuvable");
        await app.close();
    });

    it("route inconnue", async () => {
        const app = await monter();
        const r = await app.inject({ headers: ADMIN, method: "GET", url: "/route-qui-n-existe-pas" });

        verifierProbleme(r, 404, "route-inconnue");
        await app.close();
    });
});

describe("409 : conflit avec l'état de la ressource", () => {
    it("réserver sur un créneau déjà complet", async () => {
        const app = await monter();
        await app.inject({ headers: ADMIN, method: "POST", url: "/creneaux", payload: CRENEAU_VALIDE }); // capacité 1
        await app.inject({
            headers: ADMIN,
            method: "POST",
            url: `/creneaux/${CRENEAU_1}/reservations`,
            payload: { commandeId: COMMANDE_1 },
        });

        const r = await app.inject({
            headers: ADMIN,
            method: "POST",
            url: `/creneaux/${CRENEAU_1}/reservations`,
            payload: { commandeId: COMMANDE_2 },
        });

        verifierProbleme(r, 409, "creneau-complet");
        await app.close();
    });
});

describe("422 : requête bien formée, refusée par une règle métier", () => {
    it("fin avant le début", async () => {
        const app = await monter();
        const r = await app.inject({
            headers: ADMIN,
            method: "POST",
            url: "/creneaux",
            payload: { debut: "2026-12-15T12:00:00Z", fin: "2026-12-15T11:30:00Z", capaciteMax: 5 },
        });

        verifierProbleme(r, 422, "horaire-invalide");
        await app.close();
    });

    it("capacité nulle", async () => {
        const app = await monter();
        const r = await app.inject({
            headers: ADMIN,
            method: "POST",
            url: "/creneaux",
            payload: { ...CRENEAU_VALIDE, capaciteMax: 0 },
        });

        verifierProbleme(r, 422, "capacite-invalide");
        await app.close();
    });
});

describe("limites du transport HTTP", () => {
    it("413 : corps trop volumineux", async () => {
        const app = await monter();
        const r = await app.inject({
            headers: ADMIN,
            method: "POST",
            url: "/creneaux",
            payload: { ...CRENEAU_VALIDE, bourrage: "x".repeat(TAILLE_MAX_CORPS) },
        });

        verifierProbleme(r, 413, "corps-trop-volumineux");
        await app.close();
    });

    it("415 : type de contenu non supporté", async () => {
        const app = await monter();
        const r = await app.inject({
            method: "POST",
            url: "/creneaux",
            headers: { ...ADMIN, "content-type": "application/xml" },
            payload: "<creneau/>",
        });

        verifierProbleme(r, 415, "type-contenu-non-supporte");
        await app.close();
    });
});

describe("500 : erreur inattendue", () => {
    it("répond 500 sans aucun détail interne, et journalise la trace côté serveur", async () => {
        const SECRET = "connexion refusée : postgres://app:motdepasse@postgres:5432/metier";
        // Doublure de repository qui lève une erreur technique (panne de base simulée).
        const repoEnPanne: CreneauRepository = {
            trouverCreneau: async () => { throw new Error(SECRET); },
            enregistrerCreneau: async () => { throw new Error(SECRET); },
            listerCreneaux: async () => { throw new Error(SECRET); },
            modifierCreneau: async () => { throw new Error(SECRET); },
        };
        const logs: string[] = [];
        const app = await construireApp(casUsageSur(repoEnPanne), verificateurDeTest, {
            journal: { level: "error", stream: { write: (ligne: string) => logs.push(ligne) } },
        });

        const r = await app.inject({ headers: ADMIN, method: "GET", url: `/creneaux/${CRENEAU_1}` });

        const probleme = verifierProbleme(r, 500, "erreur-interne");
        // Uniquement les champs génériques : ni message, ni detail, ni trace.
        expect(Object.keys(probleme).sort()).toEqual(["instance", "status", "title", "type"]);
        expect(r.body).not.toContain("motdepasse");
        expect(r.body).not.toContain("postgres");
        expect(r.body).not.toMatch(/at .*\.ts/);

        // La trace, elle, est bien dans les logs du service.
        const journal = logs.join("\n");
        expect(journal).toContain(SECRET);
        expect(journal).toContain("stack");
        await app.close();
    });
});