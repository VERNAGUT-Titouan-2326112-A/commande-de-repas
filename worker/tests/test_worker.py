import asyncio
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from application.notifier_reservation import NotifierReservation
from infrastructure.consommateur import FILE, Consommateur
from infrastructure.notificateurs import NotificateurEnPanne
from infrastructure.validation import MessageInvalide, ValidateurCommandeReservee

CONTRATS = Path(__file__).parents[2] / "contrats" / "evenements"
EVENEMENT = {
    "type": "commande.reservee",
    "version": 1,
    "idEvenement": "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b",
    "dateEvenement": "2026-12-22T15:00:00.000Z",
    "commandeId": "cmd-1",
    "utilisateurId": "user-1",
    "creneau": {
        "id": "cr-1",
        "debut": "2026-12-23T11:30:00.000Z",
        "fin": "2026-12-23T12:00:00.000Z",
        "capaciteMax": 10,
        "placesRestantes": 9,
    },
}


# Fait passer un message dans le consommateur, sans RabbitMQ.
# Renvoie la liste des (file, en-têtes) où le message a été recopié.
def recevoir(notificateur, corps=None, entetes=None):
    canal = SimpleNamespace(default_exchange=AsyncMock())
    message = SimpleNamespace(
        body=corps if corps is not None else json.dumps(EVENEMENT).encode(),
        headers=entetes or {},
        message_id="msg-1",
        content_type="application/json",
        ack=AsyncMock(),
    )
    lire = ValidateurCommandeReservee(CONTRATS).lire
    consommateur = Consommateur(canal, lire, NotifierReservation(notificateur).executer)
    asyncio.run(consommateur.recevoir(message))

    message.ack.assert_awaited_once()  # toujours acquitté, une seule fois
    return [(a.kwargs["routing_key"], a.args[0].headers) for a in canal.default_exchange.publish.await_args_list]


def en_panne():
    return NotificateurEnPanne(AsyncMock(), taux=1)


def test_notifie_l_utilisateur_avec_les_donnees_de_l_evenement():
    notificateur = AsyncMock()
    assert recevoir(notificateur) == []
    notificateur.reservation_confirmee.assert_awaited_once_with(
        "user-1", "cmd-1", "2026-12-23T11:30:00.000Z", "2026-12-23T12:00:00.000Z"
    )


@pytest.mark.parametrize("essai", [1, 2, 3, 4])
def test_un_echec_part_dans_la_file_de_retry_de_l_essai(essai):
    assert recevoir(en_panne(), entetes={"x-essai": essai}) == [(f"{FILE}.retry.{essai}", {"x-essai": essai + 1})]


def test_le_cinquieme_echec_part_en_file_de_rejet():
    envois = recevoir(en_panne(), entetes={"x-essai": 5})
    assert envois == [(f"{FILE}.rejets", {"x-essai": 5, "x-motif": "panne simulée"})]


@pytest.mark.parametrize("corps", [b"pas du json", b"{}", json.dumps({**EVENEMENT, "type": "autre"}).encode()])
def test_un_message_non_conforme_est_rejete_sans_notification(corps):
    notificateur = AsyncMock()
    [(file, entetes)] = recevoir(notificateur, corps=corps)
    assert file == f"{FILE}.rejets"
    assert entetes["x-motif"].startswith("non conforme")
    notificateur.reservation_confirmee.assert_not_awaited()


@pytest.mark.parametrize("champ, valeur", [("idEvenement", "pas-un-uuid"), ("dateEvenement", "hier"), ("commandeId", 12)])
def test_le_contrat_verifie_les_types_et_les_formats(champ, valeur):
    with pytest.raises(MessageInvalide, match=champ):
        ValidateurCommandeReservee(CONTRATS).lire(json.dumps({**EVENEMENT, champ: valeur}).encode())