import { Email, EmailDejaUtilise, IdentifiantsInvalides, type Utilisateur } from "../domain/modele";
import type {
  EmetteurJetonAcces,
  GenerateurId,
  HacheurMotDePasse,
  JetonAcces,
  PolitiqueRoles,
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

export class Connexion {
  constructor(
      private utilisateurs: UtilisateurRepository,
      private hacheur: HacheurMotDePasse,
      private emetteur: EmetteurJetonAcces,
  ) {}

  async executer(c: { email: string; motDePasse: string }): Promise<JetonAcces> {
    const utilisateur = await this.utilisateurs.parEmail(c.email.trim().toLowerCase());

    if (!utilisateur || !(await this.hacheur.verifier(utilisateur.hashMotDePasse, c.motDePasse))) {
      throw new IdentifiantsInvalides();
    }

    return this.emetteur.emettre({ id: utilisateur.id, role: utilisateur.role });
  }
}