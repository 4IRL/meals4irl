"""Writes are accepted from the app itself, the CORS list and callers that are not web pages.

Each case is the headers a browser sends in that setup, as the backend receives them.
"""

import json

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlmodel import Session, select

from app import app
from models import Room

APP = "https://meals.example"
ELSEWHERE = "https://elsewhere.example"

ACCEPTED = {
    "a script, a test or curl": {},
    "the app at its own address behind Caddy": {
        "Host": "meals.example", "Origin": APP, "Sec-Fetch-Site": "same-origin"},
    "the same in Safari before 16.4": {"Host": "meals.example", "Origin": APP},
    "an address typed with capitals": {"Host": "Meals.Example", "Origin": APP},
    "the dev server": {
        "Host": "localhost:5173", "Origin": "http://localhost:5173", "Sec-Fetch-Site": "same-origin"},
    "the dev server under its IP address": {"Host": "127.0.0.1:5173", "Origin": "http://127.0.0.1:5173"},
    "the dev server on another port": {"Host": "localhost:5174", "Origin": "http://localhost:5174"},
    "dev:lan on a phone": {
        "Host": "192.168.1.20:5173", "Origin": "https://192.168.1.20:5173", "Sec-Fetch-Site": "same-origin"},
    "dev:lan on a phone with older Safari": {"Host": "192.168.1.20:5173", "Origin": "https://192.168.1.20:5173"},
    "dev:lan over IPv6": {"Host": "[fd00::20]:5173", "Origin": "https://[fd00::20]:5173"},
    "VITE_API_BASE_URL on the same host": {
        "Host": "localhost:8000", "Origin": "http://localhost:5173", "Sec-Fetch-Site": "same-site"},
    "VITE_API_BASE_URL by IP address": {
        "Host": "127.0.0.1:8000", "Origin": "http://localhost:5173", "Sec-Fetch-Site": "cross-site"},
    "a request the user started": {"Host": "meals.example", "Sec-Fetch-Site": "none"},
}  # fmt: skip

REFUSED = {
    "another website": {"Host": "meals.example", "Origin": ELSEWHERE, "Sec-Fetch-Site": "cross-site"},
    "another website, no Origin": {"Host": "meals.example", "Sec-Fetch-Site": "cross-site"},
    "another website, older Safari": {"Host": "meals.example", "Origin": ELSEWHERE},
    "a page without an origin": {"Host": "meals.example", "Origin": "null"},
    "a neighbour under the same domain": {
        "Host": "meals.example", "Origin": "https://other.meals.example", "Sec-Fetch-Site": "same-site"},
    "another port of the same machine": {"Host": "192.168.1.20:5173", "Origin": "http://192.168.1.20:8080"},
    "an origin that only starts like the host": {"Host": "meals.example", "Origin": APP + ".elsewhere.example"},
    "an origin that only starts like a listed one": {"Host": "meals.example", "Origin": "http://localhost:5173.example"},
    "a value the browser may add one day": {"Host": "meals.example", "Origin": ELSEWHERE, "Sec-Fetch-Site": "new"},
}  # fmt: skip


@pytest.mark.parametrize("headers", ACCEPTED.values(), ids=ACCEPTED)
def test_accepts(client: TestClient, session: Session, headers: dict[str, str]) -> None:
    assert client.post("/room", json={"name": "Cellar"}, headers=headers).status_code == 200
    assert client.post("/grocery_items/generate?start_date=2026-01-04", headers=headers).status_code == 200
    room = session.exec(select(Room)).one()
    assert client.put(f"/room/{room.id}", json={"name": "Attic"}, headers=headers).status_code == 200
    assert client.delete(f"/room/{room.id}", headers=headers).status_code == 200


@pytest.mark.parametrize("headers", REFUSED.values(), ids=REFUSED)
def test_refuses(client: TestClient, session: Session, headers: dict[str, str]) -> None:
    session.add(Room(id=1, name="Cellar"))
    session.commit()
    answers = [
        client.post("/room", json={"name": "Attic"}, headers=headers),
        # As a browser sends it without asking: no Content-Type.
        client.post("/room", content=json.dumps({"name": "Attic"}), headers=headers),
        client.post("/grocery_items/generate?start_date=2026-01-04", headers=headers),
        client.put("/room/1", json={"name": "Attic"}, headers=headers),
        client.delete("/room/1", headers=headers),
        client.request("PATCH", "/room/1", headers=headers),
    ]
    assert [answer.status_code for answer in answers] == [403] * len(answers)
    session.expire_all()
    assert [room.name for room in session.exec(select(Room))] == ["Cellar"]
    # Reading stays as it was: CORS keeps the answer from other pages.
    assert client.get("/rooms/", headers=headers).status_code == 200


def test_preflight_requests_are_still_answered(client: TestClient) -> None:
    ask = {"Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type"}
    allowed = client.options("/room", headers={"Origin": "http://localhost:5173", "Sec-Fetch-Site": "same-site", **ask})
    assert (allowed.status_code, allowed.headers["access-control-allow-origin"]) == (200, "http://localhost:5173")
    assert client.options("/room", headers={"Origin": ELSEWHERE, "Sec-Fetch-Site": "cross-site", **ask}).status_code == 400


def test_no_get_route_changes_data(client: TestClient, session: Session) -> None:
    """GET is not checked, so it must only read. A new GET route is covered as soon as it exists."""
    recipe = {
        "title": "Toast", "recipe_kind_id": 1, "lastAssigned": "2026-01-01",
        "recipeIngredients": [{"ingredient_id": 1, "order": 0, "qty": 1, "unit": "g"}],
        "instructions": [{"order": 0, "content": [{"t": "ref", "ingredient_index": 0}]}],
    }  # fmt: skip
    for path, body in (
        ("/ingredient", {"name": "bread", "density": 1, "massUnit": "g", "volumeUnit": "mL"}),
        ("/recipe_kind", {"name": "Bread", "color": "#112233"}),
        ("/user", {"name": "Ana"}),
        ("/room", {"name": "Cellar"}),
        ("/store", {"name": "Corner", "color": "#112233"}),
        ("/product", {"name": "Loaf", "barcode": "123", "containerSize": 1, "containerUnit": "g", "ingredient_id": 1}),
        ("/pantry_item", {"product_id": 1, "qty": 1, "lastStocked": "2026-01-01"}),
        ("/recipe", recipe),
        ("/meal_plan", {"recipe_id": 1, "user_id": 1, "date": "2026-01-05", "mealOfDay": "Dinner", "leftover": False}),
        ("/grocery_item", {"ingredient_id": 1, "qty": 1, "unit": "g"}),
    ):
        response = client.post(path, json=body)
        assert response.status_code == 200, (path, response.text)
    # The planner's day notes have their own branch; without it there is no such route yet.
    if any(getattr(route, "path", None) == "/daily_note" for route in app.routes):
        assert client.post("/daily_note", json={"day": "2026-01-05", "notes": "Late shift"}).status_code == 200
    statements: list[str] = []
    bind = session.get_bind()
    event.listen(bind, "before_cursor_execute", lambda _c, _cu, statement, *_rest: statements.append(statement))
    queries = {"/ingredient/{ingredient_id}/convert": {"qty": 1, "from_unit": "g", "to_unit": "mL"},
               "/meal_plans/": {"start_date": "2026-01-04"}}  # fmt: skip
    routes = [route for route in app.routes if isinstance(route, APIRoute) and "GET" in route.methods]
    assert len(routes) > 20
    for route in routes:
        path = route.path.replace("{barcode}", "123").replace("{day}", "2026-01-05")
        for name in route.param_convertors:
            path = path.replace("{" + name + "}", "1")
        response = client.get(path, params=queries.get(route.path))
        assert response.status_code == 200, (route.path, response.text)
    assert [statement for statement in statements if not statement.lstrip().upper().startswith(("SELECT", "PRAGMA"))] == []
