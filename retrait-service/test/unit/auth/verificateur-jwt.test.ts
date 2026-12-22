import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { VerificateurJwt } from "../../../src/infrastructure/auth/verificateur-jwt";
import { JetonInvalidError } from "../../../src/infrastructure/http/erreurs-http";

const config = { issuer: "http://auth-service:3001", audience: "retrait-service" };
const { privateKey, publicKey } = await generateKeyPair("RS256");
const jwks = { keys: [{ ...(await exportJWK(publicKey)), kid: "cle-1", alg: "RS256", use: "sig" }] };
const verificateur = new VerificateurJwt(createLocalJWKSet(jwks), config);

async function signer(o: { aud?: string; iss?: string; exp?: number; kid?: string; role?: string } = {}) {
    const maintenant = Math.floor(Date.now() / 1000);
    return new SignJWT({ role: o.role ?? "admin" })
        .setProtectedHeader({ alg: "RS256", kid: o.kid ?? "cle-1" })
        .setSubject("user-1")
        .setIssuer(o.iss ?? config.issuer)
        .setAudience(o.aud ?? config.audience)
        .setIssuedAt(maintenant)
        .setExpirationTime(maintenant + (o.exp ?? 900))
        .sign(privateKey);
}

describe("VerificateurJwt", () => {
    it("accepte un jeton valide et renvoie le demandeur", async () => {
        expect(await verificateur.verifier(await signer())).toEqual({ id: "user-1", role: "admin" });
    });

    it("refuse un jeton expiré", async () => {
        await expect(verificateur.verifier(await signer({ exp: -10 }))).rejects.toThrow(JetonInvalidError);
    });

    it("refuse une mauvaise audience", async () => {
        await expect(verificateur.verifier(await signer({ aud: "autre-service" }))).rejects.toThrow(JetonInvalidError);
    });

    it("refuse un mauvais émetteur", async () => {
        await expect(verificateur.verifier(await signer({ iss: "http://pirate" }))).rejects.toThrow(JetonInvalidError);
    });

    it("refuse un kid absent du JWKS", async () => {
        await expect(verificateur.verifier(await signer({ kid: "inconnu" }))).rejects.toThrow(JetonInvalidError);
    });

    it("refuse un autre algorithme que RS256 (HS256)", async () => {
        const hs = await new SignJWT({ role: "admin" })
            .setProtectedHeader({ alg: "HS256", kid: "cle-1" })
            .setSubject("user-1").setIssuer(config.issuer).setAudience(config.audience).setExpirationTime("15m")
            .sign(new TextEncoder().encode("un-secret-de-32-caracteres-minimum!!"));
        await expect(verificateur.verifier(hs)).rejects.toThrow(JetonInvalidError);
    });

    it("refuse un rôle inconnu", async () => {
        await expect(verificateur.verifier(await signer({ role: "pirate" }))).rejects.toThrow(JetonInvalidError);
    });
});