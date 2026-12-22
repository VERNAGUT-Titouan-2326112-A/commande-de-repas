CREATE TABLE IF NOT EXISTS utilisateurs (
  id                UUID PRIMARY KEY,
  email             VARCHAR(254) NOT NULL UNIQUE,
  hash_mot_de_passe VARCHAR(200) NOT NULL,
  role              VARCHAR(20) NOT NULL
);

-- TP-04 : refresh tokens. On ne stocke que l'empreinte SHA-256, jamais la valeur brute.
-- famille : toutes les rotations issues d'une même connexion (révoquées ensemble).
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id             UUID PRIMARY KEY,
  famille        UUID NOT NULL,
  utilisateur_id UUID NOT NULL REFERENCES utilisateurs (id) ON DELETE CASCADE,
  empreinte      CHAR(64) NOT NULL UNIQUE,
  expire_le      TIMESTAMPTZ NOT NULL,
  utilise_le     TIMESTAMPTZ,
  revoque_le     TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_famille ON refresh_tokens (famille);