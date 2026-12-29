"""Pasted text: the deterministic F23 parser."""

from collections.abc import Sequence

from services.recipe_draft import CatalogEntry, RecipeDraftResponse, parse_recipe_draft


class TextAdapter:
    def extract(
        self, content: str, catalog: Sequence[CatalogEntry] | None = None
    ) -> RecipeDraftResponse:
        return parse_recipe_draft(content, catalog)
