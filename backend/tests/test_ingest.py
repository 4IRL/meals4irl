"""The extractor seam (F24): adapters behind `services.ingest.extract_draft`."""

from typing import get_args

import pytest
from fastapi.testclient import TestClient

from services.ingest import ADAPTERS, extract_draft
from services.ingest.base import SourceKind
from services.recipe_draft import (
    CatalogEntry,
    DraftSource,
    RecipeDraftResponse,
    draft_from_lines,
    parse_recipe_draft,
)
from tests.recipe_ingest_samples import QUICHE_TEXT

CATALOG = (CatalogEntry(1, "flour", ("AP",)), CatalogEntry(2, "salt"))


def test_text_adapter_returns_the_parser_draft() -> None:
    assert extract_draft("text", QUICHE_TEXT, CATALOG) == parse_recipe_draft(QUICHE_TEXT, CATALOG)


def test_source_kinds_match_the_draft_contract() -> None:
    assert get_args(SourceKind) == get_args(DraftSource.model_fields["kind"].annotation)


def test_a_kind_without_an_adapter_is_an_error() -> None:
    with pytest.raises(KeyError):
        extract_draft("video", "https://example.com/v", CATALOG)


def test_route_goes_through_the_registered_adapter(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[tuple[str, object]] = []

    class FakeAdapter:
        def extract(self, content, catalog=None):
            seen.append((content, catalog))
            return RecipeDraftResponse(title="From the adapter")

    monkeypatch.setitem(ADAPTERS, "text", FakeAdapter())
    response = client.post("/recipe/draft", json={"rawText": "Soup"})
    assert response.status_code == 200
    assert response.json()["title"] == "From the adapter"
    assert seen == [("Soup", ())]


def test_draft_from_lines_reads_lines_as_pasted_text_is_read() -> None:
    """An adapter that already has lines and steps gets the same lines, refs and warnings."""
    text = "Dough\n\nIngredients\n1 1/2 cups (180g) flour, AP\n1 tsp salt\n\nInstructions\nMix 180g flour with 2 tbsp salt."
    draft = draft_from_lines(
        [(0, None, "1 1/2 cups (180g) flour, AP"), (0, None, "1 tsp salt")],
        [(0, None, "Mix 180g flour with 2 tbsp salt.")],
        CATALOG,
        title="Dough",
    )
    assert draft == parse_recipe_draft(text, CATALOG)
    assert [warning.code.value for warning in draft.warnings] == ["ALT_MEASURE", "REF_UNIT_MISMATCH"]
    assert [line.ingredientId for line in draft.recipeIngredients] == [1, 2]


def test_draft_from_lines_keeps_groups_notes_and_sources() -> None:
    source = DraftSource(kind="url", url="https://example.com/pie")
    draft = draft_from_lines(
        [(0, "Crust", "1 cup flour"), (1, "Filling", "2 eggs")], [], notes="Serves 4", sources=[source]
    )
    assert [line.groupTitle for line in draft.recipeIngredients] == ["Crust", "Filling"]
    assert (draft.notes, draft.sources, draft.instructions) == ("Serves 4", [source], [])
