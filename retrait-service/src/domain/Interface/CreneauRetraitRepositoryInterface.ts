import { CreneauRetrait } from "../Entities/CreneauRetrait";

export abstract class CreneauRetraitRepositoryInterface {
    abstract sauvegarder(creneau: CreneauRetrait): Promise<void>;

    abstract trouverParId(id: string): Promise<CreneauRetrait | null>;

    abstract mettreAJourAvecVerrou(
        id: string,
        modifier: (creneau: CreneauRetrait) => void
    ): Promise<CreneauRetrait>;
}