"""Tests for POST /recipe/draft — the deterministic header-split parser stub.

The parser is intentionally simple (see services/recipe_draft.py docstring). These
tests pin the three guarantees the parser must hold for the future AI replacement
to swap in cleanly:
1. Round-trips the canonical sourdough text through the seeder → renderer →
   parser loop (uses SOURDOUGH_CANONICAL_TEXT from services.sourdough_fixture).
2. Unparseable ingredient lines append a warning but keep the rest of the
   recipe intact.
3. Unknown section headers warn and skip rather than blowing up.
"""

from services.sourdough_fixture import SOURDOUGH_CANONICAL_TEXT


def test_parses_user_sourdough_example_into_three_sections(client):
    response = client.post(
        "/recipe/draft", json={"raw_text": SOURDOUGH_CANONICAL_TEXT}
    )
    assert response.status_code == 200
    body = response.json()
    assert len(body["recipe_ingredients"]) == 5
    assert len(body["recipe_instructions"]) == 6
    assert body["warnings"] == []


def test_unparseable_ingredient_line_adds_warning(client):
    raw = (
        "Ingredients\n"
        "\n"
        "750g flour, whole wheat\n"
        "stray comment that is not an ingredient\n"
        "800g water\n"
        "\n"
        "Instructions\n"
        "\n"
        "Mix everything.\n"
    )
    response = client.post("/recipe/draft", json={"raw_text": raw})
    assert response.status_code == 200
    body = response.json()
    # Two parseable ingredients survive; one warning for the bad line.
    assert len(body["recipe_ingredients"]) == 2
    assert len(body["recipe_instructions"]) == 1
    assert len(body["warnings"]) == 1
    assert "Could not parse ingredient line" in body["warnings"][0]
    assert "stray comment" in body["warnings"][0]


def test_empty_raw_text_returns_empty_collections(client):
    response = client.post("/recipe/draft", json={"raw_text": ""})
    assert response.status_code == 200
    body = response.json()
    assert body["notes"] is None
    assert body["recipe_ingredients"] == []
    assert body["recipe_instructions"] == []
    assert body["warnings"] == []


def test_content_before_any_header_is_dropped(client):
    # Prose lines that appear before any known header (and that don't match the
    # header-shaped `^[A-Z][a-zA-Z]+$` pattern) leave `current_section` as None,
    # so they are silently dropped with no warnings and no parsed content.
    raw = "just some loose text\nthat has no section headers\nat all\n"
    response = client.post("/recipe/draft", json={"raw_text": raw})
    assert response.status_code == 200
    body = response.json()
    assert body["notes"] is None
    assert body["recipe_ingredients"] == []
    assert body["recipe_instructions"] == []
    assert body["warnings"] == []


def test_unknown_section_header_adds_warning(client):
    raw = (
        "Notes\n"
        "\n"
        "A note line.\n"
        "\n"
        "Equipment\n"
        "\n"
        "Dutch oven\n"
        "Stand mixer\n"
        "\n"
        "Ingredients\n"
        "\n"
        "100g flour\n"
        "\n"
        "Instructions\n"
        "\n"
        "Mix.\n"
    )
    response = client.post("/recipe/draft", json={"raw_text": raw})
    assert response.status_code == 200
    body = response.json()
    # Equipment lines skipped, but Notes/Ingredients/Instructions still parsed.
    assert body["notes"] == "A note line."
    assert len(body["recipe_ingredients"]) == 1
    assert body["recipe_ingredients"][0]["name"] == "flour"
    assert len(body["recipe_instructions"]) == 1
    # Exactly one warning for the unknown "Equipment" header.
    assert len(body["warnings"]) == 1
    assert "Equipment" in body["warnings"][0]
    assert "Unknown section header" in body["warnings"][0]
