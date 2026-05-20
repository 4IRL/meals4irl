import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from app import app
from database import enable_sqlite_foreign_keys, get_session


@pytest.fixture(autouse=True)
def _skip_file_engine_bootstrap(monkeypatch: pytest.MonkeyPatch) -> None:
    # TestClient(app) triggers the FastAPI lifespan, which would otherwise create
    # M4I.db on the file engine and run the seed-predicate query against it. Test
    # CRUD uses the in-memory engine via the get_session override, so the file
    # engine is unused — patching both call sites avoids a stray M4I.db side effect
    # on every test run.
    monkeypatch.setattr("app.create_db_and_tables", lambda: None)
    monkeypatch.setattr("app.needs_seed", lambda _session: False)


@pytest.fixture(name="session")
def session_fixture():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    enable_sqlite_foreign_keys(engine)
    SQLModel.metadata.create_all(engine)
    try:
        with Session(engine) as session:
            yield session
    finally:
        engine.dispose()


@pytest.fixture(name="client")
def client_fixture(session: Session):
    def get_session_override():
        yield session

    app.dependency_overrides[get_session] = get_session_override
    client = TestClient(app)
    yield client
    app.dependency_overrides.pop(get_session, None)
