import asyncio
import logging
import os
from pathlib import Path

import aio_pika

from application.notifier_reservation import NotifierReservation
from infrastructure.consommateur import Consommateur
from infrastructure.notificateurs import NotificateurEnPanne, NotificateurJournal
from infrastructure.validation import ValidateurCommandeReservee

# Même chemin sur le poste (racine du dépôt) et dans le conteneur (volume de compose.yaml).
CONTRATS = Path(__file__).parents[1] / "contrats" / "evenements"


# Composition root du worker : le seul endroit qui crée les adapters et les branche.
async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s | %(message)s")

    validateur = ValidateurCommandeReservee(CONTRATS)
    notificateur = NotificateurEnPanne(NotificateurJournal(), float(os.environ.get("TAUX_PANNE", "0")))
    cas_usage = NotifierReservation(notificateur)

    # connect_robust se reconnecte seul après une coupure et redéclare les files.
    connexion = await aio_pika.connect_robust(os.environ.get("AMQP_URL", "amqp://guest:guest@localhost:5672/"))
    async with connexion:
        canal = await connexion.channel()
        await Consommateur(canal, validateur.lire, cas_usage.executer).demarrer()
        logging.getLogger("worker").info("Worker prêt, en attente d'événements")
        await asyncio.Event().wait()  # tourne jusqu'à l'arrêt du conteneur


if __name__ == "__main__":
    asyncio.run(main())