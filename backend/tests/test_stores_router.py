import pytest
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session

COSTCO = {"name": "Costco", "color": "#2e7d32"}


def _create_product(client, name: str) -> None:
    response = client.post(
        "/product",
        json={"name": name, "containerSize": 1, "containerUnit": "gal", "store_id": 1},
    )
    assert response.status_code == 200


def test_post_store_creates(client):
    response = client.post("/store", json=COSTCO)
    assert response.status_code == 200
    assert response.json() == {"id": 1, "name": "Costco", "color": "#2e7d32"}


def test_post_store_strips_name(client):
    response = client.post("/store", json={"name": "  Costco  ", "color": "#2e7d32"})
    assert response.status_code == 200
    assert response.json()["name"] == "Costco"


@pytest.mark.parametrize("blank_name", ["", "   "])
def test_post_store_blank_name_returns_422(client, blank_name: str):
    response = client.post("/store", json={"name": blank_name, "color": "#2e7d32"})
    assert response.status_code == 422
    assert "name cannot be blank" in response.text


def test_get_stores_lists_all(client):
    client.post("/store", json={"name": "Whole Foods", "color": "#2e7d32"})
    client.post("/store", json={"name": "Aldi", "color": "#1e40af"})
    response = client.get("/stores/")
    assert response.status_code == 200
    body = response.json()
    assert [store["name"] for store in body] == ["Aldi", "Whole Foods"]


def test_get_store_by_id(client):
    client.post("/store", json=COSTCO)
    response = client.get("/store/1")
    assert response.status_code == 200
    assert response.json() == {"id": 1, "name": "Costco", "color": "#2e7d32"}


def test_get_store_missing_id_returns_404(client):
    response = client.get("/store/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Store not found."}


def test_post_store_duplicate_name_returns_409(client):
    client.post("/store", json=COSTCO)
    response = client.post("/store", json={"name": "Costco", "color": "#000000"})
    assert response.status_code == 409
    assert response.json() == {"detail": "Store already exists."}


def test_post_store_whitespace_duplicate_name_returns_409(client):
    client.post("/store", json=COSTCO)
    response = client.post("/store", json={"name": "  Costco  ", "color": "#000000"})
    assert response.status_code == 409
    assert response.json() == {"detail": "Store already exists."}


@pytest.mark.parametrize("bad_color", ["red", "#abc", "2e7d32"])
def test_post_store_bad_color_returns_422(client, bad_color: str):
    response = client.post("/store", json={"name": "Costco", "color": bad_color})
    assert response.status_code == 422
    assert "color must be a #rrggbb hex code" in response.text


def test_post_store_missing_color_returns_422(client):
    response = client.post("/store", json={"name": "Costco"})
    assert response.status_code == 422


def test_put_store_partial_update_name(client):
    client.post("/store", json=COSTCO)
    response = client.put("/store/1", json={"name": "Costco Wholesale"})
    assert response.status_code == 200
    assert response.json() == {"id": 1, "name": "Costco Wholesale", "color": "#2e7d32"}


def test_put_store_updates_color(client):
    client.post("/store", json=COSTCO)
    response = client.put("/store/1", json={"color": "#123456"})
    assert response.status_code == 200
    assert response.json() == {"id": 1, "name": "Costco", "color": "#123456"}


def test_put_store_to_existing_name_returns_409(client):
    client.post("/store", json=COSTCO)
    client.post("/store", json={"name": "Aldi", "color": "#1e40af"})
    response = client.put("/store/2", json={"name": "Costco"})
    assert response.status_code == 409
    assert response.json() == {"detail": "Store already exists."}

    response = client.put("/store/2", json={"name": " Costco "})
    assert response.status_code == 409
    assert response.json() == {"detail": "Store already exists."}


def test_put_store_bad_color_returns_422(client):
    client.post("/store", json=COSTCO)
    response = client.put("/store/1", json={"color": "#abc"})
    assert response.status_code == 422
    assert "color must be a #rrggbb hex code" in response.text


def test_put_store_explicit_null_name_returns_422(client):
    client.post("/store", json=COSTCO)
    response = client.put("/store/1", json={"name": None})
    assert response.status_code == 422
    assert "name cannot be null" in response.text


def test_put_store_blank_name_returns_422(client):
    client.post("/store", json=COSTCO)
    response = client.put("/store/1", json={"name": "   "})
    assert response.status_code == 422
    assert "name cannot be blank" in response.text


def test_put_store_missing_id_returns_404(client):
    response = client.put("/store/999", json={"name": "Costco"})
    assert response.status_code == 404
    assert response.json() == {"detail": "Store not found."}


def test_delete_store_removes(client):
    client.post("/store", json=COSTCO)
    response = client.delete("/store/1")
    assert response.status_code == 200
    assert response.json()["id"] == 1
    assert client.get("/store/1").status_code == 404


def test_delete_store_missing_id_returns_404(client):
    response = client.delete("/store/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Store not found."}


def test_delete_store_referenced_by_product_returns_409(client):
    client.post("/store", json=COSTCO)
    _create_product(client, "Milk")

    response = client.delete("/store/1")
    assert response.status_code == 409
    assert response.json() == {"detail": "Store is used by 1 product."}

    _create_product(client, "Eggs")
    response = client.delete("/store/1")
    assert response.status_code == 409
    assert response.json() == {"detail": "Store is used by 2 products."}

    assert client.get("/store/1").status_code == 200


def test_put_store_unchanged_name_returns_200(client):
    client.post("/store", json=COSTCO)
    response = client.put("/store/1", json={"name": "Costco", "color": "#123456"})
    assert response.status_code == 200
    assert response.json() == {"id": 1, "name": "Costco", "color": "#123456"}


def test_delete_store_commit_race_returns_409(client, session: Session, monkeypatch):
    client.post("/store", json=COSTCO)
    original_commit = session.commit
    commit_calls = 0

    def commit_raising_once() -> None:
        nonlocal commit_calls
        commit_calls += 1
        if commit_calls == 1:
            raise IntegrityError(
                "DELETE FROM store", {}, Exception("FOREIGN KEY constraint failed")
            )
        original_commit()

    monkeypatch.setattr(session, "commit", commit_raising_once)

    response = client.delete("/store/1")
    assert response.status_code == 409
    assert response.json() == {"detail": "Store is referenced by another resource."}
    # The router's session.rollback() discarded the pending delete; without it this
    # fails, while the GET below still passes from the identity map.
    assert not session.deleted
    assert client.get("/store/1").status_code == 200
