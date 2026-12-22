import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { Demandeur, Role } from "../../application/ports";
import { JetonInvalidError } from "../http/erreurs-http";
import type { VerificateurJeton } from "../http/app";

export interface ConfigurationVerification {
    issuer: string;
    audience: string;
}

const ROLES: readonly Role[] = ["membre", "admin"];

/*
 * Vérifie les jetons d'accès émis par auth-service.
 * Seul le contrat (le JWKS publié et les claims) relie les deux services :
 * aucun code d'auth-service n'est importé ici.
 */
export class VerificateurJwt implements VerificateurJeton {
    constructor(
        private readonly cles: JWTVerifyGetKey,
        private readonly config: ConfigurationVerification,
    ) {}

    // Clés lues sur le JWKS d'auth-service, choisies par le kid du jeton et MISES EN CACHE.
    // Un kid inconnu (auth-service a redémarré, nouvelle clé) déclenche un nouveau
    // téléchargement du JWKS, au plus une fois toutes les 30 secondes.
    static depuisUrl(urlJwks: string, config: ConfigurationVerification): VerificateurJwt {
        const cles = createRemoteJWKSet(new URL(urlJwks), {
            cooldownDuration: 30_000,
            cacheMaxAge: 10 * 60_000,
        });
        return new VerificateurJwt(cles, config);
    }

    async verifier(jeton: string): Promise<Demandeur> {
        let payload;
        try {
            ({ payload } = await jwtVerify(jeton, this.cles, {
                algorithms: ["RS256"],           // algorithme imposé
                issuer: this.config.issuer,      // émetteur (iss)
                audience: this.config.audience,  // audience (aud)
                requiredClaims: ["sub", "exp"],  // expiration obligatoire (exp vérifié par jose)
            }));
        } catch (erreur) {
            // JWKS injoignable (auth-service arrêté) : ce n'est pas la faute du client → 500.
            if (erreur instanceof errors.JWKSTimeout || !(erreur instanceof errors.JOSEError)) throw erreur;
            throw new JetonInvalidError(raisonDe(erreur));
        }

        const role = payload.role;
        if (typeof payload.sub !== "string" || !ROLES.includes(role as Role)) {
            throw new JetonInvalidError("claims sub ou role manquants ou inconnus.");
        }
        return { id: payload.sub, role: role as Role };
    }
}

function raisonDe(erreur: unknown): string {
    if (erreur instanceof errors.JWTExpired) return "le jeton a expiré.";
    if (erreur instanceof errors.JWTClaimValidationFailed) return `claim ${erreur.claim} invalide.`;
    if (erreur instanceof errors.JWKSNoMatchingKey) return "aucune clé ne correspond à ce kid.";
    if (erreur instanceof errors.JOSEAlgNotAllowed) return "algorithme non autorisé (RS256 attendu).";
    if (erreur instanceof errors.JWSSignatureVerificationFailed) return "signature invalide.";
    return "jeton mal formé ou illisible.";
}