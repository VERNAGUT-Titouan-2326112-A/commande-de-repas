/*
 * Erreurs propres à l'adapter HTTP : elles ne concernent ni le domaine ni les cas d'usage,
 * seulement la forme de la requête HTTP. Comme les autres, elles portent un code stable
 * et aucun statut : c'est la table du gestionnaire d'erreurs qui choisit le statut.
 */
export abstract class ErreurHttp extends Error {
    abstract readonly code: string;

    constructor(message: string) {
        super(message);
        this.name = new.target.name;
    }
}

export interface ErreurChamp {
    champ: string;
    message: string;
}

// Une entrée (corps, chemin ou query string) ne respecte pas son schéma.
// Une seule erreur pour toute la requête, avec le détail de chaque champ fautif.
export class EntreeInvalideError extends ErreurHttp {
    readonly code = "entree-invalide";

    constructor(readonly erreurs: ErreurChamp[]) {
        super("La requête ne respecte pas le contrat de l'API.");
    }
}

// Aucune route ne correspond à la méthode et au chemin demandés.
export class RouteInconnueError extends ErreurHttp {
    readonly code = "route-inconnue";

    constructor(methode: string, chemin: string) {
        super(`Aucune route ne correspond à ${methode} ${chemin}.`);
    }
}

export class JetonInvalidError extends ErreurHttp {
    readonly code = "jeton-invalide";

    constructor(raison: string) {
        super(`Jeton d'accès refusé : ${raison}`);
    }
}

export class JetonAbsentError extends ErreurHttp {
    readonly code = "jeton-absent";

    constructor() {
        super("Un jeton d'accès est requis : en-tête Authorization: Bearer <jeton>.");
    }
}