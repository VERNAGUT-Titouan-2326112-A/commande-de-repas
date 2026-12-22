import type { RefreshTokenRepository, UtilisateurRepository } from "../../application/ports";
import type { RefreshToken, Utilisateur } from "../../domain/modele";

export class UtilisateurRepositoryMemoire implements UtilisateurRepository {
  private parIdMap = new Map<string, Utilisateur>();
  async parEmail(email: string) {
    return [...this.parIdMap.values()].find((u) => u.email.valeur === email) ?? null;
  }
  async parId(id: string) { return this.parIdMap.get(id) ?? null; }
  async enregistrer(u: Utilisateur) { this.parIdMap.set(u.id, u); }
}

// Stocke des copies, comme une vraie base. JavaScript est mono-thread et il n'y a pas d'await
// entre la lecture et l'écriture de marquerUtilise : l'opération est atomique ici aussi.
export class RefreshTokenRepositoryMemoire implements RefreshTokenRepository {
  readonly jetons = new Map<string, RefreshToken>();

  async enregistrer(j: RefreshToken) { this.jetons.set(j.id, { ...j }); }

  async parEmpreinte(empreinte: string) {
    const j = [...this.jetons.values()].find((x) => x.empreinte === empreinte);
    return j ? { ...j } : null;
  }

  async marquerUtilise(id: string, le: Date) {
    const j = this.jetons.get(id);
    if (!j || j.utiliseLe !== null) return false;
    this.jetons.set(id, { ...j, utiliseLe: le });
    return true;
  }

  async revoquerFamille(famille: string, le: Date) {
    for (const [id, j] of this.jetons) {
      if (j.famille === famille && j.revoqueLe === null) this.jetons.set(id, { ...j, revoqueLe: le });
    }
  }
}