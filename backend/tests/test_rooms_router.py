def _seed_ingredient_and_product(client):
    client.post("/ingredient", json={"name": "strawberries"})
    client.post(
        "/product",
        json={"barcode": "036200002506", "name": "Strawberries", "containerSize": 8, "containerUnit": "ozm", "ingredient_id": 1},
    )


def _pantry_payload_in_room(room_id):
    return {
        "qty": 1,
        "lastStocked": "2026-07-01",
        "product_id": 1,
        "room_id": room_id,
    }


def test_get_rooms_url_is_plural(client):
    response = client.get("/rooms/")
    assert response.status_code == 200
    assert response.json() == []


def test_post_room_creates_top_level(client):
    response = client.post("/room", json={"name": "Kitchen"})
    assert response.status_code == 200
    body = response.json()
    assert body == {"id": 1, "name": "Kitchen", "parent_id": None}


def test_post_room_creates_child(client):
    client.post("/room", json={"name": "Kitchen"})
    response = client.post("/room", json={"name": "Freezer", "parent_id": 1})
    assert response.status_code == 200
    assert response.json() == {"id": 2, "name": "Freezer", "parent_id": 1}


def test_post_room_orphan_parent_returns_409(client):
    response = client.post("/room", json={"name": "Freezer", "parent_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Room parent does not exist."}


def test_get_room_by_id(client):
    client.post("/room", json={"name": "Kitchen"})
    response = client.get("/room/1")
    assert response.status_code == 200
    assert response.json() == {"id": 1, "name": "Kitchen", "parent_id": None}


def test_get_room_missing_id_returns_404(client):
    response = client.get("/room/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Room not found."}


def test_put_room_rename_preserves_parent(client):
    client.post("/room", json={"name": "Kitchen"})
    client.post("/room", json={"name": "Freezer", "parent_id": 1})
    response = client.put("/room/2", json={"name": "Chest Freezer"})
    assert response.status_code == 200
    assert response.json() == {"id": 2, "name": "Chest Freezer", "parent_id": 1}


def test_put_room_reparent(client):
    client.post("/room", json={"name": "Kitchen"})
    client.post("/room", json={"name": "Garage"})
    client.post("/room", json={"name": "Freezer", "parent_id": 1})
    response = client.put("/room/3", json={"parent_id": 2})
    assert response.status_code == 200
    assert response.json()["parent_id"] == 2


def test_put_room_detach_to_top_level(client):
    client.post("/room", json={"name": "Kitchen"})
    client.post("/room", json={"name": "Freezer", "parent_id": 1})
    response = client.put("/room/2", json={"parent_id": None})
    assert response.status_code == 200
    assert response.json()["parent_id"] is None


def test_put_room_self_parent_returns_422(client):
    client.post("/room", json={"name": "Kitchen"})
    response = client.put("/room/1", json={"parent_id": 1})
    assert response.status_code == 422
    assert response.json() == {"detail": "Room cannot be its own ancestor."}


def test_put_room_direct_cycle_returns_422(client):
    client.post("/room", json={"name": "Kitchen"})
    client.post("/room", json={"name": "Freezer", "parent_id": 1})
    response = client.put("/room/1", json={"parent_id": 2})
    assert response.status_code == 422
    assert response.json() == {"detail": "Room cannot be its own ancestor."}


def test_put_room_deep_cycle_returns_422(client):
    client.post("/room", json={"name": "A"})
    client.post("/room", json={"name": "B", "parent_id": 1})
    client.post("/room", json={"name": "C", "parent_id": 2})
    response = client.put("/room/1", json={"parent_id": 3})
    assert response.status_code == 422
    assert response.json() == {"detail": "Room cannot be its own ancestor."}


def test_put_room_orphan_parent_returns_409(client):
    client.post("/room", json={"name": "Kitchen"})
    response = client.put("/room/1", json={"parent_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Room parent does not exist."}


def test_put_room_missing_id_returns_404(client):
    response = client.put("/room/999", json={"name": "ghost"})
    assert response.status_code == 404
    assert response.json() == {"detail": "Room not found."}


def test_put_room_explicit_null_name_returns_422(client):
    client.post("/room", json={"name": "Kitchen"})
    response = client.put("/room/1", json={"name": None})
    assert response.status_code == 422
    assert "name cannot be null" in response.text


def test_delete_room_removes(client):
    client.post("/room", json={"name": "Kitchen"})
    delete_response = client.delete("/room/1")
    assert delete_response.status_code == 200
    assert delete_response.json()["id"] == 1
    assert client.get("/room/1").status_code == 404


def test_delete_room_missing_id_returns_404(client):
    response = client.delete("/room/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Room not found."}


def test_delete_room_nulls_pantry_item_room_id(client):
    _seed_ingredient_and_product(client)
    client.post("/room", json={"name": "Kitchen"})
    client.post("/pantry_item", json=_pantry_payload_in_room(1))
    delete_response = client.delete("/room/1")
    assert delete_response.status_code == 200
    item = client.get("/pantry_item/1").json()
    assert item["room_id"] is None


def test_delete_middle_room_reparents_children_to_grandparent(client):
    client.post("/room", json={"name": "Kitchen"})
    client.post("/room", json={"name": "Freezer", "parent_id": 1})
    client.post("/room", json={"name": "Top Shelf", "parent_id": 2})
    delete_response = client.delete("/room/2")
    assert delete_response.status_code == 200
    child = client.get("/room/3").json()
    assert child["parent_id"] == 1


def test_delete_top_level_room_promotes_children_to_top_level(client):
    client.post("/room", json={"name": "Kitchen"})
    client.post("/room", json={"name": "Freezer", "parent_id": 1})
    delete_response = client.delete("/room/1")
    assert delete_response.status_code == 200
    child = client.get("/room/2").json()
    assert child["parent_id"] is None


def test_delete_room_detaches_items_and_reparents_children_together(client):
    _seed_ingredient_and_product(client)
    client.post("/room", json={"name": "Kitchen"})
    client.post("/room", json={"name": "Freezer", "parent_id": 1})
    client.post("/pantry_item", json=_pantry_payload_in_room(2))
    delete_response = client.delete("/room/2")
    assert delete_response.status_code == 200
    assert client.get("/pantry_item/1").json()["room_id"] is None
    remaining = client.get("/rooms/").json()
    assert [room["id"] for room in remaining] == [1]
