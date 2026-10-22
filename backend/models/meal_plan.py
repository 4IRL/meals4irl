from datetime import date as DateType, datetime
from typing import TYPE_CHECKING

from pydantic import field_validator
from sqlmodel import Field, Relationship, SQLModel

if TYPE_CHECKING:
    from .recipe import Recipe
    from .user import User


# Python 3.11+'s datetime.fromisoformat accepts bare date strings ("2026-05-14") and
# offset-bearing strings ("...+05:00"); both yield the wall-clock date from the string
# (tzinfo is dropped by .date()). The .replace is a no-op for non-Z input. Malformed
# strings fall through to Pydantic for the 422.
def _parse_iso_z_date(raw_value: object) -> object:
    if isinstance(raw_value, str):
        try:
            return datetime.fromisoformat(raw_value.replace("Z", "+00:00")).date()
        except ValueError:
            pass
    return raw_value


class MealPlanBase(SQLModel):
    date: DateType
    mealOfDay: str
    user_id: int = Field(foreign_key="user.id")
    recipe_id: int = Field(foreign_key="recipe.id")
    leftover: bool = False


class MealPlan(MealPlanBase, table=True):
    id: int | None = Field(default=None, primary_key=True)

    # Relationships are required (not optional ergonomics) — SQLAlchemy's UnitOfWork
    # uses relationship() declarations, not raw ForeignKey columns, to topologically
    # sort flush order. Without these, INSERT INTO mealplan can fire before user/recipe
    # and trip the FK constraint.
    user: "User" = Relationship()
    recipe: "Recipe" = Relationship()


class MealPlanCreate(MealPlanBase):
    @field_validator("date", mode="before")
    @classmethod
    def parse_date(cls, raw_value: object) -> object:
        return _parse_iso_z_date(raw_value)


class MealPlanPublic(MealPlanBase):
    id: int


class MealPlanUpdate(SQLModel):
    date: DateType | None = None
    mealOfDay: str | None = None
    user_id: int | None = None
    recipe_id: int | None = None
    leftover: bool | None = None

    @field_validator("date", mode="before")
    @classmethod
    def parse_date(cls, raw_value: object) -> object:
        # Pydantic v2 only invokes this validator when "date" is explicitly present in
        # the payload — an absent key uses the default None without triggering the
        # check. So {} is accepted (PATCH semantics), but {"date": null} returns 422.
        if raw_value is None:
            raise ValueError("date cannot be null")
        return _parse_iso_z_date(raw_value)

    @field_validator("leftover", mode="before")
    @classmethod
    def reject_null_leftover(cls, raw_value: object) -> object:
        if raw_value is None:
            raise ValueError("leftover cannot be null")
        return raw_value
