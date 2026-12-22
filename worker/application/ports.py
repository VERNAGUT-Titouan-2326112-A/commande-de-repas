from typing import Protocol


# Port de l'effet externe : le cas d'usage ne sait pas comment la notification est envoyée.
class Notificateur(Protocol):
    async def reservation_confirmee(
        self, utilisateur_id: str, commande_id: str, debut: str, fin: str
    ) -> None: ...