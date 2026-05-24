"""Per-day free-form note shown alongside that day's MealPlan entries.

Purpose: help users sanity-check meal-plan feasibility against the day's real-life
context. For example, a note like "soccer practice" lets the user notice that a
high-effort recipe assigned to the same day may not be feasible, and pivot to
something simpler before the day arrives.

The router for this model is intentionally deferred — the table exists so the
schema is stable, but the CRUD surface will be added when the UI is built.
"""
from datetime import date

from sqlmodel import Field, SQLModel


class DailyNoteBase(SQLModel):
    day: date | None = None
    notes: str | None = None


class DailyNote(DailyNoteBase, table=True):
    id: int | None = Field(default=None, primary_key=True)


class DailyNoteCreate(DailyNoteBase):
    pass


class DailyNotePublic(DailyNoteBase):
    id: int
