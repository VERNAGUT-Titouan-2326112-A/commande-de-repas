import pg from "pg";
import { Connexion, Inscrire } from "./application/cas-usage";                        // ← + Connexion
import { HacheurArgon2 } from "./infrastructure/crypto/argon2";
import { EmetteurJwtRs256 } from "./infrastructure/crypto/jwt";                         // ← nouveau
import { construireApp } from "./infrastructure/http/app";
import { UtilisateurRepositoryPostgres } from "./infrastructure/postgres/repositories-postgres";
import { GenerateurUuid, HorlogeSysteme, RolesParConfiguration } from "./infrastructure/systeme/systeme"; // ← + HorlogeSysteme

// Composition root du service d'authentification.
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const utilisateurs = new UtilisateurRepositoryPostgres(pool);
const hacheur = new HacheurArgon2(); // un seul hacheur, partagé par l'inscription et la connexion

// Paire de clés RS256 générée ici, une seule fois par démarrage du service.
const emetteur = await EmetteurJwtRs256.creer(
    {
      issuer: process.env.JWT_ISSUER ?? "http://auth-service:3001",
      audience: process.env.JWT_AUDIENCE ?? "retrait-service",
    },
    new HorlogeSysteme(),
);

const app = await construireApp(
    {
      inscrire: new Inscrire(utilisateurs, hacheur, new GenerateurUuid(), new RolesParConfiguration(process.env.ROLES_ADMIN)),
      connecter: new Connexion(utilisateurs, hacheur, emetteur),
    },
    emetteur, // 2e paramètre : fournit le JWKS à la route /.well-known/jwks.json
);

await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 3001) });