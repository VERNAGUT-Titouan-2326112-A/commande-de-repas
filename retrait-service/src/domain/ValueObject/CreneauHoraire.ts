import { HoraireInvalideError } from "../Exception/ExceptionList";

export class CreneauHoraire {
    private readonly _debut: Date;
    private readonly _fin: Date;

    constructor(debut: Date, fin: Date) {
        if (
            Number.isNaN(debut.getTime()) ||
            Number.isNaN(fin.getTime()) ||
            debut.getTime() >= fin.getTime()
        ) {
            throw new HoraireInvalideError();
        }
        this._debut = new Date(debut.getTime());
        this._fin = new Date(fin.getTime());
    }

    get debut(): Date {
        return new Date(this._debut.getTime());
    }

    get fin(): Date {
        return new Date(this._fin.getTime());
    }

    estOuvertA(maintenant: Date): boolean {
        const t = maintenant.getTime();
        return t >= this._debut.getTime() && t <= this._fin.getTime();
    }

    equals(other: CreneauHoraire): boolean {
        return (
            this._debut.getTime() === other._debut.getTime() &&
            this._fin.getTime() === other._fin.getTime()
        );
    }
}
