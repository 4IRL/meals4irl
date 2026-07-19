import time

import pytest

from routers.health import check_database, compute_uptime_seconds


def test_compute_uptime_returns_elapsed_seconds():
    started = time.monotonic() - 1.5
    assert compute_uptime_seconds(started) >= 1.5


def test_compute_uptime_grows_monotonically():
    started = time.monotonic()
    u1 = compute_uptime_seconds(started)
    time.sleep(0.01)
    u2 = compute_uptime_seconds(started)
    assert u2 > u1


def test_check_database_returns_ok_for_working_session(session):
    assert check_database(session) == "ok"


def test_check_database_reports_error_for_broken_session():
    class BrokenSession:
        def exec(self, *args, **kwargs):
            raise RuntimeError("simulated db failure")

    result = check_database(BrokenSession())
    assert result != "ok"
    assert "error" in result.lower() or "fail" in result.lower()
