"""Finds the schema.org `Recipe` in a web page's JSON-LD and maps it onto the draft
(`docs/recipe-format.md` §7).

Pure. The page is untrusted: every pass over it is linear, nothing in it is opened or run, and its
text loses its tags. Text goes through `draft_from_lines`, so lines are read as pasted ones are.
"""

import codecs
import html
import json
import math
import re
import unicodedata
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
# How deep lists of steps may nest. Real ones need three: a section, its steps, their directions.
_MAX_STEP_DEPTH = 50
_MAX_NAMED_RECIPES = 5
_MAX_NAME_LENGTH = 80
_MAX_LINK_LENGTH = 2048


class RecipeTooLong(Exception):
    """The recipe holds more text, or deeper lists, than a draft may."""


class FoundRecipe(NamedTuple):
    node: dict[str, Any]
    # Everything on the page with an `@id`, which other parts may point at.
    by_id: dict[str, dict[str, Any]]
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


# --- JSON-LD blocks -------------------------------------------------------------

_COMMENT_OR_SCRIPT_RE = re.compile(r"<!--|<script(?=[\s/>])([^<>]*)>", re.IGNORECASE)
_SCRIPT_END_RE = re.compile(r"</script", re.IGNORECASE)
_JSON_LD_TYPE_RE = re.compile(r"(?:^|[\s\"'/])type\s*=\s*[\"']?\s*application/ld\+json", re.IGNORECASE)
_JSON_WRAPPERS = ("<!--", "-->", "//<![CDATA[", "//]]>", "<![CDATA[", "]]>")


def _blocks(page: str) -> Iterator[str]:
    """The content of every JSON-LD script outside a comment. Only moves forward, so it is linear."""
    position = 0
    comments_end = True
    while match := _COMMENT_OR_SCRIPT_RE.search(page, position):
        position = match.end()
        if match.group() == "<!--":
            end = page.find("-->", position) if comments_end else -1
            comments_end = end >= 0
            position = end if comments_end else position
            continue
        end_match = _SCRIPT_END_RE.search(page, position)
        if end_match is None:
            return
        if _JSON_LD_TYPE_RE.search(html.unescape(match.group(1))):
            yield page[position : end_match.start()]
        position = end_match.end()


def _parse(block: str) -> Any:
    """The block's JSON, or None. Forgives what sites get wrong and browsers never notice."""
    text = block.strip()
    for wrapper in _JSON_WRAPPERS:
        text = text.removeprefix(wrapper).removesuffix(wrapper).strip()
    # Unescaped line breaks in strings (`strict`), and quotes written as entities.
    for candidate in (text, html.unescape(text)):
        try:
            return json.loads(candidate, strict=False, parse_constant=lambda _name: None)
        except (ValueError, RecursionError):
            continue
    return None


# --- The recipe -----------------------------------------------------------------


def _as_list(value: Any) -> list[Any]:
    if value is None:
        return []
    return value if isinstance(value, list) else [value]


def _is_type(node: dict[str, Any], *names: str) -> bool:
    types = (item for item in _as_list(node.get("@type")) if isinstance(item, str))
    return any(re.split(r"[/#:]", item)[-1] in names for item in types)


def _nodes(value: Any) -> Iterator[dict[str, Any]]:
    """The page's main things, in page order: not what they mention, such as a related recipe."""
    waiting = [value]
    while waiting:
        item = waiting.pop()
        if isinstance(item, list):
            waiting.extend(reversed(item))
        elif isinstance(item, dict):
            yield item
            waiting.extend(item.get(key) for key in ("mainEntityOfPage", "mainEntity", "@graph"))


def _fullness(node: dict[str, Any]) -> tuple[int, int]:
    ingredients = len(_as_list(_ingredients_of(node)))
    steps = len(_as_list(node.get("recipeInstructions")))
    return (min(ingredients, 1) + min(steps, 1), ingredients + steps)


def _ingredients_of(node: dict[str, Any]) -> Any:
    # `ingredients` is the name's older form.
    return node.get("recipeIngredient") or node.get("ingredients")


def find_recipe(page: str) -> FoundRecipe | None:
    """The page's first recipe that has ingredients or steps. One the page lists twice (two plugins
    often do) counts once, and the fuller one is read."""
    by_id: dict[str, dict[str, Any]] = {}
    by_name: dict[str, dict[str, Any]] = {}
    names: dict[str, str] = {}
    for block in _blocks(page):
        for node in _nodes(_parse(block)):
            node_id = node.get("@id")
            if isinstance(node_id, str) and len(node) > len(by_id.get(node_id, ())):
                by_id[node_id] = node
            if not _is_type(node, "Recipe") or not _fullness(node)[0]:
                continue
            name = _line(node.get("name"))
            key = name.casefold()
            names.setdefault(key, name)
            if key not in by_name or _fullness(node) > _fullness(by_name[key]):
                by_name[key] = node
    if not by_name:
        return None
    first = next(iter(by_name))
    return FoundRecipe(by_name[first], by_id, [names[key] or "a recipe without a name" for key in by_name if key != first])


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


def _text(value: Any) -> str:
    """A value as plain text, its line breaks kept. Empty for anything that is not text or a number."""
    if isinstance(value, bool):
        return ""
    if isinstance(value, int | float):
        return f"{value:g}" if abs(value) < 1e6 else ""
    if not isinstance(value, str):
        return ""
    # Twice: sites often escape text that already was. Past that it is what they meant to write.
    text = html.unescape(html.unescape(value))
    text = _TAG_RE.sub("", _LINE_BREAK_TAG_RE.sub("\n", text)).replace("\u2044", "/")
    text = _INVISIBLE_RE.sub("", _CONTROL_RE.sub(" ", text))
    lines = (" ".join(line.split()) for line in text.split("\n"))
    text = "\n".join(line for line in lines if line)
    return _OTHER_FRACTION_RE.sub(_spell_fraction, _SPACED_FRACTION_RE.sub("", text))


def _line(value: Any) -> str:
    return _text(value).replace("\n", " ")


def _named(value: Any) -> str:
    """The text of a string, or of a thing that has some."""
    if isinstance(value, dict):
        return _line(value.get("text")) or _line(value.get("name"))
    return _line(value)


# --- Ingredients and steps --------------------------------------------------------


def _ingredient_lines(node: dict[str, Any]) -> list[GroupedLine]:
    lines: list[GroupedLine] = []
    for item in _as_list(_ingredients_of(node)):
        # One string can hold the whole list.
        texts = _text(item).split("\n") if isinstance(item, str) else [_named(item)]
        lines.extend((0, None, text) for text in texts if text)
    return lines


_STEP_NUMBER_RE = re.compile(r"(?:step\s*)?[0-9]*[.:]?", re.IGNORECASE)


def _step_text(step: dict[str, Any]) -> str:
    name, text = _line(step.get("name")), _line(step.get("text"))
    if not text:
        return name
    # Many sites repeat the text's beginning, or its number, as the name.
    if _STEP_NUMBER_RE.fullmatch(name) or text.casefold().startswith(name.casefold().rstrip(".… ")):
        return text
    return f"{name.rstrip(':')}: {text}"


class _Steps:
    def __init__(self) -> None:
        self.lines: list[GroupedLine] = []
        self._group = 0
        self._title: str | None = None

    def _add(self, text: str) -> None:
        if text:
            self.lines.append((self._group, self._title, text))

    def _enter(self, title: str | None) -> None:
        # A group that got no steps gives its number to the next one.
        if self.lines and self.lines[-1][0] == self._group:
            self._group += 1
        self._title = title

    def read(self, value: Any, depth: int = 0) -> None:
        if depth > _MAX_STEP_DEPTH:
            raise RecipeTooLong
        if isinstance(value, str):
            for line in _text(value).split("\n"):
                self._add(line)
        elif isinstance(value, list):
            for item in value:
                self.read(item, depth + 1)
        elif isinstance(value, dict):
            parts = value.get("itemListElement") or value.get("steps")
            if _is_type(value, "HowToSection"):
                outer = self._title
                self._enter(_line(value.get("name")).rstrip(": ") or None)
                self.read(value.get("text"), depth + 1)
                self.read(parts, depth + 1)
                self._enter(outer)
            elif parts and _is_type(value, "HowToStep"):
                # A step's directions and tips are one step. Its own text often repeats them.
                text = _line(value.get("text"))
                more = [part for part in map(_named, _as_list(parts)) if part]
                # Checked before each part is looked for in the text, which is slow on long ones.
                if len(text) + sum(map(len, more)) > MAX_RECIPE_TEXT:
                    raise RecipeTooLong
                more = [part for part in more if part not in text]
                self._add(_step_text({"name": value.get("name"), "text": " ".join([text, *more]).strip()}))
            elif parts:
                self.read(parts, depth + 1)
            elif isinstance(value.get("item"), dict):
                self.read(value["item"], depth + 1)
            else:
                self._add(_step_text(value))


# --- Yield, times and sources -----------------------------------------------------

_YIELD_RE = re.compile(
    r"(?:(?:serves|servings|makes|yields?)\b\s*:?\s*)?"
    r"([0-9]{1,6}(?:\.[0-9]{1,3})?)(?:\s*(?:-|–|to)\s*([0-9]{1,6}(?:\.[0-9]{1,3})?))?(?:\s+(.*))?",
    re.IGNORECASE,
)


def _yield_of(node: dict[str, Any]) -> DraftYield | None:
    texts = []
    for item in _as_list(node.get("recipeYield") or node.get("yield")):
        if isinstance(item, dict):
            item = " ".join(filter(None, (_line(item.get("value")), _line(item.get("unitText")))))
        texts.append(_line(item))
    # Sites give `["4", "4 servings"]`: the longest says the most.
    raw = max(texts, key=len, default="")
    if not raw:
        return None
    match = _YIELD_RE.fullmatch(raw)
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


def _times_of(node: dict[str, Any]) -> DraftTimes | None:
    minutes: dict[str, int] = {}
    written: list[str] = []
    readable = True
    for key, label in (("prepTime", "prep"), ("cookTime", "cook"), ("totalTime", "total")):
        text = _line(node.get(key))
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


def _follow(value: Any, by_id: dict[str, dict[str, Any]]) -> Any:
    """A `{"@id": …}` that only points at a thing elsewhere on the page, as that thing."""
    if isinstance(value, dict) and isinstance(value.get("@id"), str):
        return {**by_id.get(value["@id"], {}), **value}
    return value


def _sources_of(found: FoundRecipe, url: str) -> list[DraftSource]:
    authors = [_named(_follow(author, found.by_id)) for author in _as_list(found.node.get("author"))]
    sources = [DraftSource(kind="url", url=url, label=", ".join(filter(None, authors)) or None)]
    for video in _as_list(found.node.get("video")):
        video = _follow(video, found.by_id)
        link = video.get("contentUrl") if isinstance(video, dict) else None
        if (
            isinstance(link, str)
            and len(link) <= _MAX_LINK_LENGTH
            and re.fullmatch(r"https?://[^\s<>\"]+", link)
            and link.isprintable()
        ):
            sources.append(DraftSource(kind="video", url=link))
    return sources


# --- The draft --------------------------------------------------------------------


def _others_warning(others: list[str]) -> DraftWarning:
    shown = [name if len(name) <= _MAX_NAME_LENGTH else name[:_MAX_NAME_LENGTH] + "…" for name in others]
    more = len(shown) - _MAX_NAMED_RECIPES
    listed = "; ".join(shown[:_MAX_NAMED_RECIPES]) + (f"; and {more} more" if more > 0 else "")
    return DraftWarning(
        code=draftWarningCodeEnum.SEVERAL_RECIPES,
        message=f"This page holds {len(others) + 1} recipes and only the first was read. Not read: {listed}.",
    )


def draft_recipe(found: FoundRecipe, url: str, catalog: Sequence[CatalogEntry] | None = None) -> RecipeDraftResponse:
    """The draft of a found recipe, read from the page at `url`. Raises `RecipeTooLong`."""
    node = found.node
    title = _line(node.get("name")) or None
    notes = _text(node.get("description")) or None
    ingredients = _ingredient_lines(node)
    steps = _Steps()
    steps.read(node.get("recipeInstructions"))
    recipe_yield = _yield_of(node)
    times = _times_of(node)
    sources = _sources_of(found, url)
    texts = [title, notes, recipe_yield and recipe_yield.raw, times and times.raw]
    texts += [text for source in sources for text in (source.label, source.url)]
    texts += [text for _, group, line in (*ingredients, *steps.lines) for text in (group, line)]
    if sum(len(text) + 1 for text in texts if text) > MAX_RECIPE_TEXT:
        raise RecipeTooLong
    draft = draft_from_lines(ingredients, steps.lines, catalog, title=title, notes=notes, sources=sources)
    draft.recipeYield = recipe_yield
    draft.times = times
    if found.others:
        draft.warnings.insert(0, _others_warning(found.others))
    return draft
