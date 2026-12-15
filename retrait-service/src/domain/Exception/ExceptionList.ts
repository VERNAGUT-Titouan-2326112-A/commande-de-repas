/*
 * Erreurs du domaine.
 *
 * Chaque erreur porte un `code` stable (kebab-case) : c'est lui que l'adapter HTTP
 * traduit en statut, et c'est lui que le client lit dans le champ `type` de la réponse.
 * Le message peut changer, le code non.
 *
 * Le domaine ne connaît pas HTTP : aucune de ces classes ne porte de statut.
 */
export abstract class ErreurDomaine extends Error {
    abstract readonly code: string;

    constructor(message: string) {
        super(message);
        this.name = new.target.name;
    }
}

// Le créneau est plein : la requête est correcte, mais l'état actuel du créneau l'empêche.
export class CapaciteCreneauDepasseeError extends ErreurDomaine {
    readonly code = "creneau-complet";

    constructor(creneauId: string, capaciteMax: number) {
        super(`Le créneau "${creneauId}" a atteint sa capacité maximale (${capaciteMax}).`);
    }
}

export class CapaciteInvalideError extends ErreurDomaine {
    readonly code = "capacite-invalide";

    constructor(capacite: number) {
        super(`La capacité maximale du créneau doit être un entier strictement positif (reçu : ${capacite}).`);
    }
}

export class IdentifiantInvalideError extends ErreurDomaine {
    readonly code = "identifiant-invalide";

    constructor(entite: string) {
        super(`L'identifiant ${entite} est obligatoire.`);
    }
}

export class ChampObligatoireError extends ErreurDomaine {
    readonly code = "champ-obligatoire";

    constructor(champ: string) {
        super(`Le champ "${champ}" est obligatoire.`);
    }
}

export class PrixInvalideError extends ErreurDomaine {
    readonly code = "prix-invalide";

    constructor(prix: number) {
        super(`Le prix doit être un entier strictement positif en centimes (reçu : ${prix}).`);
    }
}

export class EmailInvalideError extends ErreurDomaine {
    readonly code = "email-invalide";

    constructor(email: string) {
        super(`L'adresse email "${email}" est invalide.`);
    }
}

export class CommandeVideError extends ErreurDomaine {
    readonly code = "commande-vide";

    constructor() {
        super("Une commande doit contenir au moins un plat.");
    }
}

export class HoraireInvalideError extends ErreurDomaine {
    readonly code = "horaire-invalide";

    constructor(
        message: string = "L'heure de début du créneau de retrait doit être strictement antérieure à l'heure de fin."
    ) {
        super(message);
    }
}

export class ModificationCommandeInterditeError extends ErreurDomaine {
    readonly code = "modification-commande-interdite";

    constructor(statutActuel: string) {
        super(`Impossible de modifier la commande : statut actuel "${statutActuel}".`);
    }
}

export class TransitionStatutCommandeError extends ErreurDomaine {
    readonly code = "transition-statut-interdite";

    constructor(statutActuel: string, cible: string) {
        super(`Transition de statut interdite de "${statutActuel}" vers "${cible}".`);
    }
}