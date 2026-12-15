"""Pin anchoring facts of the owner's verbatim recipe fixtures so a reformat can't silently change them."""

from tests.recipe_ingest_samples import (
    CHICKEN_MARSALA_TEXT,
    CINNAMON_ROLLS_TEXT,
    LEMON_CHICKEN_TEXT,
    QUICHE_TEXT,
)


def test_samples_are_verbatim() -> None:
    assert CHICKEN_MARSALA_TEXT.startswith("Chicken Marsala \n")
    assert "glsss" in CINNAMON_ROLLS_TEXT
    assert "https://youtu.be/QsMNoGvPAJ4\nMis en place" in CINNAMON_ROLLS_TEXT
    assert QUICHE_TEXT.count("https://www.kingarthurbaking.com/") == 2
    assert "Notes \n" in CINNAMON_ROLLS_TEXT
    assert "sauté" in CHICKEN_MARSALA_TEXT
    assert "375°F" in QUICHE_TEXT
    assert "\n \n" in CINNAMON_ROLLS_TEXT
    assert LEMON_CHICKEN_TEXT.startswith("Lemon Chicken Almondine\n\nPrep: 20 minutes")
    assert "0.25 tsp pepper in a small bowl. Beat in 1/3 cup oil." in LEMON_CHICKEN_TEXT
    assert "350°F" in LEMON_CHICKEN_TEXT
