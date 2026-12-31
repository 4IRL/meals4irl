from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import update
from sqlmodel import Session, select

from database import get_session
from models.daily_note import DailyNote, DailyNoteCreate, DailyNotePublic, DailyNoteSet, DailyNoteUpdate
from routers._utils import apply_update
from services.spent_saves import is_spent, spend

router = APIRouter(tags=["daily_notes"])


def _lock_for_write(session: Session) -> None:
    """Take SQLite's write lock before anything is read.

    Every write here starts with it, so two devices run one after the other and the second sees
    what the first stored. That is what keeps one note per date: the table has no unique `day`.
    An UPDATE takes the lock also when it matches no row, and id 0 never exists.
    """
    session.connection().execute(update(DailyNote).where(DailyNote.id == 0).values(notes=DailyNote.notes))


def _note_of_day(session: Session, day: date) -> DailyNote | None:
    return session.exec(select(DailyNote).where(DailyNote.day == day).order_by(DailyNote.id)).first()


def _get_note(session: Session, daily_note_id: int) -> DailyNote:
    note = session.get(DailyNote, daily_note_id)
    if not note:
        raise HTTPException(status_code=404, detail="Daily note not found.")
    return note


def _store(session: Session, note: DailyNote) -> DailyNote:
    session.add(note)
    session.commit()
    session.refresh(note)
    return note


@router.get("/daily_notes/", response_model=list[DailyNotePublic])
def read_daily_notes(
    *,
    start_date: date | None = Query(default=None),
    session: Session = Depends(get_session),
):
    """All notes, or those of the seven days from `start_date`."""
    stmt = select(DailyNote).order_by(DailyNote.day)
    if start_date:
        stmt = stmt.where(DailyNote.day >= start_date).where(DailyNote.day < start_date + timedelta(days=7))
    return session.exec(stmt).all()


@router.get("/daily_note/by_day/{day}", response_model=DailyNotePublic)
def read_daily_note_by_day(*, session: Session = Depends(get_session), day: date):
    note = _note_of_day(session, day)
    if not note:
        raise HTTPException(status_code=404, detail="Daily note not found.")
    return note


@router.put("/daily_note/by_day/{day}", response_model=DailyNotePublic | None)
def set_daily_note(*, session: Session = Depends(get_session), day: date, note_data: DailyNoteSet):
    """Make `notes` the note of `day` (`DailyNoteSet`). Answers the note, or null when there is none."""
    _lock_for_write(session)
    # Before any check below: also when this save is refused, the client has given up the others.
    spend(note_data.withdraws)
    was_spent = is_spent(note_data.saveId)
    spend([note_data.saveId])

    note = _note_of_day(session, day)
    current = note.notes if note else None
    wanted = note_data.notes or None
    if current == wanted:
        # Also the second copy of a save whose answer was lost.
        return note
    if was_spent:
        # Not a 4xx: that would say nothing was saved, but the first copy may have been.
        raise HTTPException(status_code=503, detail="This save was already received or given up.")
    if current != note_data.shown:
        raise HTTPException(status_code=409, detail="The note was changed since it was read.")
    if wanted is None:
        session.delete(note)
        session.commit()
        return None
    note = note or DailyNote(day=day)
    note.notes = wanted
    return _store(session, note)


@router.post("/daily_note", response_model=DailyNotePublic)
def create_daily_note(*, session: Session = Depends(get_session), daily_note: DailyNoteCreate):
    _lock_for_write(session)
    if _note_of_day(session, daily_note.day):
        raise HTTPException(status_code=409, detail="This date already has a note.")
    return _store(session, DailyNote.model_validate(daily_note))


@router.get("/daily_note/{daily_note_id}", response_model=DailyNotePublic)
def read_daily_note(*, session: Session = Depends(get_session), daily_note_id: int):
    return _get_note(session, daily_note_id)


@router.put("/daily_note/{daily_note_id}", response_model=DailyNotePublic)
def update_daily_note(
    *,
    session: Session = Depends(get_session),
    daily_note_id: int,
    daily_note_data: DailyNoteUpdate,
):
    _lock_for_write(session)
    note = _get_note(session, daily_note_id)
    apply_update(note, daily_note_data)
    return _store(session, note)


@router.delete("/daily_note/{daily_note_id}", response_model=DailyNotePublic)
def delete_daily_note(*, session: Session = Depends(get_session), daily_note_id: int):
    _lock_for_write(session)
    note = _get_note(session, daily_note_id)
    session.delete(note)
    session.commit()
    return note
