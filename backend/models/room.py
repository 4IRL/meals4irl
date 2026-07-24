from pydantic import field_validator
from sqlmodel import Field, SQLModel


class RoomBase(SQLModel):
    """A kitchen storage location (e.g. "Pantry", "Freezer"). Hierarchy is
    expressed via the self-referential `parent_id`; no ORM self-relationship is
    declared — clients resolve the tree from the flat list (mirrors
    barcode-scanner's `buildRoomOptions`).

    Cycle/self-parent prevention is enforced at the router layer (Step 2's
    PUT /room cycle walk) — SQLite cannot express it at the schema level.
    """
    name: str
    parent_id: int | None = Field(default=None, foreign_key="room.id")


class Room(RoomBase, table=True):
    id: int | None = Field(default=None, primary_key=True)


class RoomCreate(RoomBase):
    pass


class RoomPublic(RoomBase):
    id: int


class RoomUpdate(SQLModel):
    name: str | None = None
    parent_id: int | None = None

    @field_validator("name", mode="before")
    @classmethod
    def reject_null_name(cls, raw_value: object) -> object:
        if raw_value is None:
            raise ValueError("name cannot be null")
        return raw_value
