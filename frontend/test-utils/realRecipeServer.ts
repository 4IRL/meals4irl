import { APIError } from '@/api/baseAPI';
import type { Recipe, RecipeUpdate } from '@/types/MealPlanTypes';

/** A recipe in a running backend, used like `FakeRecipeServer`. Only with a fresh, throwaway database. */
export class RealRecipeServer {
    private readonly base: string;
    // The recipe of this round or the one before; it touches none that it did not make itself.
    private static id = 0;

    constructor(base: string) {
        this.base = base;
    }

    private async call(method: string, path: string, body?: unknown): Promise<Recipe> {
        const response = await fetch(`${this.base}${path}`, {
            method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body)
        });
        const answer = await response.json() as Recipe & { detail?: unknown };
        if (!response.ok) throw new APIError(typeof answer.detail === 'string' ? answer.detail : JSON.stringify(answer.detail), response.status);
        return answer;
    }

    async create({ title, recipe_kind_id }: Recipe): Promise<void> {
        // The title is unique, so the one before gives it up.
        if (RealRecipeServer.id) await this.put({ title: `Played ${RealRecipeServer.id}` });
        RealRecipeServer.id = (await this.call('POST', '/recipe', { title, recipe_kind_id })).id;
    }

    read = (): Promise<Recipe> => this.call('GET', `/recipe/${RealRecipeServer.id}`);

    put = (body: RecipeUpdate): Promise<Recipe> => this.call('PUT', `/recipe/${RealRecipeServer.id}`, body);
}
