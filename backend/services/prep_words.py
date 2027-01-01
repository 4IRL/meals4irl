"""Tells prep from identity on an ingredient line (`docs/recipe-format.md` §3 *Qualifiers vs
modifiers*; F53). Pure text rules, used by `services.recipe_draft`.

Prep is what this recipe does to the food (chopped, melted, 90F) and belongs to the recipe line.
Identity is what the food is bought or kept as (ground beef, smoked paprika) and belongs to the
Ingredient. The word lists only have to make good offers: an Ingredient found by setting words
aside is offered in the review, never taken, so a wrong guess costs a tap and saves nothing.
"""

import re
from enum import Enum
from typing import NamedTuple

# These are prep after a comma, whatever the food (`onion, diced`), and need no confirming there.
_CUTS: frozenset[str] = frozenset(
    """
    minced diced chopped sliced grated shredded cubed beaten divided melted softened cold peeled crushed
    julienned zested juiced sifted packed toasted rinsed drained trimmed halved quartered freshly
    """.split()
)
# So is a comma part that starts with one of these.
_CUT_STARTS: frozenset[str] = frozenset("in into for at to until from with".split())
# Cooking changes the amount: 3 cups of cooked rice are not 3 cups of rice.
_COOKED: frozenset[str] = frozenset(
    "cooked boiled steamed poached grilled sautéed sauteed blanched browned roasted baked fried".split()
)
# Before a name these are as often part of it (`hot sauce`, `baked beans`, `crushed tomatoes`), so
# they leave it only for an Ingredient the catalog has.
_OFTEN_NAMES: frozenset[str] = _COOKED | frozenset(
    "hot cold boiling toasted crushed mashed flaked pressed strained whipped pureed puréed soft".split()
)
_ADVERBS: frozenset[str] = frozenset(
    """
    freshly finely roughly coarsely thinly thickly lightly loosely firmly tightly gently very well
    fully partially barely slightly evenly diagonally crosswise lengthwise
    """.split()
)
_PREP_WORDS: frozenset[str] = (_CUTS - _ADVERBS - _OFTEN_NAMES) | frozenset(
    """
    slivered shaved smashed crumbled torn spiralized pounded butterflied scored unpeeled cored seeded
    pitted stemmed hulled shelled shucked deveined squeezed washed scrubbed undrained unsifted soaked
    whisked separated uncooked thawed defrosted chilled cooled warmed heated scalded warm lukewarm
    """.split()
)
_ALL_WORDS = _PREP_WORDS | _OFTEN_NAMES
# Neither is prep, but the plain food is still worth an offer (`fresh parsley`, `peeled medium carrots`).
_BEFORE_NAMES: frozenset[str] = frozenset("fresh small medium large jumbo".split())
# Prep in a comma part only.
_PART_WORDS: frozenset[str] = frozenset("optional removed reserved discarded tied patted".split())
_PART_STARTS: frozenset[str] = _CUT_STARTS | frozenset("about if or plus preferably ideally such without cut".split())
_JOINERS: frozenset[str] = frozenset({"and", "&", "or", "then"})

_NUMBER = r"(?:[0-9]+(?:[./][0-9]+)?[½⅓⅔¼¾⅛]?|[½⅓⅔¼¾⅛])"
_RANGE = rf"{_NUMBER}(?:\s?(?:-|–|to)\s?{_NUMBER})?"
# A bare `C` is Celsius from 30 up; `2 C` are two cups.
_TEMPERATURE = (
    rf"(?:(?:about|around|at) )?(?<![\w./])(?:{_RANGE}"
    r"(?:\s?[°º]\s?[FCfc]?|\s?(?i:degrees?(?: (?:fahrenheit|celsius|[fc]))?)|\s?F|f)"
    r"|(?:[3-9][0-9]|[1-9][0-9]{2})(?:\s?[-–]\s?[0-9]{2,3})?\s?C)(?!\w)"
)
_TEMPERATURE_RE = re.compile(_TEMPERATURE)
_ROOM_TEMPERATURE_RE = re.compile(r"room[ -]temp(?:erature)?(?!\w)", re.IGNORECASE)
_WORD_RE = re.compile(r"\S+")

# --- A second amount ---

_UNITS = (
    r"(?:cups?|c|tbsps?|tbs|tablespoons?|tsps?|teaspoons?|fl\.? oz|oz|ozm|ounces?|lbs?|lbm|pounds?|g|gr|grams?|kg"
    r"|kilograms?|ml|millilit(?:er|re)s?|l|lit(?:er|re)s?|pints?|pt|quarts?|qt|gallons?|gal)(?!\w)"
)
_SOME = (
    r"(?:cup|tablespoon|teaspoon|spoon|spoonful|pound|ounce|pint|quart|gallon|lit(?:er|re)|can|tin|jar|bag|box|package"
    r"|packet|bottle|pinch|dash|splash|drizzle|handful|knob|stick|clove|bunch|sprig|few|couple|half|quarter|third|dozen)s?"
)
_COUNT_WORDS = r"(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve|half(?!\s*(?:and|&|-))|quarter)"
# A number that measures something else: `1/4-inch dice`, `2% milk`, `00 flour`.
_OTHER_NUMBER_RE = re.compile(
    rf"(?<![\w./]){_NUMBER}[\s-]*(?:%|\"|”|(?:percent|inch(?:es)?|in|cm|mm|days?|hours?|hrs?|minutes?|mins?|months?|years?|lean)(?!\w))"
    r"|(?<![\w./])0+(?![\w./])",
    re.IGNORECASE,
)
_AMOUNT_RE = re.compile(
    rf"""
    (?<![\w&-])(?:plus|or|(?<!half\ )and|\+|about|around|approx\.?|approximately|roughly)\s+
      (?:(?:about|another|an?\s+(?:additional|extra)|additional|extra|up\s+to|more|,|\()\s*){{0,4}}
      (?:{_NUMBER}(?!\w*-\w)|{_COUNT_WORDS}(?!\w)|(?:an?|another|some|a\s+scant|a\s+heaping)\s+{_SOME}(?!\w))
    | (?<![\w./-]){_RANGE}[\s-]*{_UNITS}
    | (?<=[,;(])\s*{_NUMBER}(?=\s+[^\W\d])
    """,
    re.IGNORECASE | re.VERBOSE,
)
_AMOUNT_END_RE = re.compile(r"[,;)]|$")
# `1 cup plus 2 tablespoons flour`: the rest of the amount, written before the name.
_LEADING_AMOUNT_RE = re.compile(rf"\s*(?:plus|and|or|&|\+)\s+(?:an?|{_RANGE})\s*{_UNITS}", re.IGNORECASE)


def _blank(match: re.Match[str]) -> str:
    return " " * len(match.group())


def second_amount(text: str) -> str | None:
    """An amount written on a line beside its own (`plus 2 tablespoons`, `or 2 C milk`), as written.
    `text` is the line after its amount. Only the user can say what is stored then."""
    plain = _TEMPERATURE_RE.sub(_blank, _OTHER_NUMBER_RE.sub(_blank, text))
    found = _AMOUNT_RE.search(plain)
    if found is None:
        return None
    end = _AMOUNT_END_RE.search(text, found.end())
    return text[found.start() : len(text) if end is None else end.start()].strip(" ,;(")


# --- Prep words ---


def _pieces(word: str) -> list[str]:
    return [piece for piece in re.split(r"[\s-]+", word.strip(",.()").lower()) if piece]


def _is_prep_word(word: str, before: str, everything: bool) -> bool:
    """Whether a word before the name is prep (`chopped`, `well-drained`). With `everything` that takes in
    the words that are often part of a name, and any `x-chopped`."""
    *starts, last = _pieces(word) or [""]
    if last in ("ground", "cracked"):
        # `ground cumin` is bought so; `freshly ground pepper` is ground here.
        return (starts[-1] if starts else before) in _ADVERBS | {"fresh"}
    if everything:
        return last in _ALL_WORDS | _BEFORE_NAMES
    return last in _PREP_WORDS and all(piece in _PREP_WORDS | _ADVERBS | {"fresh"} for piece in starts)


def _is_cut_part(part: str) -> bool:
    """The one rule that needs no confirming, so it takes no more than it did before F53: a word counts
    only with nothing but spaces and hyphens around it, never in brackets or before a full stop."""
    pieces = [piece for piece in re.split(r"[\s-]+", part.lower()) if piece]
    return bool(pieces) and (pieces[0] in _CUT_STARTS or not _CUTS.isdisjoint(pieces))


def is_cooked(part: str) -> bool:
    return not _COOKED.isdisjoint(_pieces(part))


def _is_prep_part(part: str, everything: bool) -> bool:
    """Whether a comma part after the name is prep (`finely chopped`, `90F`, `plus 2 tablespoons`)."""
    pieces = _pieces(part)
    if not pieces:
        return False
    return (
        _is_cut_part(part)
        or pieces[0] in _PART_STARTS
        or not (_ALL_WORDS | _PART_WORDS).isdisjoint(pieces)
        or any(_is_prep_word(word, before, False) for before, word in zip(["", *pieces], pieces))
        or (everything and pieces == ["fresh"])
        or second_amount(f",{part}") is not None
        or _TEMPERATURE_RE.search(part) is not None
        or _ROOM_TEMPERATURE_RE.search(part) is not None
    )


def is_all_prep(text: str) -> bool:
    """Whether the words left after a name are nothing but prep: `onion finely chopped`, `butter plus 2 tbsp`."""
    if _TEMPERATURE_RE.fullmatch(text.strip("()")) or _ROOM_TEMPERATURE_RE.fullmatch(text.strip("()")):
        return True
    amount = second_amount(f",{text}")
    if amount is not None and text.lstrip("(").startswith(amount):
        return True
    words = [word.strip(",()").lower() for word in text.split()]
    return any(word not in _JOINERS | _ADVERBS for word in words) and all(
        word in _JOINERS | _ADVERBS or _is_prep_word(word, before, True) for before, word in zip(["", *words], words)
    )


# Far more prep than any line has; keeps a line of thousands of prep words linear.
_MAX_LEADING_WORDS = 12


def _split_lead(text: str, everything: bool) -> tuple[str, str]:
    """Takes the prep words off the front of a line's text (after its amount): `finely chopped fresh
    parsley` → `finely chopped`, `fresh parsley`. The first is empty when there is none, or when
    nothing would be left to name the ingredient. The run may cross commas (`peeled, diced potatoes`)."""
    amount = _LEADING_AMOUNT_RE.match(text) if everything else None
    end = pos = 0 if amount is None else amount.end()
    # The words since the last prep word; they count only when another follows them.
    held: list[str] = []
    before = ""
    for _ in range(_MAX_LEADING_WORDS):
        while pos < len(text) and (text[pos].isspace() or text[pos] == ","):
            pos += 1
        phrase = _TEMPERATURE_RE.match(text, pos) or _ROOM_TEMPERATURE_RE.match(text, pos)
        match = phrase or _WORD_RE.match(text, pos)
        if match is None:
            break
        word = match.group().strip(",").lower()
        pos = match.end()
        if phrase is not None or _is_prep_word(word, before, everything):
            end, held = pos, []
        elif word in _ADVERBS or word == "fresh" or (word in _JOINERS and end > 0 and not held):
            held.append(word)
        else:
            break
        before = word
    lead, rest = text[:end].strip().rstrip(","), text[end:].lstrip(" ,").strip()
    first_part = _pieces(rest.partition(",")[0])
    # `washed and dried lettuce`: half a phrase is worse than none.
    names_nothing = all(piece in _ALL_WORDS | _ADVERBS for piece in first_part)
    if names_nothing or first_part[0] in _PART_STARTS | _JOINERS:
        return "", text.strip()
    return lead, rest


# --- Reading a line ---


class Reading(Enum):
    """How much of a line is taken for prep."""

    # What needs no confirming: only cuts after a comma.
    AS_WRITTEN = 1
    # The split a draft shows when no Ingredient was found.
    USUAL = 2
    # All that may be prep, to look for an Ingredient to offer.
    EVERYTHING = 3


class LineParts(NamedTuple):
    """A line's text after its amount. Together the fields hold every word of it."""

    # Prep written before the name; "" when there is none.
    lead: str
    name: str
    qualifiers: list[str]
    # The prep parts written after the name, and what follows the `;`.
    after: list[str]
    tail: str


def split_line(text: str, reading: Reading) -> LineParts:
    head, _, tail = text.partition(";")
    everything = reading is Reading.EVERYTHING
    lead = ""
    if reading is not Reading.AS_WRITTEN:
        lead, head = _split_lead(head, everything)
    name, *parts = head.split(",")
    qualifiers: list[str] = []
    after: list[str] = []
    for part in filter(None, map(str.strip, parts)):
        is_prep = _is_cut_part(part) if reading is Reading.AS_WRITTEN else _is_prep_part(part, everything)
        (after if is_prep else qualifiers).append(part)
    return LineParts(lead, name.strip(), qualifiers, after, tail.strip())


def join_modifiers(aside: list[str], tail: str) -> str | None:
    """Prep in written order, then what follows the `;`; None when there is nothing."""
    return "; ".join(filter(None, [", ".join(filter(None, aside)), tail])) or None


# --- Prep a catalog row has as a qualifier ---


def _bare(prep: list[str]) -> list[str]:
    return [word.strip(",").lower() for word in prep]


def phrases(prep: list[str]) -> set[str]:
    """Every run of the prep words before a name, as a catalog qualifier would be written."""
    words = _bare(prep)
    return {" ".join(words[i:j]) for i in range(len(words)) for j in range(i + 1, len(words) + 1)}


def without_phrases(prep: list[str], claimed: frozenset[str]) -> list[str]:
    """The prep before a name without the phrases a row has as qualifiers, as the runs that are left.
    An `and` left with nothing to join goes with them."""
    runs = [prep]
    for phrase in claimed:
        wanted = phrase.split()
        for index, run in enumerate(runs):
            words = _bare(run)
            start = next((i for i in range(len(words)) if words[i : i + len(wanted)] == wanted), None)
            if start is not None:
                runs[index : index + 1] = [run[:start], run[start + len(wanted) :]]
                break
    for run in runs:
        while claimed and run and run[0].lower() in _JOINERS:
            run.pop(0)
        while claimed and run and run[-1].lower() in _JOINERS:
            run.pop()
    return [" ".join(run).strip(",") for run in runs if run]
