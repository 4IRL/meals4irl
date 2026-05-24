from sqlmodel import Field, SQLModel


class UserBase(SQLModel):
    name: str = Field(unique=True)


class User(UserBase, table=True):
    id: int | None = Field(default=None, primary_key=True)


class UserCreate(UserBase):
    pass


class UserPublic(UserBase):
    id: int


class UserUpdate(SQLModel):
    name: str | None = None
