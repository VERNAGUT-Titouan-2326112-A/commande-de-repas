import { Connexion, Deconnexion, DelivreurRefresh, Rafraichir } from "../../src/application/cas-usage";
import type { FabriqueJetonOpaque, Horloge, SujetJeton } from "../../src/application/ports";
import { Email } from "../../src/domain/modele";
import { RefreshTokenRepositoryMemoire, UtilisateurRepositoryMemoire } from "../../src/infrastructure/memoire/repositories-memoire";

// Horloge fixe, qu'un test peut avancer à la main.
export class HorlogeFixe implements Horloge {
  constructor(public instant = new Date("2026-12-15T10:00:00Z")) {}
  maintenant() { return new Date(this.instant); }
  avancer(ms: number) { this.instant = new Date(this.instant.getTime() + ms); }
}

// Jetons prévisibles : "rt-1", "rt-2"... et une empreinte lisible (aucune crypto dans les tests unitaires).
export class FabriqueJetonOpaqueFausse implements FabriqueJetonOpaque {
  private n = 0;
  creer() { const brut = `rt-${++this.n}`; return { brut, empreinte: this.empreinte(brut) }; }
  empreinte(brut: string) { return `empreinte(${brut})`; }
}

export const hacheur = { hacher: async (m: string) => `hash(${m})`, verifier: async (h: string, m: string) => h === `hash(${m})` };
export const emetteur = { emettre: async (s: SujetJeton) => ({ valeur: `jeton(${s.id},${s.role})`, expireDansSecondes: 900 }) };

// Assemble tous les cas d'usage d'authentification sur des doublures en mémoire.
export async function monterAuth() {
  let n = 0;
  const ids = { nouveau: () => `id-${++n}` };
  const horloge = new HorlogeFixe();
  const opaques = new FabriqueJetonOpaqueFausse();
  const utilisateurs = new UtilisateurRepositoryMemoire();
  const refresh = new RefreshTokenRepositoryMemoire();
  const delivreur = new DelivreurRefresh(refresh, opaques, ids, horloge);
  await utilisateurs.enregistrer({ id: "u1", email: Email.de("ada@exemple.fr"), hashMotDePasse: "hash(correct horse battery)", role: "membre" });
  return {
    horloge,
    refresh,
    connexion: new Connexion(utilisateurs, hacheur, emetteur, delivreur, ids),
    rafraichir: new Rafraichir(utilisateurs, refresh, opaques, emetteur, delivreur, horloge),
    deconnexion: new Deconnexion(refresh, opaques, horloge),
  };
}

export const ADA = { email: "ada@exemple.fr", motDePasse: "correct horse battery" };