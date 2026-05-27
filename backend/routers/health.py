import time

from fastapi import APIRouter, Depends, Request
from sqlalchemy import text
from sqlmodel import Session

from database import get_session

VERSION = "0.1.0"

router = APIRouter()


def compute_uptime_seconds(started: float) -> float:
    return max(0.0, time.monotonic() - started)


def check_database(session) -> str:
    try:
        session.exec(text("SELECT 1")).first()
        return "ok"
    except Exception as e:
        return f"error: {e}"


@router.get("/healthz")
def healthz(request: Request, session: Session = Depends(get_session)):
    started = getattr(request.app.state, "started_at", time.monotonic())
    return {
        "uptime": compute_uptime_seconds(started),
        "version": VERSION,
        "dependencies": {
            "database": check_database(session),
        },
    }
