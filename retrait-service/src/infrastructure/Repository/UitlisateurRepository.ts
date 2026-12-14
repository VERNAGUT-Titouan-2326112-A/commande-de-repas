import { Pool } from "pg";
import { Utilisateur } from "../../domain/Entities/Utilisateur";
import { UtilisateurRepositoryInterface } from "../../domain/Interface/UtilisateurRepositoryInterface";

interface UtilisateurRow {
    id: number;
    prenom: string;
    nom: string;
    email: string;
}

export class UtilisateurRepository extends UtilisateurRepositoryInterface {
    constructor(private readonly pool: Pool) {
        super();
    }

    async mettreAJourAvecVerrou(
        id: number,
        modifier: (utilisateur: Utilisateur) => void
    ): Promise<Utilisateur> {
        const client = await this.pool.connect();

        try {
            await client.query("BEGIN");

            const selectResult = await client.query<UtilisateurRow>(
                `
        SELECT id,
               prenom,
               nom,
               email
        FROM utilisateurs
        WHERE id = $1
        FOR UPDATE
        `,
                [id]
            );

            const row = selectResult.rows[0];
            if (!row) {
                throw new Error(`Utilisateur introuvable : ${id}`);
            }

            const utilisateur = new Utilisateur(
                row.id,
                row.prenom,
                row.nom,
                row.email
            );

            modifier(utilisateur);

            await client.query(
                `
        UPDATE utilisateurs
        SET
          prenom = $2,
          nom = $3,
          email = $4
        WHERE id = $1
        `,
                [
                    utilisateur.id,
                    utilisateur.prenom,
                    utilisateur.nom,
                    utilisateur.email,
                ]
            );

            await client.query("COMMIT");
            return utilisateur;
        } catch (error) {
            await client.query("ROLLBACK");
            throw error;
        } finally {
            client.release();
        }
    }
}