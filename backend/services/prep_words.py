"""Tells prep from identity on an ingredient line (`docs/recipe-format.md` §3 *Qualifiers vs
modifiers*; F53). Pure text rules, used by `services.recipe_draft`.

Prep is what this recipe does to the food (chopped, melted, 90F) and belongs to the recipe line.
Identity is what the food is bought or kept as (ground beef, smoked paprika) and belongs to the
Ingredient. When a word could be either, it stays identity: the review then asks, while a word taken
off wrongly could match the wrong Ingredient without a word.
"""

import re
from typing import NamedTuple

# These are prep after a comma whatever the food (`onion, diced`), as they always were.
_CUTS: frozenset[str] = frozenset(
    """
    minced diced chopped sliced grated shredded cubed beaten divided melted softened cold peeled crushed
    julienned zested juiced sifted packed toasted rinsed drained trimmed halved quartered freshly
    """.split()
)
# These are not prep of every food in either place: `_names_product` has the exceptions.
_PREP_WORDS: frozenset[str] = _CUTS - {"freshly"} | frozenset(
    """
    slivered shaved flaked smashed mashed crumbled torn spiralized cracked pounded butterflied scored
    unpeeled cored seeded pitted stemmed hulled deveined squeezed washed scrubbed
    undrained strained unsifted pressed soaked whisked separated uncooked
    thawed defrosted chilled cooled warmed heated scalded warm lukewarm hot boiling
    """.split()
)
# Never prep, before the name or after it (held, plan decision 1): cooking changes the amount, and
# 3 cups of cooked rice are not 3 cups of rice. The line stays flagged. This set is the whole rule:
# take a word out of it and add it to `_PREP_WORDS` to read it as prep.
_COOKED: frozenset[str] = frozenset(
    "cooked boiled steamed poached grilled sautéed sauteed blanched browned roasted baked fried".split()
)
# Prep as part of a comma part only: before a name they mean something else or nothing.
_PART_WORDS: frozenset[str] = _PREP_WORDS | {"optional", "removed", "reserved", "discarded", "tied", "patted"}
# A comma part that starts with one of these says how or what for.
_PART_STARTS: frozenset[str] = frozenset("in into for at to until from with".split())
# These too, but only with no amount of their own: `or 1 tsp dried` is a choice the user makes.
_PART_STARTS_UNCOUNTED: frozenset[str] = frozenset("about if or preferably such".split())
# How a prep word was done; never prep on their own, except `freshly`.
_ADVERBS: frozenset[str] = frozenset(
    """
    freshly finely roughly coarsely thinly thickly lightly loosely firmly tightly gently very well
    fully partially barely slightly evenly diagonally crosswise lengthwise
    """.split()
)
PREP_JOINERS = frozenset({"and", "&", "or", "then"})

# --- When unsure, don't split: the line then stays flagged ---

_LIQUIDS = frozenset("water milk cream broth stock coffee tea buttermilk".split())
_CHILLED = _LIQUIDS | frozenset("butter margarine shortening lard eggs egg".split())
_ANIMALS = frozenset(
    """
    beef pork lamb veal turkey chicken duck bison venison meat ham bacon steak steaks sausage
    fish salmon tuna cod shrimp prawns crab lobster clams mussels oysters squid seafood anchovies sardines
    """.split()
)
_NUTS_AND_SEEDS = frozenset(
    "walnuts pecans hazelnuts almonds cashews pistachios peanuts macadamias nuts pepitas seeds breadcrumbs crumbs bread".split()
)
_SWELLING = frozenset(
    "beans bean chickpeas lentils peas rice pasta spaghetti noodles macaroni quinoa barley oats couscous grains corn".split()
)
# Sold cut already, in a can or a bag, so a cut before the name can be the product.
_SOLD_CUT = frozenset(
    """
    tomato tomatoes coconut almond almonds pineapple chile chiles chili chilies chilli chillies pimientos
    clams mussels oysters anchovies wheat
    """.split()
)
# A food made from the one it is named after: a cut before it says what it is made of or like.
_MADE_FOODS = frozenset(
    """
    oil sauce dressing mustard vinegar paste powder flour juice mix seasoning spread jam jelly syrup soup
    salsa salad cereal wine flakes salt relish dip pie filling
    """.split()
)
_CUT_WORDS = frozenset(
    "chopped diced crushed sliced shredded grated flaked peeled minced cubed slivered shaved smashed".split()
)
# The only foods some words are prep of.
_ONLY_OF: dict[str, frozenset[str]] = {
    "hot": _LIQUIDS,
    "boiling": _LIQUIDS,
    "cold": _CHILLED,
    "warm": _CHILLED,
    "beaten": frozenset("egg eggs white whites yolk yolks".split()),
    "toasted": _NUTS_AND_SEEDS,
    "crushed": _NUTS_AND_SEEDS | frozenset("garlic cloves crackers cookies pretzels chips peppercorns".split()),
    # Flaked fish is cooked; flaked oats, almonds and salt are products.
    "flaked": frozenset(),
    "mashed": frozenset("banana bananas avocado avocados".split()),
    "pounded": frozenset("chicken breast breasts cutlets pork veal".split()),
    "pressed": frozenset("garlic cloves tofu".split()),
    "seeded": frozenset(
        "jalapeño jalapeños jalapeno jalapenos pepper peppers chile chiles chili chilies cucumber cucumbers tomato tomatoes".split()
    ),
    "hulled": frozenset({"strawberry", "strawberries"}),
    "strained": frozenset("juice broth stock".split()),
    "squeezed": frozenset("juice".split()),
    "shaved": frozenset("parmesan cheese chocolate fennel asparagus carrot carrots".split()),
    # On its own `cracked pepper` is a product; `freshly cracked` is not.
    "cracked": frozenset(),
}
# Foods some words name a product with, or a state that changes the amount.
_NEVER_OF: dict[str, frozenset[str]] = {
    "minced": _ANIMALS,
    "sliced": frozenset({"bread"}),
    "packed": _ANIMALS,
    "drained": _SWELLING,
    "rinsed": _SWELLING,
    "soaked": _SWELLING,
    "undrained": _SWELLING | {"tomatoes"},
    # Cooled, warmed or cut up, these were cooked first.
    "crumbled": _ANIMALS | {"cornbread"},
    "shredded": _ANIMALS,
    **dict.fromkeys(("chilled", "cooled", "warmed", "heated"), _SWELLING | {"potato", "potatoes"}),
    **dict.fromkeys(("chopped", "diced", "cubed"), frozenset({"chicken", "turkey", "steak", "steaks"})),
}
_DRINKS = frozenset({"brew", "brewed", "foam", "pressed", "smoked", "chocolate", "malted"})


# More of the same food: harmless without an amount (`plus more for garnish`); with one, or with
# `plus a cup`, the line's own amount is too small, and only the user can add the two.
_MORE_RE = re.compile(r"plus (?:some |a little |a bit )?(?:more|extra|additional)\b[^0-9½⅓⅔¼¾⅛]*")
_COUNT_RE = re.compile(r"[0-9½⅓⅔¼¾⅛]|\b(?:one|two|three|four|five|six|eight|ten|half|quarter|couple|few)\b")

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


_COMPOUND_STARTS = _ADVERBS | _PREP_WORDS | PREP_JOINERS | {"fresh", "ice"}
# `cold-pressed`, `hot-smoked`, `pre-shredded`: how it is made or sold.
_PRODUCT_STARTS = frozenset({"cold", "hot", "pre"})


def _is_prep_compound(word: str) -> bool:
    """`thinly-sliced`, `ice-cold`, but not `cold-pressed`, `hard-boiled`, `oil-packed` or `steel-cut`."""
    *before, last = word.split("-")
    return (
        bool(before)
        and before[0] not in _PRODUCT_STARTS
        and all(piece in _COMPOUND_STARTS for piece in before)
        and (last in _PREP_WORDS or last == "ground")
    )


def _is_prep_of(word: str, food: list[str]) -> bool:
    """Whether a prep word is prep of this food, judged by the food's last word, which says what it is."""
    if word not in _PREP_WORDS or not food:
        return False
    head = food[-1]
    if word in _ONLY_OF and head not in _ONLY_OF[word]:
        return False
    if word in ("cold", "hot") and food[0] in _DRINKS:
        return False
    # `cooked chicken` says itself what the amount is of, so it may be shredded.
    return head not in _NEVER_OF.get(word, frozenset()) or not _COOKED.isdisjoint(food)


def _is_sold_as(word: str, food: list[str]) -> bool:
    """Whether a cut before the name may be what the food is sold as (`diced green chiles`)."""
    return word in _CUT_WORDS and (food[-1] in _MADE_FOODS or not _SOLD_CUT.isdisjoint(food))


def _words(text: str) -> list[str]:
    return [word.strip(",").lower() for word in text.split()]


def name_words(name: str) -> list[str]:
    """What `is_prep_part` needs of a name, read once per line: its last words, which say what the food is."""
    return _words(name)[-_MAX_NAME_WORDS:]


def is_prep_part(part: str, food: list[str]) -> bool:
    """Whether a comma part after the name (`food`, its `name_words`) is prep (`finely chopped`,
    `90F`). Anything else is a qualifier, which keeps the line from matching a plainer Ingredient."""
    words = _words(part)
    text = " ".join(words)
    if not words or _IDENTITY_PART_RE.fullmatch(text):
        return False
    if "plus" in words:
        return _MORE_RE.fullmatch(text) is not None
    if words[0] in _PART_STARTS:
        return True
    pieces = {piece for word in words for piece in word.split("-")}
    if not _COOKED.isdisjoint(pieces):
        return False
    if words[0] == "cut" or _TEMPERATURE_RE.search(part) or _ROOM_TEMPERATURE_RE.search(part):
        return True
    if words[0] in _PART_STARTS_UNCOUNTED:
        return _COUNT_RE.search(text) is None

    def is_prep(word: str, before: str) -> bool:
        if word == "ground":
            return before in _ADVERBS or before == "fresh"
        if word in _PREP_WORDS and word not in _CUTS or word == "minced":
            return _is_prep_of(word, food) and not (word != "minced" and _is_sold_as(word, food))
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
        if word in _ADVERBS or word == "fresh" or word in PREP_JOINERS:
            if word in PREP_JOINERS and (end == 0 or adverbs):
                break
            adverbs.append(word)
            pos = match.end()
            continue
        by_hand = bool(adverbs) and adverbs[-1] in ("fresh", "freshly")
        if word in ("ground", "cracked"):
            # `ground cumin` and `cracked pepper` are bought so; `freshly ground` is done here.
            is_prep = (by_hand and _ANIMALS.isdisjoint(after)) or (
                bool(adverbs) and adverbs[-1] in _ADVERBS and "pepper" in after
            )
        else:
            # `1 cup soaked cashews` was measured after soaking, `1 cup cashews, soaked` before.
            is_prep = bool(after) and (
                (_is_prep_of(word, after) and not _is_sold_as(word, after) and word != "soaked") or _is_prep_compound(word)
            )
        # `fresh` is identity (`fresh parsley`) unless it says when the prep was done.
        if not is_prep or ("fresh" in adverbs and word not in ("ground", "grated", "squeezed", "cracked")):
            break
        end = pos = match.end()
        adverbs = []
    prep, rest = text[:end].strip().rstrip(","), text[end:].lstrip().lstrip(",").strip()
    first_part = rest.partition(",")[0].strip()
    # `washed and dried lettuce`: half a phrase is worse than none.
    if all(word in _PREP_WORDS or word in _ADVERBS for word in _words(first_part)):
        return LeadingPrep("", text.strip())
    if not prep or not first_part or first_part.split()[0].lower() in _PART_STARTS | _PART_STARTS_UNCOUNTED | PREP_JOINERS | {"plus", "cut"}:
        return LeadingPrep("", text.strip())
    return LeadingPrep(prep, rest)
