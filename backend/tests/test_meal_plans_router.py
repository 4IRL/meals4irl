def _seed_basics(client):
    client.post("/recipe_kind", json={"name": "Dairy", "color": "#3b82f6"})
    client.post("/recipe", json={"title": "Pancakes", "recipe_kind_id": 1})
    client.post("/user", json={"name": "Alice"})
    client.post("/user", json={"name": "Bob"})


def test_get_meal_plans_empty_returns_empty_list(client):
    response = client.get("/meal_plans/")
    assert response.status_code == 200
    assert response.json() == []


def test_post_meal_plan_creates(client):
    _seed_basics(client)
    response = client.post(
        "/meal_plan",
        json={
            "date": "2026-05-14",
            "mealOfDay": "Breakfast",
            "user_id": 1,
            "recipe_id": 1,
        },
    )
    assert response.status_code == 200
    assert response.json() == {
        "id": 1,
        "date": "2026-05-14",
        "mealOfDay": "Breakfast",
        "user_id": 1,
        "recipe_id": 1,
        "leftover": False,
    }


def test_post_meal_plan_z_suffix_date_parses(client):
    _seed_basics(client)
    response = client.post(
        "/meal_plan",
        json={
            "date": "2026-05-14T00:00:00Z",
            "mealOfDay": "Breakfast",
            "user_id": 1,
            "recipe_id": 1,
        },
    )
    assert response.status_code == 200
    assert response.json()["date"] == "2026-05-14"


def test_post_meal_plan_malformed_date_returns_422(client):
    _seed_basics(client)
    response = client.post(
        "/meal_plan",
        json={
            "date": "not-a-date",
            "mealOfDay": "Breakfast",
            "user_id": 1,
            "recipe_id": 1,
        },
    )
    assert response.status_code == 422


def test_post_meal_plan_missing_user_id_returns_422(client):
    _seed_basics(client)
    response = client.post(
        "/meal_plan",
        json={"date": "2026-05-14", "mealOfDay": "Breakfast", "recipe_id": 1},
    )
    assert response.status_code == 422


def test_post_meal_plan_missing_recipe_id_returns_422(client):
    _seed_basics(client)
    response = client.post(
        "/meal_plan",
        json={"date": "2026-05-14", "mealOfDay": "Breakfast", "user_id": 1},
    )
    assert response.status_code == 422


def test_get_meal_plan_by_id_returns_full_shape(client):
    _seed_basics(client)
    client.post(
        "/meal_plan",
        json={
            "date": "2026-05-14",
            "mealOfDay": "Breakfast",
            "user_id": 1,
            "recipe_id": 1,
        },
    )
    response = client.get("/meal_plan/1")
    assert response.status_code == 200
    assert response.json() == {
        "id": 1,
        "date": "2026-05-14",
        "mealOfDay": "Breakfast",
        "user_id": 1,
        "recipe_id": 1,
        "leftover": False,
    }


def test_get_meal_plan_missing_id_returns_404(client):
    response = client.get("/meal_plan/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Meal plan not found."}


def test_put_meal_plan_partial_preserves_unspecified_fields(client):
    _seed_basics(client)
    client.post(
        "/meal_plan",
        json={
            "date": "2026-05-14",
            "mealOfDay": "Breakfast",
            "user_id": 1,
            "recipe_id": 1,
        },
    )
    response = client.put("/meal_plan/1", json={"mealOfDay": "Lunch"})
    assert response.status_code == 200
    body = response.json()
    assert body["mealOfDay"] == "Lunch"
    assert body["date"] == "2026-05-14"
    assert body["user_id"] == 1
    assert body["recipe_id"] == 1


def test_put_meal_plan_z_suffix_date_parses(client):
    _seed_basics(client)
    client.post(
        "/meal_plan",
        json={
            "date": "2026-05-01",
            "mealOfDay": "Breakfast",
            "user_id": 1,
            "recipe_id": 1,
        },
    )
    # Verifies parse_date validator is wired on MealPlanUpdate as well as MealPlanCreate.
    response = client.put("/meal_plan/1", json={"date": "2026-05-14T00:00:00Z"})
    assert response.status_code == 200
    assert response.json()["date"] == "2026-05-14"


def test_put_meal_plan_explicit_null_date_returns_422(client):
    _seed_basics(client)
    client.post(
        "/meal_plan",
        json={
            "date": "2026-05-14",
            "mealOfDay": "Breakfast",
            "user_id": 1,
            "recipe_id": 1,
        },
    )
    response = client.put("/meal_plan/1", json={"date": None})
    assert response.status_code == 422
    assert "date cannot be null" in response.text


def test_put_meal_plan_missing_id_returns_404(client):
    response = client.put("/meal_plan/999", json={"mealOfDay": "Lunch"})
    assert response.status_code == 404
    assert response.json() == {"detail": "Meal plan not found."}


def test_delete_meal_plan_removes(client):
    _seed_basics(client)
    client.post(
        "/meal_plan",
        json={
            "date": "2026-05-14",
            "mealOfDay": "Breakfast",
            "user_id": 1,
            "recipe_id": 1,
        },
    )
    delete_response = client.delete("/meal_plan/1")
    assert delete_response.status_code == 200
    assert delete_response.json()["id"] == 1
    get_response = client.get("/meal_plan/1")
    assert get_response.status_code == 404


def test_delete_meal_plan_missing_id_returns_404(client):
    response = client.delete("/meal_plan/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Meal plan not found."}


def test_get_meal_plans_start_date_window_is_inclusive_lower_exclusive_upper(client):
    # Window is [start_date, start_date + 7 days). Lower bound inclusive, upper exclusive.
    _seed_basics(client)
    for d in ["2026-05-13", "2026-05-14", "2026-05-20", "2026-05-21"]:
        client.post(
            "/meal_plan",
            json={
                "date": d,
                "mealOfDay": "Breakfast",
                "user_id": 1,
                "recipe_id": 1,
            },
        )
    response = client.get("/meal_plans/?start_date=2026-05-14")
    assert response.status_code == 200
    dates_in_window = sorted(row["date"] for row in response.json())
    assert dates_in_window == ["2026-05-14", "2026-05-20"]


def test_get_meal_plans_no_start_date_returns_all(client):
    _seed_basics(client)
    for d in ["2026-05-13", "2026-05-14", "2026-05-21"]:
        client.post(
            "/meal_plan",
            json={
                "date": d,
                "mealOfDay": "Breakfast",
                "user_id": 1,
                "recipe_id": 1,
            },
        )
    response = client.get("/meal_plans/")
    assert response.status_code == 200
    assert len(response.json()) == 3


def test_post_meal_plan_orphan_user_id_returns_409(client):
    _seed_basics(client)
    response = client.post(
        "/meal_plan",
        json={"date": "2026-05-14", "mealOfDay": "Breakfast", "user_id": 999, "recipe_id": 1},
    )
    assert response.status_code == 409
    assert response.json() == {"detail": "Meal plan already exists."}


def test_post_meal_plan_orphan_recipe_id_returns_409(client):
    _seed_basics(client)
    response = client.post(
        "/meal_plan",
        json={"date": "2026-05-14", "mealOfDay": "Breakfast", "user_id": 1, "recipe_id": 999},
    )
    assert response.status_code == 409
    assert response.json() == {"detail": "Meal plan already exists."}


def test_put_meal_plan_orphan_recipe_id_returns_409(client):
    _seed_basics(client)
    client.post(
        "/meal_plan",
        json={"date": "2026-05-14", "mealOfDay": "Breakfast", "user_id": 1, "recipe_id": 1},
    )
    response = client.put("/meal_plan/1", json={"recipe_id": 999})
    assert response.status_code == 409
    assert response.json() == {"detail": "Meal plan already exists."}


_BREAKFAST = {"date": "2026-05-14", "mealOfDay": "Breakfast", "user_id": 1, "recipe_id": 1}


def test_post_meal_plan_defaults_leftover_false(client):
    _seed_basics(client)
    response = client.post("/meal_plan", json=_BREAKFAST)
    assert response.status_code == 200
    assert response.json()["leftover"] is False


def test_post_meal_plan_with_leftover_true(client):
    _seed_basics(client)
    response = client.post("/meal_plan", json={**_BREAKFAST, "leftover": True})
    assert response.status_code == 200
    assert response.json()["leftover"] is True
    list_response = client.get("/meal_plans/?start_date=2026-05-14")
    assert list_response.status_code == 200
    assert list_response.json()[0]["leftover"] is True


def test_post_meal_plan_explicit_null_leftover_returns_422(client):
    _seed_basics(client)
    response = client.post("/meal_plan", json={**_BREAKFAST, "leftover": None})
    assert response.status_code == 422


def test_put_meal_plan_sets_leftover(client):
    _seed_basics(client)
    client.post("/meal_plan", json=_BREAKFAST)
    response = client.put("/meal_plan/1", json={"leftover": True})
    assert response.status_code == 200
    assert response.json() == {"id": 1, **_BREAKFAST, "leftover": True}


def test_put_meal_plan_explicit_null_leftover_returns_422(client):
    _seed_basics(client)
    client.post("/meal_plan", json=_BREAKFAST)
    response = client.put("/meal_plan/1", json={"leftover": None})
    assert response.status_code == 422
    assert "leftover cannot be null" in response.text
    assert client.get("/meal_plan/1").json()["leftover"] is False
