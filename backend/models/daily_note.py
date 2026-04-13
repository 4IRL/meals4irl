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
