import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { VerificateurJwt } from "../../src/infrastructure/auth/verificateur-jwt";

export const ISSUER = "http://auth-service:3001";
export const AUDIENCE = "retrait-service";

const KID = "cle-de-test";
const { privateKey, publicKey } = await generateKeyPair("RS256");
const jwks = { keys: [{ ...(await exportJWK(publicKey)), kid: KID, alg: "RS256", use: "sig" }] };

// Le vrai vérificateur, branché sur un JWKS local au lieu de l'URL d'auth-service.
export const verificateurDeTest = new VerificateurJwt(createLocalJWKSet(jwks), { issuer: ISSUER, audience: AUDIENCE });

export async function jeton(o: { sub?: string; role?: string; audience?: string; expireDansSecondes?: number } = {}) {
    const maintenant = Math.floor(Date.now() / 1000);
    return new SignJWT({ role: o.role ?? "membre" })
        .setProtectedHeader({ alg: "RS256", kid: KID, typ: "JWT" })
        .setSubject(o.sub ?? "membre-1")
        .setIssuer(ISSUER)
        .setAudience(o.audience ?? AUDIENCE)
        .setIssuedAt(maintenant - 60)
        .setExpirationTime(maintenant + (o.expireDansSecondes ?? 900))
        .sign(privateKey);
}

export const bearer = (valeur: string) => ({ authorization: `Bearer ${valeur}` });
export const ADMIN = bearer(await jeton({ sub: "admin-1", role: "admin" }));
export const MEMBRE = bearer(await jeton({ sub: "membre-1", role: "membre" }));