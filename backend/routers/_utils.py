from sqlalchemy.exc import IntegrityError
from sqlmodel import SQLModel


def apply_update(db_obj: SQLModel, update_data: SQLModel, *, exclude: frozenset[str] = frozenset()) -> None:
    """Apply only the explicitly set fields of `update_data` onto `db_obj` (PUT partial-update semantics).

    Fields named in `exclude` are request-only and are never set on `db_obj`.
    """
    for key, value in update_data.model_dump(exclude_unset=True, exclude=exclude).items():
        setattr(db_obj, key, value)


def is_fk_violation(exc: IntegrityError) -> bool:
    """Inspect the driver message to tell an FK violation apart from other IntegrityErrors (e.g. UNIQUE)."""
    return "FOREIGN KEY" in str(exc.orig).upper()
