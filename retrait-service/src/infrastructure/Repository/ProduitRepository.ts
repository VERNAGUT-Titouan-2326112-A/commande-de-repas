import { Pool } from "pg";
import { Produit } from "../../domain/Entities/Produit";
import { ProduitRepositoryInterface } from "../../domain/Interface/ProduitRepositoryInterface";

interface ProduitRow {
    id: number;
    nom: string;
    prix: number;
}

export class ProduitRepository extends ProduitRepositoryInterface {
    constructor(private readonly pool: Pool) {
        super();
    }

    async mettreAJourAvecVerrou(
        id: number,
        modifier: (produit: Produit) => void
    ): Promise<Produit> {
        const client = await this.pool.connect();

        try {
            await client.query("BEGIN");

            const selectResult = await client.query<ProduitRow>(
                `
        SELECT id,
               nom,
               prix
        FROM produits
        WHERE id = $1
        FOR UPDATE
        `,
                [id]
            );

            const row = selectResult.rows[0];
            if (!row) {
                throw new Error(`Produit introuvable : ${id}`);
            }

            const produit = new Produit(row.id, row.nom, row.prix);

            modifier(produit);

            await client.query(
                `
        UPDATE produits
        SET
          nom = $2,
          prix = $3
        WHERE id = $1
        `,
                [produit.id, produit.produitNom, produit.prix]
            );

            await client.query("COMMIT");
            return produit;
        } catch (error) {
            await client.query("ROLLBACK");
            throw error;
        } finally {
            client.release();
        }
    }
}