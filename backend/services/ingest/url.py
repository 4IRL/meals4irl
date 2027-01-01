"""A recipe's web address: the page's schema.org `Recipe` data (JSON-LD), when it has any."""

import logging
from collections.abc import Sequence
from threading import BoundedSemaphore

from services.ingest.base import UnreadableSource
from services.ingest.json_ld import Budget, RecipeTooLong, decode_page, read_recipe
from services.ingest.page_fetch import TOTAL_SECONDS, Deadline, PageFetcher
from services.recipe_draft import CatalogEntry, RecipeDraftResponse

logger = logging.getLogger("uvicorn")

# Pages read at the same time. Each holds one of the server's threads for up to the fetch's time
# limit, and the rest of the app needs those.
MAX_READS = 2

_PASTE_INSTEAD = "Copy the recipe's text from the page and paste it here instead."
NO_RECIPE_DATA = f"This page has no recipe data the app can read. {_PASTE_INSTEAD}"
RECIPE_TOO_LONG = f"The recipe data on this page is too long to read. {_PASTE_INSTEAD}"
TOOK_TOO_LONG = f"Reading this page took too long. {_PASTE_INSTEAD}"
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
        except TimeoutError:
            raise UnreadableSource(TOOK_TOO_LONG) from None
        except Exception as error:
            # A page can hold anything; whatever it breaks, the user can still paste the text.
            logger.warning("Recipe page not understood: %s: %r", type(error).__name__, str(error)[:200])
            raise UnreadableSource(NO_RECIPE_DATA) from None
        finally:
            self._reads.release()

    def _read(self, url: str, catalog: Sequence[CatalogEntry] | None) -> RecipeDraftResponse:
        # One time limit for fetching and reading together.
        deadline = Deadline(TOTAL_SECONDS)
        page = self._fetcher.fetch(url, deadline)
        draft = read_recipe(decode_page(page.body, page.charset), page.url, catalog, Budget(deadline))
        if draft is None or not (draft.recipeIngredients or draft.instructions):
            # F25's Claude client would read the page here.
            raise UnreadableSource(NO_RECIPE_DATA)
        return draft
