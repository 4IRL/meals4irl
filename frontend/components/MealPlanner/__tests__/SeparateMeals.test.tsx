import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import dayjs from 'dayjs';

import { mealPlanAPI } from '@/api/mealPlanAPI';
import { recipesAPI } from '@/api/recipesAPI';
import MealPlanner from '@/components/MealPlanner/_MealPlanner';
import { usePlannerWeek } from '@/hooks/usePlannerWeek';
import { startOfWeek, toDateKey } from '@/lib/weeks';
import { createFakeMealPlans, mealRow } from '@/test-utils/fakeMealPlans';
import type { MealPlan, Recipe, RecipeKind, User } from '@/types/MealPlanTypes';

// The planner with its real panels, over a fake server that keeps its rows.
vi.mock('@/api/mealPlanAPI', () => ({
    mealPlanAPI: {
        getMealPlansDateBounded: vi.fn(), getSlotMealPlans: vi.fn(),
        createMealPlan: vi.fn(), updateMealPlan: vi.fn(), deleteMealPlan: vi.fn(),
    },
}));
vi.mock('@/api/dailyNoteAPI', () => ({ dailyNoteAPI: { getDailyNotes: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/api/recipesAPI', () => ({ recipesAPI: { getRecipes: vi.fn(), getRecipe: vi.fn() } }));
vi.mock('@/api/ingredientsAPI', () => ({ ingredientsAPI: { getIngredients: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/api/groceryAPI', () => ({ groceryAPI: { generateGroceryList: vi.fn() } }));

const USERS = [{ id: 1, name: 'Sam' }, { id: 2, name: 'Alex' }] as User[];
const KINDS: RecipeKind[] = [{ id: 1, name: 'Main', color: '#336699' }];
const RECIPES = ['Soup', 'Tacos', 'Chili'].map((title, i) =>
    ({ id: i + 1, title, recipe_kind_id: 1, lastAssigned: '2025-01-01', recipeIngredients: [], instructions: [] }) as unknown as Recipe);

const SUNDAY = startOfWeek(new Date());
const TODAY = toDateKey(SUNDAY);
const LABEL = `${dayjs(SUNDAY).format('ddd M/D')} Dinner`;
const SHARED = [mealRow(1, TODAY, 'Dinner', 1, 1), mealRow(2, TODAY, 'Dinner', 2, 1)];
const SEPARATE = [mealRow(1, TODAY, 'Dinner', 1, 1), mealRow(2, TODAY, 'Dinner', 2, 2)];

let server: ReturnType<typeof createFakeMealPlans>;
// 'user:recipe' of Sunday's dinner, with '+LO' for a leftover.
const dinner = () => server.fake.rows.filter(row => String(row.date) === TODAY && row.mealOfDay === 'Dinner')
    .map(row => `${row.user_id}:${row.recipe_id}${row.leftover ? '+LO' : ''}`).sort();

const Planner = ({ users }: { users: User[] }) => <MealPlanner users={users} recipeKinds={KINDS} week={usePlannerWeek()} />;
const renderPlanner = async (rows: MealPlan[], users = USERS) => {
    server = createFakeMealPlans(rows);
    for (const method of Object.keys(server.api) as (keyof typeof server.api)[]) {
        vi.mocked(mealPlanAPI[method] as (...args: never[]) => unknown).mockImplementation(server.api[method]);
    }
    render(<Planner users={users} />);
    await screen.findAllByText('Add Meal');
};
const button = (name: string) => screen.getByRole('button', { name });
const inList = (title: string) => within(document.getElementById('MealOptionList')!).getByText(title);
const mealPicker = () => document.getElementById('mealSelectionPanel');
const openPicker = async (title: string) => {
    await userEvent.click(await screen.findByTitle(title));
    if (!mealPicker()) await userEvent.click(screen.getByTitle('Change meal'));
};

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(recipesAPI.getRecipes).mockResolvedValue(RECIPES);
    vi.mocked(recipesAPI.getRecipe).mockImplementation(async id => RECIPES.find(row => row.id === id)!);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('splitting a slot', () => {
    it('turns a shared meal into a box per person, and a pick changes only one of them', async () => {
        await renderPlanner(SHARED);
        await openPicker('Soup');
        await userEvent.click(button('Separate Meals'));

        expect(mealPicker()).not.toBeInTheDocument();
        expect(screen.getByTitle('Sam: Soup')).toBeInTheDocument();
        expect(server.fake.writes).toEqual([]);

        await openPicker('Alex: Soup');
        expect(mealPicker()).toHaveTextContent("Sunday's Dinner for Alex");
        await userEvent.click(inList('Tacos'));
        expect(await screen.findByTitle('Alex: Tacos')).toBeInTheDocument();
        expect(screen.getByTitle('Sam: Soup')).toBeInTheDocument();
        expect(dinner()).toEqual(['1:1', '2:2']);
        // Only Alex cooks tacos, so only Alex is offered their leftovers.
        const offer = await screen.findByRole('alertdialog', { name: 'Add leftovers?' });
        expect(within(offer).getAllByRole('checkbox')).toHaveLength(1);
        expect(within(offer).getByLabelText('Alex')).toBeChecked();
    });

    it('splits an empty slot, and someone can go without a meal', async () => {
        await renderPlanner([]);
        await userEvent.click(screen.getAllByText('Add Meal')[1]);
        await userEvent.click(button('Separate Meals'));
        await openPicker('Sam: Add Meal');
        await userEvent.click(inList('Chili'));

        expect(await screen.findByTitle('Sam: Chili')).toBeInTheDocument();
        expect(screen.getByTitle('Alex: Add Meal')).toBeInTheDocument();
        expect(server.fake.rows).toHaveLength(1);
    });

    it('is not offered to a household of one', async () => {
        await renderPlanner([], [USERS[0]]);
        await userEvent.click(screen.getAllByText('Add Meal')[0]);
        expect(mealPicker()).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Separate Meals' })).not.toBeInTheDocument();
    });
});

describe('a split slot', () => {
    it("opens each person's own recipe", async () => {
        await renderPlanner(SEPARATE);
        await userEvent.click(await screen.findByTitle('Alex: Tacos'));
        const recipePanel = document.getElementById('recipePanel')!;
        expect(within(recipePanel).getByRole('heading', { name: 'Tacos' })).toBeInTheDocument();
        expect(recipePanel).toHaveTextContent("Sunday's Dinner for Alex");
    });

    it("clears one person's meal and Undo brings it back", async () => {
        await renderPlanner(SEPARATE);
        await userEvent.click(await screen.findByTitle('Alex: Tacos'));
        await userEvent.click(button('Clear Assigned Meal'));

        expect(await screen.findByText(`Cleared ${LABEL} for Alex: Tacos`)).toBeInTheDocument();
        expect(screen.getByTitle('Alex: Add Meal')).toBeInTheDocument();
        expect(dinner()).toEqual(['1:1']);
        await userEvent.click(button('Undo'));
        expect(await screen.findByTitle('Alex: Tacos')).toBeInTheDocument();
        expect(dinner()).toEqual(['1:1', '2:2']);
    });
});

describe('Same Meal for Everyone', () => {
    const ask = async (title: string) => {
        await openPicker(title);
        await userEvent.click(button('Same Meal for Everyone'));
    };

    it('asks which meal to keep and gives it to everyone', async () => {
        await renderPlanner(SEPARATE);
        await ask('Sam: Soup');
        const dialog = screen.getByRole('alertdialog', { name: 'Same meal for everyone?' });
        await userEvent.click(within(dialog).getByRole('radio', { name: 'Tacos Alex' }));
        await userEvent.click(button('Use for everyone'));

        expect(await screen.findByTitle('Tacos')).toBeInTheDocument();
        expect(dinner()).toEqual(['1:2', '2:2']);
        await waitFor(() => expect(mealPicker()).not.toBeInTheDocument());
    });

    it('changes nothing on Cancel', async () => {
        await renderPlanner(SEPARATE);
        await ask('Sam: Soup');
        await userEvent.click(button('Cancel'));
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(mealPicker()).toBeInTheDocument();
        expect(server.fake.writes).toEqual([]);
    });

    it('keeps a leftover a leftover, and offers no leftovers of it', async () => {
        await renderPlanner([mealRow(1, TODAY, 'Dinner', 1, 1, true), mealRow(2, TODAY, 'Dinner', 2, 2)]);
        await ask('Alex: Tacos');
        await userEvent.click(screen.getByRole('radio', { name: 'Soup (leftovers) Sam' }));
        await userEvent.click(button('Use for everyone'));
        expect(await screen.findByTitle('Soup LO')).toBeInTheDocument();
        expect(dinner()).toEqual(['1:1+LO', '2:1+LO']);
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('needs no question when everyone already has the same meal', async () => {
        await renderPlanner(SHARED);
        await openPicker('Soup');
        await userEvent.click(button('Separate Meals'));
        await ask('Sam: Soup');
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(screen.getByTitle('Soup')).toBeInTheDocument();
        expect(server.fake.writes).toEqual([]);
    });

    it('stays in the picker with the reason when it fails, and both meals stay', async () => {
        await renderPlanner(SEPARATE);
        await ask('Sam: Soup');
        server.fake.onWrite = () => 'refuse';
        await userEvent.click(button('Use for everyone'));
        expect(await screen.findByRole('alert')).toHaveTextContent(`${LABEL} is still Soup for Sam, Tacos for Alex.`);
        expect(screen.getByTitle('Alex: Tacos')).toBeInTheDocument();
        expect(dinner()).toEqual(['1:1', '2:2']);
    });
});
