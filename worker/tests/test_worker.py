import asyncio
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from application.annoncer_creneau import AnnoncerCreneau
from application.notifier_reservation import NotifierReservation
from infrastructure.consommateur import CLE_RESERVATION, FILE_OUVERTURES, FILE_RESERVATIONS, Consommateur
from infrastructure.notificateurs import NotificateurEnPanne
from infrastructure.registre import RegistreMemoire
from infrastructure.validation import MessageInvalide, ValidateurCommandeReservee, ValidateurCreneauOuvert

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
    consommateur = Consommateur(canal, lire, NotifierReservation(notificateur, RegistreMemoire()).executer,
                               FILE_RESERVATIONS, CLE_RESERVATION)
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
    assert recevoir(en_panne(), entetes={"x-essai": essai}) == [(f"{FILE_RESERVATIONS}.retry.{essai}", {"x-essai": essai + 1})]


def test_le_cinquieme_echec_part_en_file_de_rejet():
    envois = recevoir(en_panne(), entetes={"x-essai": 5})
    assert envois == [(f"{FILE_RESERVATIONS}.rejets", {"x-essai": 5, "x-motif": "panne simulée"})]


@pytest.mark.parametrize("corps", [b"pas du json", b"{}", json.dumps({**EVENEMENT, "type": "autre"}).encode()])
def test_un_message_non_conforme_est_rejete_sans_notification(corps):
    notificateur = AsyncMock()
    [(file, entetes)] = recevoir(notificateur, corps=corps)
    assert file == f"{FILE_RESERVATIONS}.rejets"
    assert entetes["x-motif"].startswith("non conforme")
    notificateur.reservation_confirmee.assert_not_awaited()


@pytest.mark.parametrize("champ, valeur", [("idEvenement", "pas-un-uuid"), ("dateEvenement", "hier"), ("commandeId", 12)])
def test_le_contrat_verifie_les_types_et_les_formats(champ, valeur):
    with pytest.raises(MessageInvalide, match=champ):
        ValidateurCommandeReservee(CONTRATS).lire(json.dumps({**EVENEMENT, champ: valeur}).encode())


def reservation():
    return ValidateurCommandeReservee(CONTRATS).lire(json.dumps(EVENEMENT).encode())


def test_le_meme_evenement_traite_deux_fois_ne_produit_qu_un_effet():
    notificateur = AsyncMock()
    cas_usage = NotifierReservation(notificateur, RegistreMemoire())

    asyncio.run(cas_usage.executer(reservation()))
    asyncio.run(cas_usage.executer(reservation()))

    notificateur.reservation_confirmee.assert_awaited_once()


def test_un_echec_de_l_effet_laisse_l_evenement_rejouable():
    notificateur = AsyncMock()
    notificateur.reservation_confirmee.side_effect = [RuntimeError("panne"), None]
    registre = RegistreMemoire()
    cas_usage = NotifierReservation(notificateur, registre)

    with pytest.raises(RuntimeError):
        asyncio.run(cas_usage.executer(reservation()))
    assert not asyncio.run(registre.est_traite(EVENEMENT["idEvenement"]))

    asyncio.run(cas_usage.executer(reservation()))
    assert notificateur.reservation_confirmee.await_count == 2
    assert asyncio.run(registre.est_traite(EVENEMENT["idEvenement"]))


OUVERTURE = {
    "type": "creneau.ouvert",
    "version": 1,
    "idEvenement": "7a1d9c3e-2b4f-4c8a-9d5e-6f7a8b9c0d1e",
    "dateEvenement": "2026-12-22T15:00:00.000Z",
    "adminId": "admin-1",
    "creneau": {
        "id": "cr-1",
        "debut": "2026-12-23T11:30:00.000Z",
        "fin": "2026-12-23T12:00:00.000Z",
        "capaciteMax": 10,
    },
}


def ouverture():
    return ValidateurCreneauOuvert(CONTRATS).lire(json.dumps(OUVERTURE).encode())


def test_la_meme_ouverture_traitee_deux_fois_n_est_annoncee_qu_une_fois():
    annonceur = AsyncMock()
    cas_usage = AnnoncerCreneau(annonceur, RegistreMemoire())

    asyncio.run(cas_usage.executer(ouverture()))
    asyncio.run(cas_usage.executer(ouverture()))

    annonceur.creneau_ouvert.assert_awaited_once_with(
        "cr-1", "2026-12-23T11:30:00.000Z", "2026-12-23T12:00:00.000Z", 10
    )


def test_une_annonce_en_echec_reste_rejouable():
    annonceur = AsyncMock()
    annonceur.creneau_ouvert.side_effect = [RuntimeError("panne"), None]
    cas_usage = AnnoncerCreneau(annonceur, RegistreMemoire())

    with pytest.raises(RuntimeError):
        asyncio.run(cas_usage.executer(ouverture()))
    asyncio.run(cas_usage.executer(ouverture()))

    assert annonceur.creneau_ouvert.await_count == 2


def test_un_contrat_n_accepte_pas_l_autre_evenement():
    with pytest.raises(MessageInvalide):
        ValidateurCreneauOuvert(CONTRATS).lire(json.dumps(EVENEMENT).encode())
    with pytest.raises(MessageInvalide):
        ValidateurCommandeReservee(CONTRATS).lire(json.dumps(OUVERTURE).encode())
    assert FILE_OUVERTURES != FILE_RESERVATIONS
