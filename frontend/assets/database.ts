import { Ingredient, PantryIngredient, RecipeIngredient, Recipe, GroceryItem, RecipeInstruction, User } from '../types/MealPlanTypes.ts';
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

export const sampleIngredients: Ingredient[] = [
    {
        id: 1,
        name: "flour",
        qualifiers: ["all-purpose"],
        density: 120,
        densityUnit: "g/cup"
    },
    {
        id: 2,
        name: "seed",
        qualifiers: ["flax", "ground"],
        density: 0.7,
        densityUnit: "g/cm^3"
    },
    {
        id: 3,
        name: "sugar",
        qualifiers: ["white", "granulated"],
        density: 1.59,
        densityUnit: "g/cm^3"
    },
    {
        id: 4,
        name: "baking power",
        qualifiers: [],
        density: 2.2,
        densityUnit: "g/cm^3"
    },
    {
        id: 5,
        name: "salt",
        qualifiers: ["kosher"],
        density: 4.8,
        densityUnit: "g/tsp"
    },
    {
        id: 6,
        name: "salt",
        qualifiers: ["granulated"],
        density: 6,
        densityUnit: "g/tsp"
    },
    {
        id: 7,
        name: "salt",
        qualifiers: ["finishing"],
        density: 1.22,
        densityUnit: "g/mL"
    },
    {
        id: 8,
        name: "egg",
        qualifiers: [],
        density: 50,
        densityUnit: "g/ea"
    },
    {
        id: 9,
        name: "milk",
        qualifiers: ["whole"],
        density: 1.03,
        densityUnit: "g/cm^3"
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
        densityUnit: "g/tbsp"
    },
    {
        id: 17,
        name: "cucumber",
        density: 150,
        densityUnit: "g/cup"
    },
    {
        id: 18,
        name: "tomato",
        density: 180,
        densityUnit: "g/cup"
    },
    {
        id: 19,
        name: "onion",
        qualifiers: ["red"],
        density: 115,
        densityUnit: "g/cup"
    },
    {
        id: 20,
        name: "bell pepper",
        qualifiers: ["red"],
        density: 92,
        densityUnit: "g/cup"
    },
    {
        id: 21,
        name: "carrot",
        density: 122,
        densityUnit: "g/cup"
    },
    {
        id: 22,
        name: "broccoli",
        qualifiers: ["florets"],
        density: 71,
        densityUnit: "g/cup"
    },
    {
        id: 23,
        name: "snap peas",
        density: 98,
        densityUnit: "g/cup"
    },
    {
        id: 24,
        name: "garlic",
        density: 136,
        densityUnit: "g/cup"
    },
    {
        id: 25,
        name: "ginger",
        density: 118,
        densityUnit: "g/cup"
    },
    {
        id: 26,
        name: "sauce",
        qualifiers: ["soy"],
        density: 255,
        densityUnit: "g/cup"
    },
    {
        id: 27,
        name: "oil",
        qualifiers: ["sesame"],
        density: 218,
        densityUnit: "g/cup"
    },
    {
        id: 28,
        name: "oil",
        qualifiers: ["vegetable"],
        density: 218,
        densityUnit: "g/cup"
    },
    {
        id: 29,
        name: "oats",
        qualifiers: ["rolled"],
        density: 81,
        densityUnit: "g/cup"
    },
    {
        id: 30,
        name: "water",
        density: 236,
        densityUnit: "g/cup"
    },
    {
        id: 31,
        name: "honey",
        density: 340,
        densityUnit: "g/cup"
    },
    {
        id: 32,
        name: "cinnamon",
        density: 132,
        densityUnit: "g/cup"
    },
    {
        id: 33,
        name: "maple syrup",
        density: 322,
        densityUnit: "g/cup"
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
        densityUnit: "g/cup"
    },
    {
        id: 36,
        name: "oil",
        qualifiers: ["olive"],
        density: 216,
        densityUnit: "g/cup"
    },
    {
        id: 37,
        name: "oil",
        qualifiers: ["olive", "extra-virgin"],
        density: 216,
        densityUnit: "g/cup"
    },
    {
        id: 38,
        name: "rosemary",
        qualifiers: ["fresh"],
        density: 21,
        densityUnit: "g/cup"
    }
];

export const samplePantryIngredients: PantryIngredient[] = [
    {
        ingredient: sampleIngredients[0],
        qty: 1.75,
        containerQty: 5,
        unit: "lbm",
        inStock: true,
        lastStocked: new Date('2025-01-15'),
    },
    {
        ingredient: sampleIngredients[1],
        qty: 1.75,
        containerQty: 16,
        unit: "ozm",
        inStock: true,
        lastStocked: new Date('2025-02-10'),
    },
    {
        ingredient: sampleIngredients[2],
        qty: 1,
        containerQty: 5,
        unit: "lbm",
        inStock: true,
        lastStocked: new Date('2025-03-05'),
    },
    {
        ingredient: sampleIngredients[3],
        qty: 1,
        containerQty: 12,
        unit: "ozm",
        inStock: true,
        lastStocked: new Date('2025-02-20'),
    },
    {
        ingredient: sampleIngredients[4],
        qty: 1,
        containerQty: 5,
        unit: "lbm",
        inStock: true,
        lastStocked: new Date('2025-01-30'),
    },
    {
        ingredient: sampleIngredients[5],
        qty: 2,
        containerQty: 32,
        unit: "ozm",
        inStock: true,
        lastStocked: new Date('2025-03-01'),
    },
    {
        ingredient: sampleIngredients[6],
        qty: 0,
        containerQty: 1,
        unit: "lbm",
        inStock: false,
    },
    {
        ingredient: sampleIngredients[7],
        qty: 0.3,
        containerQty: 30,
        unit: "ea",
        inStock: true,
        lastStocked: new Date('2025-04-01'),
        expiryDate: addDays(new Date('2025-04-01'), 14) // Assuming eggs last 2 weeks
    },
    {
        ingredient: sampleIngredients[8],
        qty: 0.75,
        containerQty: 0.5,
        unit: "gal",
        inStock: true,
        lastStocked: new Date('2025-03-15'),
    },
    {
        ingredient: sampleIngredients[9],
        qty: 2,
        containerQty: 28,
        unit: "ozm",
        brand: "Rao's",
        store: "Costco",
        inStock: true,
        lastStocked: new Date('2025-02-25'),
    },
    {
        ingredient: sampleIngredients[10],
        qty: 1.0,
        containerQty: 16,
        unit: "ozm",
        brand: "Grey Poupon",
        store: "Costco",
        inStock: true,
        lastStocked: new Date('2025-03-10'),
    },
    {
        ingredient: sampleIngredients[11],
        qty: 2,
        containerQty: 6,
        unit: "ozm",
        brand: "Trader Joe's",
        store: "Trader Joe's",
        inStock: true,
        lastStocked: new Date('2025-03-20'),
    },
    {
        ingredient: sampleIngredients[12],
        qty: 8,
        containerQty: 5.4,
        unit: "ozm",
        brand: "Kirkland",
        store: "Costco",
        inStock: true,
        lastStocked: new Date('2025-03-25'),
    },
    {
        ingredient: sampleIngredients[12],
        qty: 4,
        containerQty: 4.0,
        unit: "ozm",
        brand: "Trader Joe's",
        store: "Trader Joe's",
        inStock: true,
        lastStocked: new Date('2025-03-30'),
    },
];

const samplePancakesIngredients: RecipeIngredient[] = [
    {
        ...sampleIngredients[0],
        qty: 2,
        unit: "cup",
        order: 1,
    },
    {
        ...sampleIngredients[2],
        qty: 2,
        unit: "tbsp",
        order: 2,
    },
    {
        ...sampleIngredients[3],
        qty: 1,
        unit: "tsp",
        order: 3,
    },
    {
        ...sampleIngredients[4],
        qty: 1 / 2,
        unit: "tsp",
        order: 4,
    },
    {
        ...sampleIngredients[7],
        qty: 2,
        unit: "ea",
        order: 5,
    },
    {
        ...sampleIngredients[8],
        qty: 1.5,
        unit: "cup",
        order: 6,
    },
    {
        ...sampleIngredients[15],
        qty: 2,
        unit: "tbsp",
        order: 7,
    },
];

const samplePancakesInstructions: RecipeInstruction[] = [
    {
        order: 1,
        instruction: "Mis en place cold, wet ingredients. Allow 30 min to come to room temperature."
    },
    {
        order: 2,
        instruction: "Mix dry ingredients and wet ingredients separately til homogeneous. Fold together. "
    },
    {
        order: 3,
        instruction: "Pan fry in butter. Griddle temp (375F), approx 3 min first side, 2 min other side "
    },

];

const sampleChixSaladIngredients: RecipeIngredient[] = [
    {
        ingredient: sampleIngredients[13],
        qty: 2,
        unit: "x"
    },
    {
        ingredient: sampleIngredients[14],
        qty: 2,
        unit: "tbsp"
    },
    {
        ingredient: sampleIngredients[16],
        qty: 1,
        unit: "x",
        modifiers: ["sliced"],
    },
    {
        ingredient: sampleIngredients[17],
        qty: 1,
        unit: "x",
        modifiers: ["diced"],
    },
    {
        ingredient: sampleIngredients[18],
        qty: 0.25,
        unit: "x",
        modifiers: ["sliced"],
    },
    {
        ingredient: sampleIngredients[35],
        qty: 1,
        unit: "tbsp",
    },
];

const sampleChixSaladInstructions: RecipeInstruction[] = [
    {
        order: 1,
        instruction: "Mis en place cold, wet ingredients. Allow 30 min to come to room temperature."
    },
    {
        order: 2,
        instruction: "Mix dry ingredients and wet ingredients separately til homogeneous. Fold together. "
    },
    {
        order: 3,
        instruction: "Pan fry in butter. Griddle temp (375F), approx 3 min first side, 2 min other side "
    },

];

const sampleVegStirfryIngredients: RecipeIngredient[] = [
    {
        ingredient: sampleIngredients[19],
        qty: 1,
        unit: "x",
        modifiers: ["sliced"],
    },
    {
        ingredient: sampleIngredients[20],
        qty: 1,
        unit: "x",
        modifiers: ["julienned"],
    },
    {
        ingredient: sampleIngredients[21],
        qty: 1,
        unit: "cup",
        modifiers: ["julienned"],
    },
    {
        ingredient: sampleIngredients[22],
        qty: 1,
        unit: "cup",
    },
    {
        ingredient: sampleIngredients[23],
        qty: 2,
        unit: "x",
        modifiers: ["minced"],
    },
    {
        ingredient: sampleIngredients[24],
        qty: 1,
        unit: "tbsp",
        modifiers: ["grated"],
    },
    {
        ingredient: sampleIngredients[25],
        qty: 3,
        unit: "tbsp",
    },
    {
        ingredient: sampleIngredients[26],
        qty: 1,
        unit: "tbsp",
    },
    {
        ingredient: sampleIngredients[27],
        qty: 2,
        unit: "tbsp",
    },
];

// ['1 cup rolled oats', '2 cups water or milk', '1 tbsp honey or maple syrup', '1/2 tsp cinnamon', 'Toppings: banana, berries, nuts']
const sampleOatRecipeIngredients: RecipeIngredient[] = [
    {
        ingredient: sampleIngredients[0],
        qty: 2,
        unit: "cup"
    },
    {
        ingredient: sampleIngredients[2],
        qty: 2,
        unit: "tbsp"
    },
    {
        ingredient: sampleIngredients[3],
        qty: 2,
        unit: "tbsp"
    },
];

// ['2 ribeye steaks', '4 medium potatoes, cubed', '2 tbsp olive oil', '2 cloves garlic, minced', 'Fresh rosemary', 'Salt and pepper', '2 tbsp butter']
const sampleSteakIngredients: RecipeIngredient[] = [
    {
        ingredient: sampleIngredients[0],
        qty: 2,
        unit: "cup"
    },
    {
        ingredient: sampleIngredients[2],
        qty: 2,
        unit: "tbsp"
    },
    {
        ingredient: sampleIngredients[3],
        qty: 2,
        unit: "tbsp"
    },
];

// ['1 frozen banana', '1 cup frozen berries', '1/2 cup Greek yogurt', '1/4 cup milk', 'Toppings: granola, fresh fruit, chia seeds']
const sampleSmoothieIngredients: RecipeIngredient[] = [
    {
        ingredient: sampleIngredients[0],
        qty: 2,
        unit: "cup"
    },
    {
        ingredient: sampleIngredients[2],
        qty: 2,
        unit: "tbsp"
    },
    {
        ingredient: sampleIngredients[3],
        qty: 2,
        unit: "tbsp"
    },
];

// ['Pizza dough', 'Tomato sauce', 'Mozzarella cheese', 'Toppings of choice', 'Olive oil', 'Italian herbs']
const samplePizzaIngredients: RecipeIngredient[] = [
    {
        ingredient: sampleIngredients[0],
        qty: 2,
        unit: "cup"
    },
    {
        ingredient: sampleIngredients[2],
        qty: 2,
        unit: "tbsp"
    },
    {
        ingredient: sampleIngredients[3],
        qty: 2,
        unit: "tbsp"
    },
];

// Sample meals with last assigned dates and recipe details
export const sampleMeals: Recipe[] = [
    {
        id: 1,
        title: 'Pancakes',
        type: 'dairy',
        lastAssigned: '2025-04-01',
        notes: 'Fluffy pancakes perfect for breakfast',
        tags: ['Sweet'],
        recipeIngredients: samplePancakesIngredients,
        recipeInstructions: samplePancakesInstructions
    },
    {
        id: 2,
        title: 'Grilled Chicken Salad',
        type: 'meat',
        lastAssigned: '2025-04-15',
        notes: 'A healthy and filling salad with grilled chicken',
        recipeIngredients: sampleChixSaladIngredients,
        recipeInstructions: ['Season chicken with salt and pepper', 'Grill chicken for 6-7 minutes per side', 'Let chicken rest for 5 minutes, then slice', 'Combine mixed greens, cucumber, tomato, and onion', 'Top with sliced chicken', 'Drizzle with olive oil and balsamic vinegar']
    },
    {
        id: 3,
        title: 'Vegetable Stir-Fry',
        type: 'veg',
        lastAssigned: '2025-03-20',
        notes: 'Quick and nutritious vegetable stir-fry',
        tags: ['Asian'],
        recipeIngredients: sampleVegStirfryIngredients,
        recipeInstructions: ['Heat vegetable oil in a wok or large pan', 'Add garlic and ginger, stir for 30 seconds', 'Add vegetables, starting with the firmest ones', 'Stir-fry for 5-7 minutes until crisp-tender', 'Add soy sauce and sesame oil', 'Toss to combine and serve hot']
    },
    {
        id: 4,
        title: 'Oatmeal',
        type: 'veg',
        lastAssigned: '2025-04-25',
        notes: 'Hearty breakfast oatmeal with toppings',
        recipeIngredients: sampleOatRecipeIngredients,
        recipeInstructions: ['Combine oats and liquid in a pot', 'Bring to a boil, then reduce heat', 'Simmer for 5 minutes, stirring occasionally', 'Remove from heat and let stand for 2 minutes', 'Add sweetener and cinnamon', 'Top with fresh fruit and nuts']
    },
    {
        id: 5,
        title: 'Steak and Potatoes',
        type: 'meat',
        lastAssigned: '2025-04-10',
        notes: 'Classic steak dinner with roasted potatoes',
        recipeIngredients: sampleSteakIngredients,
        recipeInstructions: ['Preheat oven to 400°F', 'Toss potatoes with olive oil, garlic, rosemary, salt, and pepper', 'Spread on baking sheet and roast for 30-35 minutes', 'Season steaks generously with salt and pepper', 'Heat a cast-iron skillet until very hot', 'Cook steaks 3-5 minutes per side for medium-rare', 'Let steaks rest for 5 minutes before serving', 'Top with butter and serve with potatoes']
    },
    {
        id: 6,
        title: 'Smoothie Bowl',
        type: 'dairy',
        lastAssigned: '2025-03-15',
        notes: 'Refreshing smoothie bowl packed with nutrients',
        recipeIngredients: sampleSmoothieIngredients,
        recipeInstructions: ['Blend banana, berries, yogurt, and milk until smooth', 'Pour into a bowl', 'Top with granola, fresh fruit, and chia seeds']
    },
    {
        id: 7,
        title: 'Pizza',
        type: 'other',
        lastAssigned: '2025-04-20',
        notes: 'Homemade pizza with your favorite toppings',
        tags: ['Italian', 'Dough'],
        recipeIngredients: samplePizzaIngredients,
        recipeInstructions: ['Preheat oven to 475°F', 'Roll out pizza dough on a floured surface', 'Transfer to a baking sheet or pizza stone', 'Spread tomato sauce over dough', 'Sprinkle with cheese and add toppings', 'Drizzle with olive oil and sprinkle with herbs', 'Bake for 12-15 minutes until crust is golden']
    },
];

// TODO: Replace with updated PantryItem
// Sample inventory items
export const samplePantry: PantryIngredient[] = [
    {
        ingredient: {
            id: 1,
            name: 'flour',
        },
        qty: 1.5,
        containerQty: 5,
        unit: 'lbm',
        inStock: true,
        lastStocked: new Date('2025-09-15'),
    },
    {
        ingredient: {
            id: 2,
            name: 'sugar',
            qualifiers: ['white', 'granulated'],
            density: 1.59,
            densityUnit: 'g/cm^3',
        },
        qty: 1,
        containerQty: 2,
        unit: 'lbm',
        inStock: true,
        lastStocked: new Date('2024-02-15'),
    },
    {
        ingredient: {
            id: 3,
            name: 'eggs'
        },
        qty: 12,
        unit: 'x',
        inStock: true,
        lastStocked: addDays(new Date(), -7), 
        // Assume eggs were stocked a week ago
    },
    {
        ingredient: {
            id: 4,
            name: 'milk'
        },
        qty: 1,
        containerQty: 0.5,
        unit: 'gal',
        inStock: true,
        lastStocked: addDays(new Date(), -2), 
        // Assume milk were stocked 2 days ago
        expiryDate: new Date('2025-09-07'),
    },
    {
        ingredient: {
            id: 5,
            name: 'bell peppers',
            qualifiers: ['red'],
        },
        qty: 3,
        inStock: true,
        lastStocked: new Date('2025-08-07')
    },
    {
        ingredient: {
            id: 6,
            name: 'chicken',
            qualifiers: ['breasts', 'boneless', 'skinless'],
        },
        qty: 3,
        containerQty: 1.0,
        unit: 'lbm',
        inStock: true,
        lastStocked: new Date('2025-08-07'),
    },
    {
        ingredient: {
            id: 7,
            name: 'chicken',
            qualifiers: ['thighs', 'boneless', 'skinless'],
        },
        qty: 3,
        containerQty: 1.0,
        unit: 'lbm',
        inStock: true,
        lastStocked: new Date('2025-09-07'),
    },
    {
        ingredient: {
            id: 8,
            name: 'carrots',
        },
        qty: 1,
        containerQty: 1,
        unit: 'lbm',
        inStock: true,
        lastStocked: new Date('2025-09-07'),
    },
    {
        ingredient: {
            id: 9,
            name: 'oats',
            qualifiers: ['rolled'],
        },
        qty: 1.5,
        containerQty: 32,
        unit: 'ozm',
        inStock: true,
        lastStocked: new Date('2025-09-07'),
    },
    {
        ingredient: {
            id: 10,
            name: 'yogurt',
            qualifiers: ['Greek'],
        },
        qty: 3,
        containerQty: 16,
        unit: 'fl oz',
        inStock: true,
        lastStocked: new Date('2025-09-07'),
    },
    {
        ingredient: {
            id: 11,
            name: 'potatoes',
            qualifiers: ['russet'],
        },
        qty: 1,
        containerQty: 5,
        unit: 'lbm',
        inStock: true,
        lastStocked: new Date('2025-09-07'),
    },
    {
        ingredient: {
            id: 12,
            name: 'berries',
            qualifiers: ['strawberries'],
        },
        qty: 0,
        containerQty: 8,
        unit: 'ozm',
        inStock: false,
    },
    {
        ingredient: {
            id: 13,
            name: 'berries',
            qualifiers: ['blueberries'],
        },
        qty: 0,
        containerQty: 6,
        unit: 'ozm',
        inStock: false,
    },
    {
        ingredient: {
            id: 14,
            name: 'oregano',
        },
        qty: 0,
        containerQty: 141,
        unit: 'g',
        inStock: false,
    },
];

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