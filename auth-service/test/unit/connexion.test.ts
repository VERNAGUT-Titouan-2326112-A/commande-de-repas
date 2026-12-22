import { describe, expect, it } from "vitest";
import {Connexion, Inscrire} from "../../src/application/cas-usage";
import {EmailDejaUtilise, EmailInvalide, IdentifiantsInvalides} from "../../src/domain/modele";
import { UtilisateurRepositoryMemoire } from "../../src/infrastructure/memoire/repositories-memoire";
import { RolesParConfiguration } from "../../src/infrastructure/systeme/systeme";
import {Connection} from "pg";

const hacheur = { hacher: async (m: string) => `hash(${m})`, verifier: async (h: string, m: string) => h === `hash(${m})` };
let n = 0;
const ids = { nouveau: () => `id-${++n}` };

describe("Connecter", () => {
  it("connexion email ou mot de passe incorrect ", async () => {
    const connecter = new Connexion(new UtilisateurRepositoryMemoire(), hacheur, { emettre: async () => ({ valeur: "jeton", expireDansSecondes: 3600 }) });
    await expect(connecter.executer({ email: "pas-un-email", motDePasse: "x".repeat(12) })).rejects.toThrow(IdentifiantsInvalides);
  });
});
