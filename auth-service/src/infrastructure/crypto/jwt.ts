import { randomUUID } from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import type { EmetteurJetonAcces, Horloge, JetonAcces, SujetJeton } from "../../application/ports";

export interface ConfigurationJwt {
    issuer: string;
    audience: string;
    dureeSecondes?: number;
}

type ClePrivee = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];

export class EmetteurJwtRs256 implements EmetteurJetonAcces {
    private constructor(
        private readonly clePrivee: ClePrivee,
        private readonly clePublique: JWK,
        private readonly config: Required<ConfigurationJwt>,
        private readonly horloge: Horloge,
    ) {}

    static async creer(config: ConfigurationJwt, horloge: Horloge): Promise<EmetteurJwtRs256> {
        const { privateKey, publicKey } = await generateKeyPair("RS256");
        const jwk = await exportJWK(publicKey);
        const clePublique: JWK = { ...jwk, kid: randomUUID(), alg: "RS256", use: "sig" };
        return new EmetteurJwtRs256(privateKey, clePublique, { dureeSecondes: 15 * 60, ...config }, horloge);
    }

    get kid(): string {
        return this.clePublique.kid as string;
    }

    async emettre(sujet: SujetJeton): Promise<JetonAcces> {
        const iat = Math.floor(this.horloge.maintenant().getTime() / 1000);
        const valeur = await new SignJWT({ role: sujet.role })
            .setProtectedHeader({ alg: "RS256", kid: this.kid, typ: "JWT" })
            .setSubject(sujet.id)
            .setIssuer(this.config.issuer)
            .setAudience(this.config.audience)
            .setIssuedAt(iat)
            .setExpirationTime(iat + this.config.dureeSecondes)
            .sign(this.clePrivee);
        return { valeur, expireDansSecondes: this.config.dureeSecondes };
    }

    jwks(): { keys: JWK[] } {
        return { keys: [this.clePublique] };
    }
}