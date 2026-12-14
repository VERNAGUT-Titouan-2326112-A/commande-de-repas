
import type { CreneauRetrait } from "../domain/Entities/CreneauRetrait";

export interface CreneauRepository {
    trouverCreneau(creneauId: string): Promise<CreneauRetrait | null>;

    enregistrerCreneau(creneau: CreneauRetrait): Promise<void>;

    listerCreneaux(
        limite: number,
        decalage: number
    ): Promise<{ elements: CreneauRetrait[]; total: number }>;
}

export interface GenerateurId {
    nouveau(): string;
}
