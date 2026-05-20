def test_get_recipe_kinds_empty_returns_empty_list(client):
    response = client.get("/recipe_kinds/")
    assert response.status_code == 200
    assert response.json() == []


def test_post_recipe_kind_creates(client):
    response = client.post("/recipe_kind", json={"name": "Dairy", "color": "#3b82f6"})
    assert response.status_code == 200
    assert response.json() == {"id": 1, "name": "Dairy", "color": "#3b82f6"}


def test_post_recipe_kind_missing_color_returns_422(client):
    response = client.post("/recipe_kind", json={"name": "Dairy"})
    assert response.status_code == 422


def test_get_recipe_kind_returns_full_shape(client):
    client.post("/recipe_kind", json={"name": "Dairy", "color": "#3b82f6"})
    response = client.get("/recipe_kind/1")
    assert response.status_code == 200
    assert response.json() == {"id": 1, "name": "Dairy", "color": "#3b82f6"}


def test_get_recipe_kind_missing_id_returns_404(client):
    response = client.get("/recipe_kind/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Recipe kind not found."}


def test_put_recipe_kind_partial_preserves_color(client):
    client.post("/recipe_kind", json={"name": "Dairy", "color": "#3b82f6"})
    response = client.put("/recipe_kind/1", json={"name": "Dairy Renamed"})
    assert response.status_code == 200
    assert response.json() == {"id": 1, "name": "Dairy Renamed", "color": "#3b82f6"}


def test_put_recipe_kind_missing_id_returns_404(client):
    response = client.put("/recipe_kind/999", json={"name": "Dairy"})
    assert response.status_code == 404
    assert response.json() == {"detail": "Recipe kind not found."}


def test_delete_recipe_kind_removes(client):
    client.post("/recipe_kind", json={"name": "Dairy", "color": "#3b82f6"})
    delete_response = client.delete("/recipe_kind/1")
    assert delete_response.status_code == 200
    assert delete_response.json() == {"id": 1, "name": "Dairy", "color": "#3b82f6"}
    list_response = client.get("/recipe_kinds/")
    assert list_response.json() == []


def test_delete_recipe_kind_missing_id_returns_404(client):
    response = client.delete("/recipe_kind/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Recipe kind not found."}


def test_post_recipe_kind_duplicate_name_returns_409(client):
    client.post("/recipe_kind", json={"name": "Dairy", "color": "#3b82f6"})
    response = client.post("/recipe_kind", json={"name": "Dairy", "color": "#1e40af"})
    assert response.status_code == 409
    assert response.json() == {"detail": "Recipe kind already exists."}


def test_put_recipe_kind_to_existing_name_returns_409(client):
    client.post("/recipe_kind", json={"name": "Dairy", "color": "#3b82f6"})
    client.post("/recipe_kind", json={"name": "Meat", "color": "#ef4444"})
    response = client.put("/recipe_kind/2", json={"name": "Dairy"})
    assert response.status_code == 409
    assert response.json() == {"detail": "Recipe kind already exists."}


def test_delete_recipe_kind_with_referenced_recipe_returns_409(client):
    client.post("/recipe_kind", json={"name": "Dairy", "color": "#3b82f6"})
    client.post("/recipe", json={"title": "Pancakes", "recipe_kind_id": 1})
    response = client.delete("/recipe_kind/1")
    assert response.status_code == 409
    assert response.json() == {"detail": "Recipe kind is referenced by another resource."}
