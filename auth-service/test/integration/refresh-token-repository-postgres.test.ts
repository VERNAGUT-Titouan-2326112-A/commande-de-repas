import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { RefreshTokenRepositoryPostgres } from "../../src/infrastructure/postgres/refresh-token-repository-postgres";

// Prérequis : `docker compose up -d postgres` à la racine du dépôt (base "auth", schéma db/schema.sql).
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? "postgres://app:app@localhost:5432/auth",
  max: 10, // plusieurs connexions : il en faut au moins deux pour des écritures vraiment simultanées
});
const repo = new RefreshTokenRepositoryPostgres(pool);
const UTILISATEUR = randomUUID();

beforeEach(async () => {
  await pool.query("TRUNCATE refresh_tokens, utilisateurs CASCADE");
  await pool.query(
    "INSERT INTO utilisateurs (id, email, hash_mot_de_passe, role) VALUES ($1, 'ada@exemple.fr', 'x', 'membre')",
    [UTILISATEUR],
  );
});

afterAll(async () => {
  await pool.end();
});

function jeton(famille = randomUUID()) {
  return {
    id: randomUUID(),
    famille,
    utilisateurId: UTILISATEUR,
    empreinte: randomUUID().replaceAll("-", "").padEnd(64, "0"),
    expireLe: new Date(Date.now() + 60_000),
    utiliseLe: null,
    revoqueLe: null,
  };
}

describe("RefreshTokenRepositoryPostgres", () => {
  it("deux marquages simultanés du même refresh token : un seul est accepté", async () => {
    const j = jeton();
    await repo.enregistrer(j);

    const resultats = await Promise.all(Array.from({ length: 10 }, () => repo.marquerUtilise(j.id, new Date())));

    expect(resultats.filter(Boolean)).toHaveLength(1);
    expect((await repo.parEmpreinte(j.empreinte))!.utiliseLe).not.toBeNull();
  });

  it("revoquerFamille ne révoque que la famille donnée", async () => {
    const famille = randomUUID();
    const a = jeton(famille), b = jeton(famille), autre = jeton();
    for (const j of [a, b, autre]) await repo.enregistrer(j);

    await repo.revoquerFamille(famille, new Date());

    expect((await repo.parEmpreinte(a.empreinte))!.revoqueLe).not.toBeNull();
    expect((await repo.parEmpreinte(b.empreinte))!.revoqueLe).not.toBeNull();
    expect((await repo.parEmpreinte(autre.empreinte))!.revoqueLe).toBeNull();
  });
});