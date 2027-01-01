"""The extractor seam (F24): one adapter per recipe source kind, all returning the F23 draft.

`extract_draft` is the only entry point routes use. To add a source, write an adapter module
beside `text.py` and register it in `ADAPTERS` under its `DraftSource.kind`. An adapter returns a
`RecipeDraftResponse` (`docs/recipe-format.md`) and never writes the database; content it cannot
normalize is kept and flagged in `warnings`, never dropped. One that finds ingredient lines and
steps itself (a web page's JSON-LD) hands them to `services.recipe_draft.draft_from_lines`.
Source links lose their tracking parameters here (`source_urls`, F51), whichever adapter found them.
"""

from collections.abc import Sequence

from services.ingest.base import RecipeSourceAdapter, SourceKind
from services.ingest.source_urls import clean_sources
from services.ingest.text import TextAdapter
from services.ingest.url import UrlAdapter
from services.recipe_draft import CatalogEntry, RecipeDraftResponse

ADAPTERS: dict[SourceKind, RecipeSourceAdapter] = {
    "text": TextAdapter(),
    "url": UrlAdapter(),
}


def extract_draft(
    kind: SourceKind, content: str, catalog: Sequence[CatalogEntry] | None = None
) -> RecipeDraftResponse:
    """Draft `content` with the adapter registered for `kind` (a `KeyError` when there is none)."""
    draft = ADAPTERS[kind].extract(content, catalog)
    return draft.model_copy(update={"sources": clean_sources(draft.sources)})
