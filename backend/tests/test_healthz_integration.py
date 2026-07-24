def test_healthz_returns_200(client):
    response = client.get("/healthz")
    assert response.status_code == 200


def test_healthz_response_has_required_keys(client):
    body = client.get("/healthz").json()
    assert "uptime" in body
    assert "version" in body
    assert "dependencies" in body


def test_healthz_uptime_is_non_negative_number(client):
    uptime = client.get("/healthz").json()["uptime"]
    assert isinstance(uptime, (int, float))
    assert uptime >= 0


def test_healthz_version_is_non_empty_string(client):
    version = client.get("/healthz").json()["version"]
    assert isinstance(version, str)
    assert len(version) > 0


def test_healthz_dependencies_is_dict_with_database_key(client):
    deps = client.get("/healthz").json()["dependencies"]
    assert isinstance(deps, dict)
    assert "database" in deps


def test_healthz_database_ok_when_reachable(client):
    deps = client.get("/healthz").json()["dependencies"]
    assert deps["database"] == "ok"


def test_healthz_does_not_break_root_route(client):
    # Adding /healthz must not regress the existing root route.
    assert client.get("/").status_code == 200
    assert client.get("/").json() == {"Hello": "World"}
