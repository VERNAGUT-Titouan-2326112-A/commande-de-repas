import asyncio
import logging
import os
from pathlib import Path

import aio_pika
import asyncpg

from application.annoncer_creneau import AnnoncerCreneau
from application.notifier_reservation import NotifierReservation
from infrastructure.consommateur import (
    CLE_OUVERTURE,
    CLE_RESERVATION,
    FILE_OUVERTURES,
    FILE_RESERVATIONS,
    Consommateur,
)
from infrastructure.notificateurs import NotificateurEnPanne, NotificateurJournal
from infrastructure.registre import RegistrePostgres
from infrastructure.validation import ValidateurCommandeReservee, ValidateurCreneauOuvert

# Même chemin sur le poste (racine du dépôt) et dans le conteneur (volume de compose.yaml).
CONTRATS = Path(__file__).parents[1] / "contrats" / "evenements"


# Composition root du worker : le seul endroit qui crée les adapters et les branche.
async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s | %(message)s")

    reservations = ValidateurCommandeReservee(CONTRATS)
    ouvertures = ValidateurCreneauOuvert(CONTRATS)
    notificateur = NotificateurEnPanne(NotificateurJournal(), float(os.environ.get("TAUX_PANNE", "0")))
    pool = await asyncpg.create_pool(os.environ.get("DATABASE_URL", "postgres://app:app@localhost:5432/metier"))
    registre = RegistrePostgres(pool)
    notifier = NotifierReservation(notificateur, registre)
    annoncer = AnnoncerCreneau(notificateur, registre)

    # connect_robust se reconnecte seul après une coupure et redéclare les files.
    connexion = await aio_pika.connect_robust(os.environ.get("AMQP_URL", "amqp://guest:guest@localhost:5672/"))
    async with connexion:
        canal = await connexion.channel()
        # Une file par événement, chacune validée avec son propre contrat.
        await Consommateur(canal, reservations.lire, notifier.executer, FILE_RESERVATIONS, CLE_RESERVATION).demarrer()
        await Consommateur(canal, ouvertures.lire, annoncer.executer, FILE_OUVERTURES, CLE_OUVERTURE).demarrer()
        logging.getLogger("worker").info("Worker prêt, en attente d'événements")
        await asyncio.Event().wait()  # tourne jusqu'à l'arrêt du conteneur


if __name__ == "__main__":
    asyncio.run(main())