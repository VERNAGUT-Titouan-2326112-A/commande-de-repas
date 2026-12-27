import logging
from collections.abc import Awaitable, Callable

from aio_pika import DeliveryMode, ExchangeType, Message
from aio_pika.abc import AbstractChannel, AbstractIncomingMessage

from application.evenement import CommandeReservee, CreneauOuvert
from infrastructure.validation import MessageInvalide

journal = logging.getLogger("worker")

# Noms fixés par les contrats : contrats/evenements/
EXCHANGE = "retrait.evenements"
CLE_RESERVATION = "commande.reservee"
FILE_RESERVATIONS = "notifications.reservations"
CLE_OUVERTURE = "creneau.ouvert"
FILE_OUVERTURES = "annonces.creneaux"

Evenement = CommandeReservee | CreneauOuvert

ESSAIS_MAX = 5
# Délai après l'échec des essais 1, 2, 3 et 4 : 1 s, 2 s, 4 s, 8 s.
DELAIS_MS = [1000 * 2**i for i in range(ESSAIS_MAX - 1)]


class Consommateur:
    def __init__(
        self,
        canal: AbstractChannel,
        lire: Callable[[bytes], Evenement],
        traiter: Callable[[Evenement], Awaitable[None]],
        file: str,
        cle_routage: str,
    ) -> None:
        self._canal = canal
        self._lire = lire
        self._traiter = traiter
        self._file = file
        self._cle_routage = cle_routage

    async def demarrer(self) -> None:
        # 10 messages au plus en cours de traitement en même temps.
        await self._canal.set_qos(prefetch_count=10)

        exchange = await self._canal.declare_exchange(EXCHANGE, ExchangeType.TOPIC, durable=True)
        file = await self._canal.declare_queue(self._file, durable=True)
        await file.bind(exchange, self._cle_routage)
        await self._canal.declare_queue(f"{self._file}.rejets", durable=True)

        # Files de retry : personne ne les lit. À l'expiration du TTL, RabbitMQ renvoie
        # le message dans la file principale (exchange "" + nom de la file).
        for numero, delai in enumerate(DELAIS_MS, start=1):
            await self._canal.declare_queue(
                f"{self._file}.retry.{numero}",
                durable=True,
                arguments={
                    "x-message-ttl": delai,
                    "x-dead-letter-exchange": "",
                    "x-dead-letter-routing-key": self._file,
                },
            )

        await file.consume(self.recevoir)

    async def recevoir(self, message: AbstractIncomingMessage) -> None:
        try:
            essai = message.headers.get("x-essai", 1)
            if not isinstance(essai, int) or essai < 1:
                raise MessageInvalide("l'en-tête x-essai n'est pas un entier positif")
            evenement = self._lire(message.body)
        except MessageInvalide as erreur:
            # Rejouer un message mal formé ne le réparerait pas : rejet direct.
            journal.error("Message %s non conforme, rejeté : %s", message.message_id, erreur)
            await self._envoyer(message, f"{self._file}.rejets", {"x-motif": f"non conforme : {erreur}"})
            await message.ack()
            return

        try:
            await self._traiter(evenement)
            journal.info("Événement %s traité à l'essai %d", evenement.id_evenement, essai)
        except Exception as erreur:
            if essai >= ESSAIS_MAX:
                journal.error("Événement %s : essai %d échoué (%s), file de rejet",
                              evenement.id_evenement, essai, erreur)
                await self._envoyer(message, f"{self._file}.rejets", {"x-essai": essai, "x-motif": str(erreur)})
            else:
                journal.warning("Événement %s : essai %d échoué (%s), nouvel essai dans %d s",
                                evenement.id_evenement, essai, erreur, DELAIS_MS[essai - 1] // 1000)
                await self._envoyer(message, f"{self._file}.retry.{essai}", {"x-essai": essai + 1})

        # Acquitté seulement ici : si le worker s'arrête avant, RabbitMQ redonne le message.
        await message.ack()

    # Copie le message dans une autre file. L'exchange par défaut livre à la file du même nom.
    async def _envoyer(self, message: AbstractIncomingMessage, file: str, entetes: dict) -> None:
        await self._canal.default_exchange.publish(
            Message(
                message.body,
                headers=entetes,
                message_id=message.message_id,
                content_type=message.content_type,
                delivery_mode=DeliveryMode.PERSISTENT,
            ),
            routing_key=file,
        )