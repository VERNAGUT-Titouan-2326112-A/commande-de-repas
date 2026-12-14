import type { Pool } from "pg";
import type { CommandeRepository, FiltreCommandes, Page } from "../../application/ports";
import { Commande, StatutCommande } from "../../domain/Entities/Commande";
import { estUuid } from "./uuid";

interface LigneCommande {
    id: string;
    utilisateur_id: string;
    produit_id: string;
    creneau_id: string;
    statut: StatutCommande;
}

const COLONNES = "id, utilisateur_id, produit_id, creneau_id, statut";

function versDomaine(ligne: LigneCommande): Commande {
    return new Commande(ligne.id, ligne.utilisateur_id, ligne.produit_id, ligne.creneau_id, ligne.statut);
}

// Adapter PostgreSQL du port CommandeRepository. Requêtes paramétrées uniquement.
// Concurrence : comme pour les créneaux, modifierCommande verrouille la ligne (SELECT ... FOR UPDATE)
// le temps de la transaction. Si "pret" et "annulé" arrivent en même temps, le second relit
// la commande déjà modifiée et le domaine refuse la transition (TransitionStatutCommandeError).
export class CommandeRepositoryPostgres implements CommandeRepository {
    constructor(private readonly pool: Pool) {}

    async trouverCommande(commandeId: string): Promise<Commande | null> {
        if (!estUuid(commandeId)) return null;
        const { rows } = await this.pool.query<LigneCommande>(
            `SELECT ${COLONNES} FROM commandes WHERE id = $1`,
            [commandeId],
        );
        return rows[0] ? versDomaine(rows[0]) : null;
    }

    async enregistrerCommande(commande: Commande): Promise<void> {
        await this.pool.query(
            `INSERT INTO commandes (id, utilisateur_id, produit_id, creneau_id, statut)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (id) DO UPDATE SET statut = EXCLUDED.statut`,
            [commande.id, commande.utilisateurId, commande.produitId, commande.creneauId, commande.statut],
        );
    }

    async listerCommandes(
        filtre: FiltreCommandes,
        limite: number,
        decalage: number,
    ): Promise<Page<Commande>> {
        // Un identifiant qui n'est pas un UUID ne peut correspondre à aucune commande.
        if ((filtre.utilisateurId && !estUuid(filtre.utilisateurId)) || (filtre.creneauId && !estUuid(filtre.creneauId))) {
            return { elements: [], total: 0 };
        }

        // Seuls les noms de colonnes sont écrits dans le SQL ; les valeurs passent par $1, $2...
        const conditions: string[] = [];
        const valeurs: unknown[] = [];
        for (const [colonne, valeur] of [
            ["statut", filtre.statut],
            ["utilisateur_id", filtre.utilisateurId],
            ["creneau_id", filtre.creneauId],
        ] as const) {
            if (valeur !== undefined) {
                valeurs.push(valeur);
                conditions.push(`${colonne} = $${valeurs.length}`);
            }
        }
        const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

        const [page, compte] = await Promise.all([
            this.pool.query<LigneCommande>(
                `SELECT ${COLONNES} FROM commandes ${where}
                 ORDER BY id LIMIT $${valeurs.length + 1} OFFSET $${valeurs.length + 2}`,
                [...valeurs, limite, decalage],
            ),
            this.pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM commandes ${where}`, valeurs),
        ]);
        return { elements: page.rows.map(versDomaine), total: compte.rows[0].total };
    }

    async modifierCommande(
        commandeId: string,
        modifier: (commande: Commande) => void,
    ): Promise<Commande | null> {
        if (!estUuid(commandeId)) return null;
        const client = await this.pool.connect();
        try {
            await client.query("BEGIN");
            const { rows } = await client.query<LigneCommande>(
                `SELECT ${COLONNES} FROM commandes WHERE id = $1 FOR UPDATE`,
                [commandeId],
            );
            if (!rows[0]) {
                await client.query("ROLLBACK");
                return null;
            }
            const commande = versDomaine(rows[0]);
            modifier(commande); // une erreur du domaine provoque le ROLLBACK
            await client.query(`UPDATE commandes SET statut = $2 WHERE id = $1`, [commande.id, commande.statut]);
            await client.query("COMMIT");
            return commande;
        } catch (erreur) {
            await client.query("ROLLBACK");
            throw erreur;
        } finally {
            client.release();
        }
    }
}