/*
 * Erreurs propres aux cas d'usage.
 *
 * Elles ne viennent pas d'une règle métier (le domaine ne sait pas qu'un créneau
 * "n'existe pas") : c'est le cas d'usage qui constate l'absence d'une ressource
 * ou un doublon après avoir interrogé un port.
 * Comme les erreurs du domaine, elles portent un code stable et aucun statut HTTP.
 */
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

export class AccesRefuseError extends ErreurApplication {
    readonly code = "acces-refuse";

    constructor(action: string) {
        super(`Vous n'avez pas le droit de ${action}.`);
    }
}