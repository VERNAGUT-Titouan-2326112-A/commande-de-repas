import json
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

from application.evenement import CommandeReservee


class MessageInvalide(Exception):
    pass


# Vérifie un message reçu avec le schéma JSON du contrat, puis le traduit pour le cas d'usage.
class ValidateurCommandeReservee:
    def __init__(self, dossier_contrats: Path) -> None:
        schema = json.loads((dossier_contrats / "commande-reservee.schema.json").read_text("utf-8"))
        # FormatChecker : vérifie aussi les formats « uuid » et « date-time ».
        self._schema = Draft202012Validator(schema, format_checker=FormatChecker())

    def lire(self, corps: bytes) -> CommandeReservee:
        try:
            donnees = json.loads(corps)
        except ValueError as erreur:
            raise MessageInvalide("le corps n'est pas du JSON") from erreur

        erreur = next(self._schema.iter_errors(donnees), None)
        if erreur:
            raise MessageInvalide(f"{erreur.json_path} : {erreur.message}")

        return CommandeReservee(
            id_evenement=donnees["idEvenement"],
            commande_id=donnees["commandeId"],
            utilisateur_id=donnees["utilisateurId"],
            debut_creneau=donnees["creneau"]["debut"],
            fin_creneau=donnees["creneau"]["fin"],
        )