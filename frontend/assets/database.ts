import {Ingredient, PantryIngredient, MealIngredient, Meal, InventoryItem, GroceryItem} from '../types/MealTypes.ts';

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
        qualifiers: [],
        density: 1.03,
        densityUnit: "g/cm^3"
    },
]

export const samplePantryIngredients: PantryIngredient[] = [
    {
        ingredient: sampleIngredients[0],
        qty: 1.75,
        containerQty: 16,
        unit: "ozm"
    },
    {
        ingredient: sampleIngredients[1],
        qty: 1.75,
        containerQty: 16,
        unit: "ozm"
    },
    {
        ingredient: sampleIngredients[2],
        qty: 1,
        containerQty: 5,
        unit: "lbm"
    },
    {
        ingredient: sampleIngredients[3],
        qty: 1,
        containerQty: 12,
        unit: "ozm"
    },
    {
        ingredient: sampleIngredients[4],
        qty: 1,
        containerQty: 5,
        unit: "lbm"
    },
    {
        ingredient: sampleIngredients[5],
        qty: 2,
        containerQty: 32,
        unit: "ozm"
    },
    {
        ingredient: sampleIngredients[6],
        qty: 0,
        containerQty: 1,
        unit: "lbm"
    },
    {
        ingredient: sampleIngredients[7],
        qty: 1,
        containerQty: 12,
        unit: "ea"
    },
    {
        ingredient: sampleIngredients[8],
        qty: 0.75,
        containerQty: 0.5,
        unit: "gal"
    },
];

// ['2 cups flour', '2 tbsp sugar', '1 tsp baking powder', '1/2 tsp salt', '2 eggs', '1.5 cups milk', '2 tbsp melted butter']
const samplePancakesIngredients: MealIngredient[] = [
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
        qty: 1,
        unit: "tsp"
    },
    {
        ingredient: sampleIngredients[4],
        qty: 1/2,
        unit: "tsp"
    },
    {
        ingredient: sampleIngredients[7],
        qty: 2,
        unit: "ea"
    },
    {
        ingredient: sampleIngredients[8],
        qty: 1.5,
        unit: "cup"
    },
];

// ['2 chicken breasts', 'Mixed greens', '1 cucumber, sliced', '1 tomato, diced', '1/4 red onion, sliced', 'Olive oil', 'Balsamic vinegar', 'Salt and pepper']
const sampleChixSaladIngredients: MealIngredient[] = [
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

// ['1 bell pepper, sliced', '1 carrot, julienned', '1 cup broccoli florets', '1 cup snap peas', '2 cloves garlic, minced', '1 tbsp ginger, grated', '3 tbsp soy sauce', '1 tbsp sesame oil', '2 tbsp vegetable oil']
const sampleVegStirfryIngredients: MealIngredient[] = [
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

// ['1 cup rolled oats', '2 cups water or milk', '1 tbsp honey or maple syrup', '1/2 tsp cinnamon', 'Toppings: banana, berries, nuts']
const sampleOatmealIngredients: MealIngredient[] = [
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
const sampleSteakIngredients: MealIngredient[] = [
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
const sampleSmoothieIngredients: MealIngredient[] = [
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
const samplePizzaIngredients: MealIngredient[] = [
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
export const sampleMeals: Meal[] = [
    {
        id: 1,
        title: 'Pancakes',
        type: 'dairy',
        lastAssigned: '2025-04-01',
        notes: 'Fluffy pancakes perfect for breakfast',
        tags: ['Sweet'],
        ingredients: samplePancakesIngredients,
        instructions: ['Mix dry ingredients in a bowl', 'Whisk eggs, milk, and butter in another bowl', 'Combine wet and dry ingredients until just mixed', 'Heat a non-stick pan over medium heat', 'Pour 1/4 cup of batter for each pancake', 'Cook until bubbles form, then flip', 'Cook other side until golden brown']
    },
    {
        id: 2,
        title: 'Grilled Chicken Salad',
        type: 'meat',
        lastAssigned: '2025-04-15',
        notes: 'A healthy and filling salad with grilled chicken',
        ingredients: sampleChixSaladIngredients,
        instructions: ['Season chicken with salt and pepper', 'Grill chicken for 6-7 minutes per side', 'Let chicken rest for 5 minutes, then slice', 'Combine mixed greens, cucumber, tomato, and onion', 'Top with sliced chicken', 'Drizzle with olive oil and balsamic vinegar']
    },
    {
        id: 3,
        title: 'Vegetable Stir-Fry',
        type: 'veg',
        lastAssigned: '2025-03-20',
        notes: 'Quick and nutritious vegetable stir-fry',
        tags: ['Asian'],
        ingredients: sampleVegStirfryIngredients,
        instructions: ['Heat vegetable oil in a wok or large pan', 'Add garlic and ginger, stir for 30 seconds', 'Add vegetables, starting with the firmest ones', 'Stir-fry for 5-7 minutes until crisp-tender', 'Add soy sauce and sesame oil', 'Toss to combine and serve hot']
    },
    {
        id: 4,
        title: 'Oatmeal',
        type: 'veg',
        lastAssigned: '2025-04-25',
        notes: 'Hearty breakfast oatmeal with toppings',
        ingredients: sampleOatmealIngredients,
        instructions: ['Combine oats and liquid in a pot', 'Bring to a boil, then reduce heat', 'Simmer for 5 minutes, stirring occasionally', 'Remove from heat and let stand for 2 minutes', 'Add sweetener and cinnamon', 'Top with fresh fruit and nuts']
    },
    {
        id: 5,
        title: 'Steak and Potatoes',
        type: 'meat',
        lastAssigned: '2025-04-10',
        notes: 'Classic steak dinner with roasted potatoes',
        ingredients: sampleSteakIngredients,
        instructions: ['Preheat oven to 400°F', 'Toss potatoes with olive oil, garlic, rosemary, salt, and pepper', 'Spread on baking sheet and roast for 30-35 minutes', 'Season steaks generously with salt and pepper', 'Heat a cast-iron skillet until very hot', 'Cook steaks 3-5 minutes per side for medium-rare', 'Let steaks rest for 5 minutes before serving', 'Top with butter and serve with potatoes']
    },
    {
        id: 6,
        title: 'Smoothie Bowl',
        type: 'dairy',
        lastAssigned: '2025-03-15',
        notes: 'Refreshing smoothie bowl packed with nutrients',
        ingredients: sampleSmoothieIngredients,
        instructions: ['Blend banana, berries, yogurt, and milk until smooth', 'Pour into a bowl', 'Top with granola, fresh fruit, and chia seeds']
    },
    {
        id: 7,
        title: 'Pizza',
        type: 'other',
        lastAssigned: '2025-04-20',
        notes: 'Homemade pizza with your favorite toppings',
        tags: ['Italian', 'Dough'],
        ingredients: samplePizzaIngredients,
        instructions: ['Preheat oven to 475°F', 'Roll out pizza dough on a floured surface', 'Transfer to a baking sheet or pizza stone', 'Spread tomato sauce over dough', 'Sprinkle with cheese and add toppings', 'Drizzle with olive oil and sprinkle with herbs', 'Bake for 12-15 minutes until crust is golden']
    },
];

// TODO: Replace with updated PantryItem
// Sample inventory items
export const sampleInventory: InventoryItem[] = [
    { id: 1, name: 'Flour', quantity: '3 cups', expiryDate: '2025-09-15', category: 'Dry Goods' },
    { id: 2, name: 'Sugar', quantity: '2 cups', expiryDate: '2025-12-01', category: 'Dry Goods' },
    { id: 3, name: 'Eggs', quantity: '6', expiryDate: '2025-05-12', category: 'Dairy' },
    { id: 4, name: 'Milk', quantity: '1 quart', expiryDate: '2025-05-07', category: 'Dairy' },
    { id: 5, name: 'Chicken Breasts', quantity: '4', expiryDate: '2025-05-06', category: 'Meat' },
    { id: 6, name: 'Bell Peppers', quantity: '2', expiryDate: '2025-05-10', category: 'Produce' },
    { id: 7, name: 'Carrots', quantity: '1 bag', expiryDate: '2025-05-15', category: 'Produce' },
    { id: 8, name: 'Rolled Oats', quantity: '2 cups', expiryDate: '2025-11-20', category: 'Dry Goods' },
    { id: 9, name: 'Greek Yogurt', quantity: '16 oz', expiryDate: '2025-05-09', category: 'Dairy' },
    { id: 10, name: 'Potatoes', quantity: '5', expiryDate: '2025-05-25', category: 'Produce' },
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