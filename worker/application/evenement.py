from dataclasses import dataclass


# Ce que le worker utilise de l'événement « commande.reservee ».
@dataclass(frozen=True)
class CommandeReservee:
    id_evenement: str
    commande_id: str
    utilisateur_id: str
    debut_creneau: str
    fin_creneau: str


# Ce que le worker utilise de l'événement « creneau.ouvert ».
@dataclass(frozen=True)
class CreneauOuvert:
    id_evenement: str
    creneau_id: str
    debut_creneau: str
    fin_creneau: str
    capacite_max: int
