import { Produit } from "../Entities/Produit";

export abstract class ProduitRepositoryInterface {
    abstract mettreAJourAvecVerrou(
        id: number,
        modifier: (produit: Produit) => void
    ): Promise<Produit>;
}