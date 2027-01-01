import { APIError } from '@/api/baseAPI';
import type { Ingredient, Recipe, RecipeLineBase, RecipeLineUpdate, RecipeUpdate } from '@/types/MealPlanTypes';

// The substitutes in one order; they come in any.
const sorted = ({ substitutes = [] }: RecipeLineBase) => [...substitutes].sort((first, second) => first.substitute_id - second.substitute_id);
const valuesOf = (line: RecipeLineBase) =>
    [line.ingredient_id, line.qty, line.unit, line.modifiers, sorted(line).map(({ substitute_id, qty, unit }) => [substitute_id, qty, unit])];

/**
 * One stored recipe behind `PUT /recipe/{id}`, with the line rules of the backend's
 * `services/recipe_lines.py`: only the difference between the two lists is saved, or nothing.
 */
export class FakeRecipeServer {
    recipe: Recipe;
    private readonly catalog: Ingredient[];
    // Saves received or withdrawn: not applied (again).
    private readonly spent = new Set<string>();

    constructor(recipe: Recipe, catalog: Ingredient[]) {
        this.recipe = recipe;
        this.catalog = catalog;
    }

    async read(): Promise<Recipe> {
        return structuredClone(this.recipe);
    }

    async put({ recipeIngredients: wanted, recipeIngredientsBase: base, asRead, saveId, withdraws, ...fields }: RecipeUpdate): Promise<Recipe> {
        withdraws?.forEach(id => this.spent.add(id));
        if (saveId && this.spent.has(saveId)) throw new APIError('This save was already received or given up.', 503);
        if (saveId) this.spent.add(saveId);
        const { title, abbreviation, recipe_kind_id } = this.recipe;
        const all = (lines: RecipeLineBase[]) => lines.map(line => [line.id, valuesOf(line)]);
        const now = [title, abbreviation ?? null, recipe_kind_id, all(this.lines())];
        if (asRead && JSON.stringify(now) !== JSON.stringify(
            [asRead.title, asRead.abbreviation, asRead.recipe_kind_id, all(asRead.recipeIngredients)]
        )) throw new APIError('Nothing was saved: this recipe was changed since it was last read.', 409);
        const lines = wanted && base ? this.merge(wanted, base) : this.lines();
        this.recipe = {
            ...this.recipe,
            ...fields,
            abbreviation: (fields.abbreviation === undefined ? this.recipe.abbreviation : fields.abbreviation)?.trim() || null,
            recipeIngredients: lines.map((line, order) => ({
                ...line, order, ingredient: this.ingredient(line.ingredient_id),
                substitutes: sorted(line).map(({ substitute_id, qty, unit }) => ({ ingredient: this.ingredient(substitute_id), qty, unit }))
            })) as unknown as Recipe['recipeIngredients']
        } as Recipe;
        return this.read();
    }

    private ingredient(id: number): Ingredient {
        return this.catalog.find(candidate => candidate.id === id)!;
    }

    private lines(): RecipeLineBase[] {
        return (this.recipe.recipeIngredients ?? []).map(({ id, ingredient_id, qty, unit, modifiers, substitutes = [] }) => ({
            id, ingredient_id, qty: qty ?? null, unit: unit ?? null, modifiers: modifiers ?? null,
            substitutes: substitutes.map(({ ingredient, qty, unit }) => ({ substitute_id: ingredient.id, qty: qty ?? null, unit: unit ?? null }))
        }));
    }

    private merge(wanted: RecipeLineUpdate[], base: RecipeLineBase[]): RecipeLineBase[] {
        const stored = this.lines();
        const find = (lines: RecipeLineBase[], id: number) => lines.find(line => line.id === id);
        const target = ({ id, ...line }: RecipeLineUpdate): RecipeLineBase =>
            ({ ingredient_id: 0, ...line, id: id ?? 0 });
        const same = (first: RecipeLineBase, second: RecipeLineBase) =>
            JSON.stringify(valuesOf(first)) === JSON.stringify(valuesOf(second));
        const refuse = ({ ingredient_id }: RecipeLineBase) => {
            const name = this.catalog.find(({ id }) => id === ingredient_id)?.name;
            return new APIError(`Nothing was saved: ${name} was changed since you opened this recipe.`, 409);
        };
        const keptIds = wanted.flatMap(({ id }) => (id === undefined ? [] : [id]));
        const removed = base.flatMap(shown => {
            const now = find(stored, shown.id);
            if (keptIds.includes(shown.id) || !now) return [];
            if (!same(now, shown)) throw refuse(now);
            return [now.id];
        });
        let nextId = Math.max(0, ...stored.map(({ id }) => id));
        let unseen = stored.filter(({ id }) => !find(base, id));
        const placed = wanted.flatMap((entry): RecipeLineBase[] => {
            const line = target(entry);
            if (entry.id === undefined) {
                const twin = unseen.find(candidate => same(candidate, line));
                unseen = unseen.filter(candidate => candidate !== twin);
                return [twin ?? { ...line, id: ++nextId }];
            }
            const shown = find(base, entry.id)!;
            const now = find(stored, entry.id);
            if (same(line, shown)) return now ? [now] : [];
            if (now && same(now, line)) return [now];
            if (!now || !same(now, shown)) throw refuse(shown);
            return [line];
        });
        const current = stored.filter(({ id }) => !removed.includes(id));
        const moved = keptIds.join() !== base.filter(({ id }) => keptIds.includes(id)).map(({ id }) => id).join();
        const [lead, other] = moved ? [placed, current] : [current, placed];
        const merged = lead.map(({ id }) => id);
        other.forEach(({ id }, index) => {
            if (!merged.includes(id)) merged.splice(index === 0 ? 0 : merged.indexOf(other[index - 1].id) + 1, 0, id);
        });
        return merged.map(id => find(placed, id) ?? find(current, id)!);
    }
}
