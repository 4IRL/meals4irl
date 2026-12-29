import os
import sqlite3
from collections.abc import Mapping
from contextlib import closing
from urllib.parse import quote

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
REQUIRE_DB_ENV_VAR = "M4I_REQUIRE_DB"
TRUTHY = {"1", "true", "yes", "on"}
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
engine = create_engine(database_url, echo=os.getenv("SQL_ECHO", "").lower() in TRUTHY)
enable_sqlite_foreign_keys(engine)


class DatabaseMissingError(RuntimeError):
    """The deployed app was started without the household's database."""


def ensure_required_database(db_path: str = sqlite_file_path, env: Mapping[str, str] = os.environ) -> None:
    """With M4I_REQUIRE_DB set (the container image sets it), raise unless `db_path` holds data.

    SQLite creates a missing file on connect and the lifespan then seeds it, so a wrong
    path or an unmounted folder would show sample data that looks like lost data. Opens the
    file read-only, so a refused start leaves nothing behind.
    """
    if env.get(REQUIRE_DB_ENV_VAR, "").strip().lower() not in TRUTHY:
        return
    advice = "Refusing to start: check the mounted folder and M4I_DB_PATH (README, \"Deployment\")."
    if not os.path.isfile(db_path):
        raise DatabaseMissingError(f"No database at {db_path}. {advice}")
    try:
        with closing(sqlite3.connect(f"file:{quote(db_path)}?mode=ro", uri=True)) as connection:
            has_data = connection.execute("SELECT 1 FROM ingredient LIMIT 1").fetchone() is not None
    except sqlite3.Error as error:
        raise DatabaseMissingError(f"{db_path} is not a usable meals4irl database ({error}). {advice}") from error
    if not has_data:
        raise DatabaseMissingError(f"The database at {db_path} is empty. {advice}")


def create_db_and_tables():
    SQLModel.metadata.create_all(engine)


def get_session():
    with Session(engine) as session:
        yield session
