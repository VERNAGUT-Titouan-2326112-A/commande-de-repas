import type {RefreshToken, Role, Utilisateur } from "../domain/modele";

export interface UtilisateurRepository {
  parEmail(email: string): Promise<Utilisateur | null>;
  parId(id: string): Promise<Utilisateur | null>;
  enregistrer(u: Utilisateur): Promise<void>;
}

export interface HacheurMotDePasse {
  hacher(motDePasse: string): Promise<string>;
  verifier(hash: string, motDePasse: string): Promise<boolean>;
}

export interface PolitiqueRoles {
  roleInitial(email: string): Role;
}

export interface Horloge {
  maintenant(): Date;
}

export interface GenerateurId {
  nouveau(): string;
}

export interface SujetJeton {
  id: string;
  role: Role;
}

export interface JetonAcces {
  valeur: string;
  expireDansSecondes: number;
}

export interface EmetteurJetonAcces {
  emettre(sujet: SujetJeton): Promise<JetonAcces>;
}

export interface JetonOpaque {
  brut: string;
  empreinte: string;
}

export interface FabriqueJetonOpaque {
  creer(): JetonOpaque;
  empreinte(brut: string): string;
}

export interface RefreshTokenRepository {
  marquerUtilise(id: string, le: Date): Promise<boolean>;
  enregistrer(jeton: RefreshToken): Promise<void>;
  parEmpreinte(empreinte: string): Promise<RefreshToken | null>;
  revoquerFamille(famille: string, le: Date): Promise<void>;
}