from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from database import get_session
from models.pantry import PantryItem
from models.room import Room, RoomCreate, RoomPublic, RoomUpdate
from routers._utils import apply_update

router = APIRouter(tags=["rooms"])


def _creates_cycle(session: Session, room_id: int, new_parent_id: int) -> bool:
    """Walk the parent chain upward from `new_parent_id`; a cycle exists if the
    walk reaches `room_id` (includes direct self-parenting). A visited-set guards
    against walking a pre-existing corrupt cycle forever — attaching to one is
    rejected too, since the chain never terminates at a root.

    Note: this check-then-write is not concurrency-safe (two overlapping PUTs
    could persist a cycle), which is accepted for the single-user SQLite
    deployment."""
    visited: set[int] = set()
    current_id: int | None = new_parent_id
    while current_id is not None:
        if current_id == room_id or current_id in visited:
            return True
        visited.add(current_id)
        parent = session.get(Room, current_id)
        if parent is None:
            # Orphan parent_id: not a cycle — the FK constraint rejects it at commit.
            return False
        current_id = parent.parent_id
    return False


@router.post("/room", response_model=RoomPublic)
def create_room(*, session: Session = Depends(get_session), room: RoomCreate):
    db_room = Room.model_validate(room)
    try:
        session.add(db_room)
        session.commit()
        session.refresh(db_room)
        return db_room
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Room parent does not exist.")


@router.get("/rooms/", response_model=list[RoomPublic])
def read_rooms(*, session: Session = Depends(get_session)):
    return session.exec(select(Room)).all()


@router.get("/room/{room_id}", response_model=RoomPublic)
def read_room(*, session: Session = Depends(get_session), room_id: int):
    room = session.get(Room, room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found.")
    return room


@router.put("/room/{room_id}", response_model=RoomPublic)
def update_room(
    *,
    session: Session = Depends(get_session),
    room_id: int,
    room_data: RoomUpdate,
):
    room = session.get(Room, room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found.")
    update_fields = room_data.model_dump(exclude_unset=True)
    new_parent_id = update_fields.get("parent_id")
    if new_parent_id is not None and _creates_cycle(session, room_id, new_parent_id):
        raise HTTPException(status_code=422, detail="Room cannot be its own ancestor.")
    apply_update(room, room_data)
    try:
        session.add(room)
        session.commit()
        session.refresh(room)
        return room
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Room parent does not exist.")


@router.delete("/room/{room_id}", response_model=RoomPublic)
def delete_room(*, session: Session = Depends(get_session), room_id: int):
    """Hard-delete a room. In the same transaction: pantry items in the room are
    detached (`room_id` → NULL) and child rooms are reparented to the deleted
    room's parent, so nothing is orphaned."""
    room = session.get(Room, room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found.")
    items_in_room = session.exec(select(PantryItem).where(PantryItem.room_id == room_id)).all()
    for item in items_in_room:
        item.room_id = None
        session.add(item)
    child_rooms = session.exec(select(Room).where(Room.parent_id == room_id)).all()
    for child in child_rooms:
        child.parent_id = room.parent_id
        session.add(child)
    session.delete(room)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Room is referenced by another resource.")
    return room
