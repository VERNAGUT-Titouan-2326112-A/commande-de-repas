// Erreurs propres aux cas d'usage (le domaine n'a pas à les connaître).
export abstract class ErreurApplication extends Error {
    abstract readonly code: string;

    constructor(message: string) {
        super(message);
        this.name = new.target.name;
    }
}

export class CreneauIntrouvableError extends ErreurApplication {
    readonly code = "creneau-introuvable";

    constructor(creneauId: string) {
        super(`Le créneau de retrait avec l'identifiant ${creneauId} est introuvable.`);
    }
}
