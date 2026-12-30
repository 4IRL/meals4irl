import pytest
from sqlmodel import Session

from enums import massUnitsEnum, unit_value, volumeUnitsEnum
from models.ingredient import Ingredient
from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredientLink
from models.recipe_instruction import RecipeInstruction
from models.recipe_kind import RecipeKind
from services.canonical_recipe import render_canonical
from services.recipe_draft import parse_recipe_draft


def _seed_recipe_kind(session: Session) -> RecipeKind:
    kind = RecipeKind(name="Pareve", color="#ffffff")
    session.add(kind)
    session.commit()
    session.refresh(kind)
    return kind


def test_renders_three_headers_in_order(session: Session) -> None:
    kind = _seed_recipe_kind(session)
    recipe = Recipe(title="Empty", recipe_kind_id=kind.id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)

    text = render_canonical(recipe, [], [])

    assert "Notes" in text
    assert "Ingredients" in text
    assert "Instructions" in text
    assert text.index("Notes") < text.index("Ingredients") < text.index("Instructions")


def test_notes_section_emits_recipe_notes(session: Session) -> None:
    kind = _seed_recipe_kind(session)
    recipe = Recipe(
        title="With Notes",
        notes="Yields 2x loaves\nFull process 7 hrs",
        recipe_kind_id=kind.id,
    )
    session.add(recipe)
    session.commit()
    session.refresh(recipe)

    text = render_canonical(recipe, [], [])

    notes_idx = text.index("Notes")
    ingredients_idx = text.index("Ingredients")
    between = text[notes_idx:ingredients_idx]
    assert "Yields 2x loaves\nFull process 7 hrs" in between


def test_ingredients_section_uses_order_field(session: Session) -> None:
    kind = _seed_recipe_kind(session)
    recipe = Recipe(title="Bread", recipe_kind_id=kind.id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)

    flour = Ingredient(name="flour", qualifiers=["whole wheat"])
    water = Ingredient(name="water")
    salt = Ingredient(name="salt", qualifiers=["kosher"])
    session.add(flour)
    session.add(water)
    session.add(salt)
    session.commit()
    session.refresh(flour)
    session.refresh(water)
    session.refresh(salt)

    # Insert in reverse order to prove the renderer sorts by `order`, not insertion.
    link_salt = RecipeIngredientLink(
        recipe_id=recipe.id, ingredient_id=salt.id, order=2, qty=30, unit="g"
    )
    link_water = RecipeIngredientLink(
        recipe_id=recipe.id, ingredient_id=water.id, order=1, qty=800, unit="g"
    )
    link_flour = RecipeIngredientLink(
        recipe_id=recipe.id, ingredient_id=flour.id, order=0, qty=750, unit="g"
    )
    session.add(link_salt)
    session.add(link_water)
    session.add(link_flour)
    session.commit()
    session.refresh(link_salt)
    session.refresh(link_water)
    session.refresh(link_flour)

    ingredient_rows = [(link_salt, salt), (link_water, water), (link_flour, flour)]
    text = render_canonical(recipe, ingredient_rows, [])

    ingredients_idx = text.index("Ingredients")
    instructions_idx = text.index("Instructions")
    section = text[ingredients_idx:instructions_idx]
    assert "750g flour, whole wheat" in section
    assert "800g water" in section
    assert "30g salt, kosher" in section
    assert section.index("750g flour") < section.index("800g water") < section.index("30g salt")


def test_ingredient_line_with_qty_but_no_unit_keeps_single_space(session: Session) -> None:
    # Regression: when qty is present but unit is None, the line must read
    # "2 eggs" (single space between qty and name) — not "2eggs" (no space)
    # nor "2  eggs" (doubled space). The qty+unit token collapses to just the
    # qty, and exactly one space separates it from the name.
    kind = _seed_recipe_kind(session)
    recipe = Recipe(title="Custard", recipe_kind_id=kind.id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)

    eggs = Ingredient(name="eggs")
    session.add(eggs)
    session.commit()
    session.refresh(eggs)

    link_eggs = RecipeIngredientLink(
        recipe_id=recipe.id, ingredient_id=eggs.id, order=0, qty=2, unit=None
    )
    session.add(link_eggs)
    session.commit()
    session.refresh(link_eggs)

    text = render_canonical(recipe, [(link_eggs, eggs)], [])

    ingredients_idx = text.index("Ingredients")
    instructions_idx = text.index("Instructions")
    section = text[ingredients_idx:instructions_idx]
    assert "2 eggs" in section
    assert "2eggs" not in section
    assert "2  eggs" not in section


def _render_single_ingredient_section(session: Session, unit: str | None, qty: float = 2) -> str:
    kind = _seed_recipe_kind(session)
    recipe = Recipe(title="Omelette", recipe_kind_id=kind.id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)

    egg = Ingredient(name="egg")
    session.add(egg)
    session.commit()
    session.refresh(egg)

    link = RecipeIngredientLink(
        recipe_id=recipe.id, ingredient_id=egg.id, order=0, qty=qty, unit=unit
    )
    session.add(link)
    session.commit()
    session.refresh(link)

    text = render_canonical(recipe, [(link, egg)], [])
    return text[text.index("Ingredients"):text.index("Instructions")]


def test_ingredient_line_each_unit_renders_as_x(session: Session) -> None:
    # F31 DD-5: `ea` is never displayed; a count line reads "2x egg".
    section = _render_single_ingredient_section(session, "ea")
    assert "2x egg" in section
    assert "2ea" not in section


def test_ingredient_line_x_unit_is_unchanged(session: Session) -> None:
    section = _render_single_ingredient_section(session, "x")
    assert "2x egg" in section


@pytest.mark.parametrize(
    ("qty", "unit", "expected"),
    [
        (1, "cup", "1cup egg"),
        (2, "cup", "2cups egg"),
        (0.5, "cup", "0.5cups egg"),
        (1.5, "cup", "1.5cups egg"),
        *((2, unit.value, f"2{unit.value} egg") for unit in [*massUnitsEnum, *volumeUnitsEnum] if unit.value != "cup"),
    ],
)
def test_unit_words_are_plural_unless_the_amount_is_one(
    session: Session, qty: float, unit: str, expected: str
) -> None:
    # F52; the draft parser reads `cups` back as `cup`, so the text still round-trips.
    assert _render_single_ingredient_section(session, unit, qty).endswith(f"\n{expected}\n\n")
    line = parse_recipe_draft(f"Ingredients\n{expected}").recipeIngredients[0]
    assert (line.qty, unit_value(line.unit), line.name) == (qty, unit, "egg")


def test_a_step_ref_has_the_unit_word_of_its_own_amount(session: Session) -> None:
    kind = _seed_recipe_kind(session)
    recipe = Recipe(title="Cup recipe", recipe_kind_id=kind.id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)
    flour, link = _seed_flour_with_link(session, recipe)
    link.qty, link.unit = 3, "cup"
    steps = [
        RecipeInstruction(recipe_id=recipe.id, order=0, content=[{"t": "ref", "ri_id": link.id}]),
        RecipeInstruction(recipe_id=recipe.id, order=1, content=[{"t": "ref", "ri_id": link.id, "qty": 1, "unit": "cup"}]),
    ]
    text = render_canonical(recipe, [(link, flour)], steps)
    assert text.endswith("Instructions\n\n3cups flour, whole wheat\n1cup flour, whole wheat\n")


def test_format_qty_non_integer_keeps_decimal(session: Session) -> None:
    # A non-integer qty keeps its decimal repr ("2.5g"), unlike whole numbers
    # which render without a trailing ".0" (750g not 750.0g). Exercises the
    # `_format_qty` non-integer branch via the renderer.
    kind = _seed_recipe_kind(session)
    recipe = Recipe(title="Decimal recipe", recipe_kind_id=kind.id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)

    yeast = Ingredient(name="yeast")
    session.add(yeast)
    session.commit()
    session.refresh(yeast)

    link = RecipeIngredientLink(
        recipe_id=recipe.id, ingredient_id=yeast.id, order=0, qty=2.5, unit="g"
    )
    session.add(link)
    session.commit()
    session.refresh(link)

    text = render_canonical(recipe, [(link, yeast)], [])

    ingredients_idx = text.index("Ingredients")
    instructions_idx = text.index("Instructions")
    section = text[ingredients_idx:instructions_idx]
    assert "2.5g yeast" in section
    assert "2.50g" not in section


def test_instruction_text_segment_passes_through(session: Session) -> None:
    kind = _seed_recipe_kind(session)
    recipe = Recipe(title="Mix recipe", recipe_kind_id=kind.id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)

    instruction = RecipeInstruction(
        recipe_id=recipe.id,
        order=0,
        content=[{"t": "text", "v": "Mix well."}],
    )
    session.add(instruction)
    session.commit()
    session.refresh(instruction)

    text = render_canonical(recipe, [], [instruction])

    instructions_idx = text.index("Instructions")
    section = text[instructions_idx:]
    assert "Mix well." in section


def _seed_flour_with_link(session: Session, recipe: Recipe) -> tuple[Ingredient, RecipeIngredientLink]:
    flour = Ingredient(name="flour", qualifiers=["whole wheat"])
    session.add(flour)
    session.commit()
    session.refresh(flour)
    link = RecipeIngredientLink(
        recipe_id=recipe.id, ingredient_id=flour.id, order=0, qty=750, unit="g"
    )
    session.add(link)
    session.commit()
    session.refresh(link)
    return flour, link


def test_instruction_ref_segment_resolves_to_ingredient_line(session: Session) -> None:
    kind = _seed_recipe_kind(session)
    recipe = Recipe(title="Autolyse recipe", recipe_kind_id=kind.id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)

    flour, link = _seed_flour_with_link(session, recipe)

    instruction = RecipeInstruction(
        recipe_id=recipe.id,
        order=0,
        content=[
            {"t": "text", "v": "Autolyse "},
            {"t": "ref", "ri_id": link.id},
            {"t": "text", "v": ". Rest 20 min."},
        ],
    )
    session.add(instruction)
    session.commit()
    session.refresh(instruction)

    text = render_canonical(recipe, [(link, flour)], [instruction])

    assert "Autolyse 750g flour, whole wheat. Rest 20 min." in text


def test_ref_segment_qty_unit_override(session: Session) -> None:
    kind = _seed_recipe_kind(session)
    recipe = Recipe(title="Override recipe", recipe_kind_id=kind.id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)

    flour, link = _seed_flour_with_link(session, recipe)

    instruction = RecipeInstruction(
        recipe_id=recipe.id,
        order=0,
        content=[
            {"t": "text", "v": "Reserve "},
            {"t": "ref", "ri_id": link.id, "qty": 2, "unit": "tbsp"},
            {"t": "text", "v": " for dusting."},
        ],
    )
    session.add(instruction)
    session.commit()
    session.refresh(instruction)

    text = render_canonical(recipe, [(link, flour)], [instruction])

    assert "Reserve 2tbsp flour, whole wheat for dusting." in text


def test_ref_segment_each_unit_renders_as_x(session: Session) -> None:
    # F31 DD-5: an instruction's `ea` ref reads "2x egg", like an ingredient line.
    kind = _seed_recipe_kind(session)
    recipe = Recipe(title="Egg wash recipe", recipe_kind_id=kind.id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)

    egg = Ingredient(name="egg")
    session.add(egg)
    session.commit()
    session.refresh(egg)
    link = RecipeIngredientLink(
        recipe_id=recipe.id, ingredient_id=egg.id, order=0, qty=3, unit="ea"
    )
    session.add(link)
    session.commit()
    session.refresh(link)

    instruction = RecipeInstruction(
        recipe_id=recipe.id,
        order=0,
        content=[
            {"t": "text", "v": "Whisk "},
            {"t": "ref", "ri_id": link.id, "qty": 2, "unit": "ea"},
            {"t": "text", "v": " for the wash."},
        ],
    )
    session.add(instruction)
    session.commit()
    session.refresh(instruction)

    text = render_canonical(recipe, [(link, egg)], [instruction])
    instructions_section = text[text.index("Instructions"):]

    assert "Whisk 2x egg for the wash." in instructions_section
    assert "2ea" not in instructions_section


def test_unresolved_ri_id_raises(session: Session) -> None:
    kind = _seed_recipe_kind(session)
    recipe = Recipe(title="Bad ref recipe", recipe_kind_id=kind.id)
    session.add(recipe)
    session.commit()
    session.refresh(recipe)

    instruction = RecipeInstruction(
        recipe_id=recipe.id,
        order=0,
        content=[{"t": "ref", "ri_id": 9999}],
    )
    session.add(instruction)
    session.commit()
    session.refresh(instruction)

    with pytest.raises(ValueError, match="9999"):
        render_canonical(recipe, [], [instruction])
