import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';

import Groceries from '@/components/Groceries/_Groceries';
import { groceryAPI } from '@/api/groceryAPI';
import { storesAPI } from '@/api/storesAPI';
import { productsAPI } from '@/api/productsAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import {
    GroceryListItem,
    Ingredient,
    IngredientLineUnit,
    Product,
    Store
} from '@/types/MealPlanTypes';

vi.mock('@/api/groceryAPI', () => ({
    groceryAPI: {
        getGroceryItems: vi.fn(),
        createGroceryItem: vi.fn(),
        updateGroceryItem: vi.fn(),
        generateGroceryList: vi.fn()
    }
}));
vi.mock('@/api/storesAPI', () => ({ storesAPI: { getStores: vi.fn() } }));
vi.mock('@/api/productsAPI', () => ({
    productsAPI: { getProducts: vi.fn(), updateProduct: vi.fn() }
}));
vi.mock('@/api/ingredientsAPI', () => ({
    ingredientsAPI: { getIngredients: vi.fn() }
}));

const mockedGrocery = vi.mocked(groceryAPI);
const mockedStores = vi.mocked(storesAPI);
const mockedProducts = vi.mocked(productsAPI);
const mockedIngredients = vi.mocked(ingredientsAPI);

const aldi: Store = { id: 1, name: 'Aldi', color: '#1d4ed8' };
const costco: Store = { id: 2, name: 'Costco', color: '#b91c1c' };
const stores: Store[] = [aldi, costco];

const milk: Product = {
    id: 11, name: 'Milk', containerSize: 128, containerUnit: 'fl oz', store_id: 1, storeOrder: 1
};
const bread: Product = {
    id: 12, name: 'Bread', containerSize: 20, containerUnit: 'ozm', store_id: 1, storeOrder: 2
};
const eggs: Product = {
    id: 21, name: 'Eggs', containerSize: 24, containerUnit: 'ea', store_id: 2, storeOrder: 1
};
const candle: Product = {
    id: 31, name: 'Candle', containerSize: 7, containerUnit: 'fl oz', store_id: null, storeOrder: null
};

const flour: Ingredient = { id: 41, name: 'flour' };
const egg: Ingredient = { id: 42, name: 'egg' };

const productLine = (id: number, product: Product, qty: number): GroceryListItem => ({
    id,
    product_id: product.id,
    ingredient_id: null,
    qty,
    unit: null,
    checked: false,
    source: 'generated',
    product,
    ingredient: null
});

const ingredientLine = (
    id: number,
    ingredient: Ingredient,
    qty: number,
    unit: IngredientLineUnit
): GroceryListItem => ({
    id,
    product_id: null,
    ingredient_id: ingredient.id,
    qty,
    unit,
    checked: false,
    source: 'manual',
    product: null,
    ingredient
});

const milkLine = productLine(1, milk, 2);
const breadLine = productLine(2, bread, 1);
const eggsLine = productLine(3, eggs, 1);
const candleLine = productLine(4, candle, 1);
const flourLine = ingredientLine(5, flour, 2, 'cup');
const eggLine = ingredientLine(6, egg, 3, 'ea');

// Deliberately out of order: the tab must sort them.
const fixtureList: GroceryListItem[] = [breadLine, flourLine, eggsLine, milkLine, eggLine, candleLine];

// Every test renders through this helper (step 6 adds props here, DD-16).
const renderGroceries = () => render(<Groceries />);

const listRows = async () => {
    const list = await screen.findByRole('list', { name: 'Grocery items' });
    return within(list).getAllByRole('listitem');
};

const rowFor = async (name: string) => {
    const rows = await listRows();
    const row = rows.find(candidate => candidate.textContent?.includes(name));
    if (!row) throw new Error(`No row for ${name}`);
    return row;
};

beforeEach(() => {
    // resetAllMocks, not clearAllMocks: a deferred or rejecting implementation
    // set by one test must never leak into the next.
    vi.resetAllMocks();
    mockedProducts.getProducts.mockResolvedValue([]);
    mockedIngredients.getIngredients.mockResolvedValue([]);
    mockedStores.getStores.mockResolvedValue(stores);
    mockedGrocery.getGroceryItems.mockResolvedValue(fixtureList);
    mockedGrocery.updateGroceryItem.mockResolvedValue({ ...milkLine, checked: true });
    mockedGrocery.createGroceryItem.mockResolvedValue(milkLine);
    mockedProducts.updateProduct.mockResolvedValue(milk);
});

describe('Groceries tab: list, store pills, filter chips, states', () => {
    it('shows Loading... then the lines in sort order', async () => {
        renderGroceries();

        expect(screen.getByText('Loading...')).toBeInTheDocument();
        const rows = await listRows();
        const names = ['Candle', 'egg', 'flour', 'Milk', 'Eggs', 'Bread'];
        expect(rows).toHaveLength(names.length);
        rows.forEach((row, index) => {
            expect(row.textContent).toContain(names[index]);
        });
        expect(screen.queryByText('Loading...')).not.toBeInTheDocument();
    });

    it('shows product quantities as containers and ingredient quantities with their unit', async () => {
        renderGroceries();

        expect(within(await rowFor('Milk')).getByText('2x')).toBeInTheDocument();
        expect(within(await rowFor('flour')).getByText('2 cup')).toBeInTheDocument();
        const eggRow = (await listRows()).find(row => within(row).queryByText('egg'));
        if (!eggRow) throw new Error('No row for egg');
        expect(within(eggRow).getByText('3x')).toBeInTheDocument();
        expect(eggRow.textContent).not.toContain('ea');
    });

    it('shows a store pill in the store colour on store lines only', async () => {
        renderGroceries();

        expect(within(await rowFor('Milk')).getByText('Aldi')).toHaveStyle({ backgroundColor: aldi.color });
        expect(within(await rowFor('Eggs (')).getByText('Costco')).toHaveStyle({ backgroundColor: costco.color });
        expect((await rowFor('Candle')).querySelector('[data-store-pill]')).toBeNull();
        expect((await rowFor('flour')).querySelector('[data-store-pill]')).toBeNull();
    });

    it('renders an All chip and one chip per store with aria-pressed', async () => {
        renderGroceries();

        const group = await screen.findByRole('group', { name: 'Filter by store' });
        const chips = within(group).getAllByRole('button');
        expect(chips.map(chip => chip.textContent)).toEqual(['All', 'Aldi', 'Costco']);
        expect(within(group).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
        expect(within(group).getByRole('button', { name: 'Aldi' })).toHaveAttribute('aria-pressed', 'false');
        expect(within(group).getByRole('button', { name: 'Costco' })).toHaveAttribute('aria-pressed', 'false');
    });

    it('filters to one store, keeping ingredient and store-less lines', async () => {
        const user = userEvent.setup();
        renderGroceries();

        const group = await screen.findByRole('group', { name: 'Filter by store' });
        await user.click(within(group).getByRole('button', { name: 'Costco' }));

        expect(within(group).getByRole('button', { name: 'Costco' })).toHaveAttribute('aria-pressed', 'true');
        expect(within(group).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
        const rows = await listRows();
        const texts = rows.map(row => row.textContent ?? '');
        expect(texts).toHaveLength(4);
        expect(texts[0]).toContain('Candle');
        expect(texts[1]).toContain('egg');
        expect(texts[2]).toContain('flour');
        expect(texts[3]).toContain('Eggs');
        expect(texts.some(text => text.includes('Milk') || text.includes('Bread'))).toBe(false);
    });

    it('shows "No grocery items yet." for an empty list', async () => {
        mockedGrocery.getGroceryItems.mockResolvedValue([]);
        renderGroceries();

        expect(await screen.findByText('No grocery items yet.')).toBeInTheDocument();
    });

    it('shows "Nothing for <store> on the list." when a filter hides every line', async () => {
        mockedGrocery.getGroceryItems.mockResolvedValue([milkLine, breadLine]);
        const user = userEvent.setup();
        renderGroceries();

        const group = await screen.findByRole('group', { name: 'Filter by store' });
        await user.click(within(group).getByRole('button', { name: 'Costco' }));

        expect(screen.getByText('Nothing for Costco on the list.')).toBeInTheDocument();
        expect(screen.queryByText('No grocery items yet.')).not.toBeInTheDocument();
    });

    it('shows an initial-load failure with a Retry button that reloads', async () => {
        mockedGrocery.getGroceryItems.mockRejectedValueOnce(new Error('network down'));
        const user = userEvent.setup();
        renderGroceries();

        expect(await screen.findByText(/network down/)).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Retry' }));

        expect(await rowFor('Milk')).toBeInTheDocument();
        expect(screen.queryByText(/network down/)).not.toBeInTheDocument();
        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2);
    });
});
