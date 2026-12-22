import pg from "pg";
import { Connexion, Deconnexion, DelivreurRefresh, Inscrire, Rafraichir } from "./application/cas-usage";
import { HacheurArgon2 } from "./infrastructure/crypto/argon2";
import { FabriqueJetonOpaqueCrypto } from "./infrastructure/crypto/jeton-opaque";
import { EmetteurJwtRs256 } from "./infrastructure/crypto/jwt";
import { construireApp } from "./infrastructure/http/app";
import { RefreshTokenRepositoryPostgres } from "./infrastructure/postgres/refresh-token-repository-postgres";
import { UtilisateurRepositoryPostgres } from "./infrastructure/postgres/repositories-postgres";
import { GenerateurUuid, HorlogeSysteme, RolesParConfiguration } from "./infrastructure/systeme/systeme";

// Composition root du service d'authentification.
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
pool.on("error", (erreur) => console.error("Connexion PostgreSQL perdue", erreur));

const utilisateurs = new UtilisateurRepositoryPostgres(pool);
const refresh = new RefreshTokenRepositoryPostgres(pool);
const hacheur = new HacheurArgon2();
const horloge = new HorlogeSysteme();
const ids = new GenerateurUuid();
const opaques = new FabriqueJetonOpaqueCrypto();

// Paire de clés RS256 générée au démarrage : un redémarrage change le kid.
const emetteur = await EmetteurJwtRs256.creer(
  {
    issuer: process.env.JWT_ISSUER ?? "http://auth-service:3001",
    audience: process.env.JWT_AUDIENCE ?? "retrait-service",
  },
  horloge,
);
const delivreur = new DelivreurRefresh(refresh, opaques, ids, horloge);

const app = await construireApp(
  {
    inscrire: new Inscrire(utilisateurs, hacheur, ids, new RolesParConfiguration(process.env.ROLES_ADMIN)),
    connecter: new Connexion(utilisateurs, hacheur, emetteur, delivreur, ids),
    rafraichir: new Rafraichir(utilisateurs, refresh, opaques, emetteur, delivreur, horloge),
    deconnexion: new Deconnexion(refresh, opaques, horloge),
  },
  emetteur,
);

await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 3001) });