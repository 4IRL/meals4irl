"""Tells prep from identity on an ingredient line (`docs/recipe-format.md` §3 *Qualifiers vs
modifiers*; F53). Pure text rules, used by `services.recipe_draft`.

Prep is what this recipe does to the food (chopped, melted, 90F) and belongs to the recipe line.
Identity is what the food is bought or kept as (ground beef, smoked paprika) and belongs to the
Ingredient. When a word could be either, it stays identity: the review then asks, while a word taken
off wrongly could match the wrong Ingredient without a word.
"""

import re
from typing import NamedTuple

_PREP_WORDS: frozenset[str] = frozenset(
    """
    minced diced chopped sliced grated shredded cubed julienned slivered shaved flaked halved quartered
    crushed smashed mashed pureed puréed crumbled torn spiralized cracked pounded butterflied scored
    peeled unpeeled cored seeded pitted stemmed hulled shelled shucked deveined trimmed zested juiced squeezed
    rinsed washed scrubbed drained undrained strained sifted unsifted packed pressed soaked
    beaten whisked separated divided melted softened toasted browned
    cooked uncooked boiled steamed poached grilled sautéed sauteed blanched
    thawed defrosted chilled cooled warmed heated scalded cold warm lukewarm hot boiling
    """.split()
)
# Prep as part of a comma part only: before a name they mean something else or nothing.
_PART_WORDS: frozenset[str] = _PREP_WORDS | {"optional", "removed", "reserved", "discarded", "tied", "patted"}
# A comma part that starts with one of these says how, how much or what for.
_PART_STARTS: frozenset[str] = frozenset(
    "in into for at to until from with without cut plus about if or preferably such".split()
)
# How a prep word was done; never prep on their own, except `freshly`.
_ADVERBS: frozenset[str] = frozenset(
    """
    freshly finely roughly coarsely thinly thickly lightly loosely firmly tightly gently very well
    fully partially barely slightly evenly diagonally crosswise lengthwise
    """.split()
)
_JOINERS = frozenset({"and", "&", "or", "then"})

_MEATS = frozenset("beef pork lamb veal turkey chicken bison venison meat".split())
_BREADS = frozenset("bread breads rye bun buns roll rolls crackers baguette loaf".split())
# Words that name a product with one of these foods: `crushed tomatoes`, `sliced almonds`.
_IDENTITY_BEFORE: dict[str, frozenset[str]] = {
    "crushed": frozenset("tomato tomatoes pineapple pepper flakes chili chilli chile chiles ice".split()),
    "sliced": frozenset({"almond", "almonds", "bread"}),
    "slivered": frozenset({"almond", "almonds"}),
    "flaked": frozenset({"almond", "almonds", "coconut", "salt"}),
    "shaved": frozenset({"ice", "steak", "beef"}),
    "shredded": frozenset({"coconut", "wheat"}),
    "cubed": frozenset({"steak", "steaks"}),
    "toasted": frozenset({"oil"}),
    "blanched": frozenset({"almond", "almonds", "peanuts"}),
    "boiled": frozenset({"ham", "peanuts"}),
    "cooked": frozenset({"ham", "salami"}),
    "cracked": frozenset({"wheat", "rye"}),
    "hulled": frozenset({"barley", "hemp", "seeds"}),
    "seeded": _BREADS,
    "strained": frozenset({"yogurt", "yoghurt", "tomatoes"}),
    "cold": frozenset({"brew", "brewed", "cuts", "foam", "pressed", "smoked"}),
}
# The same after a comma (`rye bread, seeded`). A cut written after the name (`almonds, sliced`,
# `tomatoes, crushed`) is something to do.
_IDENTITY_AFTER = frozenset({"boiled", "cooked", "cracked", "cubed", "hulled", "seeded", "strained"})
# `hot` is a temperature only of these: not of sauce, peppers or sausage.
_LIQUIDS = frozenset("water milk cream broth stock coffee tea butter oil buttermilk juice".split())

# What a food comes packed in, or how it is sold, though it starts like a prep part.
_IDENTITY_PART_RE = re.compile(r"(?:in (?:\S+ )?(?:oil|brine|water|juice|syrup)|(?:not )?from concentrate)")
_NUMBER = r"[0-9]+(?:\.[0-9]+)?"
_TEMPERATURE = (
    rf"(?:(?:about|around|at) )?(?<![\w./]){_NUMBER}(?:\s?(?:-|–|to)\s?{_NUMBER})?"
    r"(?:\s?[°º]\s?[FCfc]?|\s?(?i:degrees?(?: (?:fahrenheit|celsius|[fc]))?)|\s?[FC]|f)(?!\w)"
)
_TEMPERATURE_RE = re.compile(_TEMPERATURE)
_ROOM_TEMPERATURE_RE = re.compile(r"room[ -]temperature(?!\w)", re.IGNORECASE)
_WORD_RE = re.compile(r"\S+")

# Far more prep than any line has; keeps a line of thousands of prep words linear.
_MAX_LEADING_WORDS = 12
_MAX_NAME_WORDS = 12


_COMPOUND_STARTS = _ADVERBS | _PREP_WORDS | _JOINERS | {"fresh", "hard", "soft", "ice"}
# `cold-pressed`, `hot-smoked`, `pre-shredded`: how it is made or sold.
_PRODUCT_STARTS = frozenset({"cold", "hot", "pre"})


def _is_prep_compound(word: str) -> bool:
    """`thinly-sliced`, `ice-cold`, `hard-boiled`, but not `cold-pressed`, `oil-packed` or `steel-cut`."""
    *before, last = word.split("-")
    return (
        bool(before)
        and before[0] not in _PRODUCT_STARTS
        and all(piece in _COMPOUND_STARTS for piece in before)
        and (last in _PREP_WORDS or last == "ground")
    )


def _names_product(word: str, food: list[str]) -> bool:
    if word == "hot":
        return not food or food[-1] not in _LIQUIDS
    if word == "minced":
        return bool(food) and food[-1] in _MEATS
    return not _IDENTITY_BEFORE.get(word, frozenset()).isdisjoint(food)


def _words(text: str) -> list[str]:
    return [word.strip(",").lower() for word in text.split()]


def name_words(name: str) -> list[str]:
    """What `is_prep_part` needs of a name, read once per line: its last words, which say what the food is."""
    return _words(name)[-_MAX_NAME_WORDS:]


def is_prep_part(part: str, food: list[str]) -> bool:
    """Whether a comma part after the name (`food`, its `name_words`) is prep (`finely chopped`, `90F`), not identity."""
    words = _words(part)
    if not words or _IDENTITY_PART_RE.fullmatch(" ".join(words)):
        return False
    if words[0] in _PART_STARTS or _TEMPERATURE_RE.search(part) or _ROOM_TEMPERATURE_RE.search(part):
        return True

    def is_prep(word: str, before: str) -> bool:
        if word in ("ground", "milled"):
            return before in _ADVERBS or before == "fresh"
        if word in ("hot", "minced") or word in _IDENTITY_AFTER:
            return not _names_product(word, food)
        if word in _PART_WORDS or word == "freshly":
            return True
        # A size may come first (`1/2-inch-diced`).
        return _is_prep_compound(re.sub(r"^[0-9/.]+-inch-", "finely-", word))

    return any(is_prep(word, before) for before, word in zip(["", *words], words))


class LeadingPrep(NamedTuple):
    """`prep` and `rest` as written, with nothing between them but spaces or a comma."""

    prep: str
    rest: str


def split_leading_prep(text: str) -> LeadingPrep:
    """Takes the prep words off the front of a line's text (after its amount): `finely chopped fresh
    parsley` → `finely chopped`, `fresh parsley`. `prep` is empty when there is none, or when
    nothing would be left to name the ingredient. The run may cross commas (`peeled, diced potatoes`)."""
    end = 0
    pos = 0
    # Words that only count when a prep word follows them.
    adverbs: list[str] = []
    for _ in range(_MAX_LEADING_WORDS):
        while pos < len(text) and (text[pos].isspace() or text[pos] == ","):
            pos += 1
        phrase = _TEMPERATURE_RE.match(text, pos) or _ROOM_TEMPERATURE_RE.match(text, pos)
        if phrase is not None:
            end = pos = phrase.end()
            adverbs = []
            continue
        match = _WORD_RE.match(text, pos)
        if match is None:
            break
        word = match.group().strip(",").lower()
        after = _words(text[match.end() :].lstrip(" ,").partition(",")[0])
        if word in _ADVERBS or word == "fresh" or word in _JOINERS:
            if word in _JOINERS and (end == 0 or adverbs):
                break
            adverbs.append(word)
            pos = match.end()
            continue
        if word == "ground":
            by_hand = bool(adverbs) and adverbs[-1] in ("fresh", "freshly") and _MEATS.isdisjoint(after)
            is_prep = by_hand or (bool(adverbs) and adverbs[-1] in _ADVERBS and "pepper" in after)
        else:
            follows = after[0] if after else ""
            is_prep = (word in _PREP_WORDS and (not _names_product(word, after) or follows in _PREP_WORDS)) or (
                _is_prep_compound(word)
            )
        # `fresh` is identity (`fresh parsley`) unless it says when the prep was done.
        if not is_prep or ("fresh" in adverbs and word not in ("ground", "grated", "squeezed", "cracked")):
            break
        end = pos = match.end()
        adverbs = []
    prep, rest = text[:end].strip().rstrip(","), text[end:].lstrip().lstrip(",").strip()
    first_part = rest.partition(",")[0].strip()
    # `washed and dried lettuce`: half a phrase is worse than none.
    if not prep or not first_part or first_part.split()[0].lower() in _PART_STARTS | _JOINERS:
        return LeadingPrep("", text.strip())
    return LeadingPrep(prep, rest)
