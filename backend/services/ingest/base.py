"""The interface every recipe source adapter implements."""

from collections.abc import Sequence
from typing import Literal, Protocol

from services.recipe_draft import CatalogEntry, RecipeDraftResponse

# The same kinds as `DraftSource.kind`.
SourceKind = Literal["text", "url", "video", "image"]


class UnreadableSource(Exception):
    """The source gives no recipe. The text is a plain message for the user."""


class RecipeSourceAdapter(Protocol):
    def extract(
        self, content: str, catalog: Sequence[CatalogEntry] | None = None
    ) -> RecipeDraftResponse:
        """Turn one source into a draft. `content` is the source as text: the pasted recipe, or
        the address of a page, video or image. `catalog` identifies ingredient lines; `None` skips
        that. Raises `UnreadableSource` when there is no recipe to draft."""
        ...
