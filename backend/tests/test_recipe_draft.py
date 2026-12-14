"""Tests for POST /recipe/draft."""

from services.recipe_draft import _MAX_RAW_TEXT_LEN


def test_empty_raw_text_returns_empty_collections(client):
    response = client.post("/recipe/draft", json={"rawText": ""})
    assert response.status_code == 200
    body = response.json()
    assert body["title"] is None
    assert body["notes"] is None
    assert body["recipeIngredients"] == []
    assert body["instructions"] == []
    assert body["warnings"] == []


def test_raw_text_over_max_length_is_rejected(client):
    # The request model caps rawText via Field(max_length=...), so an
    # oversized body is rejected at validation (422) rather than parsed.
    oversized = "a" * (_MAX_RAW_TEXT_LEN + 1)
    response = client.post("/recipe/draft", json={"rawText": oversized})
    assert response.status_code == 422
    # The old snake_case key is gone: a body without rawText is a 422.
    response = client.post("/recipe/draft", json={"raw_text": "Ingredients\n"})
    assert response.status_code == 422
