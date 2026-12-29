"""Saves the ingredient lines of an existing recipe (F38), inside the caller's transaction.

A save sends the lines as the user wants them and the lines as they were shown. The difference is
what the user changed, and only that is written:

- a kept line is updated in place, so its id, its substitutes and the steps that refer to it survive;
- a line another device added since is kept, wherever it stands;
- a line another device changed since is a conflict if the user changed or removed it too: nothing is
  saved. If the user left it alone, the other device's version stays;
- a save sent twice (a lost answer, a double tap) changes nothing the second time.

Nothing here commits. A `LineSaveError` means the caller must roll back.
"""

from collections.abc import Sequence
from typing import NamedTuple

from sqlmodel import Session, select

from models.ingredient import Ingredient
from models.recipe import Recipe, RecipeAsRead, RecipeLineBase, RecipeLineNewIngredient, RecipeLineUpdate
from models.recipe_ingredient import RecipeIngredientLink
from models.recipe_ingredient_substitute import RecipeIngredientSubstitute
from models.recipe_instruction import RecipeInstruction

# Far above any household recipe; keeps a slip of the finger out of the grocery sums.
MAX_LINE_QTY = 1_000_000


class LineSaveError(Exception):
    """The lines cannot be saved as asked. `detail` is shown to the user."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class SavedLines(NamedTuple):
    # The line id of each wanted entry, in the request's order; None for a line the user left alone
    # that another device removed.
    ids: list[int | None]
    # Lines the user removed, still stored: pass them to `remove_lines`.
    removed: list[RecipeIngredientLink]


class _Values(NamedTuple):
    ingredient_id: int
    qty: float | None
    unit: str | None
    modifiers: str | None


def _values(line: RecipeIngredientLink | RecipeLineBase) -> _Values:
    return _Values(line.ingredient_id, line.qty, line.unit, line.modifiers)


def _ingredient_name(session: Session, ingredient_id: int) -> str:
    ingredient = session.get(Ingredient, ingredient_id)
    return ingredient.name if ingredient else "an ingredient"


def _changed_elsewhere(session: Session, ingredient_id: int) -> LineSaveError:
    name = _ingredient_name(session, ingredient_id)
    return LineSaveError(
        409, f"Nothing was saved: {name} was changed since you opened this recipe."
    )


def _find_or_create_ingredient(session: Session, new: RecipeLineNewIngredient) -> int:
    """The catalog's ingredient with this name and qualifiers, compared as the recipe import does
    (case, spacing and qualifier order ignored), else a new one."""

    def key(name: str, qualifiers: Sequence[str] | None) -> tuple[str, frozenset[str]]:
        return " ".join(name.lower().split()), frozenset(q.strip().lower() for q in qualifiers or [])

    qualifiers = [qualifier.strip() for qualifier in new.qualifiers if qualifier.strip()]
    for ingredient in session.exec(select(Ingredient).order_by(Ingredient.id)).all():
        if key(ingredient.name, ingredient.qualifiers) == key(new.name, qualifiers):
            return ingredient.id
    created = Ingredient(name=new.name, qualifiers=qualifiers or None)
    session.add(created)
    session.flush()
    return created.id


def _check_qty(session: Session, target: _Values) -> None:
    # Also refuses NaN, for which every comparison is false.
    if target.qty is not None and not 0 < target.qty <= MAX_LINE_QTY:
        name = _ingredient_name(session, target.ingredient_id)
        raise LineSaveError(
            422, f"The amount of {name} must be more than 0 and at most {MAX_LINE_QTY:,}."
        )


def _contains(lines: Sequence[RecipeIngredientLink], line: RecipeIngredientLink) -> bool:
    # By identity: a new line has no id yet.
    return any(candidate is line for candidate in lines)


def _merge_order(
    lead: Sequence[RecipeIngredientLink], other: Sequence[RecipeIngredientLink]
) -> list[RecipeIngredientLink]:
    """`lead`, plus each line only `other` has, right after the line it follows there."""
    merged = list(lead)
    previous: RecipeIngredientLink | None = None
    for line in other:
        if not _contains(merged, line):
            position = next((i + 1 for i, placed in enumerate(merged) if placed is previous), 0)
            merged.insert(position, line)
        previous = line
    return merged


def _stored_lines(session: Session, recipe_id: int) -> list[RecipeIngredientLink]:
    return list(
        session.exec(
            select(RecipeIngredientLink)
            .where(RecipeIngredientLink.recipe_id == recipe_id)
            .order_by(RecipeIngredientLink.order, RecipeIngredientLink.id)
        ).all()
    )


def check_as_read(session: Session, recipe: Recipe, read: RecipeAsRead) -> None:
    """Refuse the save unless the recipe is stored exactly as the client last read it. A client asks
    for this while an earlier save of its own may still arrive."""
    stored = [(line.id, *_values(line)) for line in _stored_lines(session, recipe.id)]
    if (recipe.title, recipe.abbreviation, recipe.recipe_kind_id) != (
        read.title,
        read.abbreviation,
        read.recipe_kind_id,
    ) or stored != [(line.id, *_values(line)) for line in read.recipeIngredients]:
        raise LineSaveError(409, "Nothing was saved: this recipe was changed since it was last read.")


def save_lines(
    session: Session,
    recipe_id: int,
    wanted: Sequence[RecipeLineUpdate],
    base: Sequence[RecipeLineBase],
) -> SavedLines:
    stored = _stored_lines(session, recipe_id)
    stored_by_id = {line.id: line for line in stored}
    base_by_id = {line.id: line for line in base}
    kept_ids = [entry.id for entry in wanted if entry.id is not None]

    removed: list[RecipeIngredientLink] = []
    for shown in base:
        line = stored_by_id.get(shown.id)
        if shown.id in kept_ids or line is None:
            continue
        if _values(line) != _values(shown):
            raise _changed_elsewhere(session, line.ingredient_id)
        removed.append(line)

    # Lines stored since the client read the recipe: another device's, or this very save's when its
    # answer was lost. An identical new line is that one, not a second one.
    # A line under a shown id never counts, whatever its values: another device may have changed it to
    # just what is added here, and a line the user typed must not vanish.
    unseen = [line for line in stored if line.id not in base_by_id]
    placed: list[RecipeIngredientLink | None] = []
    changes: dict[int, _Values] = {}
    for entry in wanted:
        ingredient_id = (
            _find_or_create_ingredient(session, entry.newIngredient)
            if entry.newIngredient is not None
            else entry.ingredient_id
        )
        target = _Values(ingredient_id, entry.qty, entry.unit, entry.modifiers)
        if entry.id is None:
            line = next((line for line in unseen if _values(line) == target), None)
            if line is not None:
                unseen = [candidate for candidate in unseen if candidate is not line]
            else:
                _check_qty(session, target)
                line = RecipeIngredientLink(recipe_id=recipe_id, order=0, **target._asdict())
            placed.append(line)
            continue
        shown = base_by_id[entry.id]
        line = stored_by_id.get(entry.id)
        placed.append(line)
        if target == _values(shown) or (line is not None and target == _values(line)):
            continue
        if line is None or _values(line) != _values(shown):
            raise _changed_elsewhere(session, shown.ingredient_id)
        if target.qty != shown.qty:
            _check_qty(session, target)
        # No database CHECK can see this (models/recipe_ingredient_substitute.py).
        if session.get(RecipeIngredientSubstitute, (line.id, ingredient_id)) is not None:
            name = _ingredient_name(session, ingredient_id)
            raise LineSaveError(
                422,
                f"{name} is already a substitute for {_ingredient_name(session, line.ingredient_id)} "
                "in this recipe, so it cannot also be the ingredient itself.",
            )
        changes[line.id] = target

    current = [line for line in stored if not _contains(removed, line)]
    wanted_lines = [line for line in placed if line is not None]
    moved = kept_ids != [line.id for line in base if line.id in kept_ids]
    sequence = _merge_order(wanted_lines, current) if moved else _merge_order(current, wanted_lines)
    _write(session, sequence, current, changes, removed)
    return SavedLines([line.id if line is not None else None for line in placed], removed)


def _write(
    session: Session,
    sequence: list[RecipeIngredientLink],
    current: list[RecipeIngredientLink],
    targets: dict[int, _Values],
    removed: list[RecipeIngredientLink],
) -> None:
    """Give the lines of `sequence` their order and new values, and insert those with no id."""
    def final_ingredient(line: RecipeIngredientLink) -> int:
        return targets[line.id].ingredient_id if line.id in targets else line.ingredient_id

    # Line numbers change only when a line moved or was put between others.
    last = max((line.order for line in current), default=-1)
    orders = [line.order for line in current] + [last + 1 + i for i in range(len(sequence) - len(current))]
    in_place = all(line is before for line, before in zip(sequence, current))
    slots = {(final_ingredient(line), order) for line, order in zip(sequence, orders)}
    if not in_place or len(slots) < len(sequence):
        orders = list(range(len(sequence)))

    # UNIQUE(recipe_id, ingredient_id, order) is checked row by row, so two lines of one ingredient
    # cannot trade places directly: every line that changes slot first moves out of the way.
    leaving = [
        line
        for line, order in zip(sequence, orders)
        if line.id is not None and (line.order != order or final_ingredient(line) != line.ingredient_id)
    ] + removed
    # Out of the way also means above every number given out below: a removed line stays until the end.
    free = max([*orders, last, *(line.order for line in removed)]) + 1
    for offset, line in enumerate(leaving):
        line.order = free + offset
        session.add(line)
    session.flush()

    for line, order in zip(sequence, orders):
        if line.id in targets:
            for field, value in targets[line.id]._asdict().items():
                setattr(line, field, value)
        if line.order != order:
            line.order = order
        session.add(line)
    # The new lines get their ids here, before the removed ones go, so no id is handed on.
    session.flush()


def remove_lines(session: Session, recipe_id: int, removed: Sequence[RecipeIngredientLink]) -> None:
    """Delete the lines (their substitutes cascade), unless a step still refers to one."""
    if not removed:
        return
    steps = session.exec(
        select(RecipeInstruction)
        .where(RecipeInstruction.recipe_id == recipe_id)
        .order_by(RecipeInstruction.order, RecipeInstruction.id)
    ).all()
    for line in removed:
        numbers = [
            str(number)
            for number, step in enumerate(steps, start=1)
            if any(segment.get("t") == "ref" and segment.get("ri_id") == line.id for segment in step.content)
        ]
        if numbers:
            name = _ingredient_name(session, line.ingredient_id)
            uses = f"step {numbers[0]} uses" if len(numbers) == 1 else f"steps {', '.join(numbers)} use"
            raise LineSaveError(409, f"Nothing was saved: {uses} {name}, so it cannot be removed.")
    for line in removed:
        session.delete(line)
    session.flush()
