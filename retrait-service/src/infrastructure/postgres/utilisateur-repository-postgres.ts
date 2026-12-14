import type { Pool } from "pg";
import type { Page, UtilisateurRepository } from "../../application/ports";
import { Utilisateur } from "../../domain/Entities/Utilisateur";
import { estUuid } from "./uuid";

interface LigneUtilisateur {
    id: string;
    prenom: string;
    nom: string;
    email: string;
}

function versDomaine(ligne: LigneUtilisateur): Utilisateur {
    return new Utilisateur(ligne.id, ligne.prenom, ligne.nom, ligne.email);
}

// Adapter PostgreSQL du port UtilisateurRepository. Requêtes paramétrées uniquement.
// L'unicité de l'email est garantie par la contrainte uq_utilisateurs_email.
export class UtilisateurRepositoryPostgres implements UtilisateurRepository {
    constructor(private readonly pool: Pool) {}

    async trouverUtilisateur(utilisateurId: string): Promise<Utilisateur | null> {
        if (!estUuid(utilisateurId)) return null;
        const { rows } = await this.pool.query<LigneUtilisateur>(
            `SELECT id, prenom, nom, email FROM utilisateurs WHERE id = $1`,
            [utilisateurId],
        );
        return rows[0] ? versDomaine(rows[0]) : null;
    }

    async enregistrerUtilisateur(utilisateur: Utilisateur): Promise<void> {
        await this.pool.query(
            `INSERT INTO utilisateurs (id, prenom, nom, email) VALUES ($1, $2, $3, $4)
             ON CONFLICT (id) DO UPDATE
             SET prenom = EXCLUDED.prenom, nom = EXCLUDED.nom, email = EXCLUDED.email`,
            [utilisateur.id, utilisateur.prenom, utilisateur.nom, utilisateur.email],
        );
    }

    async listerUtilisateurs(limite: number, decalage: number): Promise<Page<Utilisateur>> {
        const [page, compte] = await Promise.all([
            this.pool.query<LigneUtilisateur>(
                `SELECT id, prenom, nom, email FROM utilisateurs
                 ORDER BY nom, prenom, id LIMIT $1 OFFSET $2`,
                [limite, decalage],
            ),
            this.pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM utilisateurs`),
        ]);
        return { elements: page.rows.map(versDomaine), total: compte.rows[0].total };
    }
}