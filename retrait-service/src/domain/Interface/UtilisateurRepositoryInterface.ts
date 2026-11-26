import { Utilisateur } from "../Entities/Utilisateur";

export interface UtilisateurRepositoryInterface {
    mettreAJourAvecVerrou(
        id: number,
        modifier: (utilisateur: Utilisateur) => void
    ): Promise<Utilisateur>;
}