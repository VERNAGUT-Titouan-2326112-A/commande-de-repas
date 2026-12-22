import Fastify, { type FastifyInstance } from "fastify";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { Connexion, Deconnexion, Inscrire, Rafraichir, Session } from "../../application/cas-usage";
import {
  EmailDejaUtilise,
  EmailInvalide,
  ErreurAuth,
  IdentifiantsInvalides,
  RefreshInvalide,
  ReutilisationDetectee,
} from "../../domain/modele";

export interface CasUsageAuth {
  inscrire: Inscrire;
  connecter: Connexion;
  rafraichir: Rafraichir;
  deconnexion: Deconnexion;
}

export interface FournisseurJwks {
  jwks(): { keys: object[] };
}

const Identifiants = z.object({
  email: z.string().trim().min(3).max(254),
  motDePasse: z.string().min(12).max(128),
});

const IdentifiantsConnexion = z.object({
  email: z.string().trim().min(1).max(254),
  motDePasse: z.string().min(1).max(128),
}).strict();

const CorpsRefresh = z.object({ refreshToken: z.string().min(1).max(200) }).strict();
const TYPE_BASE = "https://exemple.fr/problemes/";
const STATUTS = new Map<Function, number>([
  [EmailInvalide, 422],
  [EmailDejaUtilise, 409],
  [IdentifiantsInvalides, 401], // ← AJOUT 2
  [RefreshInvalide, 401],
  [ReutilisationDetectee, 401],
]);
const CONTRAT = fileURLToPath(new URL("../../../openapi.yaml", import.meta.url));

class EntreeInvalide extends Error {
  constructor(readonly erreurs: { champ: string; message: string }[]) { super("Entrée invalide"); }
}

function valider<T>(schema: z.ZodType<T>, donnees: unknown): T {
  const r = schema.safeParse(donnees);
  if (!r.success) throw new EntreeInvalide(r.error.issues.map((i) => ({ champ: i.path.join("."), message: i.message })));
  return r.data;
}

function versReponse(s: Session) {
  return { jetonAcces: s.acces.valeur, typeJeton: "Bearer", expireDans: s.acces.expireDansSecondes, refreshToken: s.refreshToken };
}

export async function construireApp(cas: CasUsageAuth, cles: FournisseurJwks): Promise<FastifyInstance> {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });
  await app.register(swagger, { mode: "static", specification: { path: CONTRAT, baseDir: "" } });
  await app.register(swaggerUi, { routePrefix: "/docs" });

  // Erreurs au format Problem Details (RFC 9457).
  app.setErrorHandler((erreur: Error & { statusCode?: number }, req, reply) => {
    const probleme =
        erreur instanceof EntreeInvalide
            ? { type: `${TYPE_BASE}entree-invalide`, title: erreur.message, status: 400, erreurs: erreur.erreurs }
            : erreur instanceof ErreurAuth
                ? { type: TYPE_BASE + erreur.code, title: erreur.message, status: STATUTS.get(erreur.constructor) ?? 400 }
                : erreur.statusCode && erreur.statusCode < 500
                    ? { type: `${TYPE_BASE}requete-invalide`, title: erreur.message, status: erreur.statusCode }
                    : (req.log.error(erreur), { type: `${TYPE_BASE}erreur-interne`, title: "Erreur interne", status: 500 });
    return reply.code(probleme.status).type("application/problem+json").send({ ...probleme, instance: req.url });
  });

  app.get("/sante", async () => ({ statut: "ok" }));

  app.post("/auth/inscription", async (req, reply) => {
    const u = await cas.inscrire.executer(valider(Identifiants, req.body));
    return reply.code(201).send({ id: u.id, email: u.email.valeur, role: u.role });
  });

  app.post("/auth/connexion", async (req, reply) => {
    const session = await cas.connecter.executer(valider(IdentifiantsConnexion, req.body));
    reply.header("Cache-Control", "no-store");
    return versReponse(session);
  });

  app.post("/auth/rafraichissement", async (req, reply) => {
    const { refreshToken } = valider(CorpsRefresh, req.body);
    reply.header("Cache-Control", "no-store");
    return versReponse(await cas.rafraichir.executer(refreshToken));
  });

  app.post("/auth/deconnexion", async (req, reply) => {
    const { refreshToken } = valider(CorpsRefresh, req.body);
    await cas.deconnexion.executer(refreshToken);
    return reply.code(204).send();
  });

  app.get("/.well-known/jwks.json", async () => cles.jwks());

  return app;
}