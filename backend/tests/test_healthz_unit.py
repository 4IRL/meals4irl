import logging
import time

import pytest

from routers.health import DATABASE_CHECK_FAILED, check_database, compute_uptime_seconds


def test_compute_uptime_returns_elapsed_seconds():
    started = time.monotonic() - 1.5
    assert compute_uptime_seconds(started) >= 1.5


def test_compute_uptime_grows_monotonically():
    started = time.monotonic()
    u1 = compute_uptime_seconds(started)
    time.sleep(0.01)
    u2 = compute_uptime_seconds(started)
    assert u2 > u1


def test_compute_uptime_clamps_negative_to_zero():
    # A start time in the future (e.g. a bad started_at) must never report negative uptime.
    started = time.monotonic() + 60.0
    assert compute_uptime_seconds(started) == 0.0


def test_check_database_returns_ok_for_working_session(session):
    assert check_database(session) == "ok"


def test_check_database_reports_error_for_broken_session(caplog):
    class BrokenSession:
        def exec(self, *args, **kwargs):
            raise RuntimeError("simulated db failure /secret/path.db")

    with caplog.at_level(logging.ERROR, logger="uvicorn"):
        result = check_database(BrokenSession())
    # The "error:" prefix is the contract callers rely on; the exact value pins the generic text.
    assert result.startswith("error:")
    assert result == DATABASE_CHECK_FAILED
    # The exception detail stays out of the returned string ...
    assert "simulated db failure" not in result
    assert "/secret/path.db" not in result
    # ... and goes to the server log with its traceback.
    failure_records = [record for record in caplog.records if record.name == "uvicorn"]
    assert len(failure_records) == 1
    assert failure_records[0].levelno == logging.ERROR
    assert failure_records[0].exc_info is not None
    assert "simulated db failure /secret/path.db" in caplog.text
