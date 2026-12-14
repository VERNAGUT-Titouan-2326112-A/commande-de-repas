import type { Pool } from "pg";
import type { Page, ProduitRepository } from "../../application/ports";
import { Produit } from "../../domain/Entities/Produit";
import { estUuid } from "./uuid";

interface LigneProduit {
    id: string;
    nom: string;
    prix: number;
}

function versDomaine(ligne: LigneProduit): Produit {
    return new Produit(ligne.id, ligne.nom, ligne.prix);
}

// Adapter PostgreSQL du port ProduitRepository. Requêtes paramétrées uniquement.
// Un produit n'a pas d'invariant qui dépend d'un autre enregistrement : un simple upsert suffit,
// la dernière écriture gagne.
export class ProduitRepositoryPostgres implements ProduitRepository {
    constructor(private readonly pool: Pool) {}

    async trouverProduit(produitId: string): Promise<Produit | null> {
        if (!estUuid(produitId)) return null;
        const { rows } = await this.pool.query<LigneProduit>(
            `SELECT id, nom, prix FROM produits WHERE id = $1`,
            [produitId],
        );
        return rows[0] ? versDomaine(rows[0]) : null;
    }

    async enregistrerProduit(produit: Produit): Promise<void> {
        await this.pool.query(
            `INSERT INTO produits (id, nom, prix) VALUES ($1, $2, $3)
             ON CONFLICT (id) DO UPDATE SET nom = EXCLUDED.nom, prix = EXCLUDED.prix`,
            [produit.id, produit.produitNom, produit.prix],
        );
    }

    async listerProduits(limite: number, decalage: number): Promise<Page<Produit>> {
        const [page, compte] = await Promise.all([
            this.pool.query<LigneProduit>(
                `SELECT id, nom, prix FROM produits ORDER BY nom, id LIMIT $1 OFFSET $2`,
                [limite, decalage],
            ),
            this.pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM produits`),
        ]);
        return { elements: page.rows.map(versDomaine), total: compte.rows[0].total };
    }
}