import logging

from application.evenement import CommandeReservee
from application.ports import Notificateur, RegistreTraitements

journal = logging.getLogger("worker")


# Cas d'usage déclenché par l'événement : prévenir l'utilisateur que sa commande est réservée.
class NotifierReservation:
    def __init__(self, notificateur: Notificateur, registre: RegistreTraitements) -> None:
        self._notificateur = notificateur
        self._registre = registre

    async def executer(self, evenement: CommandeReservee) -> None:
        if await self._registre.est_traite(evenement.id_evenement):
            journal.info("Événement %s déjà traité, ignoré", evenement.id_evenement)
            return

        await self._notificateur.reservation_confirmee(
            evenement.utilisateur_id,
            evenement.commande_id,
            evenement.debut_creneau,
            evenement.fin_creneau,
        )
        # Marqué seulement APRÈS le succès : si la notification échoue, l'événement reste rejouable.
        await self._registre.marquer_traite(evenement.id_evenement)
