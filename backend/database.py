import os

from sqlmodel import create_engine, SQLModel, Session

sqlite_file_name = "M4I.db"
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sqlite_file_path = os.path.join(BASE_DIR, sqlite_file_name)
database_url = f"sqlite:///{sqlite_file_path}"
# TODO: SQLite does not enforce foreign keys by default. Without `PRAGMA foreign_keys = ON` (e.g. via a
# connect-event listener on this engine), orphan FK inserts succeed silently and router 409 handlers only
# catch UniqueConstraint violations, not FK violations. Tracked in push-review-backend-consolidation Review 3.
engine = create_engine(database_url, echo=os.getenv("SQL_ECHO", "").lower() in {"1", "true", "yes", "on"})


def create_db_and_tables():
    SQLModel.metadata.create_all(engine)


def get_session():
    with Session(engine) as session:
        yield session
