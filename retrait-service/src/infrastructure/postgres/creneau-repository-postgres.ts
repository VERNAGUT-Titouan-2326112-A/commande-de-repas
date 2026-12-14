import type { Pool, PoolClient } from "pg";
import type { CreneauRepository } from "../../application/ports";
import { CreneauRetrait } from "../../domain/Entities/CreneauRetrait";
import { CreneauHoraire } from "../../domain/ValueObject/CreneauHoraire";
import { estUuid } from "./uuid";

// Une ligne lue en base : le créneau et ses commandes réservées, dans l'ordre de réservation.
interface LigneCreneau {
    id: string;
    debut: Date;
    fin: Date;
    capacite_max: number;
    commande_ids: string[];
}

// Toutes les colonnes de l'agrégat en une requête (LEFT JOIN : un créneau sans réservation a commande_ids = {}).
const SELECT_CRENEAU = `
    SELECT c.id, c.debut, c.fin, c.capacite_max,
           COALESCE(
               array_agg(r.commande_id ORDER BY r.rang) FILTER (WHERE r.commande_id IS NOT NULL),
               '{}'
           ) AS commande_ids
    FROM creneaux_retrait c
    LEFT JOIN creneau_reservations r ON r.creneau_id = c.id`;

function versDomaine(ligne: LigneCreneau): CreneauRetrait {
    return new CreneauRetrait(
        ligne.id,
        new CreneauHoraire(ligne.debut, ligne.fin),
        ligne.capacite_max,
        ligne.commande_ids,
    );
}

// Adapter PostgreSQL du port CreneauRepository.
// Concurrence : verrou pessimiste. modifierCreneau prend un verrou de ligne (SELECT ... FOR UPDATE)
// dans une transaction ; une deuxième réservation sur le même créneau attend la fin de la première,
// puis relit le créneau à jour, et le domaine refuse si la capacité est atteinte.
// Toutes les valeurs passent par des paramètres ($1, $2...), jamais par concaténation.
export class CreneauRepositoryPostgres implements CreneauRepository {
    constructor(private readonly pool: Pool) {}

    async trouverCreneau(creneauId: string): Promise<CreneauRetrait | null> {
        if (!estUuid(creneauId)) return null;
        const { rows } = await this.pool.query<LigneCreneau>(
            `${SELECT_CRENEAU} WHERE c.id = $1 GROUP BY c.id`,
            [creneauId],
        );
        return rows[0] ? versDomaine(rows[0]) : null;
    }

    async enregistrerCreneau(creneau: CreneauRetrait): Promise<void> {
        await this.dansUneTransaction(async (client) => {
            await client.query(
                `INSERT INTO creneaux_retrait (id, debut, fin, capacite_max)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (id) DO UPDATE
                 SET debut = EXCLUDED.debut, fin = EXCLUDED.fin, capacite_max = EXCLUDED.capacite_max`,
                [creneau.id, creneau.horaire.debut, creneau.horaire.fin, creneau.capaciteMax],
            );
            await this.ecrireReservations(client, creneau);
        });
    }

    async listerCreneaux(
        limite: number,
        decalage: number,
    ): Promise<{ elements: CreneauRetrait[]; total: number }> {
        const [page, compte] = await Promise.all([
            this.pool.query<LigneCreneau>(
                `${SELECT_CRENEAU} GROUP BY c.id ORDER BY c.debut, c.id LIMIT $1 OFFSET $2`,
                [limite, decalage],
            ),
            this.pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM creneaux_retrait`),
        ]);
        return { elements: page.rows.map(versDomaine), total: compte.rows[0].total };
    }

    async modifierCreneau(
        creneauId: string,
        modifier: (creneau: CreneauRetrait) => void,
    ): Promise<CreneauRetrait | null> {
        if (!estUuid(creneauId)) return null;
        return this.dansUneTransaction(async (client) => {
            // Verrou de la ligne jusqu'au COMMIT/ROLLBACK : les autres modifierCreneau attendent ici.
            const verrou = await client.query(
                `SELECT id FROM creneaux_retrait WHERE id = $1 FOR UPDATE`,
                [creneauId],
            );
            if (verrou.rowCount === 0) return null;

            // Lecture après le verrou : on voit les réservations validées par la transaction précédente.
            const { rows } = await client.query<LigneCreneau>(
                `${SELECT_CRENEAU} WHERE c.id = $1 GROUP BY c.id`,
                [creneauId],
            );
            const creneau = versDomaine(rows[0]);
            modifier(creneau); // une erreur du domaine provoque le ROLLBACK
            await this.ecrireReservations(client, creneau);
            return creneau;
        });
    }

    // Réécrit les réservations du créneau (l'agrégat est enregistré en entier).
    private async ecrireReservations(client: PoolClient, creneau: CreneauRetrait): Promise<void> {
        await client.query(`DELETE FROM creneau_reservations WHERE creneau_id = $1`, [creneau.id]);
        if (creneau.commandeIds.length > 0) {
            await client.query(
                `INSERT INTO creneau_reservations (creneau_id, commande_id, rang)
                 SELECT $1, commande.id, commande.rang
                 FROM unnest($2::varchar[]) WITH ORDINALITY AS commande(id, rang)`,
                [creneau.id, [...creneau.commandeIds]],
            );
        }
    }

    private async dansUneTransaction<T>(travail: (client: PoolClient) => Promise<T>): Promise<T> {
        const client = await this.pool.connect();
        try {
            await client.query("BEGIN");
            const resultat = await travail(client);
            await client.query("COMMIT");
            return resultat;
        } catch (erreur) {
            await client.query("ROLLBACK");
            throw erreur;
        } finally {
            client.release();
        }
    }
}