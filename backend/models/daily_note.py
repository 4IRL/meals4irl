"""One free-text note per calendar date, shown in that day's cell of the meal planner.

Purpose: help users sanity-check meal-plan feasibility against the day's real-life
context. For example, a note like "soccer practice" lets the user notice that a
high-effort recipe assigned to the same day may not be feasible, and pivot to
something simpler before the day arrives.

Notes are the household's, not one user's. The table has no unique `day`: `routers/daily_notes.py`
keeps one note per date by reading and writing under SQLite's write lock.
"""
from datetime import date
from typing import Annotated

from annotated_types import Len
from pydantic import ConfigDict, StringConstraints
from sqlmodel import Field, SQLModel

from models.recipe import SaveId

Notes = Annotated[str, StringConstraints(strip_whitespace=True)]
FilledNotes = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class DailyNoteBase(SQLModel):
    day: date | None = None
    notes: str | None = None


class DailyNote(DailyNoteBase, table=True):
    id: int | None = Field(default=None, primary_key=True)


class DailyNoteCreate(SQLModel):
    day: date
    notes: FilledNotes


class DailyNoteUpdate(SQLModel):
    # A note never moves to another date, which may have its own; a `day` is refused, not ignored.
    model_config = ConfigDict(extra="forbid")

    notes: FilledNotes


class DailyNoteSet(SQLModel):
    """What a date's note should be: `notes`, blank for none.

    `shown` is the note the user started from, exactly as read (None: there was none). The save is
    refused if the date holds anything else by then, unless that is already `notes`, so sending a
    save again is harmless.
    `withdraws` names earlier saves of this client that got no answer: any that arrives later is
    refused (`services/spent_saves.py`).
    """

    notes: Notes
    shown: str | None
    saveId: SaveId
    withdraws: Annotated[list[SaveId], Len(max_length=200)] = Field(default_factory=list)


class DailyNotePublic(DailyNoteBase):
    id: int
