from typing import Protocol


# Port de l'effet externe : le cas d'usage ne sait pas comment la notification est envoyée.
class Notificateur(Protocol):
    async def reservation_confirmee(
        self, utilisateur_id: str, commande_id: str, debut: str, fin: str
    ) -> None: ...


# Port du registre des événements déjà traités (idempotence).
class RegistreTraitements(Protocol):
    async def est_traite(self, id_evenement: str) -> bool: ...

    async def marquer_traite(self, id_evenement: str) -> None: ...


# Port de l'effet externe du second événement.
class Annonceur(Protocol):
    async def creneau_ouvert(self, creneau_id: str, debut: str, fin: str, capacite_max: int) -> None: ...
