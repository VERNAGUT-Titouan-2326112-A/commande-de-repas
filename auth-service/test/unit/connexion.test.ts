import { describe, expect, it } from "vitest";
import { DUREE_REFRESH_MS } from "../../src/application/cas-usage";
import { IdentifiantsInvalides } from "../../src/domain/modele";
import { ADA, monterAuth } from "./doublures.test";

describe("Connexion", () => {
  it("délivre un jeton d'accès et un refresh token de 7 jours dont seule l'empreinte est stockée", async () => {
    const { connexion, refresh, horloge } = await monterAuth();
    const session = await connexion.executer({ ...ADA, email: " ADA@exemple.fr " });

    expect(session.acces).toEqual({ valeur: "jeton(u1,membre)", expireDansSecondes: 900 });
    expect(session.refreshToken).toBe("rt-1");
    const [stocke] = [...refresh.jetons.values()];
    expect(stocke.empreinte).toBe("empreinte(rt-1)");
    expect(JSON.stringify(stocke)).not.toContain('"rt-1"'); // jamais la valeur brute
    expect(stocke.expireLe.getTime()).toBe(horloge.maintenant().getTime() + DUREE_REFRESH_MS);
  });

  it("même erreur pour un e-mail inconnu et pour un mauvais mot de passe", async () => {
    const { connexion } = await monterAuth();
    await expect(connexion.executer({ ...ADA, email: "inconnu@exemple.fr" })).rejects.toThrow(IdentifiantsInvalides);
    await expect(connexion.executer({ ...ADA, motDePasse: "mauvais mot de passe" })).rejects.toThrow(IdentifiantsInvalides);
  });

  it("chaque connexion ouvre une nouvelle famille", async () => {
    const { connexion, refresh } = await monterAuth();
    await connexion.executer(ADA);
    await connexion.executer(ADA);
    const familles = new Set([...refresh.jetons.values()].map((j) => j.famille));
    expect(familles.size).toBe(2);
  });
});