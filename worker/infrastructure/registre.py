import asyncpg


# Adapter PostgreSQL du port RegistreTraitements (table créée par retrait-service/db/schema.sql).
class RegistrePostgres:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    async def est_traite(self, id_evenement: str) -> bool:
        return await self._pool.fetchval(
            "SELECT EXISTS (SELECT 1 FROM traitements_idem_w5 WHERE id_evenement = $1)", id_evenement
        )

    async def marquer_traite(self, id_evenement: str) -> None:
        # ON CONFLICT : un second marquage du même événement ne provoque pas d'erreur.
        await self._pool.execute(
            "INSERT INTO traitements_idem_w5 (id_evenement) VALUES ($1) ON CONFLICT DO NOTHING", id_evenement
        )


# Même port en mémoire, pour les tests sans base.
class RegistreMemoire:
    def __init__(self) -> None:
        self._traites: set[str] = set()

    async def est_traite(self, id_evenement: str) -> bool:
        return id_evenement in self._traites

    async def marquer_traite(self, id_evenement: str) -> None:
        self._traites.add(id_evenement)
