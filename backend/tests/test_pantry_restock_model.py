from datetime import date

import pytest
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from models.grocery_list_item import GroceryListItem
from models.ingredient import Ingredient
from models.pantry import PantryItem
from models.pantry_restock import PantryRestock
from models.product import Product

STOCKED = date(2026, 11, 1)


def _seed_product(session: Session) -> int:
    ingredient = Ingredient(name="sauce")
    session.add(ingredient)
    session.commit()
    session.refresh(ingredient)
    product = Product(name="Sauce Jar", ingredient_id=ingredient.id, containerSize=24, containerUnit="fl oz")
    session.add(product)
    session.commit()
    session.refresh(product)
    assert product.id is not None
    return product.id


def _seed_line(session: Session, product_id: int) -> int:
    line = GroceryListItem(product_id=product_id, qty=1)
    session.add(line)
    session.commit()
    session.refresh(line)
    assert line.id is not None
    return line.id


def _seed_pantry(session: Session, product_id: int) -> int:
    item = PantryItem(product_id=product_id, qty=1, lastStocked=STOCKED)
    session.add(item)
    session.commit()
    session.refresh(item)
    assert item.id is not None
    return item.id


def _seed_record(session: Session) -> tuple[int, int]:
    product_id = _seed_product(session)
    line_id = _seed_line(session, product_id)
    pantry_item_id = _seed_pantry(session, product_id)
    session.add(PantryRestock(grocery_item_id=line_id, pantry_item_id=pantry_item_id, qtyAdded=1, created=True))
    session.commit()
    return line_id, pantry_item_id


def test_create_all_creates_pantryrestock_table(session: Session) -> None:
    columns = {column["name"]: column for column in inspect(session.get_bind()).get_columns("pantryrestock")}
    assert set(columns) == {
        "id",
        "grocery_item_id",
        "pantry_item_id",
        "qtyAdded",
        "created",
        "priorQty",
        "priorListed",
        "priorLastStocked",
    }
    assert columns["grocery_item_id"]["nullable"] is False
    assert columns["pantry_item_id"]["nullable"] is False
    assert columns["priorQty"]["nullable"] is True
    assert columns["priorListed"]["nullable"] is True
    assert columns["priorLastStocked"]["nullable"] is True


def test_grocery_item_id_is_unique(session: Session) -> None:
    line_id, pantry_item_id = _seed_record(session)
    session.add(
        PantryRestock(
            grocery_item_id=line_id,
            pantry_item_id=pantry_item_id,
            qtyAdded=2,
            created=False,
            priorQty=1,
            priorListed=True,
            priorLastStocked=STOCKED,
        )
    )
    with pytest.raises(IntegrityError):
        session.commit()


def test_deleting_grocery_item_cascades_record(session: Session) -> None:
    line_id, _ = _seed_record(session)
    session.delete(session.get(GroceryListItem, line_id))
    session.commit()
    session.expire_all()
    assert session.exec(select(PantryRestock)).all() == []


def test_deleting_pantry_item_cascades_record(session: Session) -> None:
    _, pantry_item_id = _seed_record(session)
    session.delete(session.get(PantryItem, pantry_item_id))
    session.commit()
    session.expire_all()
    assert session.exec(select(PantryRestock)).all() == []
