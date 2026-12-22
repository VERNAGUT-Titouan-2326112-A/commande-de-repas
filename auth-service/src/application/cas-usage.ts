import {
  Email,
  EmailDejaUtilise,
  estUtilisable,
  IdentifiantsInvalides,
  RefreshInvalide,
  ReutilisationDetectee,
  type Utilisateur,
} from "../domain/modele";
import type {
  EmetteurJetonAcces,
  FabriqueJetonOpaque,
  GenerateurId,
  HacheurMotDePasse,
  Horloge,
  JetonAcces,
  PolitiqueRoles,
  RefreshTokenRepository,
  UtilisateurRepository,
} from "./ports";

export class Inscrire {
  constructor(
    private utilisateurs: UtilisateurRepository,
    private hacheur: HacheurMotDePasse,
    private ids: GenerateurId,
    private roles: PolitiqueRoles,
  ) {}

  async executer(c: { email: string; motDePasse: string }): Promise<Utilisateur> {
    const email = Email.de(c.email);
    if (await this.utilisateurs.parEmail(email.valeur)) throw new EmailDejaUtilise();
    const utilisateur: Utilisateur = {
      id: this.ids.nouveau(),
      email,
      hashMotDePasse: await this.hacheur.hacher(c.motDePasse),
      role: this.roles.roleInitial(email.valeur),
    };
    await this.utilisateurs.enregistrer(utilisateur);
    return utilisateur;
  }
}

// Ce que reçoit le client après une connexion ou un rafraîchissement.
export interface Session {
  acces: JetonAcces;
  refreshToken: string; // valeur brute : envoyée au client, jamais stockée
}

export const DUREE_REFRESH_MS = 7 * 24 * 60 * 60 * 1000; // 7 jours

// Délivre un nouveau refresh token dans une famille et n'enregistre que son empreinte.
// Partagé par la connexion (nouvelle famille) et le rafraîchissement (même famille).
export class DelivreurRefresh {
  constructor(
    private refresh: RefreshTokenRepository,
    private opaques: FabriqueJetonOpaque,
    private ids: GenerateurId,
    private horloge: Horloge,
  ) {}

  async delivrer(utilisateurId: string, famille: string): Promise<string> {
    const { brut, empreinte } = this.opaques.creer();
    await this.refresh.enregistrer({
      id: this.ids.nouveau(),
      famille,
      utilisateurId,
      empreinte,
      expireLe: new Date(this.horloge.maintenant().getTime() + DUREE_REFRESH_MS),
      utiliseLe: null,
      revoqueLe: null,
    });
    return brut;
  }
}

export class Connexion {
  constructor(
    private utilisateurs: UtilisateurRepository,
    private hacheur: HacheurMotDePasse,
    private emetteur: EmetteurJetonAcces,
    private delivreur: DelivreurRefresh,
    private ids: GenerateurId,
  ) {}

  // Même erreur (IdentifiantsInvalides) pour un e-mail inconnu et un mauvais mot de passe :
  // la réponse ne révèle pas si un compte existe.
  async executer(c: { email: string; motDePasse: string }): Promise<Session> {
    const utilisateur = await this.utilisateurs.parEmail(c.email.trim().toLowerCase());

    if (!utilisateur || !(await this.hacheur.verifier(utilisateur.hashMotDePasse, c.motDePasse))) {
      throw new IdentifiantsInvalides();
    }

    // Chaque connexion ouvre une nouvelle famille de refresh tokens.
    return {
      acces: await this.emetteur.emettre({ id: utilisateur.id, role: utilisateur.role }),
      refreshToken: await this.delivreur.delivrer(utilisateur.id, this.ids.nouveau()),
    };
  }
}

export class Rafraichir {
  constructor(
    private utilisateurs: UtilisateurRepository,
    private refresh: RefreshTokenRepository,
    private opaques: FabriqueJetonOpaque,
    private emetteur: EmetteurJetonAcces,
    private delivreur: DelivreurRefresh,
    private horloge: Horloge,
  ) {}

  async executer(refreshToken: string): Promise<Session> {
    const maintenant = this.horloge.maintenant();
    const jeton = await this.refresh.parEmpreinte(this.opaques.empreinte(refreshToken));

    // Inconnu, expiré ou révoqué : refusé.
    if (!jeton || !estUtilisable(jeton, maintenant)) throw new RefreshInvalide();

    // Un refresh token ne sert qu'une fois. marquerUtilise est atomique :
    // si deux requêtes arrivent en même temps, une seule obtient true.
    const premierUsage = jeton.utiliseLe === null && (await this.refresh.marquerUtilise(jeton.id, maintenant));
    if (!premierUsage) {
      // Un second usage signifie qu'il a fuité : on coupe toute la famille.
      await this.refresh.revoquerFamille(jeton.famille, maintenant);
      throw new ReutilisationDetectee();
    }

    const utilisateur = await this.utilisateurs.parId(jeton.utilisateurId);
    if (!utilisateur) throw new RefreshInvalide();

    return {
      acces: await this.emetteur.emettre({ id: utilisateur.id, role: utilisateur.role }),
      refreshToken: await this.delivreur.delivrer(utilisateur.id, jeton.famille), // même famille
    };
  }
}

export class Deconnexion {
  constructor(
    private refresh: RefreshTokenRepository,
    private opaques: FabriqueJetonOpaque,
    private horloge: Horloge,
  ) {}

  // Révoque la famille du refresh token présenté. Un jeton inconnu ne révèle rien : pas d'erreur.
  async executer(refreshToken: string): Promise<void> {
    const jeton = await this.refresh.parEmpreinte(this.opaques.empreinte(refreshToken));
    if (jeton) await this.refresh.revoquerFamille(jeton.famille, this.horloge.maintenant());
  }
}