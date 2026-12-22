import logging
import random
from collections.abc import Callable

from application.ports import Notificateur

journal = logging.getLogger("notification")


# Notification simulée par une ligne de journal.
class NotificateurJournal:
    async def reservation_confirmee(
        self, utilisateur_id: str, commande_id: str, debut: str, fin: str
    ) -> None:
        journal.info(
            "Utilisateur %s : commande %s à retirer entre %s et %s",
            utilisateur_id, commande_id, debut, fin,
        )


# Décorateur : même port, mais échoue au hasard avant d'appeler le vrai notificateur.
class NotificateurEnPanne:
    def __init__(
        self,
        notificateur: Notificateur,
        taux: float,
        hasard: Callable[[], float] = random.random,
    ) -> None:
        self._notificateur = notificateur
        self._taux = taux
        self._hasard = hasard

    async def reservation_confirmee(
        self, utilisateur_id: str, commande_id: str, debut: str, fin: str
    ) -> None:
        if self._hasard() < self._taux:
            raise RuntimeError("panne simulée")
        await self._notificateur.reservation_confirmee(utilisateur_id, commande_id, debut, fin)