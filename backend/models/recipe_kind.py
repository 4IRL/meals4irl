from sqlmodel import Field, SQLModel


class RecipeKindBase(SQLModel):
    name: str = Field(unique=True)
    color: str


class RecipeKind(RecipeKindBase, table=True):
    id: int | None = Field(default=None, primary_key=True)


class RecipeKindCreate(RecipeKindBase):
    pass


class RecipeKindPublic(RecipeKindBase):
    id: int


class RecipeKindUpdate(SQLModel):
    name: str | None = None
    color: str | None = None
