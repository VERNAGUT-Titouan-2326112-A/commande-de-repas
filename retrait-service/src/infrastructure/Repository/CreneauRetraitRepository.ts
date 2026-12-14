import { Pool, PoolClient } from "pg";
import { CreneauRetrait } from "../../domain/Entities/CreneauRetrait";
import { CreneauHoraire } from "../../domain/ValueObject/CreneauHoraire";
import { CreneauRetraitRepositoryInterface } from "../../domain/Interface/CreneauRetraitRepositoryInterface";

interface CreneauRetraitRow {
    id: string;
    debut: Date;
    fin: Date;
    capacite_max: number;
}

interface CreneauCommandeRow {
    commande_id: string;
}

export class CreneauRetraitRepository extends CreneauRetraitRepositoryInterface {
    constructor(private readonly pool: Pool) {
        super();
    }

    async sauvegarder(creneau: CreneauRetrait): Promise<void> {
        const client = await this.pool.connect();

        try {
            await client.query("BEGIN");

            await client.query(
                `
        INSERT INTO creneaux_retrait (id, debut, fin, capacite_max)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (id) DO UPDATE SET
          debut = EXCLUDED.debut,
          fin = EXCLUDED.fin,
          capacite_max = EXCLUDED.capacite_max
        `,
                [
                    creneau.id,
                    creneau.horaire.debut,
                    creneau.horaire.fin,
                    creneau.capaciteMax,
                ]
            );

            await this.ecrireCommandes(client, creneau);

            await client.query("COMMIT");
        } catch (error) {
            await client.query("ROLLBACK");
            throw error;
        } finally {
            client.release();
        }
    }

    async trouverParId(id: string): Promise<CreneauRetrait | null> {
        const client = await this.pool.connect();

        try {
            return await this.charger(client, id, false);
        } finally {
            client.release();
        }
    }

    async mettreAJourAvecVerrou(
        id: string,
        modifier: (creneau: CreneauRetrait) => void
    ): Promise<CreneauRetrait> {
        const client = await this.pool.connect();

        try {
            await client.query("BEGIN");

            const creneau = await this.charger(client, id, true);
            if (!creneau) {
                throw new Error(`Créneau introuvable : ${id}`);
            }

            modifier(creneau);

            await this.ecrireCommandes(client, creneau);

            await client.query("COMMIT");
            return creneau;
        } catch (error) {
            await client.query("ROLLBACK");
            throw error;
        } finally {
            client.release();
        }
    }

    private async charger(
        client: PoolClient,
        id: string,
        avecVerrou: boolean
    ): Promise<CreneauRetrait | null> {
        // Seule la clause de verrou varie : les valeurs restent paramétrées
        const creneauResult = await client.query<CreneauRetraitRow>(
            `
        SELECT id, debut, fin, capacite_max
        FROM creneaux_retrait
        WHERE id = $1
        ${avecVerrou ? "FOR UPDATE" : ""}
        `,
            [id]
        );

        const row = creneauResult.rows[0];
        if (!row) {
            return null;
        }

        const commandesResult = await client.query<CreneauCommandeRow>(
            `
        SELECT commande_id
        FROM creneau_commandes
        WHERE creneau_id = $1
        ORDER BY commande_id
        `,
            [id]
        );

        return new CreneauRetrait(
            row.id,
            new CreneauHoraire(row.debut, row.fin),
            row.capacite_max,
            commandesResult.rows.map((r) => r.commande_id)
        );
    }

    private async ecrireCommandes(
        client: PoolClient,
        creneau: CreneauRetrait
    ): Promise<void> {
        await client.query(
            `DELETE FROM creneau_commandes WHERE creneau_id = $1`,
            [creneau.id]
        );

        if (creneau.commandeIds.length > 0) {
            await client.query(
                `
        INSERT INTO creneau_commandes (creneau_id, commande_id)
        SELECT $1, unnest($2::text[])
        `,
                [creneau.id, [...creneau.commandeIds]]
            );
        }
    }
}