"""Shared Pydantic field validators for SQLModel models."""
import math


def reject_non_finite(value: float | None) -> float | None:
    """Reject inf/-inf/NaN: inf would commit and then break JSON serialization
    on every later read, and NaN would be stored silently as NULL."""
    if value is not None and not math.isfinite(value):
        raise ValueError("must be a finite number")
    return value
