import { Pool } from "pg";
import { Commande } from "../Entities/Commande";

export interface CommandeRepositoryInterface {
    mettreAJourAvecVerrou(
        id: number,
        modifier: (commande: Commande) => void
    ): Promise<Commande>;
}