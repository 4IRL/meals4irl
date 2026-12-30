"""Canonical three-section markdown renderer for `Recipe`.

Output shape: header lines `Notes`, `Ingredients`, `Instructions` (in that
fixed order), each followed by a blank line, then section content, then a
blank line. Empty sections still emit the header. The rendered text always
ends with a single trailing `\\n`.

The renderer is pure: it takes the recipe scalars plus pre-fetched junction
rows (with their Ingredient joins) and instruction rows. Callers (route
handler or seed-snapshot test) are responsible for issuing the queries.
"""

from pydantic import TypeAdapter

from enums import countUnitsEnum, volumeUnitsEnum
from models.ingredient import Ingredient
from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredientLink
from models.recipe_instruction import RecipeInstruction
from models.recipe_instruction_segments import (
    InstructionSegment,
    RefSegment,
    TextSegment,
)


# The units that are whole words; the rest are abbreviations, which never change.
# `frontend/lib/format.ts` holds the same rule.
_PLURAL_UNITS = {volumeUnitsEnum.CUP.value: "cups"}

_SEGMENT_ADAPTER: TypeAdapter[InstructionSegment] = TypeAdapter(InstructionSegment)


def render_canonical(
    recipe: Recipe,
    ingredient_rows: list[tuple[RecipeIngredientLink, Ingredient]],
    instruction_rows: list[RecipeInstruction],
) -> str:
    """Render a Recipe as canonical three-section markdown.

    Sections in fixed order: Notes, Ingredients, Instructions. Each section
    starts with a header line, a blank line, then content, then a blank line.
    Empty sections still emit header + blank line. The final output ends with
    a single `\\n` after the last content line.

    Raises:
        ValueError: if any RefSegment.ri_id does not resolve to a
            RecipeIngredientLink in `ingredient_rows`.
    """
    ri_lookup: dict[int, tuple[RecipeIngredientLink, Ingredient]] = {
        link.id: (link, ingredient) for link, ingredient in ingredient_rows
    }

    notes_section = _render_notes_section(recipe)
    ingredients_section = _render_ingredients_section(ingredient_rows)
    instructions_section = _render_instructions_section(
        instruction_rows, ri_lookup, recipe.id
    )

    text = f"{notes_section}\n\n{ingredients_section}\n\n{instructions_section}\n"
    return text.rstrip("\n") + "\n"


def _render_notes_section(recipe: Recipe) -> str:
    return f"Notes\n\n{recipe.notes or ''}"


def _render_ingredients_section(
    ingredient_rows: list[tuple[RecipeIngredientLink, Ingredient]],
) -> str:
    # Intentional defensive re-sort: the route caller already issues an
    # `ORDER BY order`, but the renderer is pure and documents no ordering
    # precondition on its inputs, so it sorts to keep output deterministic
    # regardless of how a caller (or test) fetched the rows.
    sorted_ingredients = sorted(ingredient_rows, key=lambda pair: pair[0].order)
    lines = [
        _format_ingredient_line(link.qty, link.unit, ingredient.name, ingredient.qualifiers)
        for link, ingredient in sorted_ingredients
    ]
    body = "\n".join(lines)
    return f"Ingredients\n\n{body}"


def _render_instructions_section(
    instruction_rows: list[RecipeInstruction],
    ri_lookup: dict[int, tuple[RecipeIngredientLink, Ingredient]],
    recipe_id: int | None,
) -> str:
    # Intentional defensive re-sort (see `_render_ingredients_section`): keep
    # output deterministic even if a caller passes unordered instruction rows.
    sorted_instructions = sorted(instruction_rows, key=lambda instr: instr.order)
    lines = [
        _render_instruction_line(instruction, ri_lookup, recipe_id)
        for instruction in sorted_instructions
    ]
    body = "\n".join(lines)
    return f"Instructions\n\n{body}"


def _render_instruction_line(
    instruction: RecipeInstruction,
    ri_lookup: dict[int, tuple[RecipeIngredientLink, Ingredient]],
    recipe_id: int | None,
) -> str:
    parts: list[str] = []
    for raw_segment in instruction.content:
        segment = _SEGMENT_ADAPTER.validate_python(raw_segment)
        if isinstance(segment, TextSegment):
            parts.append(segment.v)
        elif isinstance(segment, RefSegment):
            resolved = ri_lookup.get(segment.ri_id)
            if resolved is None:
                raise ValueError(
                    f"Instruction segment references unknown RecipeIngredientLink id "
                    f"{segment.ri_id} on recipe {recipe_id}"
                )
            link, ingredient = resolved
            qty = segment.qty if segment.qty is not None else link.qty
            unit = segment.unit if segment.unit is not None else link.unit
            parts.append(
                _format_ingredient_line(qty, unit, ingredient.name, ingredient.qualifiers)
            )
    return "".join(parts)


def _format_ingredient_line(
    qty: float | None,
    unit: str | None,
    name: str,
    qualifiers: list[str] | None,
) -> str:
    # `qualifiers` is a JSON-backed list[str] (DD-18 resolution). Render as
    # ", q1, q2, ..." appended after `name`. None or empty list -> no suffix.
    suffix = f", {', '.join(qualifiers)}" if qualifiers else ""
    if qty is None:
        return f"{name}{suffix}"
    qty_str = _format_qty(qty)
    # F31 DD-5: `ea` is stored but never displayed; a count line reads "2x egg".
    unit_str = "x" if unit == countUnitsEnum.EACH.value else (unit or "")
    # F52: plural for every quantity but exactly 1; the stored unit stays singular.
    if qty != 1:
        unit_str = _PLURAL_UNITS.get(unit_str, unit_str)
    return f"{qty_str}{unit_str} {name}{suffix}"


def _format_qty(qty: float) -> str:
    # Render whole numbers without a trailing `.0` to match the user's example
    # (e.g., "750g" not "750.0g"). Non-integer values keep their float repr.
    if qty.is_integer():
        return str(int(qty))
    return str(qty)
