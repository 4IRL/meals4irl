import pytest
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from enums import countUnitsEnum, grocerySourceEnum
from models.grocery_list_item import (
    GroceryGenerateResult,
    GroceryListItem,
    GroceryListItemCreate,
    GroceryListItemUpdate,
)
from models.ingredient import Ingredient
from models.product import Product


def _seed_ingredient(session: Session) -> int:
    ingredient = Ingredient(name="lemons")
    session.add(ingredient)
    session.commit()
    return ingredient.id


def _seed_product(session: Session) -> int:
    product = Product(name="Ragu", containerSize=24, containerUnit="ozm")
    session.add(product)
    session.commit()
    return product.id


def _assert_commit_raises(session: Session, expected_fragment: str | None = None) -> None:
    with pytest.raises(IntegrityError) as exc_info:
        session.commit()
    session.rollback()
    if expected_fragment is not None:
        assert expected_fragment in str(exc_info.value)


# --- Table round trips ---


def test_product_line_round_trips_with_defaults(session: Session):
    product_id = _seed_product(session)
    line = GroceryListItem(product_id=product_id, qty=2)
    session.add(line)
    session.commit()
    line_id = line.id
    session.expire_all()

    fetched_line = session.get(GroceryListItem, line_id)
    assert fetched_line is not None
    assert fetched_line.checked is False
    assert fetched_line.source == grocerySourceEnum.MANUAL
    assert fetched_line.unit is None
    assert fetched_line.ingredient_id is None
    assert fetched_line.product_id == product_id
    assert fetched_line.qty == 2


def test_ingredient_line_round_trips_with_unit(session: Session):
    ingredient_id = _seed_ingredient(session)
    line = GroceryListItem(ingredient_id=ingredient_id, qty=3, unit=countUnitsEnum.EACH)
    session.add(line)
    session.commit()
    line_id = line.id
    session.expire_all()

    fetched_line = session.get(GroceryListItem, line_id)
    assert fetched_line is not None
    # Multi-class enum column: rows come back as plain value strings.
    assert fetched_line.unit == "ea"
    assert fetched_line.product_id is None


# --- CHECK constraints ---


def test_line_with_neither_target_violates_check(session: Session):
    session.add(GroceryListItem(qty=1))
    _assert_commit_raises(session, "ck_grocerylistitem_one_target")


def test_line_with_both_targets_violates_check(session: Session):
    product_id = _seed_product(session)
    ingredient_id = _seed_ingredient(session)
    session.add(
        GroceryListItem(
            product_id=product_id,
            ingredient_id=ingredient_id,
            qty=1,
            unit=countUnitsEnum.EACH,
        )
    )
    _assert_commit_raises(session, "ck_grocerylistitem_one_target")


def test_product_line_with_unit_violates_check(session: Session):
    product_id = _seed_product(session)
    session.add(GroceryListItem(product_id=product_id, qty=1, unit=countUnitsEnum.EACH))
    _assert_commit_raises(session, "ck_grocerylistitem_unit_iff_ingredient")


def test_ingredient_line_without_unit_violates_check(session: Session):
    ingredient_id = _seed_ingredient(session)
    session.add(GroceryListItem(ingredient_id=ingredient_id, qty=1))
    _assert_commit_raises(session, "ck_grocerylistitem_unit_iff_ingredient")


# --- UNIQUE constraints ---


def test_second_line_for_same_product_violates_unique(session: Session):
    product_id = _seed_product(session)
    session.add(GroceryListItem(product_id=product_id, qty=1))
    session.commit()

    session.add(GroceryListItem(product_id=product_id, qty=2))
    _assert_commit_raises(session, "UNIQUE")


def test_second_line_for_same_ingredient_violates_unique(session: Session):
    ingredient_id = _seed_ingredient(session)
    session.add(GroceryListItem(ingredient_id=ingredient_id, qty=1, unit=countUnitsEnum.EACH))
    session.commit()

    session.add(GroceryListItem(ingredient_id=ingredient_id, qty=2, unit=countUnitsEnum.EACH))
    _assert_commit_raises(session, "UNIQUE")


# --- Foreign keys and cascade ---


def test_orphan_product_id_violates_fk(session: Session):
    session.add(GroceryListItem(product_id=999, qty=1))
    _assert_commit_raises(session, "FOREIGN KEY")


def test_deleting_product_cascades_to_its_line(session: Session):
    product_id = _seed_product(session)
    session.add(GroceryListItem(product_id=product_id, qty=1))
    session.commit()

    session.delete(session.get(Product, product_id))
    session.commit()

    assert session.exec(select(GroceryListItem)).all() == []


def test_deleting_ingredient_cascades_to_its_line(session: Session):
    ingredient_id = _seed_ingredient(session)
    session.add(GroceryListItem(ingredient_id=ingredient_id, qty=1, unit=countUnitsEnum.EACH))
    session.commit()

    session.delete(session.get(Ingredient, ingredient_id))
    session.commit()

    assert session.exec(select(GroceryListItem)).all() == []


def test_ddl_declares_on_delete_cascade(session: Session):
    fk_rows = session.connection().exec_driver_sql(
        "PRAGMA foreign_key_list(grocerylistitem)"
    ).all()
    assert fk_rows
    assert all(fk_row[6] == "CASCADE" for fk_row in fk_rows)
    assert {fk_row[2] for fk_row in fk_rows} == {"product", "ingredient"}


# --- Create-model validation ---


@pytest.mark.parametrize(
    "payload",
    [
        {"qty": 1},
        {"product_id": 1, "ingredient_id": 2, "qty": 1, "unit": "ea"},
    ],
    ids=["neither_target", "both_targets"],
)
def test_create_requires_exactly_one_target(payload: dict):
    with pytest.raises(ValidationError) as exc_info:
        GroceryListItemCreate.model_validate(payload)
    assert "exactly one of product_id or ingredient_id" in str(exc_info.value)


def test_create_product_line_with_unit_is_rejected():
    with pytest.raises(ValidationError) as exc_info:
        GroceryListItemCreate.model_validate({"product_id": 1, "qty": 1, "unit": "ea"})
    assert "product lines have no unit" in str(exc_info.value)


def test_create_ingredient_line_without_unit_is_rejected():
    with pytest.raises(ValidationError) as exc_info:
        GroceryListItemCreate.model_validate({"ingredient_id": 1, "qty": 1})
    assert "ingredient lines need a unit" in str(exc_info.value)


def test_create_ingredient_line_with_packaging_unit_is_rejected():
    with pytest.raises(ValidationError) as exc_info:
        GroceryListItemCreate.model_validate({"ingredient_id": 1, "qty": 1, "unit": "jar"})
    assert any(err["loc"][0] == "unit" for err in exc_info.value.errors())


def test_create_ingredient_line_with_valid_unit_succeeds():
    line = GroceryListItemCreate.model_validate({"ingredient_id": 1, "qty": 1.5, "unit": "ea"})
    assert line.unit == countUnitsEnum.EACH
    assert line.product_id is None


@pytest.mark.parametrize("bad_qty", [0, -1, float("nan"), float("inf")])
def test_create_rejects_non_positive_or_non_finite_qty(bad_qty: float):
    with pytest.raises(ValidationError) as exc_info:
        GroceryListItemCreate.model_validate({"product_id": 1, "qty": bad_qty})
    assert any(err["loc"] == ("qty",) for err in exc_info.value.errors())


@pytest.mark.parametrize("server_owned_field", ["source", "checked"])
def test_create_model_has_no_server_owned_fields(server_owned_field: str):
    assert server_owned_field not in GroceryListItemCreate.model_fields


# --- Update-model validation ---


@pytest.mark.parametrize("field_name", ["qty", "unit", "checked"])
def test_update_explicit_null_raises(field_name: str):
    with pytest.raises(ValidationError) as exc_info:
        GroceryListItemUpdate.model_validate({field_name: None})
    assert f"{field_name} cannot be null" in str(exc_info.value)


def test_update_rejects_non_finite_qty():
    with pytest.raises(ValidationError) as exc_info:
        GroceryListItemUpdate.model_validate({"qty": float("inf")})
    assert any(err["loc"] == ("qty",) for err in exc_info.value.errors())


def test_update_accepts_restock_fields_with_checked_true():
    update = GroceryListItemUpdate(checked=True, restock_product_id=3, restockQty=2)
    assert update.restock_product_id == 3
    assert update.restockQty == 2


@pytest.mark.parametrize(
    "payload",
    [{"checked": True, "restock_product_id": 3}, {"checked": True, "restockQty": 2}],
    ids=["product_without_qty", "qty_without_product"],
)
def test_update_restock_fields_must_come_together(payload: dict):
    with pytest.raises(ValidationError) as exc_info:
        GroceryListItemUpdate.model_validate(payload)
    assert "restock_product_id and restockQty go together." in str(exc_info.value)


@pytest.mark.parametrize(
    "payload",
    [
        {"restock_product_id": 3, "restockQty": 2},
        {"checked": False, "restock_product_id": 3, "restockQty": 2},
    ],
    ids=["checked_absent", "checked_false"],
)
def test_update_restock_fields_need_checked_true(payload: dict):
    with pytest.raises(ValidationError) as exc_info:
        GroceryListItemUpdate.model_validate(payload)
    assert "Restock fields need checked: true." in str(exc_info.value)


@pytest.mark.parametrize("bad_qty", [0, -1], ids=["zero", "negative"])
def test_update_rejects_non_positive_restock_qty(bad_qty: float):
    with pytest.raises(ValidationError) as exc_info:
        GroceryListItemUpdate.model_validate({"checked": True, "restock_product_id": 3, "restockQty": bad_qty})
    assert any(err["loc"] == ("restockQty",) for err in exc_info.value.errors())


@pytest.mark.parametrize("bad_qty", [float("inf"), float("nan")], ids=["inf", "nan"])
def test_update_rejects_non_finite_restock_qty(bad_qty: float):
    with pytest.raises(ValidationError) as exc_info:
        GroceryListItemUpdate.model_validate({"checked": True, "restock_product_id": 3, "restockQty": bad_qty})
    assert any(err["loc"] == ("restockQty",) for err in exc_info.value.errors())


@pytest.mark.parametrize("field_name", ["restock_product_id", "restockQty"])
def test_update_explicit_null_restock_field_raises(field_name: str):
    payload = {"checked": True, "restock_product_id": 3, "restockQty": 2, field_name: None}
    with pytest.raises(ValidationError) as exc_info:
        GroceryListItemUpdate.model_validate(payload)
    assert f"{field_name} cannot be null" in str(exc_info.value)


@pytest.mark.parametrize("immutable_field", ["source", "product_id", "ingredient_id"])
def test_update_model_has_no_immutable_fields(immutable_field: str):
    assert immutable_field not in GroceryListItemUpdate.model_fields


# --- Generate response model ---


def test_generate_result_round_trips_every_field_name():
    payload = {
        "lines": [
            {
                "id": 7,
                "ingredient_id": 3,
                "product_id": None,
                "qty": 1.5,
                "unit": "ea",
                "checked": False,
                "source": "generated",
            }
        ],
        "lowered": [],
        "removed": [],
        "notNeeded": [],
        "coversFrom": "2026-11-22",
        "coversTo": "2026-11-28",
        "manualConflicts": [
            {
                "grocery_item_id": 9,
                "product_id": 4,
                "ingredient_id": None,
                "qty": 1,
                "neededQty": 2,
                "unit": None,
            }
        ],
        "unresolved": [
            {
                "ingredient_id": 5,
                "recipe_id": 11,
                "qty": 2,
                "unit": None,
                "reason": "No unit",
            }
        ],
        "sufficient": False,
        "reset": [7],
        "substitutes": [],
    }

    result = GroceryGenerateResult.model_validate(payload)
    dumped = result.model_dump(mode="json")

    assert set(dumped) == set(payload)
    assert dumped["manualConflicts"] == payload["manualConflicts"]
    assert dumped["unresolved"] == payload["unresolved"]
    assert dumped["sufficient"] is False
    assert dumped["reset"] == [7]
    line = dumped["lines"][0]
    assert {key: line[key] for key in payload["lines"][0]} == payload["lines"][0]
    assert line["product"] is None
    assert line["ingredient"] is None
