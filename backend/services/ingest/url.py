"""A recipe's web address: the page's schema.org `Recipe` data (JSON-LD), when it has any."""

from collections.abc import Sequence

from services.ingest.base import UnreadableSource
from services.ingest.json_ld import RecipeTooLong, decode_page, draft_recipe, find_recipe
from services.ingest.page_fetch import PageFetcher
from services.recipe_draft import CatalogEntry, RecipeDraftResponse

NO_RECIPE_DATA = (
    "This page has no recipe data the app can read. "
    "Copy the recipe's text from the page and paste it here instead."
)
RECIPE_TOO_LONG = "The recipe on this page is too long to read. Copy only the recipe's text and paste it here instead."


class UrlAdapter:
    def __init__(self, fetcher: PageFetcher | None = None) -> None:
        self._fetcher = fetcher or PageFetcher()

    def extract(
        self, content: str, catalog: Sequence[CatalogEntry] | None = None
    ) -> RecipeDraftResponse:
        page = self._fetcher.fetch(content.strip())
        found = find_recipe(decode_page(page.body, page.charset))
        if found is None:
            # F25's Claude client would read the page here.
            raise UnreadableSource(NO_RECIPE_DATA)
        try:
            draft = draft_recipe(found, page.url, catalog)
        except RecipeTooLong:
            raise UnreadableSource(RECIPE_TOO_LONG) from None
        if not draft.recipeIngredients and not draft.instructions:
            raise UnreadableSource(NO_RECIPE_DATA)
        return draft
