import logging

from application.evenement import CreneauOuvert
from application.ports import Annonceur, RegistreTraitements

journal = logging.getLogger("worker")


# Cas d'usage déclenché par « creneau.ouvert » : annoncer le nouveau créneau.
class AnnoncerCreneau:
    def __init__(self, annonceur: Annonceur, registre: RegistreTraitements) -> None:
        self._annonceur = annonceur
        self._registre = registre

    async def executer(self, evenement: CreneauOuvert) -> None:
        if await self._registre.est_traite(evenement.id_evenement):
            journal.info("Événement %s déjà traité, ignoré", evenement.id_evenement)
            return

        await self._annonceur.creneau_ouvert(
            evenement.creneau_id,
            evenement.debut_creneau,
            evenement.fin_creneau,
            evenement.capacite_max,
        )
        await self._registre.marquer_traite(evenement.id_evenement)
