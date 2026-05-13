from datetime import date as DateType, datetime

from pydantic import field_validator
from sqlmodel import Field, SQLModel


class MealPlanBase(SQLModel):
    date: DateType
    mealOfDay: str
    user_id: int = Field(foreign_key="user.id")
    recipe_id: int = Field(foreign_key="recipe.id")


class MealPlan(MealPlanBase, table=True):
    id: int | None = Field(default=None, primary_key=True)


class MealPlanCreate(MealPlanBase):
    @field_validator("date", mode="before")
    @classmethod
    def parse_date(cls, v: object) -> object:
        if isinstance(v, str):
            try:
                return datetime.fromisoformat(v.replace("Z", "+00:00")).date()
            except ValueError:
                pass
        return v


class MealPlanPublic(MealPlanBase):
    id: int


class MealPlanUpdate(SQLModel):
    date: DateType | None = None
    mealOfDay: str | None = None
    user_id: int | None = None
    recipe_id: int | None = None

    @field_validator("date", mode="before")
    @classmethod
    def parse_date(cls, v: object) -> object:
        if isinstance(v, str):
            try:
                return datetime.fromisoformat(v.replace("Z", "+00:00")).date()
            except ValueError:
                pass
        return v
