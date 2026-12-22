import { createLocalJWKSet, decodeProtectedHeader, jwtVerify } from "jose";
import { describe, expect, it } from "vitest";
import { monterApp } from "./monter-app";

const config = { issuer: "http://auth-service:3001", audience: "retrait-service" };
const identifiants = { email: "ada@exemple.fr", motDePasse: "correct horse battery" };

async function app() {
    const a = await monterApp();
    await a.inject({ method: "POST", url: "/auth/inscription", payload: identifiants });
    return a;
}

describe("POST /auth/connexion et GET /.well-known/jwks.json", () => {
    it("200 : le jeton porte les claims attendus et le même kid que le JWKS", async () => {
        const a = await app();

        const r = await a.inject({ method: "POST", url: "/auth/connexion", payload: identifiants });
        expect(r.statusCode).toBe(200);
        expect(r.headers["cache-control"]).toBe("no-store");
        const corps = r.json();
        expect(corps).toMatchObject({ typeJeton: "Bearer", expireDans: 900 });

        // Même kid dans l'en-tête du jeton et dans le JWKS.
        const jwks = (await a.inject({ method: "GET", url: "/.well-known/jwks.json" })).json();
        expect(jwks.keys[0].kid).toBe(decodeProtectedHeader(corps.jetonAcces).kid);

        // Le jeton est vérifiable avec la clé publique du JWKS, et contient les claims attendus.
        const { payload } = await jwtVerify(corps.jetonAcces, createLocalJWKSet(jwks), { ...config, algorithms: ["RS256"] });
        expect(payload).toMatchObject({ role: "membre", iss: config.issuer, aud: config.audience });
        expect(payload.sub).toBeDefined();
        expect(payload.exp! - payload.iat!).toBe(900); // 15 minutes
    });

    it("401 identique pour un mauvais mot de passe et un e-mail inconnu", async () => {
        const a = await app();
        const mauvais = await a.inject({ method: "POST", url: "/auth/connexion", payload: { ...identifiants, motDePasse: "mauvais mot de passe" } });
        const inconnu = await a.inject({ method: "POST", url: "/auth/connexion", payload: { ...identifiants, email: "inconnu@exemple.fr" } });

        for (const r of [mauvais, inconnu]) {
            expect(r.statusCode).toBe(401);
            expect(r.headers["content-type"]).toContain("application/problem+json");
            expect(r.json().type).toBe("https://exemple.fr/problemes/identifiants-invalides");
        }
        expect(mauvais.json().title).toBe(inconnu.json().title);
    });

    it("400 si un champ manque", async () => {
        const r = await (await app()).inject({ method: "POST", url: "/auth/connexion", payload: { email: "ada@exemple.fr" } });
        expect(r.statusCode).toBe(400);
    });
});