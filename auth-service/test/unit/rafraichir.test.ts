import { describe, expect, it } from "vitest";
import { DUREE_REFRESH_MS } from "../../src/application/cas-usage";
import { RefreshInvalide, ReutilisationDetectee } from "../../src/domain/modele";
import { ADA, monterAuth } from "./doublures.test";

describe("Rafraichir", () => {
  it("rotation : l'ancien est marqué utilisé, un nouveau est délivré dans la même famille", async () => {
    const { connexion, rafraichir, refresh } = await monterAuth();
    const { refreshToken } = await connexion.executer(ADA);

    const suivante = await rafraichir.executer(refreshToken);

    expect(suivante.acces.valeur).toBe("jeton(u1,membre)");
    expect(suivante.refreshToken).not.toBe(refreshToken);
    const ancien = await refresh.parEmpreinte(`empreinte(${refreshToken})`);
    const nouveau = await refresh.parEmpreinte(`empreinte(${suivante.refreshToken})`);
    expect(ancien!.utiliseLe).not.toBeNull();
    expect(nouveau!.famille).toBe(ancien!.famille);
    expect(nouveau!.utiliseLe).toBeNull();
  });

  it("réutilisation détectée : l'ancien est refusé et toute la famille est révoquée", async () => {
    const { connexion, rafraichir } = await monterAuth();
    const { refreshToken: ancien } = await connexion.executer(ADA);
    const { refreshToken: legitime } = await rafraichir.executer(ancien);

    await expect(rafraichir.executer(ancien)).rejects.toThrow(ReutilisationDetectee);
    // Le refresh token légitime de la même famille ne passe plus.
    await expect(rafraichir.executer(legitime)).rejects.toThrow(RefreshInvalide);
  });

  it("la révocation ne touche que la famille concernée", async () => {
    const { connexion, rafraichir } = await monterAuth();
    const { refreshToken: a } = await connexion.executer(ADA);
    const { refreshToken: autreSession } = await connexion.executer(ADA);
    await rafraichir.executer(a);
    await expect(rafraichir.executer(a)).rejects.toThrow(ReutilisationDetectee);
    await expect(rafraichir.executer(autreSession)).resolves.toBeDefined();
  });

  it("expiration : refusé après 7 jours, accepté juste avant", async () => {
    const { connexion, rafraichir, horloge } = await monterAuth();
    const { refreshToken: r1 } = await connexion.executer(ADA);
    const { refreshToken: r2 } = await connexion.executer(ADA);

    horloge.avancer(DUREE_REFRESH_MS - 1000);
    await expect(rafraichir.executer(r1)).resolves.toBeDefined();
    horloge.avancer(1000);
    await expect(rafraichir.executer(r2)).rejects.toThrow(RefreshInvalide);
  });

  it("refuse un refresh token inconnu", async () => {
    const { rafraichir } = await monterAuth();
    await expect(rafraichir.executer("jamais-emis")).rejects.toThrow(RefreshInvalide);
  });
});

describe("Deconnexion", () => {
  it("révoque la famille du refresh token présenté", async () => {
    const { connexion, rafraichir, deconnexion } = await monterAuth();
    const { refreshToken: r1 } = await connexion.executer(ADA);
    const { refreshToken: r2 } = await rafraichir.executer(r1);

    await deconnexion.executer(r2);

    await expect(rafraichir.executer(r2)).rejects.toThrow(RefreshInvalide);
  });

  it("ne lève pas d'erreur pour un refresh token inconnu", async () => {
    const { deconnexion } = await monterAuth();
    await expect(deconnexion.executer("inconnu")).resolves.toBeUndefined();
  });
});