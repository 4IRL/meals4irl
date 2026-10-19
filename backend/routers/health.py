import logging
import time

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlmodel import Session

from database import get_session

VERSION = "0.1.0"

DATABASE_CHECK_FAILED = "error: database check failed"

logger = logging.getLogger("uvicorn")

router = APIRouter(tags=["health"])


def compute_uptime_seconds(started: float) -> float:
    return max(0.0, time.monotonic() - started)


def check_database(session) -> str:
    try:
        session.exec(text("SELECT 1")).first()
        return "ok"
    except Exception:
        # The traceback stays in the server log; the response body carries
        # only a generic message so driver/path details never leak.
        logger.exception("Health check: database probe failed")
        return DATABASE_CHECK_FAILED


@router.get("/healthz")
def healthz(request: Request, session: Session = Depends(get_session)):
    started = request.app.state.started_at
    dependencies = {
        "database": check_database(session),
    }
    body = {
        "uptime": compute_uptime_seconds(started),
        "version": VERSION,
        "dependencies": dependencies,
    }
    if any(dependency_status != "ok" for dependency_status in dependencies.values()):
        return JSONResponse(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, content=body)
    return body
