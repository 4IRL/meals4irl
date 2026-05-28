"""Sourdough boule canonical recipe — single source of truth for seeder, renderer
snapshot test, and draft-parser test. All three must agree."""

SOURDOUGH_DATA: dict = {
    "title": "Sourdough Boule",
    "recipe_kind_id": 3,  # Pareve
    "notes": "Yields 2x loaves\nFull process 7 hrs. 2 hr active time\n50 min bake each + 20 min rest",
    # Per DD-18: `qualifiers` is `list[str] | None` (JSON column on Ingredient).
    "ingredients": [
        {"name": "flour", "qualifiers": ["whole wheat"], "qty": 750, "unit": "g"},
        {"name": "flour", "qualifiers": ["all-purpose"], "qty": 250, "unit": "g"},
        {"name": "water", "qualifiers": None, "qty": 800, "unit": "g"},
        {"name": "salt", "qualifiers": ["kosher"], "qty": 30, "unit": "g"},
        {"name": "yeast", "qualifiers": ["active dry"], "qty": 7, "unit": "g"},
    ],
    # Each content segment uses position-based ingredient_index refs (0-based into
    # ingredients above). The seeder resolves these to ri_id after flush; the
    # POST endpoint validator (Step 5) does the same for incoming requests.
    "instructions": [
        {"order": 0, "content": [
            {"t": "text", "v": "Autolyse "},
            {"t": "ref", "ingredient_index": 0},
            {"t": "text", "v": ", "},
            {"t": "ref", "ingredient_index": 1},
            {"t": "text", "v": ", and "},
            {"t": "ref", "ingredient_index": 2},
            {"t": "text", "v": ". Rest 20-30 min."},
        ]},
        {"order": 1, "content": [
            {"t": "text", "v": "Mix in "},
            {"t": "ref", "ingredient_index": 3},
            {"t": "text", "v": ". Rest 15 min."},
        ]},
        {"order": 2, "content": [
            {"t": "text", "v": "Add "},
            {"t": "ref", "ingredient_index": 4},
            {"t": "text", "v": ". Mix gently. Rest 30 min (bulk fermentation begins)."},
        ]},
        {"order": 3, "content": [
            {"t": "text", "v": "Stretch and fold at 30, 60, 90 min marks."},
        ]},
        {"order": 4, "content": [
            {"t": "text", "v": "Final proof 2 hrs at room temp until 50% size increase."},
        ]},
        {"order": 5, "content": [
            {"t": "text", "v": "Score and bake at 450°F for 50 min covered, 20 min uncovered. Rest 20 min."},
        ]},
    ],
}

# Exact text the canonical renderer produces for the seeded sourdough recipe.
# Also used as the input to the draft-parser test (proving parser <-> renderer
# are inverse for the canonical shape). Ends with a single `\n` (DD-15 — not `\n\n`).
SOURDOUGH_CANONICAL_TEXT = (
    "Notes\n"
    "\n"
    "Yields 2x loaves\n"
    "Full process 7 hrs. 2 hr active time\n"
    "50 min bake each + 20 min rest\n"
    "\n"
    "Ingredients\n"
    "\n"
    "750g flour, whole wheat\n"
    "250g flour, all-purpose\n"
    "800g water\n"
    "30g salt, kosher\n"
    "7g yeast, active dry\n"
    "\n"
    "Instructions\n"
    "\n"
    "Autolyse 750g flour, whole wheat, 250g flour, all-purpose, and 800g water. Rest 20-30 min.\n"
    "Mix in 30g salt, kosher. Rest 15 min.\n"
    "Add 7g yeast, active dry. Mix gently. Rest 30 min (bulk fermentation begins).\n"
    "Stretch and fold at 30, 60, 90 min marks.\n"
    "Final proof 2 hrs at room temp until 50% size increase.\n"
    "Score and bake at 450°F for 50 min covered, 20 min uncovered. Rest 20 min.\n"
)
