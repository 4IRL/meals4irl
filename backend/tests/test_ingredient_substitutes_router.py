import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from models.ingredient_substitute import IngredientSubstitute


def _create_ingredient(client: TestClient, name: str) -> int:
    response = client.post("/ingredient", json={"name": name})
    assert response.status_code == 200
    return response.json()["id"]


def test_list_substitutes_empty(client: TestClient) -> None:
    a = _create_ingredient(client, "A-name")
    response = client.get(f"/ingredient/{a}/substitutes/")
    assert response.status_code == 200
    assert response.json() == []


def test_list_substitutes_unknown_ingredient_404(client: TestClient) -> None:
    response = client.get("/ingredient/999/substitutes/")
    assert response.status_code == 404
    assert response.json() == {"detail": "Ingredient not found."}


def test_add_substitute_returns_link(client: TestClient) -> None:
    a = _create_ingredient(client, "A-name")
    b = _create_ingredient(client, "B-name")
    response = client.post(f"/ingredient/{a}/substitute/{b}")
    assert response.status_code == 200
    assert response.json() == {"ingredient_id": a, "substitute_id": b}


def test_list_returns_substitute_ingredients_in_id_order(client: TestClient) -> None:
    """SQLite's composite-PK index already yields substitute_id ascending, so this test guards
    the result set and its shape; the route's order_by keeps the order explicit."""
    a = _create_ingredient(client, "A-name")
    b = _create_ingredient(client, "B-name")
    c = _create_ingredient(client, "C-name")
    assert client.post(f"/ingredient/{a}/substitute/{c}").status_code == 200
    assert client.post(f"/ingredient/{a}/substitute/{b}").status_code == 200

    response = client.get(f"/ingredient/{a}/substitutes/")
    assert response.status_code == 200
    body = response.json()
    assert [row["id"] for row in body] == [b, c]
    assert body[0]["name"] == "B-name"
    assert set(body[0].keys()) == {"id", "name", "qualifiers", "density", "massUnit", "volumeUnit"}

    reverse_response = client.get(f"/ingredient/{b}/substitutes/")
    assert reverse_response.status_code == 200
    assert reverse_response.json() == []


def test_add_self_substitute_422(client: TestClient) -> None:
    a = _create_ingredient(client, "A-name")
    response = client.post(f"/ingredient/{a}/substitute/{a}")
    assert response.status_code == 422
    assert response.json() == {"detail": "An ingredient cannot substitute for itself."}
    assert client.get(f"/ingredient/{a}/substitutes/").json() == []


def test_add_substitute_unknown_ingredient_404(client: TestClient) -> None:
    b = _create_ingredient(client, "B-name")
    response = client.post(f"/ingredient/999/substitute/{b}")
    assert response.status_code == 404
    assert response.json() == {"detail": "Ingredient not found."}


def test_add_unknown_substitute_409(client: TestClient) -> None:
    a = _create_ingredient(client, "A-name")
    response = client.post(f"/ingredient/{a}/substitute/999")
    assert response.status_code == 409
    assert response.json() == {"detail": "Referenced ingredient does not exist."}
    assert client.get(f"/ingredient/{a}/substitutes/").json() == []


def test_add_duplicate_substitute_409(client: TestClient) -> None:
    a = _create_ingredient(client, "A-name")
    b = _create_ingredient(client, "B-name")
    assert client.post(f"/ingredient/{a}/substitute/{b}").status_code == 200
    response = client.post(f"/ingredient/{a}/substitute/{b}")
    assert response.status_code == 409
    assert response.json() == {"detail": "Ingredient substitute already exists."}


def test_add_substitute_integrity_race_maps_unique_to_409(
    client: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Simulates a concurrent duplicate that the pre-check misses: the PK violation from the
    INSERT itself must still map to 409."""
    monkeypatch.setattr("routers.ingredients._substitute_exists", lambda *args: False)
    a = _create_ingredient(client, "A-name")
    b = _create_ingredient(client, "B-name")
    first = client.post(f"/ingredient/{a}/substitute/{b}")
    assert first.status_code == 200
    assert first.json() == {"ingredient_id": a, "substitute_id": b}
    # Defensive: no persistent (a, b) instance stays in the identity map, so the second INSERT
    # reaches SQLite and trips the primary key.
    session.expunge_all()
    response = client.post(f"/ingredient/{a}/substitute/{b}")
    assert response.status_code == 409
    assert response.json() == {"detail": "Ingredient substitute already exists."}


def test_remove_substitute_returns_link(client: TestClient) -> None:
    a = _create_ingredient(client, "A-name")
    b = _create_ingredient(client, "B-name")
    assert client.post(f"/ingredient/{a}/substitute/{b}").status_code == 200
    response = client.delete(f"/ingredient/{a}/substitute/{b}")
    assert response.status_code == 200
    assert response.json() == {"ingredient_id": a, "substitute_id": b}
    assert client.get(f"/ingredient/{a}/substitutes/").json() == []


def test_remove_missing_substitute_404(client: TestClient) -> None:
    a = _create_ingredient(client, "A-name")
    b = _create_ingredient(client, "B-name")
    response = client.delete(f"/ingredient/{a}/substitute/{b}")
    assert response.status_code == 404
    assert response.json() == {"detail": "Ingredient substitute not found."}


def test_remove_only_one_direction(client: TestClient) -> None:
    a = _create_ingredient(client, "A-name")
    b = _create_ingredient(client, "B-name")
    assert client.post(f"/ingredient/{a}/substitute/{b}").status_code == 200
    assert client.post(f"/ingredient/{b}/substitute/{a}").status_code == 200
    response = client.delete(f"/ingredient/{a}/substitute/{b}")
    assert response.status_code == 200
    assert response.json() == {"ingredient_id": a, "substitute_id": b}
    assert client.get(f"/ingredient/{a}/substitutes/").json() == []
    assert [row["id"] for row in client.get(f"/ingredient/{b}/substitutes/").json()] == [a]


def test_deleting_ingredient_removes_its_substitute_links(
    client: TestClient, session: Session
) -> None:
    a = _create_ingredient(client, "A-name")
    b = _create_ingredient(client, "B-name")
    c = _create_ingredient(client, "C-name")
    assert client.post(f"/ingredient/{a}/substitute/{b}").status_code == 200
    assert client.post(f"/ingredient/{c}/substitute/{a}").status_code == 200
    assert client.delete(f"/ingredient/{a}").status_code == 200
    assert client.get(f"/ingredient/{c}/substitutes/").json() == []
    assert client.get(f"/ingredient/{b}/substitutes/").json() == []
    assert session.exec(select(IngredientSubstitute)).all() == []
