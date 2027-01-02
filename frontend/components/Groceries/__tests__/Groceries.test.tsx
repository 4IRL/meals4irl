import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, afterEach, beforeEach } from 'vitest';

import Groceries from '@/components/Groceries/_Groceries';
import { APIError } from '@/api/baseAPI';
import { groceryAPI } from '@/api/groceryAPI';
import { storesAPI } from '@/api/storesAPI';
import { productsAPI } from '@/api/productsAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { ingredientLineUnitOptions } from '@/assets/constants';
import { groceryLineName } from '@/lib/groceries';
import { productLabel } from '@/lib/products';
import { addDays, startOfWeek, toDateKey } from '@/lib/weeks';
import {
    GroceryGenerateResult,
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
        deleteGroceryItem: vi.fn(),
        generateGroceryList: vi.fn()
    }
}));
vi.mock('@/api/storesAPI', () => ({ storesAPI: { getStores: vi.fn() } }));
vi.mock('@/api/productsAPI', () => ({
    productsAPI: { getProducts: vi.fn(), updateProduct: vi.fn(), createProduct: vi.fn() }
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

// Unlisted Aldi product (no grocery line) between Milk and Bread in Aldi's
// catalog sequence: a move must renumber it too (DD-32).
const butter: Product = {
    id: 13, name: 'Butter', containerSize: 16, containerUnit: 'ozm', store_id: 1, storeOrder: 1.5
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

const emptyGenerateResult: GroceryGenerateResult = {
    lines: [], lowered: [], removed: [], notNeeded: [], coversFrom: '2026-12-06', coversTo: '2026-12-12',
    manualConflicts: [], unresolved: [], sufficient: false, reset: []
};

// Every test renders through this helper, so the required props never break a
// test that doesn't care about them (DD-16).
const renderGroceries = ({
    generateResult = null,
    onDismissGenerateResult = vi.fn()
}: {
    generateResult?: GroceryGenerateResult | null;
    onDismissGenerateResult?: () => void;
} = {}) => render(
    <Groceries generateResult={generateResult} onDismissGenerateResult={onDismissGenerateResult} />
);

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
    mockedGrocery.deleteGroceryItem.mockResolvedValue(milkLine);
    mockedProducts.updateProduct.mockResolvedValue(milk);
    mockedProducts.createProduct.mockResolvedValue(milk);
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
        expect(within(await rowFor('flour')).getByText('2 cups')).toBeInTheDocument();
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

// A manually resolvable promise, so a test controls exactly when a request settles.
function createDeferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

// Fixture mapping for the plan's names: Aldi#1 = Milk (11, storeOrder 1),
// Aldi#2 = Bread (12, storeOrder 2), the Costco line between them = Eggs (21,
// storeOrder 1), the unlisted Aldi product = Butter (13, storeOrder 1.5).
const catalogFixture: Product[] = [milk, butter, bread, eggs, candle];
const renumberedCatalog: Product[] = [
    { ...milk, storeOrder: 2 }, { ...butter, storeOrder: 3 }, { ...bread, storeOrder: 1 }, eggs, candle
];
const renumberedList: GroceryListItem[] = [
    productLine(1, { ...milk, storeOrder: 2 }, 2),
    productLine(2, { ...bread, storeOrder: 1 }, 1),
    eggsLine, candleLine, flourLine, eggLine
];

const milkName = groceryLineName(milkLine);
const breadName = groceryLineName(breadLine);
const eggsName = groceryLineName(eggsLine);

const button = (name: string) => screen.getByRole('button', { name });

// Every check-off and move button currently on the tab.
const rowButtons = () => screen.getAllByRole('button', { name: /^(Check off |Move )/ });

// Each row's text up to any row error, so an error never changes the order compared.
const rowNames = async () => (await listRows()).map(row => (row.textContent ?? '').split('Error:')[0]);

// The egg ingredient's row (rowFor('egg') would also match "Eggs").
const eggRow = async () => {
    const row = (await listRows()).find(candidate => within(candidate).queryByText('egg'));
    if (!row) throw new Error('No row for egg');
    return row;
};

describe('Groceries tab: check-off with Undo, and reorder', () => {
    beforeEach(() => {
        mockedProducts.getProducts.mockResolvedValue(catalogFixture);
    });

    const waitForMovesEnabled = async () => {
        await waitFor(() => expect(button(`Move ${breadName} up`)).toBeEnabled());
    };

    it('checks a line off, refetches, hides it and offers Undo', async () => {
        const user = userEvent.setup();
        renderGroceries();
        await rowFor('Milk');
        mockedGrocery.getGroceryItems.mockResolvedValue(fixtureList.filter(line => line.id !== milkLine.id));

        await user.click(button(`Check off ${milkName}`));

        expect(mockedGrocery.updateGroceryItem).toHaveBeenCalledWith(milkLine.id, { checked: true });
        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(screen.queryByText(milkName)).not.toBeInTheDocument());
        const status = screen.getByRole('status');
        expect(within(status).getByText(`Checked off ${milkName} · added to pantry`)).toBeInTheDocument();
        expect(within(status).getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    });

    it('Undo unchecks the line and refetches', async () => {
        const user = userEvent.setup();
        renderGroceries();
        await rowFor('Milk');

        await user.click(button(`Check off ${milkName}`));
        await waitFor(() => expect(button('Undo')).toBeEnabled());
        await user.click(button('Undo'));

        expect(mockedGrocery.updateGroceryItem).toHaveBeenLastCalledWith(milkLine.id, { checked: false });
        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(3));
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument());
    });

    it('drops the Undo offer after 15 s', async () => {
        renderGroceries();
        await rowFor('Milk');

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
            fireEvent.click(button(`Check off ${milkName}`));
            for (let attempt = 0; attempt < 5 && !screen.queryByRole('button', { name: 'Undo' }); attempt++) {
                await act(async () => {});
            }
            expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();

            act(() => { vi.advanceTimersByTime(14_999); });
            expect(screen.queryByRole('button', { name: 'Undo' })).toBeInTheDocument();
            act(() => { vi.advanceTimersByTime(1); });
            expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('a second check-off replaces the first Undo offer', async () => {
        const user = userEvent.setup();
        renderGroceries();
        await rowFor('Milk');

        await user.click(button(`Check off ${milkName}`));
        await waitFor(() => expect(button(`Check off ${breadName}`)).toBeEnabled());
        await user.click(button(`Check off ${breadName}`));

        const status = screen.getByRole('status');
        await waitFor(() => expect(within(status).getByText(`Checked off ${breadName} · added to pantry`)).toBeInTheDocument());
        expect(within(status).queryByText(`Checked off ${milkName} · added to pantry`)).not.toBeInTheDocument();
        expect(within(status).getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
    });

    it('locks every check-off and move button while a check-off is in flight', async () => {
        const user = userEvent.setup();
        renderGroceries();
        await waitForMovesEnabled();
        const pending = createDeferred<GroceryListItem>();
        mockedGrocery.updateGroceryItem.mockReturnValueOnce(pending.promise);

        await user.click(button(`Check off ${milkName}`));

        // A second line's buttons spelled out (DD-17), then every row button.
        expect(button(`Check off ${breadName}`)).toBeDisabled();
        expect(button(`Move ${breadName} up`)).toBeDisabled();
        rowButtons().forEach(rowButton => expect(rowButton).toBeDisabled());

        await act(async () => { pending.resolve({ ...milkLine, checked: true }); });
        await waitForMovesEnabled();
    });

    it('does not arm an Undo timer when a check-off resolves after unmount', async () => {
        const { unmount } = renderGroceries();
        await rowFor('Milk');
        const pending = createDeferred<GroceryListItem>();
        mockedGrocery.updateGroceryItem.mockReturnValueOnce(pending.promise);

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
            fireEvent.click(button(`Check off ${milkName}`));
            unmount();
            await act(async () => { pending.resolve({ ...milkLine, checked: true }); });
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });

    it('a failed check-off keeps the line, shows the error beside it and refetches', async () => {
        mockedGrocery.updateGroceryItem.mockRejectedValueOnce(new Error('cannot check'));
        const user = userEvent.setup();
        renderGroceries();
        await rowFor('Milk');

        await user.click(button(`Check off ${milkName}`));

        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2));
        const row = await rowFor('Milk');
        expect(await within(row).findByText(/cannot check/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    });

    it('a failed refetch keeps the lines and shows the load error above them', async () => {
        mockedGrocery.getGroceryItems
            .mockResolvedValueOnce(fixtureList)
            .mockRejectedValueOnce(new Error('reload failed'));
        const user = userEvent.setup();
        renderGroceries();
        await rowFor('Milk');

        await user.click(button(`Check off ${milkName}`));

        const loadError = await screen.findByText(/reload failed/);
        expect(loadError).toBeInTheDocument();
        const list = screen.getByRole('list', { name: 'Grocery items' });
        expect(loadError.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(await rowFor('Bread')).toBeInTheDocument();
        expect(await rowFor('Candle')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    });

    it('clears the row error when another row action starts or the store filter changes', async () => {
        mockedGrocery.updateGroceryItem.mockRejectedValueOnce(new Error('first failure'));
        const user = userEvent.setup();
        renderGroceries();
        await rowFor('Milk');

        await user.click(button(`Check off ${milkName}`));
        expect(await screen.findByText(/first failure/)).toBeInTheDocument();
        await waitFor(() => expect(button(`Check off ${breadName}`)).toBeEnabled());
        await user.click(button(`Check off ${breadName}`));
        await waitFor(() => expect(screen.queryByText(/first failure/)).not.toBeInTheDocument());

        mockedGrocery.updateGroceryItem.mockRejectedValueOnce(new Error('second failure'));
        await waitFor(() => expect(button(`Check off ${milkName}`)).toBeEnabled());
        await user.click(button(`Check off ${milkName}`));
        expect(await screen.findByText(/second failure/)).toBeInTheDocument();
        await waitFor(() => expect(button(`Check off ${milkName}`)).toBeEnabled());
        const group = screen.getByRole('group', { name: 'Filter by store' });
        await user.click(within(group).getByRole('button', { name: 'Aldi' }));

        expect(await rowFor('Milk')).toBeInTheDocument();
        expect(screen.queryByText(/second failure/)).not.toBeInTheDocument();
    });

    it('a failed Undo shows the error in the status region, ends the offer and refetches', async () => {
        const user = userEvent.setup();
        renderGroceries();
        await rowFor('Milk');

        await user.click(button(`Check off ${milkName}`));
        await waitFor(() => expect(button('Undo')).toBeEnabled());
        mockedGrocery.updateGroceryItem.mockRejectedValueOnce(new Error('undo broke'));
        await user.click(button('Undo'));

        const status = screen.getByRole('status');
        expect(await within(status).findByText("Couldn't undo: undo broke")).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(3));
    });

    it('disables Undo and every check-off button while the Undo is in flight', async () => {
        const user = userEvent.setup();
        renderGroceries();
        await rowFor('Milk');

        await user.click(button(`Check off ${milkName}`));
        await waitFor(() => expect(button('Undo')).toBeEnabled());
        const pending = createDeferred<GroceryListItem>();
        mockedGrocery.updateGroceryItem.mockReturnValueOnce(pending.promise);
        await user.click(button('Undo'));

        expect(button('Undo')).toBeDisabled();
        screen.getAllByRole('button', { name: /^Check off / }).forEach(checkOff => expect(checkOff).toBeDisabled());

        await act(async () => { pending.resolve(milkLine); });
        await waitFor(() => expect(button(`Check off ${breadName}`)).toBeEnabled());
    });

    it('moving a line up renumbers the store\'s full catalog sequence and reloads list and catalog', async () => {
        const user = userEvent.setup();
        renderGroceries();
        await waitForMovesEnabled();
        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(1);
        expect(mockedProducts.getProducts).toHaveBeenCalledTimes(1);

        await user.click(button(`Move ${breadName} up`));

        expect(mockedProducts.updateProduct).toHaveBeenCalledTimes(3);
        expect(mockedProducts.updateProduct).toHaveBeenCalledWith(bread.id, { storeOrder: 1 });
        expect(mockedProducts.updateProduct).toHaveBeenCalledWith(milk.id, { storeOrder: 2 });
        expect(mockedProducts.updateProduct).toHaveBeenCalledWith(butter.id, { storeOrder: 3 });
        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2));
        expect(mockedProducts.getProducts).toHaveBeenCalledTimes(2);
    });

    it('disables Move up on the top same-store line and gives unordered lines no move buttons', async () => {
        renderGroceries();
        await waitForMovesEnabled();

        expect(button(`Move ${milkName} up`)).toBeDisabled();
        expect(button(`Move ${milkName} down`)).toBeEnabled();
        expect(button(`Move ${breadName} down`)).toBeDisabled();
        expect(button(`Move ${eggsName} up`)).toBeDisabled();
        expect(within(await rowFor('Candle')).queryAllByRole('button', { name: /^Move / })).toHaveLength(0);
        expect(within(await rowFor('flour')).queryAllByRole('button', { name: /^Move / })).toHaveLength(0);
        expect(within(await eggRow()).queryAllByRole('button', { name: /^Move / })).toHaveLength(0);
    });

    it('keeps the store filter pressed after a move and after a check-off', async () => {
        const user = userEvent.setup();
        renderGroceries();
        await waitForMovesEnabled();
        const group = screen.getByRole('group', { name: 'Filter by store' });
        await user.click(within(group).getByRole('button', { name: 'Aldi' }));

        await user.click(button(`Move ${breadName} up`));
        await waitForMovesEnabled();
        expect(within(group).getByRole('button', { name: 'Aldi' })).toHaveAttribute('aria-pressed', 'true');

        await user.click(button(`Check off ${milkName}`));
        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(3));
        await waitForMovesEnabled();
        expect(within(group).getByRole('button', { name: 'Aldi' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('disables every move button while the catalog loads, and check-off still works', async () => {
        const pending = createDeferred<Product[]>();
        mockedProducts.getProducts.mockReturnValueOnce(pending.promise);
        const user = userEvent.setup();
        renderGroceries();
        await rowFor('Milk');

        screen.getAllByRole('button', { name: /^Move / }).forEach(move => expect(move).toBeDisabled());
        await user.click(button(`Check off ${milkName}`));
        expect(mockedGrocery.updateGroceryItem).toHaveBeenCalledWith(milkLine.id, { checked: true });

        await act(async () => { pending.resolve(catalogFixture); });
        await waitForMovesEnabled();
    });

    it.each([
        ['getProducts', () => mockedProducts.getProducts.mockRejectedValueOnce(new Error('catalog down'))],
        ['getIngredients', () => mockedIngredients.getIngredients.mockRejectedValueOnce(new Error('catalog down'))]
    ])('shows the catalog error with Retry when %s rejects; moves stay disabled until Retry succeeds', async (_name, failOnce) => {
        failOnce();
        mockedProducts.getProducts.mockResolvedValueOnce(catalogFixture);
        const user = userEvent.setup();
        renderGroceries();

        expect(await screen.findByText("Couldn't load products and ingredients.")).toBeInTheDocument();
        await rowFor('Milk');
        screen.getAllByRole('button', { name: /^Move / }).forEach(move => expect(move).toBeDisabled());
        expect(button(`Check off ${milkName}`)).toBeEnabled();
        await user.click(button(`Check off ${milkName}`));
        expect(mockedGrocery.updateGroceryItem).toHaveBeenCalledWith(milkLine.id, { checked: true });

        await waitFor(() => expect(button(`Check off ${breadName}`)).toBeEnabled());
        await user.click(button('Retry'));

        expect(mockedProducts.getProducts).toHaveBeenCalledTimes(2);
        expect(mockedIngredients.getIngredients).toHaveBeenCalledTimes(2);
        await waitForMovesEnabled();
        expect(screen.queryByText("Couldn't load products and ingredients.")).not.toBeInTheDocument();
    });

    it('a failed move shows the error beside the line, keeps its position and refetches', async () => {
        mockedProducts.updateProduct.mockRejectedValue(new Error('move failed'));
        const user = userEvent.setup();
        renderGroceries();
        await waitForMovesEnabled();
        const before = await rowNames();

        await user.click(button(`Move ${breadName} up`));

        const row = await rowFor('Bread');
        expect(await within(row).findByText(/move failed/)).toBeInTheDocument();
        expect(await rowNames()).toEqual(before);
        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2);
    });

    it('locks every check-off and move button while a move is in flight', async () => {
        const pending = createDeferred<Product>();
        mockedProducts.updateProduct.mockReturnValue(pending.promise);
        const user = userEvent.setup();
        renderGroceries();
        await waitForMovesEnabled();

        await user.click(button(`Move ${breadName} up`));

        rowButtons().forEach(rowButton => expect(rowButton).toBeDisabled());
        await act(async () => { pending.resolve(bread); });
        await waitFor(() => expect(button(`Check off ${milkName}`)).toBeEnabled());
    });

    it('waits for every PUT of a move to settle before reloading once', async () => {
        const pending = createDeferred<Product>();
        mockedProducts.updateProduct
            .mockRejectedValueOnce(new Error('boom'))
            .mockReturnValueOnce(pending.promise)
            .mockResolvedValueOnce(butter);
        const user = userEvent.setup();
        renderGroceries();
        await waitForMovesEnabled();

        await user.click(button(`Move ${breadName} up`));
        await act(async () => {});

        rowButtons().forEach(rowButton => expect(rowButton).toBeDisabled());
        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(1);
        expect(mockedProducts.getProducts).toHaveBeenCalledTimes(1);

        await act(async () => { pending.resolve(milk); });

        await waitFor(() => expect(button(`Check off ${milkName}`)).toBeEnabled());
        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2);
        expect(mockedProducts.getProducts).toHaveBeenCalledTimes(2);
        expect(within(await rowFor('Bread')).getByText(/boom/)).toBeInTheDocument();
    });

    it('renumbers a second move from the reloaded catalog', async () => {
        mockedProducts.getProducts
            .mockResolvedValueOnce(catalogFixture)
            .mockResolvedValueOnce(renumberedCatalog);
        mockedGrocery.getGroceryItems
            .mockResolvedValueOnce(fixtureList)
            .mockResolvedValueOnce(renumberedList);
        const user = userEvent.setup();
        renderGroceries();
        await waitForMovesEnabled();

        await user.click(button(`Move ${breadName} up`));
        await waitFor(() => expect(button(`Move ${breadName} down`)).toBeEnabled());
        const names = await rowNames();
        const breadIndex = names.findIndex(name => name.includes('Bread'));
        expect(breadIndex).toBeLessThan(names.findIndex(name => name.includes('Eggs (')));
        expect(breadIndex).toBeLessThan(names.findIndex(name => name.includes('Milk')));
        mockedProducts.updateProduct.mockClear();

        await user.click(button(`Move ${breadName} down`));

        expect(mockedProducts.updateProduct).toHaveBeenCalledTimes(2);
        expect(mockedProducts.updateProduct).toHaveBeenCalledWith(milk.id, { storeOrder: 1 });
        expect(mockedProducts.updateProduct).toHaveBeenCalledWith(bread.id, { storeOrder: 2 });
    });

    it('a failed catalog reload after a move shows the catalog error and disables moves', async () => {
        mockedProducts.getProducts
            .mockResolvedValueOnce(catalogFixture)
            .mockRejectedValueOnce(new Error('catalog reload failed'));
        const user = userEvent.setup();
        renderGroceries();
        await waitForMovesEnabled();

        await user.click(button(`Move ${breadName} up`));

        expect(await screen.findByText("Couldn't load products and ingredients.")).toBeInTheDocument();
        expect(button('Retry')).toBeInTheDocument();
        await waitFor(() => expect(button(`Check off ${milkName}`)).toBeEnabled());
        screen.getAllByRole('button', { name: /^Move / }).forEach(move => expect(move).toBeDisabled());
        expect(await rowFor('Bread')).toBeInTheDocument();
        expect(await rowFor('Candle')).toBeInTheDocument();
    });
});

describe('Groceries tab: delete with Undo', () => {
    // A server whose list loses a line once its DELETE succeeds.
    let serverLines: GroceryListItem[];

    beforeEach(() => {
        mockedProducts.getProducts.mockResolvedValue(catalogFixture);
        serverLines = fixtureList;
        mockedGrocery.getGroceryItems.mockImplementation(async () => serverLines);
        mockedGrocery.deleteGroceryItem.mockImplementation(async lineId => {
            serverLines = serverLines.filter(line => line.id !== lineId);
            return milkLine;
        });
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    // Lets resolved requests and the renders after them settle.
    const settle = async () => {
        for (let turn = 0; turn < 10; turn++) await act(async () => {});
    };

    const renderLoaded = async () => {
        const rendered = renderGroceries();
        await settle();
        return rendered;
    };

    const click = async (name: string) => {
        fireEvent.click(button(name));
        await settle();
    };

    const advance = async (ms: number) => {
        act(() => { vi.advanceTimersByTime(ms); });
        await settle();
    };

    const isListed = (name: string) => screen.queryByRole('button', { name: `Check off ${name}` }) !== null;

    const status = () => screen.getByRole('status');

    it('gives every line a 48px delete button', async () => {
        await renderLoaded();

        const deletes = screen.getAllByRole('button', { name: /^Delete / });
        expect(deletes).toHaveLength(fixtureList.length);
        deletes.forEach(deleteButton => expect(deleteButton).toHaveClass('min-h-12', 'min-w-12'));
    });

    it('hides the line at once and sends the DELETE only when the 15 s window closes', async () => {
        await renderLoaded();

        await click(`Delete ${milkName}`);
        expect(isListed(milkName)).toBe(false);
        expect(within(status()).getByText(`Deleted ${milkName}`)).toBeInTheDocument();
        expect(button('Undo')).toBeEnabled();

        await advance(14_999);
        expect(mockedGrocery.deleteGroceryItem).not.toHaveBeenCalled();
        await advance(1);

        expect(mockedGrocery.deleteGroceryItem.mock.calls).toEqual([[milkLine.id]]);
        expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
        expect(isListed(milkName)).toBe(false);
        expect(mockedGrocery.updateGroceryItem).not.toHaveBeenCalled();
        expect(button(`Check off ${breadName}`)).toBeEnabled();
    });

    it('Undo brings the line back and never sends anything', async () => {
        await renderLoaded();
        // Not rowNames: its findBy polls on the faked timers.
        const names = () => screen.getAllByRole('button', { name: /^Check off / }).map(row => row.getAttribute('aria-label'));
        const before = names();

        await click(`Delete ${milkName}`);
        await click('Undo');

        expect(names()).toEqual(before);
        expect(status()).toBeEmptyDOMElement();
        await advance(60_000);
        expect(mockedGrocery.deleteGroceryItem).not.toHaveBeenCalled();
        expect(mockedGrocery.updateGroceryItem).not.toHaveBeenCalled();
        expect(mockedGrocery.createGroceryItem).not.toHaveBeenCalled();
        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(1);
    });

    it('a second delete sends the first and takes over the Undo', async () => {
        await renderLoaded();

        await click(`Delete ${milkName}`);
        await advance(10_000);
        await click(`Delete ${breadName}`);

        expect(mockedGrocery.deleteGroceryItem.mock.calls).toEqual([[milkLine.id]]);
        expect(within(status()).getByText(`Deleted ${breadName}`)).toBeInTheDocument();
        expect(isListed(milkName)).toBe(false);
        // The reload after the first DELETE still returns the second line.
        expect(serverLines).toContain(breadLine);
        expect(isListed(breadName)).toBe(false);

        // A full window of its own, not the rest of the first one's.
        await advance(14_999);
        expect(mockedGrocery.deleteGroceryItem).toHaveBeenCalledTimes(1);
        await click('Undo');
        expect(isListed(breadName)).toBe(true);
        expect(isListed(milkName)).toBe(false);
    });

    it('a check-off sends the waiting DELETE and takes over the Undo', async () => {
        await renderLoaded();

        await click(`Delete ${milkName}`);
        await click(`Check off ${breadName}`);

        expect(mockedGrocery.updateGroceryItem.mock.calls).toEqual([[breadLine.id, { checked: true }]]);
        expect(mockedGrocery.deleteGroceryItem.mock.calls).toEqual([[milkLine.id]]);
        expect(within(status()).getByText(`Checked off ${breadName} · added to pantry`)).toBeInTheDocument();
        await click('Undo');
        expect(mockedGrocery.updateGroceryItem).toHaveBeenLastCalledWith(breadLine.id, { checked: false });
    });

    it('a failed check-off leaves the delete and its Undo waiting', async () => {
        await renderLoaded();
        await click(`Delete ${milkName}`);
        mockedGrocery.updateGroceryItem.mockRejectedValueOnce(new Error('cannot check'));
        await click(`Check off ${breadName}`);

        expect(mockedGrocery.deleteGroceryItem).not.toHaveBeenCalled();
        expect(isListed(milkName)).toBe(false);
        await click('Undo');
        expect(isListed(milkName)).toBe(true);
    });

    it('a delete replaces a check-off\'s Undo', async () => {
        await renderLoaded();
        await click(`Check off ${breadName}`);
        await click(`Delete ${milkName}`);

        expect(within(status()).getByText(`Deleted ${milkName}`)).toBeInTheDocument();
        expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
        await click('Undo');
        expect(mockedGrocery.updateGroceryItem).toHaveBeenCalledTimes(1);
    });

    it('a move keeps the line hidden through its reload and leaves the Undo standing', async () => {
        await renderLoaded();
        await click(`Delete ${eggsName}`);
        await click(`Move ${breadName} up`);

        expect(mockedProducts.updateProduct).toHaveBeenCalled();
        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2);
        expect(isListed(eggsName)).toBe(false);
        expect(mockedGrocery.deleteGroceryItem).not.toHaveBeenCalled();
        await click('Undo');
        expect(isListed(eggsName)).toBe(true);
    });

    it('a new generate result keeps the line hidden', async () => {
        const { rerender } = await renderLoaded();
        await click(`Delete ${milkName}`);
        rerender(
            <Groceries
                generateResult={{ ...emptyGenerateResult, lines: [milkLine] }}
                onDismissGenerateResult={vi.fn()}
            />
        );
        await settle();

        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2);
        expect(isListed(milkName)).toBe(false);
    });

    it('a failed DELETE names the line in the status region and brings it back', async () => {
        await renderLoaded();
        await click(`Delete ${milkName}`);
        mockedGrocery.deleteGroceryItem.mockRejectedValueOnce(new Error('database is locked'));
        await advance(15_000);

        expect(within(status()).getByText(`Couldn't delete ${milkName}: database is locked`)).toBeInTheDocument();
        expect(isListed(milkName)).toBe(true);
        expect(button(`Delete ${milkName}`)).toBeEnabled();

        await click(`Delete ${milkName}`);
        expect(screen.queryByText(/Couldn't delete/)).not.toBeInTheDocument();
    });

    it('treats a 404 as deleted', async () => {
        await renderLoaded();
        await click(`Delete ${milkName}`);
        serverLines = serverLines.filter(line => line.id !== milkLine.id);
        mockedGrocery.deleteGroceryItem.mockRejectedValueOnce(new APIError('Grocery item not found.', 404));
        await advance(15_000);

        expect(status()).toBeEmptyDOMElement();
        expect(isListed(milkName)).toBe(false);
    });

    it('keeps a deleted line off the list when the reload after it fails', async () => {
        await renderLoaded();
        await click(`Delete ${milkName}`);
        mockedGrocery.getGroceryItems.mockRejectedValueOnce(new Error('offline'));
        await advance(15_000);

        expect(screen.getByRole('alert')).toHaveTextContent('Error: offline');
        expect(isListed(milkName)).toBe(false);
        expect(isListed(breadName)).toBe(true);
    });

    it('shows a later line that reuses the deleted line\'s id', async () => {
        await renderLoaded();
        await click(`Delete ${milkName}`);
        await advance(15_000);
        serverLines = [...serverLines, productLine(milkLine.id, butter, 1)];
        // Any later action reloads the list.
        await click(`Check off ${eggsName}`);

        expect(isListed(productLabel(butter))).toBe(true);
    });

    it('locks every row action and Undo while the DELETE is in flight', async () => {
        await renderLoaded();
        await click(`Delete ${milkName}`);
        const pending = createDeferred<GroceryListItem>();
        mockedGrocery.deleteGroceryItem.mockReturnValueOnce(pending.promise);
        await click(`Delete ${breadName}`);

        expect(button('Undo')).toBeDisabled();
        screen.getAllByRole('button', { name: /^(Check off |Move |Delete |Edit quantity )/ })
            .forEach(rowButton => expect(rowButton).toBeDisabled());

        await act(async () => { pending.resolve(milkLine); });
        await settle();
        expect(button('Undo')).toBeEnabled();
        expect(button(`Delete ${eggsName}`)).toBeEnabled();
    });

    it('stays locked until both a check-off and an overlapping DELETE have settled', async () => {
        await renderLoaded();
        await click(`Delete ${milkName}`);
        const checkOff = createDeferred<GroceryListItem>();
        const deletion = createDeferred<GroceryListItem>();
        mockedGrocery.updateGroceryItem.mockReturnValueOnce(checkOff.promise);
        mockedGrocery.deleteGroceryItem.mockReturnValueOnce(deletion.promise);
        await click(`Check off ${breadName}`);
        await advance(15_000);
        expect(mockedGrocery.deleteGroceryItem).toHaveBeenCalledTimes(1);

        await act(async () => { checkOff.resolve(breadLine); });
        await settle();
        expect(button(`Delete ${eggsName}`)).toBeDisabled();
        await act(async () => { deletion.resolve(milkLine); });
        await settle();
        expect(button(`Delete ${eggsName}`)).toBeEnabled();
        expect(mockedGrocery.deleteGroceryItem).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['pagehide', () => window.dispatchEvent(new Event('pagehide'))],
        ['visibilitychange', () => document.dispatchEvent(new Event('visibilitychange'))]
    ])('sends the DELETE once when %s hides the page, and ends the Undo', async (_name, leave) => {
        await renderLoaded();
        await click(`Delete ${milkName}`);
        const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        act(() => { leave(); leave(); });
        await settle();
        visibility.mockRestore();

        expect(mockedGrocery.deleteGroceryItem.mock.calls).toEqual([[milkLine.id]]);
        expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    });

    it('a page that becomes visible again sends nothing', async () => {
        await renderLoaded();
        await click(`Delete ${milkName}`);
        document.dispatchEvent(new Event('visibilitychange'));
        await settle();

        expect(mockedGrocery.deleteGroceryItem).not.toHaveBeenCalled();
    });

    it('leaving the tab sends the DELETE and leaves no timer', async () => {
        const { unmount } = await renderLoaded();
        await click(`Delete ${milkName}`);
        unmount();
        await settle();

        expect(mockedGrocery.deleteGroceryItem.mock.calls).toEqual([[milkLine.id]]);
        expect(vi.getTimerCount()).toBe(0);
        // No reload for a tab that is gone.
        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(1);
    });

    it('leaving after an Undo sends nothing', async () => {
        const { unmount } = await renderLoaded();
        await click(`Delete ${milkName}`);
        await click('Undo');
        act(() => { window.dispatchEvent(new Event('pagehide')); });
        await settle();
        unmount();
        await settle();

        expect(mockedGrocery.deleteGroceryItem).not.toHaveBeenCalled();
    });

    it('an Undo tap that lands just after the window closed does not bring the line back', async () => {
        await renderLoaded();
        await click(`Delete ${milkName}`);
        const pending = createDeferred<GroceryListItem>();
        mockedGrocery.deleteGroceryItem.mockReturnValueOnce(pending.promise);
        const undoButton = button('Undo');
        // One batch: the tap runs before the timer's re-render.
        act(() => {
            vi.advanceTimersByTime(15_000);
            undoButton.click();
        });
        await settle();

        expect(mockedGrocery.deleteGroceryItem.mock.calls).toEqual([[milkLine.id]]);
        expect(isListed(milkName)).toBe(false);
        await act(async () => { pending.resolve(milkLine); });
    });

    it.each([
        ['returns focus to the quantity button once the lock lifts', false],
        ['drops that focus when the user has moved on', true]
    ])('Cancel during another line\'s DELETE %s', async (_name, movesOn) => {
        await renderLoaded();
        await click(`Delete ${milkName}`);
        const qtyButton = screen.getByRole('button', { name: `Edit quantity of ${breadName}: 1x` });
        fireEvent.click(qtyButton);
        const pending = createDeferred<GroceryListItem>();
        mockedGrocery.deleteGroceryItem.mockReturnValueOnce(pending.promise);
        await advance(15_000);
        await click('Cancel');
        expect(qtyButton).toBeDisabled();
        const search = screen.getByLabelText('Add an item');
        if (movesOn) act(() => search.focus());

        await act(async () => { pending.resolve(milkLine); });
        await settle();
        expect(qtyButton).toBeEnabled();
        expect(movesOn ? search : qtyButton).toHaveFocus();
    });

    it('re-adding the deleted item waits for the DELETE, then posts', async () => {
        await renderLoaded();
        await click(`Delete ${milkName}`);
        const pending = createDeferred<GroceryListItem>();
        mockedGrocery.deleteGroceryItem.mockReturnValueOnce(pending.promise);
        fireEvent.change(screen.getByLabelText('Add an item'), { target: { value: 'milk' } });
        fireEvent.click(within(screen.getByRole('list', { name: 'Matches' })).getByRole('button', { name: /Milk/ }));
        await click('Add');

        expect(mockedGrocery.deleteGroceryItem.mock.calls).toEqual([[milkLine.id]]);
        expect(mockedGrocery.createGroceryItem).not.toHaveBeenCalled();
        await act(async () => { pending.resolve(milkLine); });
        await settle();
        expect(mockedGrocery.createGroceryItem).toHaveBeenCalledWith({ product_id: milk.id, qty: 1 });
        await advance(60_000);
        expect(mockedGrocery.deleteGroceryItem).toHaveBeenCalledTimes(1);
    });

    it('another line\'s DELETE never disables an open restock dialog', async () => {
        await renderLoaded();
        await click(`Delete ${milkName}`);
        await click(`Check off ${groceryLineName(flourLine)}`);
        mockedGrocery.deleteGroceryItem.mockReturnValueOnce(createDeferred<GroceryListItem>().promise);
        await advance(15_000);

        expect(mockedGrocery.deleteGroceryItem).toHaveBeenCalledTimes(1);
        expect(screen.getByLabelText('Containers bought')).toBeEnabled();
        expect(screen.getByLabelText('Containers bought')).toHaveFocus();
    });
});

describe('Groceries tab: quantity edit', () => {
    const flourName = groceryLineName(flourLine);
    const qtyButton = (name: string) => screen.getByRole('button', { name: new RegExp(`^Edit quantity of ${name.replace(/[()]/g, '\\$&')}: `) });

    const openEditor = async (user: ReturnType<typeof userEvent.setup>, name: string, label: string) => {
        renderGroceries();
        await rowFor('Milk');
        await user.click(qtyButton(name));
        return screen.getByLabelText(label);
    };

    it('opens an editor on the current quantity, focused and selected', async () => {
        const user = userEvent.setup();
        const input = await openEditor(user, milkName, 'Containers') as HTMLInputElement;

        expect(input).toHaveValue('2');
        expect(input).toHaveFocus();
        expect(input.selectionEnd).toBe(1);
        expect(qtyButton(milkName)).toHaveAttribute('aria-expanded', 'true');
        ['Save', 'Cancel'].forEach(name => expect(button(name)).toHaveClass('min-h-12', 'min-w-12'));
    });

    it('saves qty alone, reloads, closes and returns focus', async () => {
        const user = userEvent.setup();
        const input = await openEditor(user, milkName, 'Containers');
        mockedGrocery.getGroceryItems.mockResolvedValue(
            fixtureList.map(line => (line.id === milkLine.id ? { ...milkLine, qty: 5, source: 'manual' } : line))
        );
        await user.clear(input);
        await user.type(input, ' 5 {Enter}');

        expect(mockedGrocery.updateGroceryItem.mock.calls).toEqual([[milkLine.id, { qty: 5 }]]);
        expect(await screen.findByText('5x')).toBeInTheDocument();
        expect(screen.queryByLabelText('Containers')).not.toBeInTheDocument();
        await waitFor(() => expect(qtyButton(milkName)).toHaveFocus());
    });

    it('never sends the unit of an ingredient line, which the label shows', async () => {
        const user = userEvent.setup();
        const input = await openEditor(user, flourName, 'Quantity (cup)');
        await user.clear(input);
        await user.type(input, '2.5');
        await user.click(button('Save'));

        expect(mockedGrocery.updateGroceryItem.mock.calls).toEqual([[flourLine.id, { qty: 2.5 }]]);
    });

    it('labels a count unit x, never ea', async () => {
        const user = userEvent.setup();
        expect(await openEditor(user, 'egg', 'Quantity (x)')).toHaveValue('3');
    });

    it.each(['', '   ', '0', '-1', 'abc', '1e999', '0x10', 'Infinity'])('refuses %j before any request', async value => {
        const user = userEvent.setup();
        const input = await openEditor(user, milkName, 'Containers');
        fireEvent.change(input, { target: { value } });
        await user.click(button('Save'));

        expect(screen.getByRole('alert')).toHaveTextContent('Enter a quantity above 0.');
        expect(input).toHaveAttribute('aria-invalid', 'true');
        expect(mockedGrocery.updateGroceryItem).not.toHaveBeenCalled();
        await user.type(input, '7');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('a failed PUT keeps the editor, its input and the error', async () => {
        const user = userEvent.setup();
        const input = await openEditor(user, milkName, 'Containers');
        mockedGrocery.updateGroceryItem.mockRejectedValueOnce(new Error('cannot save'));
        await user.clear(input);
        await user.type(input, '9');
        await user.click(button('Save'));

        expect(await screen.findByRole('alert')).toHaveTextContent('cannot save');
        expect(screen.getByLabelText('Containers')).toHaveValue('9');
        expect(button('Save')).toBeEnabled();
    });

    it('Escape and Cancel close it with no request and return focus', async () => {
        const user = userEvent.setup();
        await openEditor(user, milkName, 'Containers');
        await user.keyboard('{Escape}');
        expect(screen.queryByLabelText('Containers')).not.toBeInTheDocument();
        expect(qtyButton(milkName)).toHaveFocus();

        await user.click(qtyButton(milkName));
        await user.click(button('Cancel'));
        expect(screen.queryByLabelText('Containers')).not.toBeInTheDocument();
        expect(mockedGrocery.updateGroceryItem).not.toHaveBeenCalled();
    });

    it('locks the line\'s check-off while its editor is open, and only that one', async () => {
        const user = userEvent.setup();
        await openEditor(user, milkName, 'Containers');

        expect(button(`Check off ${milkName}`)).toBeDisabled();
        expect(button(`Check off ${breadName}`)).toBeEnabled();
        await user.click(button('Cancel'));
        expect(button(`Check off ${milkName}`)).toBeEnabled();
    });

    it('locks every row action while the save is in flight', async () => {
        const user = userEvent.setup();
        const input = await openEditor(user, milkName, 'Containers');
        const pending = createDeferred<GroceryListItem>();
        mockedGrocery.updateGroceryItem.mockReturnValueOnce(pending.promise);
        await user.click(button('Save'));

        screen.getAllByRole('button', { name: /^(Check off |Move |Delete |Edit quantity |Save|Cancel)/ })
            .forEach(rowButton => expect(rowButton).toBeDisabled());
        expect(input).toHaveAttribute('readonly');
        await act(async () => { pending.resolve(milkLine); });
        await waitFor(() => expect(button(`Delete ${milkName}`)).toBeEnabled());
    });

    it('a save leaves focus where the user moved it meanwhile', async () => {
        const user = userEvent.setup();
        await openEditor(user, milkName, 'Containers');
        const search = await screen.findByLabelText('Add an item');
        const pending = createDeferred<GroceryListItem>();
        mockedGrocery.updateGroceryItem.mockReturnValueOnce(pending.promise);
        await user.click(button('Save'));
        await user.click(search);
        await act(async () => { pending.resolve(milkLine); });

        await waitFor(() => expect(screen.queryByLabelText('Containers')).not.toBeInTheDocument());
        expect(button(`Delete ${milkName}`)).toBeEnabled();
        expect(search).toHaveFocus();
    });

    it('a deleted line comes back from Undo with its editor closed', async () => {
        const user = userEvent.setup();
        await openEditor(user, milkName, 'Containers');
        await user.click(button(`Delete ${milkName}`));
        await user.click(button('Undo'));

        expect(button(`Check off ${milkName}`)).toBeEnabled();
        expect(screen.queryByLabelText('Containers')).not.toBeInTheDocument();
    });
});

describe('Groceries tab: ingredient-line restock dialog', () => {
    const zetaFlour: Product = {
        id: 51, name: 'Zeta Flour', containerSize: 5, containerUnit: 'lbm', ingredient_id: 41,
        store_id: null, storeOrder: null
    };
    const alphaFlour: Product = {
        id: 52, name: 'Alpha Flour', containerSize: 2, containerUnit: 'lbm', ingredient_id: 41,
        store_id: null, storeOrder: null
    };
    const ryeFlour: Product = {
        id: 53, name: 'Rye Flour', containerSize: 1, containerUnit: 'ea', ingredient_id: 41,
        store_id: null, storeOrder: null
    };
    const restockCatalog: Product[] = [...catalogFixture, zetaFlour, alphaFlour];
    const flourName = groceryLineName(flourLine);
    const dialogName = `Stock ${flourName}`;
    const countError = 'Containers bought must be greater than 0.';

    beforeEach(() => {
        mockedProducts.getProducts.mockResolvedValue(restockCatalog);
    });

    const dialog = () => screen.getByRole('dialog', { name: dialogName });

    // Opens the flour line's dialog; with `waitForProducts`, also waits until
    // the picker lists the catalog.
    const openDialog = async (user: ReturnType<typeof userEvent.setup>, waitForProducts = true) => {
        renderGroceries();
        await rowFor('flour');
        await user.click(button(`Check off ${flourName}`));
        if (waitForProducts) {
            await within(dialog()).findByRole('button', { name: productLabel(zetaFlour) });
        }
        return dialog();
    };

    const setCount = async (user: ReturnType<typeof userEvent.setup>, value: string) => {
        const input = within(dialog()).getByLabelText('Containers bought');
        await user.clear(input);
        if (value) await user.type(input, value);
    };

    const openCreateForm = async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(within(dialog()).getByRole('button', { name: 'New product' }));
        const form = dialog().querySelector('form');
        if (!form) throw new Error('No create form');
        return form;
    };

    it('opens a dialog named after the line and sends no PUT', async () => {
        const user = userEvent.setup();
        const opened = await openDialog(user);

        expect(opened).toHaveAttribute('aria-modal', 'true');
        expect(mockedGrocery.updateGroceryItem).not.toHaveBeenCalled();
    });

    it('lists the Products linked to the line\'s ingredient first', async () => {
        const user = userEvent.setup();
        const opened = await openDialog(user);

        const names = within(opened).getAllByRole('listitem').map(item => item.textContent);
        expect(names.slice(0, 2)).toEqual([productLabel(alphaFlour), productLabel(zetaFlour)]);
        expect(names.indexOf(productLabel(zetaFlour))).toBeLessThan(names.indexOf(productLabel(bread)));
    });

    it('stocks a picked Product with the container count, closes, refetches and says so', async () => {
        const user = userEvent.setup();
        const opened = await openDialog(user);
        mockedGrocery.getGroceryItems.mockResolvedValue(fixtureList.filter(line => line.id !== flourLine.id));

        await setCount(user, '2');
        await user.click(within(opened).getByRole('button', { name: productLabel(zetaFlour) }));

        expect(mockedGrocery.updateGroceryItem).toHaveBeenCalledWith(
            flourLine.id, { checked: true, restock_product_id: zetaFlour.id, restockQty: 2 }
        );
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2));
        const status = screen.getByRole('status');
        expect(await within(status).findByText(`Checked off ${flourName} · added to pantry`)).toBeInTheDocument();
    });

    it('"Check off only" checks the line off with no restock and plain status text', async () => {
        const user = userEvent.setup();
        const opened = await openDialog(user);

        await user.click(within(opened).getByRole('button', { name: 'Check off only' }));

        expect(mockedGrocery.updateGroceryItem).toHaveBeenCalledWith(flourLine.id, { checked: true });
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        const status = screen.getByRole('status');
        expect(await within(status).findByText(`Checked off ${flourName}`)).toBeInTheDocument();
        expect(within(status).queryByText(/added to pantry/)).not.toBeInTheDocument();
    });

    it.each([
        ['Cancel', async (user: ReturnType<typeof userEvent.setup>) => {
            await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
        }],
        ['Escape', async (user: ReturnType<typeof userEvent.setup>) => {
            await user.keyboard('{Escape}');
        }],
        ['a backdrop click', async (user: ReturnType<typeof userEvent.setup>) => {
            await user.click(screen.getByTestId('restock-dialog-backdrop'));
        }]
    ])('%s closes the dialog with no PUT and returns focus to the check-off button', async (_name, close) => {
        const user = userEvent.setup();
        await openDialog(user);

        await close(user);

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(mockedGrocery.updateGroceryItem).not.toHaveBeenCalled();
        expect(button(`Check off ${flourName}`)).toHaveFocus();
    });

    it('a click inside the panel does not close it', async () => {
        const user = userEvent.setup();
        const opened = await openDialog(user);

        await user.click(within(opened).getByRole('heading', { name: dialogName }));

        expect(dialog()).toBeInTheDocument();
    });

    it.each([['blank', ''], ['zero', '0']])('a %s count shows an error and sends nothing on a product tap', async (_name, value) => {
        const user = userEvent.setup();
        const opened = await openDialog(user);

        await setCount(user, value);
        await user.click(within(opened).getByRole('button', { name: productLabel(zetaFlour) }));

        expect(within(opened).getByText(countError)).toBeInTheDocument();
        expect(mockedGrocery.updateGroceryItem).not.toHaveBeenCalled();
    });

    it('a blank count shows an error and sends nothing on the create form\'s Save', async () => {
        const user = userEvent.setup();
        const opened = await openDialog(user);

        await setCount(user, '');
        const form = await openCreateForm(user);
        await user.type(within(form).getByLabelText('Product Name'), 'Rye Flour');
        await user.click(within(form).getByRole('button', { name: 'Save' }));

        expect(within(opened).getByText(countError)).toBeInTheDocument();
        expect(mockedProducts.createProduct).not.toHaveBeenCalled();
        expect(mockedGrocery.updateGroceryItem).not.toHaveBeenCalled();
    });

    it('disables every button in the dialog and ignores Escape while the PUT is in flight', async () => {
        const user = userEvent.setup();
        const opened = await openDialog(user);
        const pending = createDeferred<GroceryListItem>();
        mockedGrocery.updateGroceryItem.mockReturnValueOnce(pending.promise);

        await user.click(within(opened).getByRole('button', { name: productLabel(zetaFlour) }));

        const dialogButtons = within(opened).getAllByRole('button');
        expect(dialogButtons.length).toBeGreaterThan(3);
        dialogButtons.forEach(dialogButton => expect(dialogButton).toBeDisabled());
        await user.keyboard('{Escape}');
        expect(dialog()).toBeInTheDocument();

        await act(async () => { pending.resolve({ ...flourLine, checked: true }); });
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('a failed PUT keeps the dialog open with the error inside it', async () => {
        mockedGrocery.updateGroceryItem.mockRejectedValueOnce(new Error('cannot stock'));
        const user = userEvent.setup();
        const opened = await openDialog(user);

        await user.click(within(opened).getByRole('button', { name: productLabel(zetaFlour) }));

        expect(await within(opened).findByText(/cannot stock/)).toBeInTheDocument();
        expect(dialog()).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    });

    it('shows "Loading products…" while the catalog loads, and "Check off only" still works', async () => {
        const pending = createDeferred<Product[]>();
        mockedProducts.getProducts.mockReturnValueOnce(pending.promise);
        const user = userEvent.setup();
        const opened = await openDialog(user, false);

        expect(within(opened).getByText('Loading products…')).toBeInTheDocument();
        await user.click(within(opened).getByRole('button', { name: 'Check off only' }));

        expect(mockedGrocery.updateGroceryItem).toHaveBeenCalledWith(flourLine.id, { checked: true });
        await act(async () => { pending.resolve(restockCatalog); });
    });

    it('shows "Couldn\'t load products." with a Retry that reloads and then lists them', async () => {
        mockedProducts.getProducts.mockRejectedValueOnce(new Error('catalog down'));
        const user = userEvent.setup();
        renderGroceries();
        expect(await screen.findByText("Couldn't load products and ingredients.")).toBeInTheDocument();
        await user.click(button(`Check off ${flourName}`));
        const opened = dialog();

        expect(within(opened).getByText("Couldn't load products.")).toBeInTheDocument();
        const retry = within(opened).getByRole('button', { name: 'Retry' });
        expect(retry).toHaveClass('min-h-12');
        await user.click(retry);

        expect(mockedProducts.getProducts).toHaveBeenCalledTimes(2);
        expect(await within(opened).findByRole('button', { name: productLabel(zetaFlour) })).toBeInTheDocument();
    });

    it('gives "Check off only" and Cancel a 48px touch target', async () => {
        const user = userEvent.setup();
        const opened = await openDialog(user);

        expect(within(opened).getByRole('button', { name: 'Check off only' })).toHaveClass('min-h-12');
        expect(within(opened).getByRole('button', { name: 'Cancel' })).toHaveClass('min-h-12');
    });

    it('"New product" creates a Product linked to the ingredient, reloads the catalog and stocks it', async () => {
        mockedProducts.createProduct.mockResolvedValueOnce(ryeFlour);
        const user = userEvent.setup();
        const opened = await openDialog(user);

        const form = await openCreateForm(user);
        expect(within(opened).queryByText('Pantry Entry')).not.toBeInTheDocument();
        expect(opened.querySelector('#ingredient-choice')).toBeNull();
        await user.type(within(form).getByLabelText('Product Name'), 'Rye Flour');
        await user.click(within(form).getByRole('button', { name: 'Save' }));

        await waitFor(() => expect(mockedGrocery.updateGroceryItem).toHaveBeenCalledWith(
            flourLine.id, { checked: true, restock_product_id: ryeFlour.id, restockQty: 1 }
        ));
        expect(mockedProducts.createProduct).toHaveBeenCalledWith({
            name: 'Rye Flour', containerSize: 1, containerUnit: 'ea', ingredient_id: flour.id
        });
        expect(mockedProducts.getProducts).toHaveBeenCalledTimes(2);
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('the create form\'s own Cancel returns to the picker with no PUT', async () => {
        const user = userEvent.setup();
        const opened = await openDialog(user);

        const form = await openCreateForm(user);
        await user.click(within(form).getByRole('button', { name: 'Cancel' }));

        expect(dialog()).toBeInTheDocument();
        expect(opened.querySelector('form')).toBeNull();
        expect(within(opened).getByRole('button', { name: 'New product' })).toBeInTheDocument();
        expect(mockedGrocery.updateGroceryItem).not.toHaveBeenCalled();
    });

    it('the create form\'s same-name "Use" stocks that Product with the default count', async () => {
        const user = userEvent.setup();
        await openDialog(user);

        const form = await openCreateForm(user);
        await user.type(within(form).getByLabelText('Product Name'), 'Alpha Flour');
        await user.click(within(form).getByRole('button', { name: `Use ${productLabel(alphaFlour)}` }));

        expect(mockedGrocery.updateGroceryItem).toHaveBeenCalledWith(
            flourLine.id, { checked: true, restock_product_id: alphaFlour.id, restockQty: 1 }
        );
        expect(mockedProducts.createProduct).not.toHaveBeenCalled();
    });

    it('a failed product POST shows the error and stays on the form', async () => {
        mockedProducts.createProduct.mockRejectedValueOnce(new Error('name taken'));
        const user = userEvent.setup();
        const opened = await openDialog(user);

        const form = await openCreateForm(user);
        await user.type(within(form).getByLabelText('Product Name'), 'Rye Flour');
        await user.click(within(form).getByRole('button', { name: 'Save' }));

        expect(await within(opened).findByText('Could not create product: name taken')).toBeInTheDocument();
        expect(opened.querySelector('form')).not.toBeNull();
        expect(mockedGrocery.updateGroceryItem).not.toHaveBeenCalled();
    });

    it('a failed PUT after a created Product says so and returns to the picker listing it', async () => {
        mockedProducts.getProducts
            .mockResolvedValueOnce(restockCatalog)
            .mockResolvedValueOnce([...restockCatalog, ryeFlour]);
        mockedProducts.createProduct.mockResolvedValueOnce(ryeFlour);
        mockedGrocery.updateGroceryItem.mockRejectedValueOnce(new Error('cannot stock'));
        const user = userEvent.setup();
        const opened = await openDialog(user);

        const form = await openCreateForm(user);
        await user.type(within(form).getByLabelText('Product Name'), 'Rye Flour');
        await user.click(within(form).getByRole('button', { name: 'Save' }));

        expect(
            await within(opened).findByText('Product was created; check-off failed: cannot stock')
        ).toBeInTheDocument();
        expect(opened.querySelector('form')).toBeNull();
        expect(within(opened).getByRole('button', { name: productLabel(ryeFlour) })).toBeInTheDocument();
    });
});

describe('Groceries tab: manual add', () => {
    // Unlisted ingredients: sugar has no massUnit, rice has one.
    const sugar: Ingredient = { id: 43, name: 'sugar' };
    const rice: Ingredient = { id: 44, name: 'rice', massUnit: 'lbm' };
    const butterName = productLabel(butter);

    beforeEach(() => {
        mockedProducts.getProducts.mockResolvedValue(catalogFixture);
        mockedIngredients.getIngredients.mockResolvedValue([flour, egg, sugar, rice]);
    });

    const addInput = () => screen.findByLabelText('Add an item');
    const matchButtons = () => within(screen.getByRole('list', { name: 'Matches' })).getAllByRole('button');
    const matchNames = () => matchButtons().map(match => match.textContent);

    const pick = async (user: ReturnType<typeof userEvent.setup>, search: string, label: string) => {
        await user.type(await addInput(), search);
        const match = matchButtons().find(candidate => candidate.textContent?.startsWith(label));
        if (!match) throw new Error(`No match for ${label}`);
        await user.click(match);
    };

    it('lists unlisted products and ingredients matching the search, each labelled with its kind', async () => {
        const user = userEvent.setup();
        renderGroceries();

        await user.type(await addInput(), 'R');

        // Bread and flour match but are on the list, so they are hidden (DD-19).
        expect(matchNames()).toEqual([`${butterName} Product`, 'rice Ingredient', 'sugar Ingredient']);
    });

    it('offers a line\'s item again once that line is checked off and the list reloads', async () => {
        const user = userEvent.setup();
        renderGroceries();
        await rowFor('Milk');
        await user.type(await addInput(), 'milk');
        expect(screen.queryByRole('list', { name: 'Matches' })).not.toBeInTheDocument();
        expect(screen.getByText('No matches.')).toBeInTheDocument();
        mockedGrocery.getGroceryItems.mockResolvedValue(fixtureList.filter(line => line.id !== milkLine.id));

        await user.click(button(`Check off ${milkName}`));

        await waitFor(() => expect(matchNames()).toEqual([`${milkName} Product`]));
    });

    it.each([
        ['only the Product', 'product', 'Ingredient'],
        ['only the Ingredient', 'ingredient', 'Product']
    ])('keys the exclusion on the id per kind when %s with a shared id is listed', async (_case, listedKind, shownKind) => {
        const tofuProduct: Product = { id: 50, name: 'Tofu', containerSize: 14, containerUnit: 'ozm', store_id: null, storeOrder: null };
        const tofuIngredient: Ingredient = { id: 50, name: 'tofu' };
        mockedProducts.getProducts.mockResolvedValue([tofuProduct]);
        mockedIngredients.getIngredients.mockResolvedValue([tofuIngredient]);
        mockedGrocery.getGroceryItems.mockResolvedValue([
            listedKind === 'product' ? productLine(60, tofuProduct, 1) : ingredientLine(60, tofuIngredient, 1, 'g')
        ]);
        const user = userEvent.setup();
        renderGroceries();

        await user.type(await addInput(), 'tofu');

        expect(matchButtons()).toHaveLength(1);
        expect(matchNames()[0]).toMatch(new RegExp(`${shownKind}$`));
    });

    it('adds a product with a container count and no unit, refetches and clears the search', async () => {
        const user = userEvent.setup();
        renderGroceries();
        await pick(user, 'butter', butterName);

        const qtyInput = screen.getByLabelText('Containers');
        expect(qtyInput).toHaveValue('1');
        expect(screen.queryByLabelText('Unit')).not.toBeInTheDocument();
        await user.click(button('Add'));

        expect(mockedGrocery.createGroceryItem).toHaveBeenCalledTimes(1);
        expect(mockedGrocery.createGroceryItem.mock.calls[0][0]).toStrictEqual({ product_id: butter.id, qty: 1 });
        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2));
        expect(await addInput()).toHaveValue('');
        expect(screen.queryByLabelText('Containers')).not.toBeInTheDocument();
    });

    it('offers the line unit vocabulary for an ingredient, showing ea as x, defaulting to g', async () => {
        const user = userEvent.setup();
        renderGroceries();
        await pick(user, 'sugar', 'sugar');

        const unitSelect = screen.getByLabelText('Unit');
        expect(unitSelect).toHaveValue('g');
        const options = within(unitSelect).getAllByRole('option') as HTMLOptionElement[];
        expect(options.map(option => option.value)).toEqual([...ingredientLineUnitOptions]);
        expect(options.find(option => option.value === 'ea')?.textContent).toBe('x');
        expect(screen.getByLabelText('Quantity')).toHaveValue('1');
    });

    it('defaults the unit to the ingredient\'s massUnit and posts qty as a number', async () => {
        const user = userEvent.setup();
        renderGroceries();
        await pick(user, 'rice', 'rice');

        expect(screen.getByLabelText('Unit')).toHaveValue('lbm');
        const qtyInput = screen.getByLabelText('Quantity');
        await user.clear(qtyInput);
        await user.type(qtyInput, '2.5');
        await user.selectOptions(screen.getByLabelText('Unit'), 'cup');
        await user.click(button('Add'));

        expect(mockedGrocery.createGroceryItem.mock.calls[0][0]).toStrictEqual({ ingredient_id: rice.id, qty: 2.5, unit: 'cup' });
    });

    it.each(['0', '-1', '', 'abc', '1e999', '0x10'])('rejects the quantity %j and posts nothing', async (qty) => {
        const user = userEvent.setup();
        renderGroceries();
        await pick(user, 'butter', butterName);

        const qtyInput = screen.getByLabelText('Containers');
        await user.clear(qtyInput);
        if (qty) await user.type(qtyInput, qty);
        await user.click(button('Add'));

        expect(await screen.findByText('Enter a quantity above 0.')).toBeInTheDocument();
        expect(mockedGrocery.createGroceryItem).not.toHaveBeenCalled();
    });

    it('drops a pick whose item a reload lists, so Add never posts it', async () => {
        const user = userEvent.setup();
        renderGroceries();
        await pick(user, 'butter', butterName);
        expect(screen.getByLabelText('Containers')).toBeInTheDocument();
        mockedGrocery.getGroceryItems.mockResolvedValue([...fixtureList, productLine(8, butter, 1)]);

        await user.click(button(`Check off ${milkName}`));

        await waitFor(() => expect(screen.queryByLabelText('Containers')).not.toBeInTheDocument());
        expect(screen.getByText('No matches.')).toBeInTheDocument();
        expect(mockedGrocery.createGroceryItem).not.toHaveBeenCalled();
    });

    it('locks the inputs while the add is pending', async () => {
        const pending = createDeferred<GroceryListItem>();
        mockedGrocery.createGroceryItem.mockReturnValueOnce(pending.promise);
        const user = userEvent.setup();
        renderGroceries();
        await pick(user, 'sugar', 'sugar');

        await user.click(button('Add'));

        expect(screen.getByLabelText('Add an item')).toBeDisabled();
        expect(screen.getByLabelText('Quantity')).toBeDisabled();
        expect(screen.getByLabelText('Unit')).toBeDisabled();
        await act(async () => { pending.resolve(ingredientLine(7, sugar, 1, 'g')); });
        await waitFor(() => expect(screen.getByLabelText('Add an item')).toBeEnabled());
    });

    it('keeps the store filter after an add', async () => {
        const user = userEvent.setup();
        renderGroceries();
        const group = await screen.findByRole('group', { name: 'Filter by store' });
        await user.click(within(group).getByRole('button', { name: 'Aldi' }));
        await pick(user, 'butter', butterName);

        await user.click(button('Add'));

        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2));
        expect(within(group).getByRole('button', { name: 'Aldi' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('shows the backend message on a failed add and keeps the form values', async () => {
        mockedGrocery.createGroceryItem.mockRejectedValueOnce(new Error('add refused'));
        const user = userEvent.setup();
        renderGroceries();
        await pick(user, 'butter', butterName);
        const qtyInput = screen.getByLabelText('Containers');
        await user.clear(qtyInput);
        await user.type(qtyInput, '3');

        await user.click(button('Add'));

        expect(await screen.findByText(/add refused/)).toBeInTheDocument();
        expect(screen.getByLabelText('Containers')).toHaveValue('3');
        expect(await addInput()).not.toHaveValue('');
        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(1);
    });

    it('shows at most 8 matches', async () => {
        const teas = Array.from({ length: 10 }, (_unused, index): Product => ({
            id: 200 + index, name: `Tea ${index}`, containerSize: 20, containerUnit: 'ea', store_id: null, storeOrder: null
        }));
        mockedProducts.getProducts.mockResolvedValue(teas);
        const user = userEvent.setup();
        renderGroceries();

        await user.type(await addInput(), 'tea');

        expect(matchButtons()).toHaveLength(8);
    });

    it('submits on Enter in the qty input with the same body, then moves focus off the form', async () => {
        const user = userEvent.setup();
        renderGroceries();
        const searchInput = await addInput();
        await pick(user, 'butter', butterName);
        const qtyInput = screen.getByLabelText('Containers');
        await user.click(qtyInput);
        expect(qtyInput).toHaveFocus();

        await user.keyboard('{Enter}');

        await waitFor(() => expect(mockedGrocery.createGroceryItem).toHaveBeenCalledTimes(1));
        expect(mockedGrocery.createGroceryItem.mock.calls[0][0]).toStrictEqual({ product_id: butter.id, qty: 1 });
        await waitFor(() => expect(searchInput).toHaveValue(''));
        expect(searchInput).not.toHaveFocus();
        expect(qtyInput).not.toHaveFocus();
    });

    it('disables Add while the add is pending, so a second tap posts nothing', async () => {
        const pending = createDeferred<GroceryListItem>();
        mockedGrocery.createGroceryItem.mockReturnValueOnce(pending.promise);
        const user = userEvent.setup();
        renderGroceries();
        await pick(user, 'butter', butterName);

        await user.click(button('Add'));
        expect(button('Add')).toBeDisabled();
        fireEvent.click(button('Add'));
        expect(mockedGrocery.createGroceryItem).toHaveBeenCalledTimes(1);

        await act(async () => { pending.resolve(productLine(7, butter, 1)); });
        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2));
    });

    it.each([
        ['getProducts', () => mockedProducts.getProducts.mockRejectedValueOnce(new Error('catalog down'))],
        ['getIngredients', () => mockedIngredients.getIngredients.mockRejectedValueOnce(new Error('catalog down'))]
    ])('renders no add form while %s has failed, and the form after Retry', async (_name, failOnce) => {
        failOnce();
        const user = userEvent.setup();
        renderGroceries();

        expect(await screen.findByText("Couldn't load products and ingredients.")).toBeInTheDocument();
        await rowFor('Milk');
        expect(screen.queryByLabelText('Add an item')).not.toBeInTheDocument();

        await user.click(button('Retry'));

        expect(await addInput()).toBeInTheDocument();
        expect(screen.queryByText("Couldn't load products and ingredients.")).not.toBeInTheDocument();
    });
});

const COVERED = { coversFrom: `${new Date().getFullYear()}-01-10`, coversTo: `${new Date().getFullYear()}-01-16` };
const COVERED_TEXT = 'Jan 10–16';

describe('Groceries tab: generate notices', () => {
    const REGION = { name: 'Grocery list generated' };
    const notices = () => screen.findByRole('region', REGION);

    const emptyResult: GroceryGenerateResult = { ...emptyGenerateResult, ...COVERED };

    // Milk (line 1) is listed as a manual line the plan needs more of; egg has
    // no conversion; Eggs (line 3) was checked off and generate put it back.
    const manualMilkLine: GroceryListItem = { ...milkLine, source: 'manual' };
    const fullResult: GroceryGenerateResult = {
        ...emptyResult,
        lines: [eggsLine],
        manualConflicts: [{
            grocery_item_id: 1, product_id: 11, ingredient_id: null, qty: 2, neededQty: 3, unit: null
        }],
        unresolved: [{ ingredient_id: 42, recipe_id: 7, qty: 2, unit: 'cup', reason: 'no density for cup' }],
        sufficient: false,
        reset: [3]
    };

    beforeEach(() => {
        mockedGrocery.getGroceryItems.mockResolvedValue(
            fixtureList.map(line => (line.id === manualMilkLine.id ? manualMilkLine : line))
        );
        mockedProducts.getProducts.mockResolvedValue(catalogFixture);
        mockedIngredients.getIngredients.mockResolvedValue([flour, egg]);
    });

    it('shows no notices region without a generate result', async () => {
        renderGroceries();

        await listRows();
        expect(screen.queryByRole('region', REGION)).not.toBeInTheDocument();
    });

    it('lists conflicts, unresolved ingredients, reset lines and written lines', async () => {
        renderGroceries({ generateResult: fullResult });

        const region = await notices();
        expect(within(region).getByText(`${milkName}: you set 2x, the plan needs 3x`)).toBeInTheDocument();
        expect(within(region).getByText('egg: no density for cup')).toBeInTheDocument();
        expect(within(region).getByText(`Back on the list: ${eggsName}`)).toBeInTheDocument();
        expect(within(region).getByText('Grocery list updated: 1 line added or updated.')).toBeInTheDocument();
        expect(within(region).queryByText(/^Nothing/)).not.toBeInTheDocument();
    });

    it('shows an ingredient conflict with its unit', async () => {
        renderGroceries({
            generateResult: {
                ...emptyResult,
                manualConflicts: [{
                    grocery_item_id: 5, product_id: null, ingredient_id: 41, qty: 2, neededQty: 3.5, unit: 'cup'
                }]
            }
        });

        expect(within(await notices()).getByText('flour: you set 2 cups, the plan needs 3.5 cups')).toBeInTheDocument();
    });

    it('says there is nothing to buy, and for which days, only over an empty list', async () => {
        mockedGrocery.getGroceryItems.mockResolvedValue([]);
        renderGroceries({ generateResult: { ...emptyResult, sufficient: true } });

        expect(within(await notices()).getByText(`Nothing to buy for the meals of ${COVERED_TEXT}.`)).toBeInTheDocument();
    });

    it('says there is nothing more to add above lines still to buy', async () => {
        renderGroceries({ generateResult: { ...emptyResult, sufficient: true } });

        const region = await notices();
        expect(within(region).getByText(`Nothing more to add for the meals of ${COVERED_TEXT}.`)).toBeInTheDocument();
        expect(within(region).queryByText(/Nothing to buy/)).not.toBeInTheDocument();
    });

    it('names lines taken off, lowered, and kept though nothing needs them', async () => {
        const user = userEvent.setup();
        renderGroceries({
            generateResult: {
                ...emptyResult,
                removed: [eggsLine, breadLine],
                lowered: [{ line: ingredientLine(5, flour, 200, 'g'), previousQty: 400 }],
                notNeeded: [manualMilkLine]
            }
        });

        const region = await notices();
        expect(within(region).getByText(`For the meals of ${COVERED_TEXT}:`)).toBeInTheDocument();
        expect(within(region).getByText(`Taken off, no longer needed: ${eggsName} (1x), ${groceryLineName(breadLine)} (1x)`))
            .toBeInTheDocument();
        expect(within(region).getByText('Lowered: flour from 400 g to 200 g')).toBeInTheDocument();
        expect(within(region).getByText(/^No planned meal needs these/)).toHaveTextContent(`so they stay: ${milkName} (2x)`);

        await user.click(button(`Delete ${milkName}`));
        expect(within(region).queryByText(/^No planned meal needs these/)).not.toBeInTheDocument();
    });

    it('folds a list of more than eight items and shows its count', async () => {
        const removed = Array.from({ length: 9 }, (_, index) => productLine(50 + index, { ...eggs, name: `Tin ${index}` }, 2));
        renderGroceries({ generateResult: { ...emptyResult, removed } });

        const summary = within(await notices()).getByText('Taken off, no longer needed: 9 items');
        expect(summary.closest('details')).not.toHaveAttribute('open');
        expect(within(summary.closest('details')!).getAllByRole('listitem', { hidden: true })).toHaveLength(9);
    });

    describe('substitutes in the pantry', () => {
        const oil = { ...flour, id: 90, name: 'oil' };
        const swap = {
            recipe_id: 7, recipeTitle: 'Cake', qty: 100, unit: 'g',
            substitute: oil, substituteQty: 75, substituteUnit: 'mL', times: 1
        };
        const flourLine = ingredientLine(5, flour, 100, 'g');
        const advised = { ...emptyResult, substitutes: [{ ingredient: flour, swaps: [swap], buyNone: true }] };
        const TEXT = 'You have oil, which can replace the flour in Cake (75 mL for 100 g). '
            + 'Then you need not buy flour for these meals.';

        it('names one until its ingredient is off the list, and reads it out with the notice', async () => {
            const user = userEvent.setup();
            mockedGrocery.getGroceryItems.mockResolvedValue([milkLine, flourLine]);
            renderGroceries({ generateResult: advised });

            const region = await notices();
            expect(within(region).getByText(TEXT)).toBeInTheDocument();
            expect(region).toHaveAccessibleDescription(/You have oil, which can replace/);
            expect(within(region).getAllByRole('button')).toHaveLength(1); // Dismiss only

            await user.click(button('Delete flour'));
            expect(within(region).queryByText(TEXT)).not.toBeInTheDocument();
            await user.click(button('Undo'));
            expect(within(region).getByText(TEXT)).toBeInTheDocument();
        });

        it('counts a line for a Product of the ingredient', async () => {
            mockedGrocery.getGroceryItems.mockResolvedValue([productLine(8, { ...eggs, ingredient_id: flour.id }, 1)]);
            renderGroceries({ generateResult: advised });
            expect(within(await notices()).getByText(TEXT)).toBeInTheDocument();
        });

        it('folds more than two', async () => {
            const names = ['rye', 'spelt', 'oats'].map((name, index) => ({ ...flour, id: 60 + index, name }));
            mockedGrocery.getGroceryItems.mockResolvedValue(
                names.map((ingredient, index) => ingredientLine(20 + index, ingredient, 100, 'g'))
            );
            const substitutes = names.map(ingredient => ({ ingredient, swaps: [swap], buyNone: false }));
            renderGroceries({ generateResult: { ...emptyResult, substitutes } });

            const summary = within(await notices()).getByText('You have a substitute at home: 3 items');
            expect(summary.closest('details')).not.toHaveAttribute('open');
            expect(within(summary.closest('details')!).getAllByRole('listitem', { hidden: true })).toHaveLength(3);
        });
    });

    it('says in words when meals before the generated week were counted', async () => {
        const dayKey = (days: number) => toDateKey(addDays(startOfWeek(new Date()), days));
        const { unmount } = renderGroceries({
            generateResult: { ...emptyResult, coversFrom: dayKey(6), coversTo: dayKey(13) }
        });
        expect(within(await notices()).getByText(/, including what is left of this week:$/)).toBeInTheDocument();
        unmount();

        renderGroceries({ generateResult: { ...emptyResult, coversFrom: dayKey(8), coversTo: dayKey(20) } });
        expect(within(await notices()).getByText(/, including meals planned before that week:$/)).toBeInTheDocument();
    });

    it('takes the focus once per result, and gives it to the heading on Dismiss', async () => {
        const user = userEvent.setup();
        const generateResult = { ...emptyResult, sufficient: true };
        const { unmount } = renderGroceries({ generateResult });
        const region = await notices();
        await waitFor(() => expect(region).toHaveFocus());
        expect(region).toHaveAccessibleDescription(/^Nothing more to add/);

        await user.click(button('Dismiss'));
        expect(screen.getByRole('heading', { name: 'Grocery List' })).toHaveFocus();
        unmount();

        renderGroceries({ generateResult });
        await listRows();
        expect(await notices()).not.toHaveFocus();
    });

    it('says so when a line is checked off that is no longer on the list', async () => {
        const user = userEvent.setup();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        renderGroceries();
        await rowFor('Milk');
        mockedGrocery.updateGroceryItem.mockRejectedValueOnce(new APIError('Grocery item not found.', 404));
        mockedGrocery.getGroceryItems.mockResolvedValue([breadLine]);

        await user.click(button(`Check off ${milkName}`));

        expect(await screen.findByText(`${milkName} is no longer on the list.`)).toBeInTheDocument();
        expect(screen.queryByText(milkName)).not.toBeInTheDocument();
    });

    it('counts the written lines in the plural', async () => {
        renderGroceries({ generateResult: { ...emptyResult, lines: [milkLine, breadLine] } });

        const region = await notices();
        expect(within(region).getByText('Grocery list updated: 2 lines added or updated.')).toBeInTheDocument();
        expect(within(region).queryByText(/Back on the list/)).not.toBeInTheDocument();
    });

    it('names a reset line from the result even when the refetched list lacks it', async () => {
        mockedGrocery.getGroceryItems.mockResolvedValue([milkLine, breadLine]);
        renderGroceries({ generateResult: { ...emptyResult, lines: [eggsLine], reset: [3, 3] } });

        expect(within(await notices()).getByText(`Back on the list: ${eggsName}`)).toBeInTheDocument();
    });

    it('names a conflict from the catalog when its line is not loaded', async () => {
        mockedGrocery.getGroceryItems.mockResolvedValue([breadLine]);
        renderGroceries({ generateResult: fullResult });

        expect(within(await notices()).getByText(`${milkName}: you set 2x, the plan needs 3x`)).toBeInTheDocument();
    });

    it('names an ingredient conflict from the catalog when its line is not loaded', async () => {
        renderGroceries({
            generateResult: {
                ...emptyResult,
                manualConflicts: [{
                    grocery_item_id: 99, product_id: null, ingredient_id: 41, qty: 2, neededQty: 3.5, unit: 'cup'
                }]
            }
        });

        expect(within(await notices()).getByText('flour: you set 2 cups, the plan needs 3.5 cups')).toBeInTheDocument();
    });

    it('falls back to "Item #<id>" for a conflict that resolves nowhere', async () => {
        renderGroceries({
            generateResult: {
                ...emptyResult,
                manualConflicts: [{
                    grocery_item_id: 99, product_id: 98, ingredient_id: null, qty: 1, neededQty: 2, unit: null
                }]
            }
        });

        expect(within(await notices()).getByText('Item #99: you set 1x, the plan needs 2x')).toBeInTheDocument();
    });

    it('falls back to "Ingredient #<id>" for an unknown unresolved ingredient', async () => {
        renderGroceries({
            generateResult: {
                ...emptyResult,
                unresolved: [{ ingredient_id: 77, recipe_id: null, qty: null, unit: null, reason: 'no unit' }]
            }
        });

        expect(within(await notices()).getByText('Ingredient #77: no unit')).toBeInTheDocument();
    });

    it('calls onDismissGenerateResult from the Dismiss button', async () => {
        const user = userEvent.setup();
        const onDismissGenerateResult = vi.fn();
        renderGroceries({ generateResult: fullResult, onDismissGenerateResult });

        await user.click(within(await notices()).getByRole('button', { name: 'Dismiss' }));

        expect(onDismissGenerateResult).toHaveBeenCalledTimes(1);
    });

    // DD-34: names never flash from a fallback to the real name.
    it('waits for the first list and catalog loads before showing the notices', async () => {
        const listDeferred = createDeferred<GroceryListItem[]>();
        const productsDeferred = createDeferred<Product[]>();
        mockedGrocery.getGroceryItems.mockReturnValueOnce(listDeferred.promise);
        mockedProducts.getProducts.mockReturnValueOnce(productsDeferred.promise);
        renderGroceries({
            generateResult: {
                ...fullResult,
                manualConflicts: [{
                    grocery_item_id: 99, product_id: 11, ingredient_id: null, qty: 2, neededQty: 3, unit: null
                }]
            }
        });

        expect(screen.queryByRole('region', REGION)).not.toBeInTheDocument();
        expect(screen.queryByText(/Item #|Ingredient #/)).not.toBeInTheDocument();

        await act(async () => { listDeferred.resolve(fixtureList); });
        await listRows();
        expect(screen.queryByRole('region', REGION)).not.toBeInTheDocument();
        expect(screen.queryByText(/Item #|Ingredient #/)).not.toBeInTheDocument();

        await act(async () => { productsDeferred.resolve(catalogFixture); });

        const region = await notices();
        expect(within(region).getByText(`${milkName}: you set 2x, the plan needs 3x`)).toBeInTheDocument();
        expect(within(region).getByText('egg: no density for cup')).toBeInTheDocument();
        expect(screen.queryByText(/Item #|Ingredient #/)).not.toBeInTheDocument();
    });

    it('shows the notices with fallback names when the first catalog load fails', async () => {
        mockedProducts.getProducts.mockRejectedValueOnce(new Error('catalog down'));
        renderGroceries({ generateResult: { ...emptyResult, unresolved: fullResult.unresolved } });

        expect(within(await notices()).getByText('Ingredient #42: no density for cup')).toBeInTheDocument();
        expect(screen.getByText("Couldn't load products and ingredients.")).toBeInTheDocument();
    });

    // DD-39 (overturned at review): a new result while mounted reloads the list.
    describe('reloading the list for a new result', () => {
        const sugar: Ingredient = { id: 43, name: 'sugar' };
        const sugarLine = ingredientLine(7, sugar, 1, 'cup');
        const renderWith = (generateResult: GroceryGenerateResult | null) => (
            <Groceries generateResult={generateResult} onDismissGenerateResult={vi.fn()} />
        );

        it('reloads the list when a new result arrives while mounted', async () => {
            const { rerender } = render(renderWith(null));
            await listRows();
            expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(1);

            mockedGrocery.getGroceryItems.mockResolvedValue([...fixtureList, sugarLine]);
            rerender(renderWith({ ...emptyResult, lines: [sugarLine] }));

            const list = screen.getByRole('list', { name: 'Grocery items' });
            expect(await within(list).findByText('sugar')).toBeInTheDocument();
            expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2);
            expect(mockedProducts.getProducts).toHaveBeenCalledTimes(1);
        });

        it('loads the list once when mounted with a result already set', async () => {
            render(renderWith(fullResult));
            await notices();
            await listRows();

            expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(1);
        });

        it('does not reload the list when the result is dismissed', async () => {
            const { rerender } = render(renderWith(fullResult));
            await notices();
            await listRows();

            rerender(renderWith(null));
            await waitFor(() => expect(screen.queryByRole('region', REGION)).not.toBeInTheDocument());
            await listRows();

            expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(1);
        });
    });

    it('keeps the notices on the initial-load error view', async () => {
        mockedGrocery.getGroceryItems.mockRejectedValueOnce(new Error('list down'));
        renderGroceries({ generateResult: fullResult });

        const region = await notices();
        expect(within(region).getByText(`Back on the list: ${eggsName}`)).toBeInTheDocument();
        expect(screen.getByRole('alert')).toHaveTextContent('Error: list down');
    });
});
