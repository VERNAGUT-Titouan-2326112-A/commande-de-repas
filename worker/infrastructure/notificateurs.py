import logging
import random
from collections.abc import Callable

from application.ports import Annonceur, Notificateur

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

    async def creneau_ouvert(self, creneau_id: str, debut: str, fin: str, capacite_max: int) -> None:
        journal.info("Nouveau créneau %s : de %s à %s, %d places", creneau_id, debut, fin, capacite_max)


# Décorateur : même port, mais échoue au hasard avant d'appeler le vrai notificateur.
class NotificateurEnPanne:
    def __init__(
        self,
        notificateur: Notificateur | Annonceur,
        taux: float,
        hasard: Callable[[], float] = random.random,
    ) -> None:
        self._notificateur = notificateur
        self._taux = taux
        self._hasard = hasard

    async def reservation_confirmee(
        self, utilisateur_id: str, commande_id: str, debut: str, fin: str
    ) -> None:
        self._peut_echouer()
        await self._notificateur.reservation_confirmee(utilisateur_id, commande_id, debut, fin)

    async def creneau_ouvert(self, creneau_id: str, debut: str, fin: str, capacite_max: int) -> None:
        self._peut_echouer()
        await self._notificateur.creneau_ouvert(creneau_id, debut, fin, capacite_max)

    def _peut_echouer(self) -> None:
        if self._hasard() < self._taux:
            raise RuntimeError("panne simulée")