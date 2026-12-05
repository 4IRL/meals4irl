import pytest
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session

from models.store import Store, StoreCreate, StoreUpdate


def test_store_create_valid_lowercase_hex_succeeds():
    store = StoreCreate.model_validate({"name": "Costco", "color": "#2e7d32"})
    assert store.name == "Costco"
    assert store.color == "#2e7d32"


def test_store_create_uppercase_hex_is_accepted():
    store = StoreCreate.model_validate({"name": "Costco", "color": "#2E7D32"})
    assert store.color == "#2E7D32"


@pytest.mark.parametrize("bad_color", ["2e7d32", "#2e7d3", "#2e7d32ff", "#ggg000", "red", ""])
def test_store_create_invalid_color_raises_on_color(bad_color: str):
    with pytest.raises(ValidationError) as exc_info:
        StoreCreate.model_validate({"name": "Costco", "color": bad_color})
    errors = exc_info.value.errors()
    assert any(err["loc"] == ("color",) for err in errors)
    assert any("color must be a #rrggbb hex code" in err["msg"] for err in errors)


def test_store_create_missing_color_raises():
    with pytest.raises(ValidationError) as exc_info:
        StoreCreate.model_validate({"name": "Costco"})
    errors = exc_info.value.errors()
    assert any(err["loc"] == ("color",) for err in errors)


def test_store_create_missing_name_raises():
    with pytest.raises(ValidationError) as exc_info:
        StoreCreate.model_validate({"color": "#2e7d32"})
    errors = exc_info.value.errors()
    assert any(err["loc"] == ("name",) for err in errors)


def test_store_update_empty_payload_sets_nothing():
    update = StoreUpdate.model_validate({})
    assert update.model_dump(exclude_unset=True) == {}


def test_store_update_short_hex_raises_on_color():
    with pytest.raises(ValidationError) as exc_info:
        StoreUpdate.model_validate({"color": "#abc"})
    errors = exc_info.value.errors()
    assert any(err["loc"] == ("color",) for err in errors)


@pytest.mark.parametrize("field_name", ["name", "color"])
def test_store_update_explicit_null_raises(field_name: str):
    with pytest.raises(ValidationError) as exc_info:
        StoreUpdate.model_validate({field_name: None})
    errors = exc_info.value.errors()
    assert any(err["loc"] == (field_name,) for err in errors)
    assert any(f"{field_name} cannot be null" in err["msg"] for err in errors)


def test_store_round_trips_and_name_is_unique(session: Session):
    store = Store(name="Costco", color="#2e7d32")
    session.add(store)
    session.commit()
    store_id = store.id
    session.expire_all()

    fetched_store = session.get(Store, store_id)
    assert fetched_store is not None
    assert fetched_store.name == "Costco"
    assert fetched_store.color == "#2e7d32"

    session.add(Store(name="Costco", color="#000000"))
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()

    assert session.get(Store, store_id).name == "Costco"


def test_store_create_strips_name():
    store = StoreCreate.model_validate({"name": "  Costco  ", "color": "#2e7d32"})
    assert store.name == "Costco"


def test_store_update_strips_name():
    update = StoreUpdate.model_validate({"name": "  Costco  "})
    assert update.name == "Costco"


@pytest.mark.parametrize("blank_name", ["", "   "])
def test_store_create_blank_name_raises(blank_name: str):
    with pytest.raises(ValidationError) as exc_info:
        StoreCreate.model_validate({"name": blank_name, "color": "#2e7d32"})
    errors = exc_info.value.errors()
    assert any(err["loc"] == ("name",) for err in errors)
    assert any("name cannot be blank" in err["msg"] for err in errors)


@pytest.mark.parametrize("blank_name", ["", "   "])
def test_store_update_blank_name_raises(blank_name: str):
    with pytest.raises(ValidationError) as exc_info:
        StoreUpdate.model_validate({"name": blank_name})
    errors = exc_info.value.errors()
    assert any(err["loc"] == ("name",) for err in errors)
    assert any("name cannot be blank" in err["msg"] for err in errors)
