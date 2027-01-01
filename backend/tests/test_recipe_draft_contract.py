"""Pins the `POST /recipe/draft` wire contract (F23, `docs/recipe-format.md`).

The JSON schema of the request and response models is compared against a
committed snapshot, so any field change has to update the snapshot (and with it
the spec and the frontend mirror type) in the same PR.
"""

import json
import re
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from enums import countUnitsEnum, massUnitsEnum, volumeUnitsEnum
from services.recipe_draft import (
    _UNIT_ALIASES,
    DraftIngredientLine,
    DraftMeasure,
    DraftRefSegment,
    RecipeDraftRequest,
    RecipeDraftResponse,
    RecipeUrlDraftRequest,
    draftWarningCodeEnum,
)
from services.unit_conversion import unit_family

_SNAPSHOT_PATH = Path(__file__).parent.joinpath("snapshots", "recipe_draft_schema.json")

_REGENERATE_COMMAND = (
    "cd backend && mkdir -p tests/snapshots && .venv/bin/python -c \"import json; "
    "from services.recipe_draft import RecipeDraftRequest as Q, RecipeDraftResponse as R; "
    "print(json.dumps({'request': Q.model_json_schema(), 'response': R.model_json_schema()}, "
    "indent=2, sort_keys=True, ensure_ascii=False))\" > tests/snapshots/recipe_draft_schema.json"
)

_CAMEL_CASE_KEY_RE = re.compile(r"^[a-z][a-zA-Z]*$")


def test_response_schema_is_pinned() -> None:
    pinned = json.loads(_SNAPSHOT_PATH.read_text(encoding="utf-8"))
    current = {
        "request": RecipeDraftRequest.model_json_schema(),
        "response": RecipeDraftResponse.model_json_schema(),
    }
    assert pinned == current, (
        "The recipe draft schema changed. Update docs/recipe-format.md and "
        "frontend/types/RecipeDraftTypes.ts, then regenerate the snapshot with: "
        f"{_REGENERATE_COMMAND}"
    )


def test_url_request_takes_an_address_only() -> None:
    schema = RecipeUrlDraftRequest.model_json_schema()
    assert (list(schema["properties"]), schema["required"]) == (["url"], ["url"])


def test_response_keys_are_camel_case() -> None:
    schema = RecipeDraftResponse.model_json_schema()
    property_maps: list[dict[str, Any]] = [schema["properties"]]
    for definition in schema.get("$defs", {}).values():
        # Enum definitions (draftWarningCodeEnum and the unit enums) carry no properties.
        if "properties" in definition:
            property_maps.append(definition["properties"])
    keys = [key for properties in property_maps for key in properties]
    assert keys
    bad_keys = [key for key in keys if not _CAMEL_CASE_KEY_RE.match(key)]
    assert bad_keys == []


def test_unit_fields_use_line_unit_vocabulary() -> None:
    assert DraftIngredientLine(raw="x", name="x", unit="g").unit == "g"
    with pytest.raises(ValidationError):
        DraftRefSegment(ingredientIndex=0, unit="cups")
    with pytest.raises(ValidationError):
        DraftMeasure(unit="x")
    assert DraftRefSegment(ingredientIndex=1, qty=30, unit="g").model_dump(mode="json") == {
        "t": "ref",
        "ingredientIndex": 1,
        "qty": 30.0,
        "unit": "g",
    }


def test_unit_aliases_map_into_vocabulary() -> None:
    vocab = {
        unit.value
        for unit_enum in (massUnitsEnum, volumeUnitsEnum, countUnitsEnum)
        for unit in unit_enum
    }
    assert set(_UNIT_ALIASES.values()) <= vocab
    assert {value.lower() for value in vocab} <= set(_UNIT_ALIASES)
    for value in _UNIT_ALIASES.values():
        unit_family(value)


def test_warning_codes() -> None:
    assert {code.value for code in draftWarningCodeEnum} == {
        "UNPARSED_INGREDIENT",
        "AMBIGUOUS_UNIT",
        "PRE_HEADER_TEXT",
        "UNKNOWN_SECTION",
        "WARNINGS_TRUNCATED",
        "REF_UNIT_MISMATCH",
        "REF_AMOUNT_RESTATED",
        "SUSPECT_SIZE_WORD",
        "ALT_MEASURE",
        "REF_NAME_PARTIAL",
        "UNMATCHED_INGREDIENT",
        "SEVERAL_RECIPES",
        "PAGE_PARTLY_READ",
    }
