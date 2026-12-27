import json
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

from application.evenement import CommandeReservee, CreneauOuvert


class MessageInvalide(Exception):
    pass


# Vérifie un message reçu avec le schéma JSON de son contrat.
class _Contrat:
    def __init__(self, fichier: Path) -> None:
        schema = json.loads(fichier.read_text("utf-8"))
        # FormatChecker : vérifie aussi les formats « uuid » et « date-time ».
        self._schema = Draft202012Validator(schema, format_checker=FormatChecker())

    def verifier(self, corps: bytes) -> dict:
        try:
            donnees = json.loads(corps)
        except ValueError as erreur:
            raise MessageInvalide("le corps n'est pas du JSON") from erreur

        erreur = next(self._schema.iter_errors(donnees), None)
        if erreur:
            raise MessageInvalide(f"{erreur.json_path} : {erreur.message}")
        return donnees


class ValidateurCommandeReservee:
    def __init__(self, dossier_contrats: Path) -> None:
        self._contrat = _Contrat(dossier_contrats / "commande-reservee.schema.json")

    def lire(self, corps: bytes) -> CommandeReservee:
        donnees = self._contrat.verifier(corps)
        return CommandeReservee(
            id_evenement=donnees["idEvenement"],
            commande_id=donnees["commandeId"],
            utilisateur_id=donnees["utilisateurId"],
            debut_creneau=donnees["creneau"]["debut"],
            fin_creneau=donnees["creneau"]["fin"],
        )


class ValidateurCreneauOuvert:
    def __init__(self, dossier_contrats: Path) -> None:
        self._contrat = _Contrat(dossier_contrats / "creneau-ouvert.schema.json")

    def lire(self, corps: bytes) -> CreneauOuvert:
        donnees = self._contrat.verifier(corps)
        return CreneauOuvert(
            id_evenement=donnees["idEvenement"],
            creneau_id=donnees["creneau"]["id"],
            debut_creneau=donnees["creneau"]["debut"],
            fin_creneau=donnees["creneau"]["fin"],
            capacite_max=donnees["creneau"]["capaciteMax"],
        )
