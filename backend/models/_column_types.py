"""Shared SQLAlchemy column-type helpers for enum-typed unit fields."""
from enum import Enum

from sqlalchemy import Enum as SAEnum


def values_stored_enum(*enum_classes: type[Enum]) -> SAEnum:
    """SQLAlchemy Enum column type that stores member *values* ('g'), not names ('GRAMS').

    SQLAlchemy's Enum defaults to persisting member names, which would mismatch
    both the live M4I.db rows (migrated to hold enum values by
    scripts/migrate_unit_strings.py) and the wire contract the frontend already
    speaks.

    With a single enum class, ``values_callable`` flips storage to the values
    themselves and result rows come back as enum members. With multiple classes
    (a union-typed field like containerUnit's mass|volume|count|packaging),
    sqlalchemy.Enum cannot wrap the union directly, so the combined member values are passed as
    plain strings — binds still accept both strings and str-mixin enum members
    (they hash/compare equal to their values), the vocabulary check is identical,
    and result rows come back as plain value strings that the models' Pydantic
    enum typing re-validates into members at the API boundary.

    Read-side failure mode: a stored value outside the vocabulary (an
    unmigrated legacy row or a hand-edited one) raises a LookupError in the
    SAEnum result processor at read time, surfacing as a 500. This is why
    scripts/migrate_unit_strings.py must run before the backend starts against
    a pre-migration DB.

    DB-level enforcement: none, on any database. sqlalchemy.Enum emits no SQL
    CHECK constraint by default (``create_constraint`` has defaulted to False
    since SQLAlchemy 1.4), so freshly created ``create_all`` tables, the
    in-memory test DB, and the live ``M4I.db`` alike store these columns as
    plain VARCHAR. Vocabulary enforcement is ORM/API-layer only — Pydantic
    validation plus the bind/result processing described above — and direct
    SQL writes (CLI tools, hand edits) bypass it entirely, surfacing only as
    the read-time LookupError.
    """
    if not enum_classes:
        raise ValueError("values_stored_enum requires at least one enum class")
    if len(enum_classes) == 1:
        return SAEnum(
            enum_classes[0],
            values_callable=lambda members: [member.value for member in members],
        )
    combined_values = [
        member.value for enum_class in enum_classes for member in enum_class
    ]
    if len(combined_values) != len(set(combined_values)):
        raise ValueError(
            "values_stored_enum: overlapping member values across "
            f"{[enum_class.__name__ for enum_class in enum_classes]}"
        )
    # validate_strings guards direct-Session writes (scripts, seeds): a plain
    # string outside the combined vocabulary raises at bind time instead of
    # slipping past the Pydantic layer that guards the API paths.
    return SAEnum(*combined_values, validate_strings=True)
