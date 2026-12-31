"""A recipe's web address: the page's schema.org `Recipe` data (JSON-LD), when it has any."""

import logging
from collections.abc import Sequence
from threading import BoundedSemaphore

from services.ingest.base import UnreadableSource
from services.ingest.json_ld import RecipeTooLong, decode_page, draft_recipe, find_recipe
from services.ingest.page_fetch import PageFetcher
from services.recipe_draft import CatalogEntry, RecipeDraftResponse

logger = logging.getLogger("uvicorn")

# Pages read at the same time. Each holds one of the server's threads for up to the fetch's time
# limit, and the rest of the app needs those.
MAX_READS = 2

_PASTE_INSTEAD = "Copy the recipe's text from the page and paste it here instead."
NO_RECIPE_DATA = f"This page has no recipe data the app can read. {_PASTE_INSTEAD}"
RECIPE_TOO_LONG = f"The recipe data on this page is too long to read. {_PASTE_INSTEAD}"
BUSY = "The app is busy reading other pages. Try again in a few seconds."


class UrlAdapter:
    def __init__(self, fetcher: PageFetcher | None = None) -> None:
        self._fetcher = fetcher or PageFetcher()
        self._reads = BoundedSemaphore(MAX_READS)

    def extract(
        self, content: str, catalog: Sequence[CatalogEntry] | None = None
    ) -> RecipeDraftResponse:
        if not self._reads.acquire(blocking=False):
            raise UnreadableSource(BUSY)
        try:
            return self._read(content.strip(), catalog)
        except UnreadableSource:
            raise
        except RecipeTooLong:
            raise UnreadableSource(RECIPE_TOO_LONG) from None
        except Exception as error:
            # A page can hold anything; whatever it breaks, the user can still paste the text.
            logger.warning("Recipe page not understood: %s: %r", type(error).__name__, str(error)[:200])
            raise UnreadableSource(NO_RECIPE_DATA) from None
        finally:
            self._reads.release()

    def _read(self, url: str, catalog: Sequence[CatalogEntry] | None) -> RecipeDraftResponse:
        page = self._fetcher.fetch(url)
        found = find_recipe(decode_page(page.body, page.charset))
        if found is None:
            # F25's Claude client would read the page here.
            raise UnreadableSource(NO_RECIPE_DATA)
        draft = draft_recipe(found, page.url, catalog)
        if not draft.recipeIngredients and not draft.instructions:
            raise UnreadableSource(NO_RECIPE_DATA)
        return draft
