import os
from collections.abc import Mapping

from sqlalchemy import Engine, event
from sqlmodel import create_engine, SQLModel, Session


def enable_sqlite_foreign_keys(target_engine: Engine) -> None:
    """Attach a connect-listener that runs `PRAGMA foreign_keys = ON` per connection.

    SQLite ships with FK enforcement off by default; this brings the engine up to standard
    behavior so orphan FK inserts raise IntegrityError at commit time (caught by router 409
    handlers). Reusable so test fixtures can apply the same listener to their own engines.
    """
    @event.listens_for(target_engine, "connect")
    def _set_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys = ON")
        cursor.close()


DB_PATH_ENV_VAR = "M4I_DB_PATH"
sqlite_file_name = "M4I.db"
BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def resolve_sqlite_path(env: Mapping[str, str] = os.environ) -> str:
    # M4I_DB_PATH points the backend at another SQLite file (the Playwright
    # suite's throwaway database). Unset or blank means the live backend/M4I.db.
    override = env.get(DB_PATH_ENV_VAR, "").strip()
    if not override:
        return os.path.join(BASE_DIR, sqlite_file_name)
    return os.path.abspath(override)


sqlite_file_path = resolve_sqlite_path()
database_url = f"sqlite:///{sqlite_file_path}"
# SQL_ECHO is a developer-only flag — never set it in a shared/deployed environment (echoes every query, including raw FK/PK values, to stdout).
engine = create_engine(database_url, echo=os.getenv("SQL_ECHO", "").lower() in {"1", "true", "yes", "on"})
enable_sqlite_foreign_keys(engine)


def create_db_and_tables():
    SQLModel.metadata.create_all(engine)


def get_session():
    with Session(engine) as session:
        yield session
