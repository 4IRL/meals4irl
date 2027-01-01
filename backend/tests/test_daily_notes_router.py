import itertools
import threading

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine

from app import app
from database import enable_sqlite_foreign_keys, get_session

DAY = "2025-10-08"
BY_DAY = f"/daily_note/by_day/{DAY}"
_ids = itertools.count(1)


def _save_id() -> str:
    return f"{next(_ids):032x}"


def _set(client, notes, shown, *, save_id=None, withdraws=(), day=DAY):
    body = {"notes": notes, "shown": shown, "saveId": save_id or _save_id(), "withdraws": list(withdraws)}
    return client.put(f"/daily_note/by_day/{day}", json=body)


def _stored(client) -> list[tuple[str, str]]:
    return [(note["day"], note["notes"]) for note in client.get("/daily_notes/").json()]


@pytest.fixture(name="devices")
def devices_fixture(tmp_path):
    """A client whose requests each get their own connection to one database file, as in the app."""
    engine = create_engine(f"sqlite:///{tmp_path / 'notes.db'}")
    enable_sqlite_foreign_keys(engine)
    SQLModel.metadata.create_all(engine)

    def own_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = own_session
    yield TestClient(app)
    app.dependency_overrides.pop(get_session, None)
    engine.dispose()


def _at_once(*requests) -> list:
    gate = threading.Barrier(len(requests))
    answers: list = [None] * len(requests)

    def send(index, request) -> None:
        gate.wait()
        answers[index] = request()

    threads = [threading.Thread(target=send, args=pair) for pair in enumerate(requests)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return answers


# CRUD


def test_post_daily_note_creates(client):
    response = client.post("/daily_note", json={"day": DAY, "notes": "  Soccer practice \n"})
    assert response.status_code == 200
    assert response.json() == {"id": 1, "day": DAY, "notes": "Soccer practice"}
    assert client.get("/daily_note/1").json() == response.json()


@pytest.mark.parametrize("body", [{"notes": "x"}, {"day": None, "notes": "x"}, {"day": DAY}, {"day": DAY, "notes": " \n"}])
def test_post_needs_a_day_and_a_text(client, body):
    assert client.post("/daily_note", json=body).status_code == 422
    assert _stored(client) == []


def test_post_for_a_date_with_a_note_returns_409(client):
    client.post("/daily_note", json={"day": DAY, "notes": "first"})
    assert client.post("/daily_note", json={"day": DAY, "notes": "second"}).status_code == 409
    assert _stored(client) == [(DAY, "first")]


def test_get_daily_notes_filters_the_week(client):
    days = ["2025-10-12", "2025-10-04", "2025-10-11", "2025-10-05"]
    for day in days:
        client.post("/daily_note", json={"day": day, "notes": day})
    week = client.get("/daily_notes/?start_date=2025-10-05").json()
    assert [note["day"] for note in week] == ["2025-10-05", "2025-10-11"]
    assert [day for day, _ in _stored(client)] == sorted(days)


def test_get_daily_note_by_day(client):
    assert client.get(BY_DAY).status_code == 404
    created = client.post("/daily_note", json={"day": DAY, "notes": "Soccer"}).json()
    assert client.get(BY_DAY).json() == created


def test_put_daily_note_updates_notes_field(client):
    client.post("/daily_note", json={"day": DAY, "notes": "Soccer"})
    response = client.put("/daily_note/1", json={"notes": " Late shift "})
    assert response.json() == {"id": 1, "day": DAY, "notes": "Late shift"}


@pytest.mark.parametrize("body", [{}, {"notes": None}, {"notes": " "}, {"notes": "x", "day": "2025-10-09"}])
def test_put_daily_note_rejects_a_blank_text_and_a_new_day(client, body):
    client.post("/daily_note", json={"day": DAY, "notes": "Soccer"})
    assert client.put("/daily_note/1", json=body).status_code == 422
    assert _stored(client) == [(DAY, "Soccer")]


def test_delete_daily_note_removes(client):
    client.post("/daily_note", json={"day": DAY, "notes": "Soccer"})
    assert client.delete("/daily_note/1").json()["notes"] == "Soccer"
    assert _stored(client) == []


@pytest.mark.parametrize("method, body", [("get", None), ("put", {"notes": "x"}), ("delete", None)])
def test_unknown_id_returns_404(client, method, body):
    assert client.request(method, "/daily_note/9", json=body).status_code == 404


# Setting the note of a date


def test_set_adds_changes_and_clears(client):
    added = _set(client, " Soccer ", None)
    assert added.status_code == 200
    assert added.json() == {"id": 1, "day": DAY, "notes": "Soccer"}
    assert _set(client, "Late shift", "Soccer").json()["notes"] == "Late shift"
    assert _stored(client) == [(DAY, "Late shift")]
    cleared = _set(client, "  ", "Late shift")
    assert (cleared.status_code, cleared.json()) == (200, None)
    assert _stored(client) == []


def test_set_leaves_other_dates_alone(client):
    _set(client, "Monday", None, day="2025-10-06")
    _set(client, "Soccer", None)
    _set(client, "", "Soccer")
    assert _stored(client) == [("2025-10-06", "Monday")]


@pytest.mark.parametrize("stored, wanted, shown", [("theirs", "mine", None), ("theirs", "mine", "old"), ("theirs", "", "old"), (None, "mine", "old")])
def test_set_is_refused_when_the_note_is_not_the_one_shown(client, stored, wanted, shown):
    if stored:
        _set(client, stored, None)
    assert _set(client, wanted, shown).status_code == 409
    assert _stored(client) == ([(DAY, stored)] if stored else [])


@pytest.mark.parametrize("shown, notes", [(None, "Soccer"), ("old", "Soccer"), ("old", "")])
def test_the_same_save_sent_again_changes_nothing(client, shown, notes):
    if shown:
        _set(client, shown, None)
    save_id = _save_id()
    first = _set(client, notes, shown, save_id=save_id)
    stored = _stored(client)
    # The browser's own copy, and the user pressing Save again.
    for again in (_set(client, notes, shown, save_id=save_id), _set(client, notes, shown, withdraws=[save_id])):
        assert (again.status_code, again.json()) == (200, first.json())
    assert _stored(client) == stored


def test_a_lost_save_that_arrives_late_is_refused(client):
    lost = _save_id()
    # The user took the text back and saved to make sure.
    assert _set(client, "", None, withdraws=[lost]).status_code == 200
    assert _set(client, "Soccer", None, save_id=lost).status_code == 503
    assert _stored(client) == []


def test_a_refused_save_still_withdraws_the_lost_one(client):
    _set(client, "theirs", None)
    lost = _save_id()
    assert _set(client, "mine", None, withdraws=[lost]).status_code == 409
    assert _set(client, "lost", "theirs", save_id=lost).status_code == 503
    assert _stored(client) == [(DAY, "theirs")]


def test_a_second_copy_does_not_bring_back_a_note_cleared_since(client):
    save_id = _save_id()
    _set(client, "Soccer", None, save_id=save_id)
    _set(client, "", "Soccer")
    assert _set(client, "Soccer", None, save_id=save_id).status_code == 503
    assert _stored(client) == []


# Two devices at once


def test_two_devices_adding_a_note_at_once_store_one(devices):
    for number in range(1, 16):
        day = f"2025-11-{number:02}"
        answers = _at_once(
            lambda: _set(devices, "one", None, day=day),
            lambda: _set(devices, "two", None, day=day),
            lambda: devices.post("/daily_note", json={"day": day, "notes": "three"}),
        )
        assert sorted(answer.status_code for answer in answers) == [200, 409, 409]
        winner = next(answer.json() for answer in answers if answer.status_code == 200)
        assert devices.get("/daily_notes/").json()[-1] == winner
        assert len(_stored(devices)) == number


def test_two_devices_changing_a_note_at_once_the_second_is_told(devices):
    shown = None
    for number in range(15):
        texts = [f"a{number}", f"b{number}"]
        answers = _at_once(*(lambda text=text: _set(devices, text, shown) for text in texts))
        assert sorted(answer.status_code for answer in answers) == [200, 409]
        shown = next(answer.json()["notes"] for answer in answers if answer.status_code == 200)
        assert _stored(devices) == [(DAY, shown)]
