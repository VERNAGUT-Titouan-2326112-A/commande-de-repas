import type { Pool } from "pg";
import type { RefreshTokenRepository } from "../../application/ports";
import type { RefreshToken } from "../../domain/modele";

export class RefreshTokenRepositoryPostgres implements RefreshTokenRepository {
  constructor(private pool: Pool) {}

  async enregistrer(j: RefreshToken) {
    await this.pool.query(
      `INSERT INTO refresh_tokens (id, famille, utilisateur_id, empreinte, expire_le, utilise_le, revoque_le)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [j.id, j.famille, j.utilisateurId, j.empreinte, j.expireLe, j.utiliseLe, j.revoqueLe],
    );
  }

  async parEmpreinte(empreinte: string): Promise<RefreshToken | null> {
    const { rows } = await this.pool.query("SELECT * FROM refresh_tokens WHERE empreinte = $1", [empreinte]);
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      id: r.id,
      famille: r.famille,
      utilisateurId: r.utilisateur_id,
      empreinte: r.empreinte,
      expireLe: r.expire_le,
      utiliseLe: r.utilise_le,
      revoqueLe: r.revoque_le,
    };
  }

  // Une seule requête : PostgreSQL verrouille la ligne pendant l'UPDATE. Si deux requêtes arrivent
  // en même temps, la seconde attend, revérifie « utilise_le IS NULL » (devenu faux) et ne modifie
  // aucune ligne. rowCount dit donc qui a gagné.
  async marquerUtilise(id: string, le: Date): Promise<boolean> {
    const r = await this.pool.query(
      "UPDATE refresh_tokens SET utilise_le = $2 WHERE id = $1 AND utilise_le IS NULL",
      [id, le],
    );
    return r.rowCount === 1;
  }

  async revoquerFamille(famille: string, le: Date) {
    await this.pool.query(
      "UPDATE refresh_tokens SET revoque_le = $2 WHERE famille = $1 AND revoque_le IS NULL",
      [famille, le],
    );
  }
}