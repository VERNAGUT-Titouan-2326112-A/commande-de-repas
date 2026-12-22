import { Connexion, Deconnexion, DelivreurRefresh, Inscrire, Rafraichir } from "../../src/application/cas-usage";
import { HacheurArgon2 } from "../../src/infrastructure/crypto/argon2";
import { FabriqueJetonOpaqueCrypto } from "../../src/infrastructure/crypto/jeton-opaque";
import { EmetteurJwtRs256 } from "../../src/infrastructure/crypto/jwt";
import { construireApp } from "../../src/infrastructure/http/app";
import { RefreshTokenRepositoryMemoire, UtilisateurRepositoryMemoire } from "../../src/infrastructure/memoire/repositories-memoire";
import { GenerateurUuid, HorlogeSysteme, RolesParConfiguration } from "../../src/infrastructure/systeme/systeme";

// L'app complète, avec la vraie crypto (Argon2, RS256, SHA-256) et des repositories en mémoire.
export async function monterApp(rolesAdmin = "") {
  const utilisateurs = new UtilisateurRepositoryMemoire();
  const refresh = new RefreshTokenRepositoryMemoire();
  const hacheur = new HacheurArgon2();
  const horloge = new HorlogeSysteme();
  const ids = new GenerateurUuid();
  const opaques = new FabriqueJetonOpaqueCrypto();
  const emetteur = await EmetteurJwtRs256.creer({ issuer: "auth-service", audience: "retrait-service" }, horloge);
  const delivreur = new DelivreurRefresh(refresh, opaques, ids, horloge);
  return construireApp(
    {
      inscrire: new Inscrire(utilisateurs, hacheur, ids, new RolesParConfiguration(process.env.ROLES_ADMIN)),
      connecter: new Connexion(utilisateurs, hacheur, emetteur, delivreur, ids),
      rafraichir: new Rafraichir(utilisateurs, refresh, opaques, emetteur, delivreur, horloge),
      deconnexion: new Deconnexion(refresh, opaques, horloge),
    },
    emetteur,
  );
}