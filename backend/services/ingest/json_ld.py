"""Finds the schema.org `Recipe` in a web page's JSON-LD and maps it onto the draft
(`docs/recipe-format.md` §7).

Pure. The page is untrusted, and the server is one process, so:
- the page is only scanned forward, and little JSON is parsed at all (`MAX_JSON_LD`);
- everything read from it is paid for from one `_Budget`, however often parts point at each other;
- text loses its tags, and nothing in it is opened or run.
What the mapping has no place for is flagged, never dropped: `_unread` compares the words the page's
ingredients and steps hold with the words that were used, whatever shape they came in.
"""

import codecs
import html
import json
import math
import re
import unicodedata
from collections import Counter
from collections.abc import Iterator, Sequence
from typing import Any, NamedTuple

from services.recipe_draft import (
    CatalogEntry,
    DraftSource,
    DraftTimes,
    DraftWarning,
    DraftYield,
    GroupedLine,
    RecipeDraftResponse,
    draft_from_lines,
    draftWarningCodeEnum,
)

# The same limit as pasted text (`RecipeDraftRequest.rawText`), over everything a recipe holds.
MAX_RECIPE_TEXT = 50_000
# All JSON-LD of a page together, in characters. Checked before any of it is parsed.
MAX_JSON_LD = 256 * 1024
# What reading may cost: a character or a node is 1. Reading and checking the largest page takes half.
_MAX_WORK = 4 * MAX_JSON_LD
# How deep lists may nest. Real ones need three: a section, its steps, their directions.
_MAX_DEPTH = 50
_MAX_LISTED = 5
_MAX_LISTED_LENGTH = 80
_MAX_LINK_LENGTH = 2048
_MAX_SOURCES = 50

Node = dict[str, Any]


class RecipeTooLong(Exception):
    """The page holds more recipe data, or the recipe more text, than the app reads."""


class _Budget:
    def __init__(self) -> None:
        self._left = _MAX_WORK

    def spend(self, amount: int) -> None:
        self._left -= amount
        if self._left < 0:
            raise RecipeTooLong


class FoundRecipe(NamedTuple):
    node: Node
    page: "_PageData"
    # The names of the page's other recipes, in page order.
    others: list[str]


# --- The page's text ------------------------------------------------------------

# Labels are looked up here, never in Python's own codecs: some of those are not charsets, and
# some are slow on purpose-made input. As browsers do, Latin-1 is read as Windows-1252.
_CHARSETS = {
    "utf-8": "utf-8", "utf8": "utf-8",
    "iso-8859-1": "cp1252", "latin1": "cp1252", "latin-1": "cp1252", "us-ascii": "cp1252", "ascii": "cp1252",
    "windows-1252": "cp1252", "cp1252": "cp1252",
    "iso-8859-2": "iso8859-2", "iso-8859-15": "iso8859-15", "iso-8859-9": "cp1254",
    "windows-1250": "cp1250", "windows-1251": "cp1251", "windows-1254": "cp1254", "koi8-r": "koi8-r",
    "shift_jis": "cp932", "euc-jp": "euc-jp", "euc-kr": "cp949", "gb2312": "gb18030", "gbk": "gb18030",
    "gb18030": "gb18030", "big5": "big5hkscs",
}  # fmt: skip
_META_CHARSET_RE = re.compile(rb"<meta[^<>]*?charset\s{0,9}=\s{0,9}[\"']?([\w.:-]+)", re.IGNORECASE)
_BOMS = ((codecs.BOM_UTF8, "utf-8-sig"), (codecs.BOM_UTF16_LE, "utf-16"), (codecs.BOM_UTF16_BE, "utf-16"))


def decode_page(body: bytes, charset: str | None = None) -> str:
    """The page as text. Its label (the server's, else the page's own) is often wrong, so text that
    is valid UTF-8 is read as that, and a label that does not fit is passed over."""
    for bom, encoding in _BOMS:
        if body.startswith(bom):
            return body.decode(encoding, errors="replace")
    try:
        return body.decode("utf-8")
    except UnicodeDecodeError:
        pass
    meta = _META_CHARSET_RE.search(body[:4096])
    labels = (charset, meta.group(1).decode("ascii", errors="replace") if meta else None)
    for label in labels:
        encoding = _CHARSETS.get((label or "").lower())
        if encoding is None or encoding == "utf-8":
            continue
        try:
            return body.decode(encoding)
        except UnicodeDecodeError:
            pass
    # A UTF-8 page with a few broken letters, or a page that never was UTF-8.
    text = body.decode("utf-8", errors="replace")
    broken = text.count("\ufffd")
    good = sum(1 for char in text if char > "\x7f") - broken
    return text if good > broken else body.decode("cp1252", errors="replace")


# --- Text -----------------------------------------------------------------------

_LINE_BREAK_TAG_RE = re.compile(r"<(?:br|/p|/li|/div|/h[1-6])\b[^<>]*>", re.IGNORECASE)
_TAG_RE = re.compile(r"</?[a-zA-Z][^<>]*>|<!--[^<>]*-->")
# Control characters, and halves of surrogate pairs, which JSON allows but nothing can send on.
_CONTROL_RE = re.compile(r"[\x00-\x09\x0b-\x1f\x7f-\x9f\ud800-\udfff]")
# Soft hyphens, zero-width spaces and marks that change the direction of text.
_INVISIBLE_RE = re.compile(r"[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]")
_SPACED_FRACTION_RE = re.compile(r"(?<=[0-9]) (?=[½⅓⅔¼¾⅛])")
# Fractions the line grammar has no sign for.
_OTHER_FRACTION_RE = re.compile(r"(?:([0-9]) ?)?([⅕⅖⅗⅘⅙⅚⅐⅜⅝⅞⅑⅒])")


def _spell_fraction(match: re.Match[str]) -> str:
    # The sign's own decomposition: `⅜` is `3⁄8`.
    written = unicodedata.normalize("NFKC", match.group(2)).replace("\u2044", "/")
    return f"{match.group(1)} {written}" if match.group(1) else written


# A character reference longer than any real one. `html.unescape` fails on the longest.
_ENDLESS_REFERENCE_RE = re.compile(r"&#[0-9]{10,};?")


def _unescape(text: str) -> str:
    return html.unescape(_ENDLESS_REFERENCE_RE.sub("\ufffd", text))


def _text(value: Any) -> str:
    """One text or number as plain text, its line breaks kept. Empty for anything else."""
    if isinstance(value, bool):
        return ""
    if isinstance(value, int | float):
        return f"{value:.10g}" if isinstance(value, float) else str(value)
    if not isinstance(value, str):
        return ""
    # Twice: sites often escape text that already was. Past that it is what they meant to write.
    text = _unescape(_unescape(value))
    text = _TAG_RE.sub("", _LINE_BREAK_TAG_RE.sub("\n", text)).replace("\u2044", "/")
    text = _INVISIBLE_RE.sub("", _CONTROL_RE.sub(" ", text))
    lines = (" ".join(line.split()) for line in text.split("\n"))
    text = "\n".join(line for line in lines if line)
    return _OTHER_FRACTION_RE.sub(_spell_fraction, _SPACED_FRACTION_RE.sub("", text))


# --- JSON-LD blocks -------------------------------------------------------------
#
# Fixed words and `str.find` only. A pattern with two open-ended parts side by side can take minutes
# on a page made for it.

_COMMENT_OR_SCRIPT_RE = re.compile(r"<!--|<script[\s/>]", re.IGNORECASE | re.ASCII)
_SCRIPT_END_RE = re.compile(r"</script", re.IGNORECASE | re.ASCII)
# A longer opening tag is not looked into.
_MAX_TAG_LENGTH = 2000
_JSON_WRAPPERS = ("<!--", "-->", "//<![CDATA[", "//]]>", "<![CDATA[", "]]>")


def _blocks(page: str) -> list[str]:
    """The content of every JSON-LD script outside a comment."""
    blocks: list[str] = []
    position = total = 0
    comments_end = True
    while match := _COMMENT_OR_SCRIPT_RE.search(page, position):
        if match.group() == "<!--":
            position = match.end()
            end = page.find("-->", position) if comments_end else -1
            comments_end = end >= 0
            position = end if comments_end else position
            continue
        tag_end = page.find(">", match.end() - 1)
        if tag_end < 0:
            break
        tag = page[match.end() - 1 : tag_end] if tag_end - match.end() < _MAX_TAG_LENGTH else ""
        end_match = _SCRIPT_END_RE.search(page, tag_end)
        # A script that is never closed runs to the end of the page.
        end = end_match.start() if end_match else len(page)
        position = end_match.end() if end_match else len(page)
        if "application/ld+json" in _unescape(tag).lower():
            total += end - tag_end
            if total > MAX_JSON_LD:
                raise RecipeTooLong
            blocks.append(page[tag_end + 1 : end])
    return blocks


def _parse(block: str) -> Any:
    """The block's JSON, or None. Forgives what sites get wrong and browsers never notice."""
    text = block.strip()
    for wrapper in _JSON_WRAPPERS:
        text = text.removeprefix(wrapper).removesuffix(wrapper).strip()
    # Unescaped line breaks in strings (`strict`), and quotes written as entities.
    for candidate in (text, _unescape(text)):
        try:
            return json.loads(candidate, strict=False, parse_constant=lambda _name: None)
        except (ValueError, RecursionError):
            continue
    return None


# --- Things and their text --------------------------------------------------------


def _as_list(value: Any) -> list[Any]:
    if value is None:
        return []
    return value if isinstance(value, list) else [value]


def _is_type(node: Node, *names: str) -> bool:
    types = (item for item in _as_list(node.get("@type")) if isinstance(item, str))
    return any(re.split(r"[/#:]", item)[-1] in names for item in types)


def _is_reference(node: Node) -> bool:
    """`{"@id": …}` alone says nothing itself: it points at a thing elsewhere on the page."""
    return isinstance(node.get("@id"), str) and node.keys() <= {"@id", "@type"}


# What a part says about itself, not about the recipe.
_NOT_TEXT = frozenset(
    {
        "@type", "@id", "@context", "@language", "@direction", "@version", "url", "sameAs", "additionalType",
        "identifier", "image", "video", "thumbnail", "thumbnailUrl", "associatedMedia", "position",
        "numberOfItems", "itemListOrder", "inLanguage", "isPartOf", "mainEntityOfPage", "potentialAction",
        "author", "datePublished", "dateModified",
    }
)  # fmt: skip
_AMOUNT_KEY_RE = re.compile(r"amount|quantity|qty|value", re.IGNORECASE)
_UNIT_KEY_RE = re.compile(r"unit|measure", re.IGNORECASE)


def _reading_order(key: str) -> int:
    """An amount, its unit, then the rest: `{"name": "flour", "amount": "2 cups"}` is `2 cups flour`."""
    return 1 if _UNIT_KEY_RE.search(key) else 0 if _AMOUNT_KEY_RE.search(key) else 2


class _PageData:
    """What a page's blocks hold, and the reading of it within the budget."""

    def __init__(self, page: str) -> None:
        self.budget = _Budget()
        self.values: list[Any] = []
        # A block that names a recipe but is not JSON.
        self.broken = False
        # Everything with an `@id`. References are looked up, never copied.
        self._by_id: dict[str, Node] = {}
        for block in _blocks(page):
            value = _parse(block)
            if value is None:
                self.broken = self.broken or "recipe" in block.lower()
                continue
            self.values.append(value)
            self._index(value)

    def _index(self, value: Any) -> None:
        waiting = [value]
        while waiting:
            item = waiting.pop()
            if isinstance(item, list):
                waiting.extend(item)
            elif isinstance(item, dict):
                waiting.extend(item.values())
                node_id = item.get("@id")
                if isinstance(node_id, str) and not _is_reference(item):
                    if len(item) > len(self._by_id.get(node_id, ())):
                        self._by_id[node_id] = item

    def follow(self, value: Any) -> Any:
        """What a reference points at, or the value itself."""
        if isinstance(value, dict) and _is_reference(value):
            return self._by_id.get(value["@id"], value)
        return value

    def field(self, value: Node, key: str) -> Any:
        """A thing's field, which may be written only where its `@id` is written in full."""
        if key in value:
            return value[key]
        node_id = value.get("@id")
        return self._by_id.get(node_id, {}).get(key) if isinstance(node_id, str) else None

    def main_things(self) -> Iterator[Node]:
        """In page order: not what these mention, such as a related recipe."""
        waiting = self.values[::-1]
        while waiting:
            item = waiting.pop()
            if isinstance(item, list):
                waiting.extend(reversed(item))
            elif isinstance(item, dict):
                yield item
                waiting.extend(item.get(key) for key in ("mainEntityOfPage", "mainEntity", "@graph"))

    def texts(self, value: Any) -> Iterator[str]:
        """Every text in a value, whatever its shape, in reading order."""
        waiting = [(value, 0)]
        while waiting:
            item, depth = waiting.pop()
            self.budget.spend(1)
            if depth > _MAX_DEPTH:
                raise RecipeTooLong
            item = self.follow(item)
            if isinstance(item, list):
                waiting.extend((part, depth + 1) for part in reversed(item))
            elif isinstance(item, dict):
                if _is_reference(item):
                    # It points at nothing on this page: all there is to say.
                    item = {"points at": item["@id"]}
                keys = sorted((key for key in item if key not in _NOT_TEXT), key=_reading_order)
                waiting.extend((item[key], depth + 1) for key in reversed(keys))
            else:
                if isinstance(item, str):
                    self.budget.spend(len(item))
                if text := _text(item):
                    yield text

    def say(self, value: Any, between: str = " ") -> str:
        return between.join(text.replace("\n", " ") for text in self.texts(value))


# --- The recipe -----------------------------------------------------------------


def _ingredients_of(node: Node) -> list[Any]:
    # `ingredients` is the name's older form. Some pages carry both, usually the same.
    lists = [node[key] for key in ("recipeIngredient", "ingredients") if node.get(key)]
    return lists[:1] if len(lists) == 2 and lists[0] == lists[1] else lists


def _steps_of(node: Node) -> Any:
    return node.get("recipeInstructions")


def _title(node: Node, page: _PageData) -> str:
    return " / ".join(dict.fromkeys(text.replace("\n", " ") for text in page.texts(node.get("name"))))


def _fullness(node: Node) -> tuple[int, int]:
    ingredients = sum(len(_as_list(value)) for value in _ingredients_of(node))
    steps = len(_as_list(_steps_of(node) or None))
    return (min(ingredients, 1) + min(steps, 1), ingredients + steps)


def find_recipe(page_text: str) -> FoundRecipe | None:
    """The page's first recipe that has ingredients or steps. When it is there more than once (two
    plugins often do that) the fuller one is read; another counts as another recipe only if it says
    something that one does not. Raises `RecipeTooLong`."""
    page = _PageData(page_text)
    recipes: list[tuple[str, Node]] = []
    for node in page.main_things():
        if _is_type(node, "Recipe") and _fullness(node)[0]:
            recipes.append((_title(node, page), node))
    if not recipes:
        return None
    first = recipes[0][0]
    same = [node for title, node in recipes if title and title.casefold() == first.casefold()] or [recipes[0][1]]
    chosen = max(same, key=_fullness)
    if len(recipes) == 1:
        return FoundRecipe(chosen, page, [])
    copies = {id(node) for node in same}
    said = set(page.texts([_ingredients_of(chosen), _steps_of(chosen)]))
    others: list[str] = []
    for title, node in recipes:
        if node is chosen:
            continue
        repeated = id(node) in copies and said.issuperset(
            page.texts([_ingredients_of(node), _steps_of(node)])
        )
        if not repeated:
            others.append(title or "a recipe without a name")
    return FoundRecipe(chosen, page, others)


# --- Ingredients and steps --------------------------------------------------------

_PART_KEYS = ("itemListElement", "steps", "step", "items", "item")
_STEP_TEXT_KEYS = ("text", "description", *_PART_KEYS)
_STEP_NUMBER_RE = re.compile(r"(?:step ?)?[0-9]{0,4}[.:]?", re.IGNORECASE)


class _Lines:
    """The lines of a recipe's ingredients or of its steps, with their groups."""

    def __init__(self, page: _PageData, steps: bool) -> None:
        self.lines: list[GroupedLine] = []
        # Words left out on purpose, because the line already says them.
        self.repeated: list[str] = []
        self._page = page
        self._steps = steps
        self._length = 0
        self._group = 0
        self._title: str | None = None

    def used(self) -> Iterator[str]:
        """Every text the lines hold, and those left out on purpose."""
        yield from self.repeated
        group = -1
        for index, title, line in self.lines:
            if index != group and title:
                yield title
            group = index
            yield line

    def _add(self, text: str) -> None:
        if text:
            self._length += len(text)
            if self._length > MAX_RECIPE_TEXT:
                raise RecipeTooLong
            self.lines.append((self._group, self._title, text))

    def _enter(self, title: str | None) -> None:
        # A group that got no lines gives its number to the next one.
        if self.lines and self.lines[-1][0] == self._group:
            self._group += 1
        self._title = title

    def read(self, value: Any, depth: int = 0) -> None:
        self._page.budget.spend(1)
        if depth > _MAX_DEPTH:
            raise RecipeTooLong
        value = self._page.follow(value)
        if isinstance(value, list):
            for item in value:
                self.read(item, depth + 1)
        elif not isinstance(value, dict) or "@value" in value:
            # One string can hold the whole list.
            for text in self._page.texts(value):
                for line in text.split("\n"):
                    self._add(line)
        elif _is_type(value, "HowToSection") or (
            not _is_type(value, "HowToStep") and any(value.get(key) for key in _PART_KEYS)
        ):
            self._read_group(value, depth)
        elif self._steps:
            self._add(self._step(value))
        else:
            self._add(self._page.say(value))

    def _read_group(self, value: Node, depth: int) -> None:
        title = self._page.say(value.get("name")).rstrip(": ")
        outer = self._title
        if title:
            self._enter(title)
        for key in _STEP_TEXT_KEYS:
            if value.get(key):
                self.read(value[key], depth + 1)
        if title:
            self._enter(outer)

    def _step(self, value: Node) -> str:
        """One step with its directions and tips, however deep they are."""
        name = self._page.say(value.get("name"))
        text = self._page.say(value.get("text"))
        more = [part.replace("\n", " ") for key in _STEP_TEXT_KEYS[1:] for part in self._page.texts(value.get(key))]
        # Checked before each part is looked for in the text, which is slow on long ones.
        if len(text) + sum(map(len, more)) > MAX_RECIPE_TEXT:
            raise RecipeTooLong
        # Its own text often repeats them.
        self.repeated += [part for part in more if part in text]
        text = " ".join([text, *(part for part in more if part not in text)]).strip()
        if not text or not name:
            return text or name
        # Many sites repeat the text's beginning, or its number, as the name.
        if _STEP_NUMBER_RE.fullmatch(name) or text.casefold().startswith(name.casefold().rstrip(".… ")):
            self.repeated.append(name)
            return text
        return f"{name.rstrip(':')}: {text}"


_WORD_RE = re.compile(r"\w+")


def _unread(page: _PageData, value: Any, lines: _Lines) -> list[str]:
    """The texts in `value` with a word that did not get into `lines`. Counts words, so it holds for
    shapes nobody thought of, and for one of two equal texts."""
    missing: Counter[str] = Counter()
    texts = list(page.texts(value))
    for text in texts:
        missing.update(_WORD_RE.findall(text))
    for text in lines.used():
        missing.subtract(_WORD_RE.findall(text))
    unread = []
    for text in texts:
        words = _WORD_RE.findall(text)
        if any(missing[word] > 0 for word in words):
            unread.append(text.replace("\n", " "))
            missing.subtract(words)
    return unread


# --- Yield, times and sources -----------------------------------------------------

_YIELD_RE = re.compile(
    r"(?:(?:serves|servings|makes|yields?)\b\s*:?\s*)?"
    r"([0-9]{1,6}(?:\.[0-9]{1,3})?)(?:\s*(?:-|–|to)\s*([0-9]{1,6}(?:\.[0-9]{1,3})?))?(?:\s+(.*))?",
    re.IGNORECASE,
)


def _yield_of(node: Node, page: _PageData) -> DraftYield | None:
    # Sites give `["4", "4 servings"]`: the longest says the most, and what it does not say is added.
    texts = [page.say(item) for item in _as_list(node.get("recipeYield") or node.get("yield"))]
    longest = max(texts, key=len, default="")
    said = set(_WORD_RE.findall(longest))
    more = [text for text in dict.fromkeys(texts) if not said.issuperset(_WORD_RE.findall(text))]
    raw = "; ".join([longest, *more])
    if not raw:
        return None
    match = _YIELD_RE.fullmatch(longest)
    if match is None:
        return DraftYield(raw=raw)
    low, high, unit = match.groups()
    return DraftYield(qty=float(low), qtyMax=float(high) if high else None, unit=unit or None, raw=raw)


_DURATION_RE = re.compile(
    r"P(?:(\d{1,4})W)?(?:(\d{1,4})D)?(?:T(?:(\d{1,6}(?:\.\d{1,4})?)H)?(?:(\d{1,6}(?:\.\d{1,4})?)M)?(?:(\d{1,8}(?:\.\d{1,9})?)S)?)?",
    re.IGNORECASE | re.ASCII,
)
_MINUTES = (7 * 24 * 60, 24 * 60, 60, 1, 1 / 60)


def _minutes(text: str) -> int | None:
    match = _DURATION_RE.fullmatch(text)
    if match is None or not any(match.groups()):
        return None
    minutes = sum(float(count) * size for count, size in zip(match.groups(), _MINUTES) if count)
    # Part of a minute counts as one; the inner rounding takes off what adding fractions left.
    return math.ceil(round(minutes, 3))


def _times_of(node: Node, page: _PageData) -> DraftTimes | None:
    minutes: dict[str, int] = {}
    written: list[str] = []
    readable = True
    for key, label in (("prepTime", "prep"), ("cookTime", "cook"), ("totalTime", "total")):
        text = page.say(node.get(key))
        if not text:
            continue
        count = _minutes(text)
        if count:
            minutes[f"{label}Min"] = count
            written.append(f"{label} {count} min")
        elif count is None:
            readable = False
            written.append(f"{label} {text}")
    if not written:
        return None
    # Kept in words only when a number would lose something.
    return DraftTimes(**minutes, raw=None if readable else ", ".join(written))


def _sources_of(found: FoundRecipe, url: str) -> list[DraftSource]:
    page = found.page
    authors = []
    for author in _as_list(page.follow(found.node.get("author"))):
        author = page.follow(author)
        authors.append(page.say(page.field(author, "name") if isinstance(author, dict) else author))
    sources = [DraftSource(kind="url", url=url, label=", ".join(filter(None, dict.fromkeys(authors))) or None)]
    for video in _as_list(page.follow(found.node.get("video"))):
        video = page.follow(video)
        link = page.field(video, "contentUrl") if isinstance(video, dict) else None
        page.budget.spend(1)
        if (
            isinstance(link, str)
            and len(link) <= _MAX_LINK_LENGTH
            and re.fullmatch(r"https?://[^\s<>\"]+", link)
            and link.isprintable()
            and all(source.url != link for source in sources)
        ):
            sources.append(DraftSource(kind="video", url=link))
            if len(sources) > _MAX_SOURCES:
                raise RecipeTooLong
    return sources


# --- The draft --------------------------------------------------------------------


def _listed(texts: list[str]) -> str:
    shown = [text if len(text) <= _MAX_LISTED_LENGTH else text[:_MAX_LISTED_LENGTH] + "…" for text in texts[:_MAX_LISTED]]
    more = len(texts) - len(shown)
    return "; ".join(shown) + (f"; and {more} more" if more > 0 else "")


def _page_warnings(found: FoundRecipe, unread: list[str]) -> list[DraftWarning]:
    warnings = []
    if found.others:
        count = len(found.others) + 1
        warnings.append((
            draftWarningCodeEnum.SEVERAL_RECIPES,
            f"This page holds {count} recipes and only one was read. Not read: {_listed(found.others)}.",
        ))
    if found.page.broken:
        warnings.append((
            draftWarningCodeEnum.PAGE_PARTLY_READ,
            "Part of this page's recipe data is broken and was not read. Check that this is the recipe you want, "
            "and that it is complete.",
        ))
    if unread:
        warnings.append((
            draftWarningCodeEnum.PAGE_PARTLY_READ,
            f"Some of this recipe has no place here and was not read: {_listed(unread)}. Add what the recipe needs.",
        ))
    return [DraftWarning(code=code, message=message) for code, message in warnings]


def draft_recipe(found: FoundRecipe, url: str, catalog: Sequence[CatalogEntry] | None = None) -> RecipeDraftResponse:
    """The draft of a found recipe, read from the page at `url`. Raises `RecipeTooLong`."""
    node, page = found.node, found.page
    title = _title(node, page) or None
    notes = "\n".join(page.texts(node.get("description"))) or None
    ingredients = _Lines(page, steps=False)
    ingredients.read(_ingredients_of(node))
    steps = _Lines(page, steps=True)
    steps.read(_steps_of(node))
    unread = _unread(page, _ingredients_of(node), ingredients) + _unread(page, _steps_of(node), steps)
    recipe_yield = _yield_of(node, page)
    times = _times_of(node, page)
    sources = _sources_of(found, url)
    texts = [title, notes, recipe_yield and recipe_yield.raw, times and times.raw]
    texts += [text for source in sources for text in (source.label, source.url)]
    texts += [text for _, group, line in (*ingredients.lines, *steps.lines) for text in (group, line)]
    if sum(len(text) + 1 for text in texts if text) > MAX_RECIPE_TEXT:
        raise RecipeTooLong
    draft = draft_from_lines(ingredients.lines, steps.lines, catalog, title=title, notes=notes, sources=sources)
    draft.recipeYield = recipe_yield
    draft.times = times
    draft.warnings[:0] = _page_warnings(found, unread)
    return draft
