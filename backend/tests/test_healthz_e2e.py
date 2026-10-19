import time


def test_uptime_increases_across_successive_requests(client):
    u1 = client.get("/healthz").json()["uptime"]
    time.sleep(0.05)
    u2 = client.get("/healthz").json()["uptime"]
    assert u2 > u1, f"expected uptime to grow, got u1={u1} u2={u2}"


def test_dependencies_reflects_failure_when_db_unreachable(client, monkeypatch):
    from routers import health

    def broken_check(_session):
        return "error: simulated db failure"

    monkeypatch.setattr(health, "check_database", broken_check)
    response = client.get("/healthz")
    assert response.status_code == 503
    deps = response.json()["dependencies"]
    assert deps["database"] == "error: simulated db failure"


def test_healthz_failure_body_is_generic_when_db_probe_raises(client, monkeypatch):
    # A real probe failure (not a stubbed check_database) must surface only the
    # generic message: no exception text in the 503 body.
    from app import app
    from database import get_session
    from routers import health

    class BrokenSession:
        def exec(self, *args, **kwargs):
            raise RuntimeError("simulated driver failure at /secret/path.db")

    def broken_session_override():
        yield BrokenSession()

    monkeypatch.setitem(app.dependency_overrides, get_session, broken_session_override)
    response = client.get("/healthz")
    assert response.status_code == 503
    body = response.json()
    assert set(body) == {"uptime", "version", "dependencies"}
    assert body["dependencies"]["database"] == health.DATABASE_CHECK_FAILED
    assert "secret" not in response.text
    assert "simulated driver failure" not in response.text


def test_healthz_independent_of_seed_state(client):
    # /healthz must not depend on the seed data being present (the autouse
    # fixture in conftest patches needs_seed -> False, so seeding is skipped).
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json()["dependencies"]["database"] == "ok"
