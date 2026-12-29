import os
import subprocess
import sys
from pathlib import Path

import pytest
from sqlmodel import SQLModel, create_engine

import models  # noqa: F401 (registers every table)

BACKEND_DIR = Path(__file__).resolve().parents[1]
SCRIPTS = (
    "migrate_unit_strings",
    "rebuild_product_table",
    "rebuild_pantryitem_table",
    "rebuild_recipe_mealplan_tables",
    "clean_stacked_meal_slots",
)


def _run(script: str, folder: Path, db_path: Path) -> subprocess.CompletedProcess[str]:
    environment = {**os.environ, "PYTHONPATH": str(BACKEND_DIR), "M4I_DB_PATH": str(db_path)}
    return subprocess.run(
        [sys.executable, "-m", f"scripts.{script}"], cwd=folder, env=environment, capture_output=True, text=True
    )


@pytest.mark.parametrize("script", SCRIPTS)
def test_script_acts_on_the_override_not_the_current_directory(script: str, tmp_path: Path) -> None:
    decoy = tmp_path / "M4I.db"
    decoy.write_bytes(b"not a database")
    target = tmp_path / "data" / "M4I.db"
    target.parent.mkdir()

    missing = _run(script, tmp_path, target)
    assert missing.returncode != 0
    assert f"{target} (from M4I_DB_PATH) not found" in missing.stderr

    engine = create_engine(f"sqlite:///{target}")
    SQLModel.metadata.create_all(engine)
    engine.dispose()
    if script == "migrate_unit_strings":
        without_backup = _run(script, tmp_path, target)
        assert without_backup.returncode != 0
        assert f"{target}.bak not found" in without_backup.stderr
        Path(f"{target}.bak").write_bytes(target.read_bytes())

    current = _run(script, tmp_path, target)
    assert current.returncode == 0, current.stderr
    assert decoy.read_bytes() == b"not a database"
