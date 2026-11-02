"""Sample recipes ported from the frontend `assets/database.ts` mock data.

These mirror the seven `sampleMeals` the UI used to render off hardcoded fixtures,
re-expressed in the same canonical shape as `SOURDOUGH_DATA` (see
`sourdough_fixture.py`) so the generalized `seed_recipe_from_fixture` seeder can
load them straight into M4I.db. Once seeded, they flow through the normal
`GET /recipe/{id}` path and render in the React `RecipePanel` like any other DB
recipe — no frontend mock data required.

Two notes on the port:

  * Ingredients are referenced by `name` + `qualifiers` (not the frontend's numeric
    `ingredient_id`), matching the sourdough seeder's lookup strategy. The backend
    assigns its own surrogate PKs, so positional ids don't survive the bridge.
  * Four of the original `sampleMeals` (Oatmeal, Steak, Smoothie, Pizza) carried
    copy-paste *placeholder* ingredient lists (every one listed flour/sugar/baking
    powder regardless of the dish). Their ingredient lists here are authored from
    each recipe's own instructions plus the `// [...]` ingredient comments that
    already lived above the stubs in `database.ts`, so the panel shows real
    ingredients. The three correct recipes (Pancakes, Grilled Chicken Salad,
    Vegetable Stir-Fry) are ported verbatim.

Instructions are plain text segments (the frontend mock used no ingredient refs),
so no `ingredient_index` resolution happens for these — the ref machinery in the
seeder is exercised only by the sourdough fixture.
"""

from datetime import date

# Additional Ingredient catalog rows required by the sample recipes. The four rows
# the sample recipes share with the existing seed (flour [all-purpose], salt
# [kosher], butter [unsalted], water) are intentionally absent here so the
# name+qualifiers lookup stays unambiguous — they're already added by
# `instantiate_db_ingredients`. Densities/units are carried over from the frontend
# `sampleIngredients` where they existed; authored ingredients (banana, berries,
# yogurt, dough, cheese, herbs, pepper) have no density data and omit those fields.
SAMPLE_RECIPE_INGREDIENTS: list[dict] = [
    {"name": "sugar", "qualifiers": ["white", "granulated"], "density": 1.59, "massUnit": "g", "volumeUnit": "cm³"},
    {"name": "baking powder", "density": 2.2, "massUnit": "g", "volumeUnit": "cm³"},
    # 50 g per each (F31): a mass-per-`ea` density. The `ea` denominator is an F31
    # addition with no frontend `sampleIngredients` counterpart.
    {"name": "egg", "density": 50, "massUnit": "g", "volumeUnit": "ea"},
    {"name": "milk", "qualifiers": ["whole"], "density": 1.03, "massUnit": "g", "volumeUnit": "cm³"},
    {"name": "chicken", "qualifiers": ["breasts", "boneless", "skinless"]},
    {"name": "mixed greens"},
    {"name": "cucumber", "density": 150, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "tomato", "density": 180, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "onion", "qualifiers": ["red"], "density": 115, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "bell pepper", "qualifiers": ["red"], "density": 92, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "carrot", "density": 122, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "broccoli", "qualifiers": ["florets"], "density": 71, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "snap peas", "density": 98, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "garlic", "density": 136, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "ginger", "density": 118, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "sauce", "qualifiers": ["soy"], "density": 255, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "sauce", "qualifiers": ["pasta", "tomato", "red", "marinara"]},
    {"name": "oil", "qualifiers": ["olive"], "density": 216, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "oil", "qualifiers": ["sesame"], "density": 218, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "oil", "qualifiers": ["vegetable"], "density": 218, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "oats", "qualifiers": ["rolled"], "density": 81, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "honey", "density": 340, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "cinnamon", "density": 132, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "ribeye steaks"},
    {"name": "potatoes", "qualifiers": ["cubed"], "density": 133, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "rosemary", "qualifiers": ["fresh"], "density": 21, "massUnit": "g", "volumeUnit": "cup"},
    {"name": "pepper", "qualifiers": ["black", "ground"]},
    {"name": "banana", "qualifiers": ["frozen"]},
    {"name": "berries", "qualifiers": ["mixed", "frozen"]},
    {"name": "yogurt", "qualifiers": ["Greek"]},
    {"name": "dough", "qualifiers": ["pizza"]},
    {"name": "cheese", "qualifiers": ["mozzarella"]},
    {"name": "herbs", "qualifiers": ["Italian"]},
]


# Each recipe mirrors `SOURDOUGH_DATA`: title / recipe_kind_name / notes / lastAssigned
# scalars plus an `ingredients` list (resolved by name+qualifiers) and an
# `instructions` list of ordered text/ref segment rows.
SAMPLE_RECIPES: list[dict] = [
    {
        "title": "Pancakes",
        "recipe_kind_name": "Dairy",
        "notes": "Fluffy pancakes perfect for breakfast",
        "lastAssigned": date(2025, 4, 1),
        "ingredients": [
            {"name": "flour", "qualifiers": ["all-purpose"], "qty": 2, "unit": "cup"},
            {"name": "sugar", "qualifiers": ["white", "granulated"], "qty": 2, "unit": "tbsp"},
            {"name": "baking powder", "qualifiers": None, "qty": 1, "unit": "tsp"},
            {"name": "salt", "qualifiers": ["kosher"], "qty": 0.5, "unit": "tsp"},
            {"name": "egg", "qualifiers": None, "qty": 2, "unit": "ea"},
            {"name": "milk", "qualifiers": ["whole"], "qty": 1.5, "unit": "cup"},
            {"name": "butter", "qualifiers": ["unsalted"], "qty": 2, "unit": "tbsp"},
        ],
        "instructions": [
            {"order": 1, "content": [{"t": "text", "v": "Mis en place cold, wet ingredients. Allow 30 min to come to room temperature."}]},
            {"order": 2, "content": [{"t": "text", "v": "Mix dry ingredients and wet ingredients separately til homogeneous. Fold together."}]},
            {"order": 3, "content": [{"t": "text", "v": "Pan fry in butter. Griddle temp (375F), approx 3 min first side, 2 min other side."}]},
        ],
    },
    {
        "title": "Grilled Chicken Salad",
        "recipe_kind_name": "Meat",
        "notes": "A healthy and filling salad with grilled chicken",
        "lastAssigned": date(2025, 4, 15),
        "ingredients": [
            {"name": "chicken", "qualifiers": ["breasts", "boneless", "skinless"], "qty": 2, "unit": "x"},
            {"name": "mixed greens", "qualifiers": None, "qty": 2, "unit": "cup"},
            {"name": "cucumber", "qualifiers": None, "qty": 1, "unit": "x", "modifiers": "sliced"},
            {"name": "tomato", "qualifiers": None, "qty": 1, "unit": "x", "modifiers": "diced"},
            {"name": "onion", "qualifiers": ["red"], "qty": 0.25, "unit": "x", "modifiers": "sliced"},
            {"name": "oil", "qualifiers": ["olive"], "qty": 1, "unit": "tbsp"},
        ],
        "instructions": [
            {"order": 1, "content": [{"t": "text", "v": "Season chicken with salt and pepper"}]},
            {"order": 2, "content": [{"t": "text", "v": "Grill chicken for 6-7 minutes per side"}]},
            {"order": 3, "content": [{"t": "text", "v": "Let chicken rest for 5 minutes, then slice"}]},
            {"order": 4, "content": [{"t": "text", "v": "Combine mixed greens, cucumber, tomato, and onion"}]},
            {"order": 5, "content": [{"t": "text", "v": "Top with sliced chicken"}]},
            {"order": 6, "content": [{"t": "text", "v": "Drizzle with olive oil and balsamic vinegar"}]},
        ],
    },
    {
        "title": "Vegetable Stir-Fry",
        "recipe_kind_name": "Pareve",
        "notes": "Quick and nutritious vegetable stir-fry",
        "lastAssigned": date(2025, 3, 20),
        "ingredients": [
            {"name": "bell pepper", "qualifiers": ["red"], "qty": 1, "unit": "x", "modifiers": "sliced"},
            {"name": "carrot", "qualifiers": None, "qty": 1, "unit": "x", "modifiers": "julienned"},
            {"name": "broccoli", "qualifiers": ["florets"], "qty": 1, "unit": "cup", "modifiers": "julienned"},
            {"name": "snap peas", "qualifiers": None, "qty": 1, "unit": "cup"},
            {"name": "garlic", "qualifiers": None, "qty": 2, "unit": "x", "modifiers": "minced"},
            {"name": "ginger", "qualifiers": None, "qty": 1, "unit": "tbsp", "modifiers": "grated"},
            {"name": "sauce", "qualifiers": ["soy"], "qty": 3, "unit": "tbsp"},
            {"name": "oil", "qualifiers": ["sesame"], "qty": 1, "unit": "tbsp"},
            {"name": "oil", "qualifiers": ["vegetable"], "qty": 2, "unit": "tbsp"},
        ],
        "instructions": [
            {"order": 1, "content": [{"t": "text", "v": "Heat vegetable oil in a wok or large pan"}]},
            {"order": 2, "content": [{"t": "text", "v": "Add garlic and ginger, stir for 30 seconds"}]},
            {"order": 3, "content": [{"t": "text", "v": "Add vegetables, starting with the firmest ones"}]},
            {"order": 4, "content": [{"t": "text", "v": "Stir-fry for 5-7 minutes until crisp-tender"}]},
            {"order": 5, "content": [{"t": "text", "v": "Add soy sauce and sesame oil"}]},
            {"order": 6, "content": [{"t": "text", "v": "Toss to combine and serve hot"}]},
        ],
    },
    {
        # Ingredients authored from the recipe's instructions + the
        # `['1 cup rolled oats', '2 cups water or milk', ...]` comment in database.ts
        # (original stub listed flour/sugar/baking powder).
        "title": "Oatmeal",
        "recipe_kind_name": "Pareve",
        "notes": "Hearty breakfast oatmeal with toppings",
        "lastAssigned": date(2025, 4, 25),
        "ingredients": [
            {"name": "oats", "qualifiers": ["rolled"], "qty": 1, "unit": "cup"},
            {"name": "water", "qualifiers": None, "qty": 2, "unit": "cup"},
            {"name": "honey", "qualifiers": None, "qty": 1, "unit": "tbsp"},
            {"name": "cinnamon", "qualifiers": None, "qty": 0.5, "unit": "tsp"},
        ],
        "instructions": [
            {"order": 1, "content": [{"t": "text", "v": "Combine oats and liquid in a pot"}]},
            {"order": 2, "content": [{"t": "text", "v": "Bring to a boil, then reduce heat"}]},
            {"order": 3, "content": [{"t": "text", "v": "Simmer for 5 minutes, stirring occasionally"}]},
            {"order": 4, "content": [{"t": "text", "v": "Remove from heat and let stand for 2 minutes"}]},
            {"order": 5, "content": [{"t": "text", "v": "Add sweetener and cinnamon"}]},
            {"order": 6, "content": [{"t": "text", "v": "Top with fresh fruit and nuts"}]},
        ],
    },
    {
        # Ingredients authored from the recipe's instructions + the
        # `['2 ribeye steaks', '4 medium potatoes, cubed', ...]` comment in database.ts
        # (original stub listed flour/sugar/baking powder).
        "title": "Steak and Potatoes",
        "recipe_kind_name": "Meat",
        "notes": "Classic steak dinner with roasted potatoes",
        "lastAssigned": date(2025, 4, 10),
        "ingredients": [
            {"name": "ribeye steaks", "qualifiers": None, "qty": 2, "unit": "x"},
            {"name": "potatoes", "qualifiers": ["cubed"], "qty": 4, "unit": "x"},
            {"name": "oil", "qualifiers": ["olive"], "qty": 2, "unit": "tbsp"},
            {"name": "garlic", "qualifiers": None, "qty": 2, "unit": "x", "modifiers": "minced"},
            {"name": "rosemary", "qualifiers": ["fresh"]},
            {"name": "salt", "qualifiers": ["kosher"]},
            {"name": "pepper", "qualifiers": ["black", "ground"]},
            {"name": "butter", "qualifiers": ["unsalted"], "qty": 2, "unit": "tbsp"},
        ],
        "instructions": [
            {"order": 1, "content": [{"t": "text", "v": "Preheat oven to 400°F"}]},
            {"order": 2, "content": [{"t": "text", "v": "Toss potatoes with olive oil, garlic, rosemary, salt, and pepper"}]},
            {"order": 3, "content": [{"t": "text", "v": "Spread on baking sheet and roast for 30-35 minutes"}]},
            {"order": 4, "content": [{"t": "text", "v": "Season steaks generously with salt and pepper"}]},
            {"order": 5, "content": [{"t": "text", "v": "Heat a cast-iron skillet until very hot"}]},
            {"order": 6, "content": [{"t": "text", "v": "Cook steaks 3-5 minutes per side for medium-rare"}]},
            {"order": 7, "content": [{"t": "text", "v": "Let steaks rest for 5 minutes before serving"}]},
            {"order": 8, "content": [{"t": "text", "v": "Top with butter and serve with potatoes"}]},
        ],
    },
    {
        # Ingredients authored from the recipe's instructions + the
        # `['1 frozen banana', '1 cup frozen berries', ...]` comment in database.ts
        # (original stub listed flour/sugar/baking powder).
        "title": "Smoothie Bowl",
        "recipe_kind_name": "Dairy",
        "notes": "Refreshing smoothie bowl packed with nutrients",
        "lastAssigned": date(2025, 3, 15),
        "ingredients": [
            {"name": "banana", "qualifiers": ["frozen"], "qty": 1, "unit": "x"},
            {"name": "berries", "qualifiers": ["mixed", "frozen"], "qty": 1, "unit": "cup"},
            {"name": "yogurt", "qualifiers": ["Greek"], "qty": 0.5, "unit": "cup"},
            {"name": "milk", "qualifiers": ["whole"], "qty": 0.25, "unit": "cup"},
        ],
        "instructions": [
            {"order": 1, "content": [{"t": "text", "v": "Blend banana, berries, yogurt, and milk until smooth"}]},
            {"order": 2, "content": [{"t": "text", "v": "Pour into a bowl"}]},
            {"order": 3, "content": [{"t": "text", "v": "Top with granola, fresh fruit, and chia seeds"}]},
        ],
    },
    {
        # Ingredients authored from the recipe's instructions + the
        # `['Pizza dough', 'Tomato sauce', 'Mozzarella cheese', ...]` comment in
        # database.ts (original stub listed flour/sugar/baking powder).
        "title": "Pizza",
        "recipe_kind_name": "Other",
        "notes": "Homemade pizza with your favorite toppings",
        "lastAssigned": date(2025, 4, 20),
        "ingredients": [
            {"name": "dough", "qualifiers": ["pizza"], "qty": 1, "unit": "x"},
            {"name": "sauce", "qualifiers": ["pasta", "tomato", "red", "marinara"], "qty": 0.5, "unit": "cup"},
            {"name": "cheese", "qualifiers": ["mozzarella"], "qty": 1, "unit": "cup"},
            {"name": "oil", "qualifiers": ["olive"], "qty": 1, "unit": "tbsp"},
            {"name": "herbs", "qualifiers": ["Italian"], "qty": 1, "unit": "tsp"},
        ],
        "instructions": [
            {"order": 1, "content": [{"t": "text", "v": "Preheat oven to 475°F"}]},
            {"order": 2, "content": [{"t": "text", "v": "Roll out pizza dough on a floured surface"}]},
            {"order": 3, "content": [{"t": "text", "v": "Transfer to a baking sheet or pizza stone"}]},
            {"order": 4, "content": [{"t": "text", "v": "Spread tomato sauce over dough"}]},
            {"order": 5, "content": [{"t": "text", "v": "Sprinkle with cheese and add toppings"}]},
            {"order": 6, "content": [{"t": "text", "v": "Drizzle with olive oil and sprinkle with herbs"}]},
            {"order": 7, "content": [{"t": "text", "v": "Bake for 12-15 minutes until crust is golden"}]},
        ],
    },
]
