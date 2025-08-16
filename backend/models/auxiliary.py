from datetime import date

from pydantic import BaseModel
from sqlite3.dbapi2 import Timestamp
from sqlalchemy.dialects.postgresql import ENUM as PgEnum
from sqlmodel import Column, create_engine, Enum as SqlEnum, Field, SQLModel 

from enums import densityUnitsEnum

class Unit(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    type: str  # e.g., "mass", "volume", "density"

class Tag(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    description: str | None = None