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
    deps = client.get("/healthz").json()["dependencies"]
    assert deps["database"] != "ok"
    assert "error" in deps["database"].lower() or "fail" in deps["database"].lower()


def test_healthz_independent_of_seed_state(client):
    # /healthz must not depend on the seed data being present (the autouse
    # fixture in conftest patches needs_seed -> False, so seeding is skipped).
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json()["dependencies"]["database"] == "ok"
