from application.evenement import CommandeReservee
from application.ports import Notificateur


# Cas d'usage déclenché par l'événement : prévenir l'utilisateur que sa commande est réservée.
class NotifierReservation:
    def __init__(self, notificateur: Notificateur) -> None:
        self._notificateur = notificateur

    async def executer(self, evenement: CommandeReservee) -> None:
        await self._notificateur.reservation_confirmee(
            evenement.utilisateur_id,
            evenement.commande_id,
            evenement.debut_creneau,
            evenement.fin_creneau,
        )