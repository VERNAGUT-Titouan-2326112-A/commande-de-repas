
import type { CreneauRepository } from "../../application/ports";
import { CreneauRetrait } from "../../domain/Entities/CreneauRetrait";
import { CreneauHoraire } from "../../domain/ValueObject/CreneauHoraire";

// Copie profonde : le stockage et l'appelant ne partagent jamais le même objet.
function copier(c: CreneauRetrait): CreneauRetrait {
    return new CreneauRetrait(
        c.id,
        new CreneauHoraire(c.horaire.debut, c.horaire.fin),
        c.capaciteMax,
        [...c.commandeIds],
    );
}

// Adapter en mémoire du port CreneauRepository : se comporte comme une vraie base.
export class CreneauRepositoryMemoire implements CreneauRepository {
    private stockage = new Map<string, CreneauRetrait>();

    async trouverCreneau(id: string): Promise<CreneauRetrait | null> {
        const creneau = this.stockage.get(id);
        return creneau ? copier(creneau) : null;
    }

    async enregistrerCreneau(creneau: CreneauRetrait): Promise<void> {
        this.stockage.set(creneau.id, copier(creneau));
    }

    async listerCreneaux(limite: number, decalage: number): Promise<{ elements: CreneauRetrait[]; total: number }> {
        const tous = [...this.stockage.values()].sort(
            (a, b) =>
                a.horaire.debut.getTime() - b.horaire.debut.getTime() || a.id.localeCompare(b.id),
        );

        const page = tous.slice(decalage, decalage + limite);

        return {
            elements: page.map(copier),
            total: tous.length,
        };
    }
    
    // Node exécute ce bloc sans interruption (pas d'await entre lecture et écriture) :
    // c'est l'équivalent en mémoire du verrou de ligne PostgreSQL.
    async modifierCreneau(
        id: string,
        modifier: (creneau: CreneauRetrait) => void,
    ): Promise<CreneauRetrait | null> {
        const stocke = this.stockage.get(id);
        if (!stocke) return null;
        const creneau = copier(stocke);
        modifier(creneau);
        this.stockage.set(id, copier(creneau));
        return creneau;
    }
}

