import { Ingredient, PantryItem, RecipeIngredient, Recipe, GroceryItem, RecipeInstruction, User, RecipeKind } from '../types/MealPlanTypes.ts';
import { addDays } from 'date-fns';

export const sampleUsers: User[] = [
    {
        id: 1,
        name: "Emily",
    },
    {
        id: 2,
        name: "Rehan",
    },
    {
        id: 3,
        name: "Kiddo1",
    },
    {
        id: 4,
        name: "Kiddo2",
    },
    {
        id: 5,
        name: "Kiddo3",
    },
    {
        id: 6,
        name: "Kiddo4",
    }
];

export const sampleKinds: RecipeKind[] = [
    {
        id: 1,
        name: 'Dairy',
        color: '50d71e' //bg-[#50d71e]
    },
    {
        id: 2,
        name: 'Meat',
        color: 'bg-red-500',
    },
    {
        id: 3,
        name: 'Pareve',
        color: 'bg-green-400',
    },
    {
        id: 4,
        name: 'Other',
        color: 'bg-purple-500',
    },
];

export const sampleIngredients: Ingredient[] = [
    {
        id: 1,
        name: "flour",
        qualifiers: ["all-purpose"],
        density: 120,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 2,
        name: "seed",
        qualifiers: ["flax", "ground"],
        density: 0.7,
        massUnit: "g",
        volumeUnit: "cm^3"
    },
    {
        id: 3,
        name: "sugar",
        qualifiers: ["white", "granulated"],
        density: 1.59,
        massUnit: "g",
        volumeUnit: "cm^3"
    },
    {
        id: 4,
        name: "baking powder",
        qualifiers: [],
        density: 2.2,
        massUnit: "g",
        volumeUnit: "cm^3"
    },
    {
        id: 5,
        name: "salt",
        qualifiers: ["kosher"],
        density: 4.8,
        massUnit: "g",
        volumeUnit: "tsp"
    },
    {
        id: 6,
        name: "salt",
        qualifiers: ["granulated"],
        density: 6,
        massUnit: "g",
        volumeUnit: "tsp"
    },
    {
        id: 7,
        name: "salt",
        qualifiers: ["finishing"],
        density: 1.22,
        massUnit: "g",
        volumeUnit: "mL"
    },
    {
        id: 8,
        name: "egg",
        qualifiers: [],
        density: 50,
        massUnit: "g",
        volumeUnit: "ea"
    },
    {
        id: 9,
        name: "milk",
        qualifiers: ["whole"],
        density: 1.03,
        massUnit: "g",
        volumeUnit: "cm^3"
    },
    {
        id: 10,
        name: "sauce",
        qualifiers: ["pasta", "tomato", "red", "marinara"]
    },
    {
        id: 11,
        name: "mustard",
        qualifiers: ["Dijon"]
    },
    {
        id: 12,
        name: "chili oil",
        qualifiers: ["crunchy", "onion"]
    },
    {
        id: 13,
        name: "tuna",
        qualifiers: ["canned"],
    },
    {
        id: 14,
        name: "chicken",
        qualifiers: ["breasts", "boneless", "skinless"],
    },
    {
        id: 15,
        name: "mixed greens",
    },
    {
        id: 16,
        name: "butter",
        qualifiers: ["unsalted"],
        density: 113 / 8,
        massUnit: "g",
        volumeUnit: "tbsp"
    },
    {
        id: 17,
        name: "cucumber",
        density: 150,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 18,
        name: "tomato",
        density: 180,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 19,
        name: "onion",
        qualifiers: ["red"],
        density: 115,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 20,
        name: "bell pepper",
        qualifiers: ["red"],
        density: 92,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 21,
        name: "carrot",
        density: 122,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 22,
        name: "broccoli",
        qualifiers: ["florets"],
        density: 71,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 23,
        name: "snap peas",
        density: 98,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 24,
        name: "garlic",
        density: 136,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 25,
        name: "ginger",
        density: 118,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 26,
        name: "sauce",
        qualifiers: ["soy"],
        density: 255,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 27,
        name: "oil",
        qualifiers: ["sesame"],
        density: 218,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 28,
        name: "oil",
        qualifiers: ["vegetable"],
        density: 218,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 29,
        name: "oats",
        qualifiers: ["rolled"],
        density: 81,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 30,
        name: "water",
        density: 236,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 31,
        name: "honey",
        density: 340,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 32,
        name: "cinnamon",
        density: 132,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 33,
        name: "maple syrup",
        density: 322,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 34,
        name: "ribeye steaks"
        // no density data provided
    },
    {
        id: 35,
        name: "potatoes",
        qualifiers: ["cubed"],
        density: 133,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 36,
        name: "oil",
        qualifiers: ["olive"],
        density: 216,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 37,
        name: "oil",
        qualifiers: ["olive", "extra-virgin"],
        density: 216,
        massUnit: "g",
        volumeUnit: "cup"
    },
    {
        id: 38,
        name: "rosemary",
        qualifiers: ["fresh"],
        density: 21,
        massUnit: "g",
        volumeUnit: "cup"
    }
];

// NOTE: samplePantryItems retains pre-existing legacy shape from before the
// PantryItem rewrite; only `sampleGrocery` below is consumed externally
// (M4I.tsx). Cleanup of pantry mock data is tracked separately.
export const samplePantryItems: PantryItem[] = [
    {
        ingredient_id: 1,
        qty: 1.75,
        containerSize: 5,
        containerUnit: "lbm",
        lastStocked: new Date('2025-01-15'),
    },
    {
        ingredient_id: 2,
        qty: 1.75,
        containerSize: 16,
        containerUnit: "ozm",
        lastStocked: new Date('2025-02-10'),
    },
    {
        ingredient_id: 3,
        qty: 1,
        containerSize: 5,
        containerUnit: "lbm",
        lastStocked: new Date('2025-03-05'),
    },
] as unknown as PantryItem[];

// --- RecipeIngredient literals (DD-11 nested shape) ---
// Each literal carries a unique top-level `id` (surrogate PK, mirrors backend
// `RecipeIngredientLink.id` from Step 2), `order`, `ingredient_id`, optional
// per-link overrides (`qty`, `unit`, `modifiers`), and a nested `ingredient`
// spreading the matching `sampleIngredients` row.

const samplePancakesIngredients: RecipeIngredient[] = [
    {
        id: 101,
        order: 1,
        ingredient_id: 1,
        qty: 2,
        unit: "cup",
        ingredient: sampleIngredients[0],
    },
    {
        id: 102,
        order: 2,
        ingredient_id: 3,
        qty: 2,
        unit: "tbsp",
        ingredient: sampleIngredients[2],
    },
    {
        id: 103,
        order: 3,
        ingredient_id: 4,
        qty: 1,
        unit: "tsp",
        ingredient: sampleIngredients[3],
    },
    {
        id: 104,
        order: 4,
        ingredient_id: 5,
        qty: 1 / 2,
        unit: "tsp",
        ingredient: sampleIngredients[4],
    },
    {
        id: 105,
        order: 5,
        ingredient_id: 8,
        qty: 2,
        unit: "ea",
        ingredient: sampleIngredients[7],
    },
    {
        id: 106,
        order: 6,
        ingredient_id: 9,
        qty: 1.5,
        unit: "cup",
        ingredient: sampleIngredients[8],
    },
    {
        id: 107,
        order: 7,
        ingredient_id: 16,
        qty: 2,
        unit: "tbsp",
        ingredient: sampleIngredients[15],
    },
];

const samplePancakesInstructions: RecipeInstruction[] = [
    {
        order: 1,
        content: [{ t: "text", v: "Mis en place cold, wet ingredients. Allow 30 min to come to room temperature." }],
    },
    {
        order: 2,
        content: [{ t: "text", v: "Mix dry ingredients and wet ingredients separately til homogeneous. Fold together." }],
    },
    {
        order: 3,
        content: [{ t: "text", v: "Pan fry in butter. Griddle temp (375F), approx 3 min first side, 2 min other side." }],
    },
];

const sampleChixSaladIngredients: RecipeIngredient[] = [
    {
        id: 201,
        order: 1,
        ingredient_id: 14,
        qty: 2,
        unit: "x",
        ingredient: sampleIngredients[13],
    },
    {
        id: 202,
        order: 2,
        ingredient_id: 15,
        qty: 2,
        unit: "tbsp",
        ingredient: sampleIngredients[14],
    },
    {
        id: 203,
        order: 3,
        ingredient_id: 17,
        qty: 1,
        unit: "x",
        modifiers: "sliced",
        ingredient: sampleIngredients[16],
    },
    {
        id: 204,
        order: 4,
        ingredient_id: 18,
        qty: 1,
        unit: "x",
        modifiers: "diced",
        ingredient: sampleIngredients[17],
    },
    {
        id: 205,
        order: 5,
        ingredient_id: 19,
        qty: 0.25,
        unit: "x",
        modifiers: "sliced",
        ingredient: sampleIngredients[18],
    },
    {
        id: 206,
        order: 6,
        ingredient_id: 36,
        qty: 1,
        unit: "tbsp",
        ingredient: sampleIngredients[35],
    },
];

const sampleChixSaladInstructions: RecipeInstruction[] = [
    {
        order: 1,
        content: [{ t: "text", v: "Season chicken with salt and pepper" }],
    },
    {
        order: 2,
        content: [{ t: "text", v: "Grill chicken for 6-7 minutes per side" }],
    },
    {
        order: 3,
        content: [{ t: "text", v: "Let chicken rest for 5 minutes, then slice" }],
    },
    {
        order: 4,
        content: [{ t: "text", v: "Combine mixed greens, cucumber, tomato, and onion" }],
    },
    {
        order: 5,
        content: [{ t: "text", v: "Top with sliced chicken" }],
    },
    {
        order: 6,
        content: [{ t: "text", v: "Drizzle with olive oil and balsamic vinegar" }],
    },
];

const sampleVegStirfryIngredients: RecipeIngredient[] = [
    {
        id: 301,
        order: 1,
        ingredient_id: 20,
        qty: 1,
        unit: "x",
        modifiers: "sliced",
        ingredient: sampleIngredients[19],
    },
    {
        id: 302,
        order: 2,
        ingredient_id: 21,
        qty: 1,
        unit: "x",
        modifiers: "julienned",
        ingredient: sampleIngredients[20],
    },
    {
        id: 303,
        order: 3,
        ingredient_id: 22,
        qty: 1,
        unit: "cup",
        modifiers: "julienned",
        ingredient: sampleIngredients[21],
    },
    {
        id: 304,
        order: 4,
        ingredient_id: 23,
        qty: 1,
        unit: "cup",
        ingredient: sampleIngredients[22],
    },
    {
        id: 305,
        order: 5,
        ingredient_id: 24,
        qty: 2,
        unit: "x",
        modifiers: "minced",
        ingredient: sampleIngredients[23],
    },
    {
        id: 306,
        order: 6,
        ingredient_id: 25,
        qty: 1,
        unit: "tbsp",
        modifiers: "grated",
        ingredient: sampleIngredients[24],
    },
    {
        id: 307,
        order: 7,
        ingredient_id: 26,
        qty: 3,
        unit: "tbsp",
        ingredient: sampleIngredients[25],
    },
    {
        id: 308,
        order: 8,
        ingredient_id: 27,
        qty: 1,
        unit: "tbsp",
        ingredient: sampleIngredients[26],
    },
    {
        id: 309,
        order: 9,
        ingredient_id: 28,
        qty: 2,
        unit: "tbsp",
        ingredient: sampleIngredients[27],
    },
];

const sampleVegStirfryInstructions: RecipeInstruction[] = [
    {
        order: 1,
        content: [{ t: "text", v: "Heat vegetable oil in a wok or large pan" }],
    },
    {
        order: 2,
        content: [{ t: "text", v: "Add garlic and ginger, stir for 30 seconds" }],
    },
    {
        order: 3,
        content: [{ t: "text", v: "Add vegetables, starting with the firmest ones" }],
    },
    {
        order: 4,
        content: [{ t: "text", v: "Stir-fry for 5-7 minutes until crisp-tender" }],
    },
    {
        order: 5,
        content: [{ t: "text", v: "Add soy sauce and sesame oil" }],
    },
    {
        order: 6,
        content: [{ t: "text", v: "Toss to combine and serve hot" }],
    },
];

// ['1 cup rolled oats', '2 cups water or milk', '1 tbsp honey or maple syrup', '1/2 tsp cinnamon', 'Toppings: banana, berries, nuts']
const sampleOatRecipeIngredients: RecipeIngredient[] = [
    {
        id: 401,
        order: 1,
        ingredient_id: 1,
        qty: 2,
        unit: "cup",
        ingredient: sampleIngredients[0],
    },
    {
        id: 402,
        order: 2,
        ingredient_id: 3,
        qty: 2,
        unit: "tbsp",
        ingredient: sampleIngredients[2],
    },
    {
        id: 403,
        order: 3,
        ingredient_id: 4,
        qty: 2,
        unit: "tbsp",
        ingredient: sampleIngredients[3],
    },
];

const sampleOatRecipeInstructions: RecipeInstruction[] = [
    {
        order: 1,
        content: [{ t: "text", v: "Combine oats and liquid in a pot" }],
    },
    {
        order: 2,
        content: [{ t: "text", v: "Bring to a boil, then reduce heat" }],
    },
    {
        order: 3,
        content: [{ t: "text", v: "Simmer for 5 minutes, stirring occasionally" }],
    },
    {
        order: 4,
        content: [{ t: "text", v: "Remove from heat and let stand for 2 minutes" }],
    },
    {
        order: 5,
        content: [{ t: "text", v: "Add sweetener and cinnamon" }],
    },
    {
        order: 6,
        content: [{ t: "text", v: "Top with fresh fruit and nuts" }],
    },
];

// ['2 ribeye steaks', '4 medium potatoes, cubed', '2 tbsp olive oil', '2 cloves garlic, minced', 'Fresh rosemary', 'Salt and pepper', '2 tbsp butter']
const sampleSteakIngredients: RecipeIngredient[] = [
    {
        id: 501,
        order: 1,
        ingredient_id: 1,
        qty: 2,
        unit: "cup",
        ingredient: sampleIngredients[0],
    },
    {
        id: 502,
        order: 2,
        ingredient_id: 3,
        qty: 2,
        unit: "tbsp",
        ingredient: sampleIngredients[2],
    },
    {
        id: 503,
        order: 3,
        ingredient_id: 4,
        qty: 2,
        unit: "tbsp",
        ingredient: sampleIngredients[3],
    },
];

const sampleSteakInstructions: RecipeInstruction[] = [
    {
        order: 1,
        content: [{ t: "text", v: "Preheat oven to 400°F" }],
    },
    {
        order: 2,
        content: [{ t: "text", v: "Toss potatoes with olive oil, garlic, rosemary, salt, and pepper" }],
    },
    {
        order: 3,
        content: [{ t: "text", v: "Spread on baking sheet and roast for 30-35 minutes" }],
    },
    {
        order: 4,
        content: [{ t: "text", v: "Season steaks generously with salt and pepper" }],
    },
    {
        order: 5,
        content: [{ t: "text", v: "Heat a cast-iron skillet until very hot" }],
    },
    {
        order: 6,
        content: [{ t: "text", v: "Cook steaks 3-5 minutes per side for medium-rare" }],
    },
    {
        order: 7,
        content: [{ t: "text", v: "Let steaks rest for 5 minutes before serving" }],
    },
    {
        order: 8,
        content: [{ t: "text", v: "Top with butter and serve with potatoes" }],
    },
];

// ['1 frozen banana', '1 cup frozen berries', '1/2 cup Greek yogurt', '1/4 cup milk', 'Toppings: granola, fresh fruit, chia seeds']
const sampleSmoothieIngredients: RecipeIngredient[] = [
    {
        id: 601,
        order: 1,
        ingredient_id: 1,
        qty: 2,
        unit: "cup",
        ingredient: sampleIngredients[0],
    },
    {
        id: 602,
        order: 2,
        ingredient_id: 3,
        qty: 2,
        unit: "tbsp",
        ingredient: sampleIngredients[2],
    },
    {
        id: 603,
        order: 3,
        ingredient_id: 4,
        qty: 2,
        unit: "tbsp",
        ingredient: sampleIngredients[3],
    },
];

const sampleSmoothieInstructions: RecipeInstruction[] = [
    {
        order: 1,
        content: [{ t: "text", v: "Blend banana, berries, yogurt, and milk until smooth" }],
    },
    {
        order: 2,
        content: [{ t: "text", v: "Pour into a bowl" }],
    },
    {
        order: 3,
        content: [{ t: "text", v: "Top with granola, fresh fruit, and chia seeds" }],
    },
];

// ['Pizza dough', 'Tomato sauce', 'Mozzarella cheese', 'Toppings of choice', 'Olive oil', 'Italian herbs']
const samplePizzaIngredients: RecipeIngredient[] = [
    {
        id: 701,
        order: 1,
        ingredient_id: 1,
        qty: 2,
        unit: "cup",
        ingredient: sampleIngredients[0],
    },
    {
        id: 702,
        order: 2,
        ingredient_id: 3,
        qty: 2,
        unit: "tbsp",
        ingredient: sampleIngredients[2],
    },
    {
        id: 703,
        order: 3,
        ingredient_id: 4,
        qty: 2,
        unit: "tbsp",
        ingredient: sampleIngredients[3],
    },
];

const samplePizzaInstructions: RecipeInstruction[] = [
    {
        order: 1,
        content: [{ t: "text", v: "Preheat oven to 475°F" }],
    },
    {
        order: 2,
        content: [{ t: "text", v: "Roll out pizza dough on a floured surface" }],
    },
    {
        order: 3,
        content: [{ t: "text", v: "Transfer to a baking sheet or pizza stone" }],
    },
    {
        order: 4,
        content: [{ t: "text", v: "Spread tomato sauce over dough" }],
    },
    {
        order: 5,
        content: [{ t: "text", v: "Sprinkle with cheese and add toppings" }],
    },
    {
        order: 6,
        content: [{ t: "text", v: "Drizzle with olive oil and sprinkle with herbs" }],
    },
    {
        order: 7,
        content: [{ t: "text", v: "Bake for 12-15 minutes until crust is golden" }],
    },
];

// Sample meals with last assigned dates and recipe details.
// NOTE: stale mock, pending cleanup. `sampleMeals` (and the per-recipe
// `sample*Ingredients` arrays it references — Oat/Steak/Smoothie/Pizza etc.)
// point at `sampleIngredients` indices that no longer line up with the real
// ingredients the backend fixture seeds. Nothing consumes `sampleMeals` at
// runtime — the app fetches recipes from the API (`recipesAPI.getRecipes`) —
// so the drift is harmless. Kept only as scaffolding; realign or delete when
// the recipe mocks are next touched (mirrors the `samplePantryItems` note).
export const sampleMeals: Recipe[] = [
    {
        id: 1,
        title: 'Pancakes',
        recipe_kind_id: 1,
        lastAssigned: '2025-04-01',
        notes: 'Fluffy pancakes perfect for breakfast',
        tags: ['Sweet'],
        recipeIngredients: samplePancakesIngredients,
        instructions: samplePancakesInstructions,
    },
    {
        id: 2,
        title: 'Grilled Chicken Salad',
        recipe_kind_id: 2,
        lastAssigned: '2025-04-15',
        notes: 'A healthy and filling salad with grilled chicken',
        recipeIngredients: sampleChixSaladIngredients,
        instructions: sampleChixSaladInstructions,
    },
    {
        id: 3,
        title: 'Vegetable Stir-Fry',
        recipe_kind_id: 3,
        lastAssigned: '2025-03-20',
        notes: 'Quick and nutritious vegetable stir-fry',
        tags: ['Asian'],
        recipeIngredients: sampleVegStirfryIngredients,
        instructions: sampleVegStirfryInstructions,
    },
    {
        id: 4,
        title: 'Oatmeal',
        recipe_kind_id: 3,
        lastAssigned: '2025-04-25',
        notes: 'Hearty breakfast oatmeal with toppings',
        recipeIngredients: sampleOatRecipeIngredients,
        instructions: sampleOatRecipeInstructions,
    },
    {
        id: 5,
        title: 'Steak and Potatoes',
        recipe_kind_id: 2,
        lastAssigned: '2025-04-10',
        notes: 'Classic steak dinner with roasted potatoes',
        recipeIngredients: sampleSteakIngredients,
        instructions: sampleSteakInstructions,
    },
    {
        id: 6,
        title: 'Smoothie Bowl',
        recipe_kind_id: 1,
        lastAssigned: '2025-03-15',
        notes: 'Refreshing smoothie bowl packed with nutrients',
        recipeIngredients: sampleSmoothieIngredients,
        instructions: sampleSmoothieInstructions,
    },
    {
        id: 7,
        title: 'Pizza',
        recipe_kind_id: 4,
        lastAssigned: '2025-04-20',
        notes: 'Homemade pizza with your favorite toppings',
        tags: ['Italian', 'Dough'],
        recipeIngredients: samplePizzaIngredients,
        instructions: samplePizzaInstructions,
    },
];

// NOTE: samplePantry retains pre-existing legacy shape; cast to silence type
// drift. Cleanup is tracked separately and out of scope for the canonical
// recipe plan.
export const samplePantry: PantryItem[] = [
    {
        ingredientID: 1,
        qty: 1.5,
        containerSize: 5,
        unit: 'lbm',
        inStock: true,
        lastStocked: new Date('2025-09-15'),
    },
    {
        ingredientID: 2,
        qty: 1,
        containerSize: 2,
        unit: 'lbm',
        inStock: true,
        lastStocked: new Date('2024-02-15'),
    },
    {
        ingredientID: 3,
        qty: 12,
        unit: 'x',
        inStock: true,
        lastStocked: addDays(new Date(), -7),
        // Assume eggs were stocked a week ago
    },
    {
        ingredientID: 4,
        qty: 1,
        containerSize: 0.5,
        unit: 'gal',
        inStock: true,
        lastStocked: addDays(new Date(), -2),
        // Assume milk were stocked 2 day(s) ago
        expiryDate: new Date('2025-09-07'),
    },
    {
        ingredientID: 5,
        qty: 3,
        inStock: true,
        lastStocked: new Date('2025-08-07')
    },
] as unknown as PantryItem[];

// Sample grocery items
export const sampleGrocery: GroceryItem[] = [
    { id: 1, name: 'Butter', quantity: '1 lb', category: 'Dairy', urgency: 'high' },
    { id: 2, name: 'Tomatoes', quantity: '4', category: 'Produce', urgency: 'medium' },
    { id: 3, name: 'Olive Oil', quantity: '1 bottle', category: 'Oils', urgency: 'low' },
    { id: 4, name: 'Broccoli', quantity: '1 head', category: 'Produce', urgency: 'high' },
    { id: 5, name: 'Balsamic Vinegar', quantity: '1 bottle', category: 'Condiments', urgency: 'medium' },
    { id: 6, name: 'Garlic', quantity: '1 bulb', category: 'Produce', urgency: 'high' },
    { id: 7, name: 'Ginger', quantity: '2-inch piece', category: 'Produce', urgency: 'medium' },
    { id: 8, name: 'Soy Sauce', quantity: '1 bottle', category: 'Condiments', urgency: 'low' },
    { id: 9, name: 'Pizza Dough', quantity: '2', category: 'Bakery', urgency: 'high' },
    { id: 10, name: 'Mozzarella Cheese', quantity: '8 oz', category: 'Dairy', urgency: 'medium' },
];
