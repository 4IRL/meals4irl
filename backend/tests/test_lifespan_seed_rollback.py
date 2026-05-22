import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine, select
from sqlmodel.pool import StaticPool

from app import app
from database import enable_sqlite_foreign_keys
from models import Ingredient


def test_lifespan_seed_rollback_leaves_tables_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    # Drives the real lifespan against an in-memory engine, forces the seed branch to
    # run (overriding the conftest's autouse needs_seed stub), and replaces the first
    # seeder with one that adds an FK-free canary row, flushes it to the DB connection,
    # then raises. The lifespan's try/except must rollback the flushed canary, leaving
    # every table empty — proving DB-level rollback semantics (not just unit-of-work
    # discard). The first seeder is the substitution target so the canary is the only
    # row flushed, sidestepping FK-ordering complications between subsequent seeders.
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    enable_sqlite_foreign_keys(test_engine)
    SQLModel.metadata.create_all(test_engine)

    def failing_seeder(session: Session) -> None:
        session.add(Ingredient(name="rollback_canary"))
        session.flush()
        raise RuntimeError("simulated seed failure")

    monkeypatch.setattr("app.engine", test_engine)
    monkeypatch.setattr("app.create_db_and_tables", lambda: None)
    monkeypatch.setattr("app.needs_seed", lambda _session: True)
    monkeypatch.setattr("app.instantiate_db_ingredients", failing_seeder)

    with pytest.raises(RuntimeError, match="simulated seed failure"):
        with TestClient(app):
            pass

    with Session(test_engine) as verify:
        assert verify.exec(select(Ingredient)).first() is None
