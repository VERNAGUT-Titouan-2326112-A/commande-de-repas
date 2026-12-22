import { createHash, randomBytes } from "node:crypto";
import type { FabriqueJetonOpaque, JetonOpaque } from "../../application/ports";

// Refresh token opaque : 32 octets aléatoires (base64url) ; on ne stocke que l'empreinte SHA-256.
// Pas besoin d'Argon2 ici : la valeur a 256 bits d'aléa, elle ne se devine pas comme un mot de passe.
export class FabriqueJetonOpaqueCrypto implements FabriqueJetonOpaque {
  creer(): JetonOpaque {
    const brut = randomBytes(32).toString("base64url");
    return { brut, empreinte: this.empreinte(brut) };
  }

  empreinte(brut: string): string {
    return createHash("sha256").update(brut).digest("hex");
  }
}