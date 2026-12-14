import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { Commande, StatutCommande } from "../../src/domain/Entities/Commande";
import { CreneauRetrait } from "../../src/domain/Entities/CreneauRetrait";
import { Produit } from "../../src/domain/Entities/Produit";
import { Utilisateur } from "../../src/domain/Entities/Utilisateur";
import { TransitionStatutCommandeError } from "../../src/domain/Exception/ExceptionList";
import { CreneauHoraire } from "../../src/domain/ValueObject/CreneauHoraire";
import { CommandeRepositoryPostgres } from "../../src/infrastructure/postgres/commande-repository-postgres";
import { CreneauRepositoryPostgres } from "../../src/infrastructure/postgres/creneau-repository-postgres";
import { ProduitRepositoryPostgres } from "../../src/infrastructure/postgres/produit-repository-postgres";
import { UtilisateurRepositoryPostgres } from "../../src/infrastructure/postgres/utilisateur-repository-postgres";

// Prérequis : `docker compose up -d postgres` à la racine du dépôt (base "metier", schéma db/schema.sql).
const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL ?? "postgres://app:app@localhost:5432/metier",
    max: 5,
});
const produits = new ProduitRepositoryPostgres(pool);
const utilisateurs = new UtilisateurRepositoryPostgres(pool);
const creneaux = new CreneauRepositoryPostgres(pool);
const commandes = new CommandeRepositoryPostgres(pool);

beforeEach(async () => {
    await pool.query("TRUNCATE commandes, creneau_reservations, creneaux_retrait, produits, utilisateurs");
});

afterAll(async () => {
    await pool.end();
});

// Une commande a besoin d'un utilisateur, d'un produit et d'un créneau existants (clés étrangères).
async function preparerCommande(): Promise<Commande> {
    const u = new Utilisateur(randomUUID(), "Ada", "Lovelace", "ada@exemple.fr");
    const p = new Produit(randomUUID(), "Salade", 850);
    const c = new CreneauRetrait(
        randomUUID(),
        new CreneauHoraire(new Date("2026-12-15T11:30:00Z"), new Date("2026-12-15T12:00:00Z")),
        10,
    );
    await utilisateurs.enregistrerUtilisateur(u);
    await produits.enregistrerProduit(p);
    await creneaux.enregistrerCreneau(c);
    const commande = new Commande(randomUUID(), u.id, p.id, c.id);
    await commandes.enregistrerCommande(commande);
    return commande;
}

describe("ProduitRepositoryPostgres", () => {
    it("enregistre, modifie puis relit un produit", async () => {
        const p = new Produit(randomUUID(), "Salade", 850);
        await produits.enregistrerProduit(p);
        p.changerPrix(900);
        await produits.enregistrerProduit(p);

        const relu = await produits.trouverProduit(p.id);
        expect(relu?.produitNom).toBe("Salade");
        expect(relu?.prix).toBe(900);
        expect(await produits.trouverProduit(randomUUID())).toBeNull();
    });

    it("liste par nom avec le total", async () => {
        await produits.enregistrerProduit(new Produit(randomUUID(), "Wrap", 700));
        await produits.enregistrerProduit(new Produit(randomUUID(), "Bowl", 1100));

        const page = await produits.listerProduits(1, 0);
        expect(page.total).toBe(2);
        expect(page.elements.map((p) => p.produitNom)).toEqual(["Bowl"]);
    });
});

describe("UtilisateurRepositoryPostgres", () => {
    it("enregistre puis relit un utilisateur", async () => {
        const u = new Utilisateur(randomUUID(), "Ada", "Lovelace", "Ada@Exemple.fr");
        await utilisateurs.enregistrerUtilisateur(u);

        const relu = await utilisateurs.trouverUtilisateur(u.id);
        expect(relu).toMatchObject({ id: u.id, prenom: "Ada", nom: "Lovelace", email: "ada@exemple.fr" });
    });

    it("refuse deux utilisateurs avec le même email", async () => {
        await utilisateurs.enregistrerUtilisateur(new Utilisateur(randomUUID(), "Ada", "Lovelace", "ada@exemple.fr"));
        await expect(
            utilisateurs.enregistrerUtilisateur(new Utilisateur(randomUUID(), "Autre", "Personne", "ada@exemple.fr")),
        ).rejects.toThrow(/uq_utilisateurs_email/);
    });
});

describe("CommandeRepositoryPostgres", () => {
    it("enregistre puis relit une commande", async () => {
        const commande = await preparerCommande();

        const relue = await commandes.trouverCommande(commande.id);
        expect(relue).toMatchObject({
            id: commande.id,
            utilisateurId: commande.utilisateurId,
            produitId: commande.produitId,
            creneauId: commande.creneauId,
            statut: StatutCommande.EN_ATTENTE,
        });
    });

    it("refuse une commande qui référence un produit inexistant", async () => {
        const commande = await preparerCommande();
        const orpheline = new Commande(randomUUID(), commande.utilisateurId, randomUUID(), commande.creneauId);
        await expect(commandes.enregistrerCommande(orpheline)).rejects.toThrow(/foreign key/);
    });

    it("filtre la liste par statut", async () => {
        const commande = await preparerCommande();
        await commandes.modifierCommande(commande.id, (c) => c.marquerPrete());

        expect((await commandes.listerCommandes({ statut: StatutCommande.PRET }, 20, 0)).total).toBe(1);
        expect((await commandes.listerCommandes({ statut: StatutCommande.EN_ATTENTE }, 20, 0)).total).toBe(0);
        expect((await commandes.listerCommandes({ creneauId: commande.creneauId }, 20, 0)).total).toBe(1);
    });

    it("refuse le second de deux changements de statut concurrents", async () => {
        const commande = await preparerCommande();

        const resultats = await Promise.allSettled([
            commandes.modifierCommande(commande.id, (c) => c.marquerPrete()),
            commandes.modifierCommande(commande.id, (c) => c.annuler()),
        ]);

        const echecs = resultats.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        expect(echecs).toHaveLength(1);
        expect(echecs[0].reason).toBeInstanceOf(TransitionStatutCommandeError);
    });
});