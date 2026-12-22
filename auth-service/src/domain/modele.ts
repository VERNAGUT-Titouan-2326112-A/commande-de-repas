// Domaine de l'authentification.

export abstract class ErreurAuth extends Error {
  abstract readonly code: string;
}

export class EmailInvalide extends ErreurAuth {
  readonly code = "email-invalide";
  constructor(valeur: string) { super(`Adresse e-mail invalide : ${valeur}`); }
}

export class EmailDejaUtilise extends ErreurAuth {
  readonly code = "email-deja-utilise";
  constructor() { super("Adresse e-mail déjà utilisée"); }
}

// Refresh token inconnu, expiré ou révoqué.
export class RefreshInvalide extends ErreurAuth {
  readonly code = "refresh-invalide";
  constructor() { super("Refresh token invalide, expiré ou révoqué"); }
}
// Refresh token déjà utilisé qui revient : il a fuité, toute sa famille est révoquée.
export class ReutilisationDetectee extends ErreurAuth {
  readonly code = "refresh-reutilise";
  constructor() { super("Refresh token déjà utilisé : la session est révoquée"); }
}

// Un refresh token est utilisable s'il n'est ni révoqué, ni expiré.
// (Le cas « déjà utilisé » est traité à part : c'est une réutilisation, pas un simple refus.)
export function estUtilisable(jeton: RefreshToken, maintenant: Date): boolean {
  return jeton.revoqueLe === null && jeton.expireLe.getTime() > maintenant.getTime();
}

export class IdentifiantsInvalides extends ErreurAuth {
  readonly code = "identifiants-invalides";
  constructor() { super("E-mail ou mot de passe incorrect");}  
}
  
// Rôles à adapter au sujet (ex. "membre" | "organisateur").
export type Role = "membre" | "admin";

export class Email {
  private constructor(readonly valeur: string) {}
  static de(brut: string): Email {
    const v = brut.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new EmailInvalide(brut);
    return new Email(v);
  }
}

export interface Utilisateur {
  readonly id: string;
  readonly email: Email;
  readonly hashMotDePasse: string;
  readonly role: Role;
}

export interface RefreshToken {
  readonly id: string;
  readonly utilisateurId: string;
  readonly famille: string;
  readonly empreinte: string;
  readonly expireLe: Date;
  readonly utiliseLe: Date | null;
  readonly revoqueLe: Date | null;
}