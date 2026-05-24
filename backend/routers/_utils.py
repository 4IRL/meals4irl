from sqlmodel import SQLModel


def apply_update(db_obj: SQLModel, update_data: SQLModel) -> None:
    """Apply only the explicitly set fields of `update_data` onto `db_obj` (PUT partial-update semantics)."""
    for key, value in update_data.model_dump(exclude_unset=True).items():
        setattr(db_obj, key, value)
