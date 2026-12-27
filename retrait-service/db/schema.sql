-- Schéma de la base du service de retrait, exécuté à la création du conteneur PostgreSQL.
-- Après modification : docker compose down -v && docker compose up -d --build
-- Une table par agrégat du domaine (Utilisateur, Produit, CreneauRetrait, Commande).

-- Agrégat Utilisateur.
CREATE TABLE utilisateurs (
    id     UUID PRIMARY KEY,
    prenom VARCHAR(100) NOT NULL,
    nom    VARCHAR(100) NOT NULL,
    email  VARCHAR(254) NOT NULL,
    CONSTRAINT uq_utilisateurs_email   UNIQUE (email),
    CONSTRAINT chk_utilisateurs_prenom CHECK (BTRIM(prenom) <> ''),
    CONSTRAINT chk_utilisateurs_nom    CHECK (BTRIM(nom) <> ''),
    CONSTRAINT chk_utilisateurs_email  CHECK (email = LOWER(BTRIM(email)) AND email LIKE '_%@_%._%')
);

-- Tri de la pagination : nom, prénom puis identifiant (voir le contrat).
CREATE INDEX idx_utilisateurs_nom_prenom_id ON utilisateurs (nom, prenom, id);

-- Agrégat Produit. Prix en centimes.
CREATE TABLE produits (
    id   UUID PRIMARY KEY,
    nom  VARCHAR(150) NOT NULL,
    prix INTEGER      NOT NULL,
    CONSTRAINT chk_produits_nom  CHECK (BTRIM(nom) <> ''),
    CONSTRAINT chk_produits_prix CHECK (prix > 0)
);

-- Tri de la pagination : nom puis identifiant.
CREATE INDEX idx_produits_nom_id ON produits (nom, id);

-- Agrégat CreneauRetrait : une ligne par créneau.
CREATE TABLE creneaux_retrait (
    id           UUID PRIMARY KEY,
    debut        TIMESTAMPTZ NOT NULL,
    fin          TIMESTAMPTZ NOT NULL,
    capacite_max INTEGER     NOT NULL,
    CONSTRAINT chk_creneau_horaire  CHECK (debut < fin),
    CONSTRAINT chk_creneau_capacite CHECK (capacite_max > 0)
);

-- Tri de la pagination : heure de début puis identifiant.
CREATE INDEX idx_creneaux_retrait_debut_id ON creneaux_retrait (debut, id);

-- Commandes réservées sur un créneau (partie de l'agrégat, supprimées avec lui).
-- commande_id reste un identifiant opaque : le contrat permet de réserver un identifiant de commande
-- sans vérifier son existence, donc pas de clé étrangère vers commandes ici.
CREATE TABLE creneau_reservations (
    creneau_id  UUID         NOT NULL REFERENCES creneaux_retrait (id) ON DELETE CASCADE,
    commande_id VARCHAR(100) NOT NULL,
    rang        INTEGER      NOT NULL,  -- ordre de réservation, pour relire commandeIds dans le même ordre
    PRIMARY KEY (creneau_id, commande_id),
    CONSTRAINT uq_creneau_reservations_rang UNIQUE (creneau_id, rang),
    CONSTRAINT chk_creneau_reservations_commande CHECK (BTRIM(commande_id) <> '')
);

-- Agrégat Commande : référence un utilisateur, un produit et un créneau existants.
CREATE TABLE commandes (
    id             UUID        PRIMARY KEY,
    utilisateur_id UUID        NOT NULL REFERENCES utilisateurs (id),
    produit_id     UUID        NOT NULL REFERENCES produits (id),
    creneau_id     UUID        NOT NULL REFERENCES creneaux_retrait (id),
    statut         VARCHAR(20) NOT NULL DEFAULT 'en attente',
    CONSTRAINT chk_commandes_statut CHECK (statut IN ('en attente', 'pret', 'annulé'))
);

-- Filtres de GET /commandes.
CREATE INDEX idx_commandes_utilisateur ON commandes (utilisateur_id);
CREATE INDEX idx_commandes_creneau     ON commandes (creneau_id);
CREATE INDEX idx_commandes_statut      ON commandes (statut);

-- Événements déjà traités par le worker (idempotence).
CREATE TABLE traitements_idem_w5 (
    id_evenement UUID        PRIMARY KEY,
    traite_le    TIMESTAMPTZ NOT NULL DEFAULT now()
);
