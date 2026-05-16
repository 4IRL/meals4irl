def test_get_users_empty_returns_empty_list(client):
    response = client.get("/users/")
    assert response.status_code == 200
    assert response.json() == []


def test_post_user_creates(client):
    response = client.post("/user", json={"name": "Alice"})
    assert response.status_code == 200
    assert response.json() == {"id": 1, "name": "Alice"}


def test_get_user_by_id_returns_full_shape(client):
    client.post("/user", json={"name": "Alice"})
    response = client.get("/user/1")
    assert response.status_code == 200
    assert response.json() == {"id": 1, "name": "Alice"}


def test_get_user_missing_id_returns_404(client):
    response = client.get("/user/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "User not found."}


def test_put_user_empty_body_preserves_name(client):
    client.post("/user", json={"name": "Alice"})
    response = client.put("/user/1", json={})
    assert response.status_code == 200
    assert response.json() == {"id": 1, "name": "Alice"}


def test_put_user_missing_id_returns_404(client):
    response = client.put("/user/999", json={"name": "Bob"})
    assert response.status_code == 404
    assert response.json() == {"detail": "User not found."}


def test_delete_user_returns_deleted_user_and_removes(client):
    client.post("/user", json={"name": "Alice"})
    delete_response = client.delete("/user/1")
    assert delete_response.status_code == 200
    assert delete_response.json() == {"id": 1, "name": "Alice"}
    get_response = client.get("/user/1")
    assert get_response.status_code == 404


def test_delete_user_missing_id_returns_404(client):
    response = client.delete("/user/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "User not found."}
