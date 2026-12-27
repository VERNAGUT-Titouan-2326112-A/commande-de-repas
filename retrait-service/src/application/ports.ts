import type { Commande, StatutCommande } from "../domain/Entities/Commande";
import type { CreneauRetrait } from "../domain/Entities/CreneauRetrait";
import type { Produit } from "../domain/Entities/Produit";
import type { Utilisateur } from "../domain/Entities/Utilisateur";
import type { CommandeReservee, CreneauOuvert, Evenement } from "./evenement";

// Une page d'éléments et le nombre total d'éléments de la collection (pagination par offset).
export interface Page<T> {
    elements: T[];
    total: number;
}

export interface CreneauRepository {
    trouverCreneau(creneauId: string): Promise<CreneauRetrait | null>;

    enregistrerCreneau(creneau: CreneauRetrait): Promise<void>;

    listerCreneaux(
        limite: number,
        decalage: number
    ): Promise<{ elements: CreneauRetrait[]; total: number }>;

    // Lit le créneau, applique `modifier` puis enregistre, sans qu'une autre écriture
    // sur ce créneau puisse s'intercaler (verrou de la ligne en base).
    // Renvoie null si le créneau n'existe pas ; une erreur levée par `modifier` annule tout.
    modifierCreneau(
        creneauId: string,
        modifier: (creneau: CreneauRetrait) => void
    ): Promise<CreneauRetrait | null>;
}

export interface ProduitRepository {
    trouverProduit(produitId: string): Promise<Produit | null>;
    enregistrerProduit(produit: Produit): Promise<void>;
    // Triés par nom puis par identifiant (voir le contrat).
    listerProduits(limite: number, decalage: number): Promise<Page<Produit>>;
}

export interface UtilisateurRepository {
    trouverUtilisateur(utilisateurId: string): Promise<Utilisateur | null>;
    enregistrerUtilisateur(utilisateur: Utilisateur): Promise<void>;
    // Triés par nom, prénom puis identifiant (voir le contrat).
    listerUtilisateurs(limite: number, decalage: number): Promise<Page<Utilisateur>>;
}

// Filtres facultatifs de GET /commandes, combinés par un ET logique.
export interface FiltreCommandes {
    statut?: StatutCommande;
    utilisateurId?: string;
    creneauId?: string;
}

export interface CommandeRepository {
    trouverCommande(commandeId: string): Promise<Commande | null>;
    enregistrerCommande(commande: Commande): Promise<void>;
    // Triées par identifiant (voir le contrat).
    listerCommandes(filtre: FiltreCommandes, limite: number, decalage: number): Promise<Page<Commande>>;
    // Même garantie que modifierCreneau : deux changements de statut simultanés ne s'écrasent pas.
    modifierCommande(
        commandeId: string,
        modifier: (commande: Commande) => void
    ): Promise<Commande | null>;
}

export type Role = "membre" | "admin";

export interface Demandeur {
    id: string;
    role: Role;
}

export interface GenerateurId {
    nouveau(): string;
}

export interface Horloge {
    maintenant(): Date;
}

export interface PublieurEvenements<E extends Evenement = CommandeReservee | CreneauOuvert> {
    publier(evenement: E): Promise<void>;
}