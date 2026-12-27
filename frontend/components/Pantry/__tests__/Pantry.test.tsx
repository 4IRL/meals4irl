import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

import Pantry from '@/components/Pantry/_Pantry';
import { pantryAPI } from '@/api/pantryAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { roomsAPI } from '@/api/roomsAPI';
import { storesAPI } from '@/api/storesAPI';
import { groceryAPI } from '@/api/groceryAPI';
import { productsAPI } from '@/api/productsAPI';
import { APIError } from '@/api/baseAPI';
import { GroceryListItem, PantryItem, Product, Store } from '@/types/MealPlanTypes';
import { chooseIngredient, inputDensity, typeIngredientSearch } from '@/test-utils/ingredientLinkQueries';
import { stubPointer } from '@/test-utils/pointer';

// _Pantry imports ScanModal, whose camera hooks are device-bound (and whose
// detector lib kicks off a ponyfill import at module load) — mock them out.
vi.mock('@/hooks/useCamera', () => ({
    useCamera: () => ({
        cameraActive: false,
        supported: true,
        cameraError: null,
        videoRef: { current: null },
        detectorRef: { current: null },
        startCamera: vi.fn(),
        stopCamera: vi.fn()
    })
}));
// Tests set scanState.detected to drive a detection (ScanModal.test.tsx's pattern).
const scanState: { detected: { value: string; format: string } | null } = { detected: null };
vi.mock('@/hooks/useScanLoop', () => ({
    useScanLoop: () => ({ detected: scanState.detected, clearDetected: vi.fn() })
}));

vi.mock('@/api/pantryAPI', () => ({
    pantryAPI: { getPantryItems: vi.fn(), updatePantry: vi.fn(), createPantryItem: vi.fn() }
}));
vi.mock('@/api/ingredientsAPI', () => ({
    ingredientsAPI: { getIngredients: vi.fn(), createIngredient: vi.fn(), updateIngredient: vi.fn() }
}));
vi.mock('@/api/roomsAPI', () => ({
    roomsAPI: { getRooms: vi.fn() }
}));
vi.mock('@/api/storesAPI', () => ({ storesAPI: { getStores: vi.fn() } }));
vi.mock('@/api/groceryAPI', () => ({
    groceryAPI: { getGroceryItems: vi.fn(), createGroceryItem: vi.fn() }
}));
vi.mock('@/api/productsAPI', () => ({
    productsAPI: {
        getProducts: vi.fn().mockResolvedValue([]),
        getProductByBarcode: vi.fn(),
        updateProduct: vi.fn()
    }
}));

const mockedPantry = vi.mocked(pantryAPI);
const mockedIngredients = vi.mocked(ingredientsAPI);
const mockedRooms = vi.mocked(roomsAPI);
const mockedStores = vi.mocked(storesAPI);
const mockedGrocery = vi.mocked(groceryAPI);
const mockedProducts = vi.mocked(productsAPI);

const sauceProduct: Product = {
    id: 1,
    name: 'Ragu Sauce',
    brand: 'Ragu',
    containerSize: 24,
    containerUnit: 'fl oz',
    ingredient_id: 7
};

const beansProduct: Product = {
    id: 2,
    name: 'Black Beans',
    brand: 'Goya',
    containerSize: 15,
    containerUnit: 'fl oz',
    ingredient_id: 8
};

const candleProduct: Product = {
    id: 3,
    name: 'Candle',
    brand: 'Keystone',
    containerSize: 7,
    containerUnit: 'fl oz',
    ingredient_id: null
};

const eggsProduct: Product = {
    id: 4,
    name: 'Eggs',
    brand: 'Vital Farms',
    containerSize: 12,
    containerUnit: 'ea',
    ingredient_id: null
};

const sauceItem: PantryItem = {
    id: 11,
    qty: 0.5,
    lastStocked: '2026-07-01',
    listed: true,
    room_id: 2,
    product_id: 1,
    product: sauceProduct
};

const beansItem: PantryItem = {
    id: 12,
    qty: 2,
    lastStocked: '2026-07-02',
    listed: true,
    room_id: null,
    product_id: 2,
    product: beansProduct
};

const eggsItem: PantryItem = {
    id: 15,
    qty: 1,
    lastStocked: '2026-07-03',
    listed: true,
    room_id: null,
    product_id: 4,
    product: eggsProduct
};

const archivedItem: PantryItem = {
    id: 13,
    qty: 0,
    lastStocked: '2026-06-01',
    listed: false,
    room_id: 1,
    product_id: 2,
    product: beansProduct
};

const costco: Store = { id: 3, name: 'Costco', color: '#2e7d32' };

// An unchecked manual line for the given Product (one container).
function productLine(product: Product): GroceryListItem {
    return {
        id: 101,
        product_id: product.id,
        ingredient_id: null,
        qty: 1,
        unit: null,
        checked: false,
        source: 'manual',
        product,
        ingredient: null
    };
}

// A manually resolvable promise, so the test controls exactly when each
// overlapping getPantryItems call settles (independent of trigger order).
function createDeferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(res => { resolve = res; });
    return { promise, resolve };
}

beforeEach(() => {
    // Row actions are then reachable by label without opening a menu.
    stubPointer('touch');
    scanState.detected = null;
    // afterEach's clearAllMocks keeps implementations (Vitest 4), so reset the
    // grocery mocks explicitly; resetAllMocks would also wipe the productsAPI
    // factory default. updatePantry and createIngredient are reset for the same
    // reason: the 'keeps the modal open … when the PUT fails' test leaves
    // updatePantry rejecting, and clearAllMocks keeps that implementation.
    mockedGrocery.getGroceryItems.mockReset();
    mockedGrocery.createGroceryItem.mockReset();
    mockedProducts.updateProduct.mockReset();
    mockedPantry.updatePantry.mockReset();
    mockedPantry.updatePantry.mockResolvedValue(sauceItem);
    mockedIngredients.createIngredient.mockReset();
    mockedIngredients.updateIngredient.mockReset();
    // AttachBarcodeModal looks up every detected code; default to "no owner".
    mockedProducts.getProductByBarcode.mockReset();
    mockedProducts.getProductByBarcode.mockResolvedValue(null);
    mockedGrocery.getGroceryItems.mockResolvedValue([]);
    mockedGrocery.createGroceryItem.mockResolvedValue(productLine(sauceProduct));
    mockedStores.getStores.mockResolvedValue([]);
    mockedRooms.getRooms.mockResolvedValue([
        { id: 1, name: 'Kitchen', parent_id: null },
        { id: 2, name: 'Freezer', parent_id: 1 }
    ]);
    mockedIngredients.getIngredients.mockResolvedValue([
        { id: 7, name: 'marinara', qualifiers: ['pasta'] },
        { id: 8, name: 'legumes' }
    ]);
    // The archived row only comes back when include_unlisted is requested,
    // mirroring the backend's default listed-only behavior.
    mockedPantry.getPantryItems.mockImplementation(async filters =>
        filters?.include_unlisted
            ? [sauceItem, beansItem, archivedItem]
            : [sauceItem, beansItem]
    );
});

afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
});

async function renderPantry(checkDBForIngredient = vi.fn().mockResolvedValue(0)) {
    const result = render(<Pantry checkDBForIngredient={checkDBForIngredient} />);
    // Wait past the initial-load fetch (Loading... early return).
    await screen.findByText('Ragu Sauce');
    return { checkDBForIngredient, ...result };
}

describe('Pantry Scan Item / Add Item', () => {
    it('opens Add Item as the product picker and closes it', async () => {
        await renderPantry();

        fireEvent.click(screen.getByRole('button', { name: /Add Item/i }));

        expect(screen.getByRole('heading', { name: 'Add Item' })).toBeInTheDocument();
        expect(await screen.findByLabelText(/Find a product/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /New product/i })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(screen.queryByRole('heading', { name: 'Add Item' })).not.toBeInTheDocument();
    });

    it('opens Scan Item as the scanner', async () => {
        await renderPantry();

        fireEvent.click(screen.getByRole('button', { name: /Scan Item/i }));

        expect(screen.getByRole('heading', { name: 'Scan Item' })).toBeInTheDocument();
        expect(screen.queryByLabelText(/Find a product/i)).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Close scanner' })).toBeInTheDocument();
    });
});

describe('Pantry room column and filter', () => {
    it('shows hierarchical room paths and an em-dash for unassigned items', async () => {
        await renderPantry();

        // The path also appears as a room-filter <option>; assert the table cell.
        const pathMatches = screen.getAllByText('Kitchen › Freezer');
        expect(pathMatches.some(element => element.tagName !== 'OPTION')).toBe(true);
        expect(screen.getByText('—')).toBeInTheDocument();
    });

    it('filters to room-less items via the No room (N) option', async () => {
        await renderPantry();

        const noRoomOption = screen.getByRole('option', { name: 'No room (1)' }) as HTMLOptionElement;
        fireEvent.change(screen.getByLabelText('Filter by room'), {
            target: { value: noRoomOption.value }
        });

        expect(screen.getByText('Black Beans')).toBeInTheDocument();
        expect(screen.queryByText('Ragu Sauce')).not.toBeInTheDocument();
    });

    it('counts only listed room-less rows when archived rows are shown', async () => {
        const archivedNoRoomItem: PantryItem = { ...archivedItem, id: 16, room_id: null };
        mockedPantry.getPantryItems.mockImplementation(async filters =>
            filters?.include_unlisted
                ? [sauceItem, beansItem, archivedNoRoomItem]
                : [sauceItem, beansItem]
        );
        await renderPantry();

        fireEvent.click(screen.getByRole('button', { name: /Show archived/i }));
        await screen.findByRole('button', { name: /Restore/i });

        expect(screen.getByRole('option', { name: 'No room (1)' })).toBeInTheDocument();
    });

    it('updates the No room count after a refetch drops a room-less row', async () => {
        mockedPantry.updatePantry.mockResolvedValue({ ...beansItem, listed: false });
        await renderPantry();
        expect(screen.getByRole('option', { name: 'No room (1)' })).toBeInTheDocument();

        mockedPantry.getPantryItems.mockResolvedValue([sauceItem]);
        const beansRow = screen.getByText('Black Beans').parentElement as HTMLElement;
        fireEvent.click(within(beansRow).getByLabelText('Archive item'));
        fireEvent.click(screen.getByRole('button', { name: 'Archive' }));

        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(12, { listed: false })
        );
        expect(await screen.findByRole('option', { name: 'No room (0)' })).toBeInTheDocument();
    });

    it('filters to a specific room by id', async () => {
        await renderPantry();

        fireEvent.change(screen.getByLabelText('Filter by room'), { target: { value: '2' } });

        expect(screen.getByText('Ragu Sauce')).toBeInTheDocument();
        expect(screen.queryByText('Black Beans')).not.toBeInTheDocument();
    });
});

// Clicks the first row's X, then confirms the archive dialog.
function archiveFirstRow() {
    fireEvent.click(screen.getAllByLabelText('Archive item')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
}

describe('Pantry row actions', () => {
    it('asks in an in-app dialog, then archives the row on Archive', async () => {
        mockedPantry.updatePantry.mockResolvedValue({ ...sauceItem, listed: false });
        await renderPantry();

        fireEvent.click(screen.getAllByLabelText('Archive item')[0]);

        const dialog = screen.getByRole('alertdialog', { name: 'Archive item?' });
        expect(dialog).toHaveTextContent('Archive this item? It can be restored via "Show archived".');
        expect(mockedPantry.updatePantry).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Archive' }));

        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, { listed: false })
        );
        await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    });

    it('does not archive when the dialog is cancelled', async () => {
        await renderPantry();

        fireEvent.click(screen.getAllByLabelText('Archive item')[0]);
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(mockedPantry.updatePantry).not.toHaveBeenCalled();
    });

    it('fetches archived rows under the toggle and restores them at qty 1', async () => {
        mockedPantry.updatePantry.mockResolvedValue({ ...archivedItem, listed: true, qty: 1 });
        await renderPantry();

        fireEvent.click(screen.getByRole('button', { name: /Show archived/i }));

        const restoreButton = await screen.findByRole('button', { name: /Restore/i });
        expect(mockedPantry.getPantryItems).toHaveBeenCalledWith({ include_unlisted: true });

        fireEvent.click(restoreButton);
        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(13, { listed: true, qty: 1 })
        );
    });

    it('restores an archived item with qty > 0 at its original qty, not 1', async () => {
        const archivedItemWithQty: PantryItem = { ...archivedItem, qty: 3 };
        mockedPantry.updatePantry.mockResolvedValue({ ...archivedItemWithQty, listed: true });
        mockedPantry.getPantryItems.mockImplementation(async filters =>
            filters?.include_unlisted
                ? [sauceItem, beansItem, archivedItemWithQty]
                : [sauceItem, beansItem]
        );
        await renderPantry();

        fireEvent.click(screen.getByRole('button', { name: /Show archived/i }));

        const restoreButtons = await screen.findAllByRole('button', { name: /Restore/i });
        fireEvent.click(restoreButtons[0]);

        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(13, { listed: true, qty: 3 })
        );
    });

    it('opens the edit modal and PUTs the edited fields', async () => {
        mockedPantry.updatePantry.mockResolvedValue({ ...sauceItem, qty: 3 });
        await renderPantry();

        fireEvent.click(screen.getAllByLabelText('Edit item')[0]);
        expect(await screen.findByText('Edit Ragu Sauce')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '3' } });
        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, {
                qty: 3,
                room_id: 2,
                lastStocked: '2026-07-01',
                expiryDate: null
            })
        );
        // Modal closes on success.
        await waitFor(() => expect(screen.queryByText('Edit Ragu Sauce')).not.toBeInTheDocument());
    });

    it('surfaces the action error in the panel when archiving fails', async () => {
        mockedPantry.updatePantry.mockRejectedValue(new Error('Archive failed'));
        await renderPantry();

        archiveFirstRow();

        expect(await screen.findByText('Archive failed')).toBeInTheDocument();
    });

    it('surfaces the action error in the panel when restoring fails', async () => {
        mockedPantry.updatePantry.mockRejectedValue(new Error('Restore failed'));
        await renderPantry();

        fireEvent.click(screen.getByRole('button', { name: /Show archived/i }));

        const restoreButton = await screen.findByRole('button', { name: /Restore/i });
        fireEvent.click(restoreButton);

        expect(await screen.findByText('Restore failed')).toBeInTheDocument();
    });

    it('shows the stale-list notice when the post-archive refresh fails, then clears it on a successful refresh', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedPantry.updatePantry.mockResolvedValue({ ...sauceItem, listed: false });
        await renderPantry();

        // The initial load already consumed a getPantryItems call; fail only
        // the post-archive background refetch, then fall back to the default
        // implementation for the manual refresh.
        mockedPantry.getPantryItems.mockRejectedValueOnce(new Error('refresh down'));
        archiveFirstRow();

        expect(await screen.findByText(/may be out of date/i)).toBeInTheDocument();
        // The mutation itself succeeded: no action error, no error page.
        expect(screen.queryByText('refresh down')).not.toBeInTheDocument();
        expect(screen.getByText('Ragu Sauce')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Refresh/i }));
        await waitFor(() =>
            expect(screen.queryByText(/may be out of date/i)).not.toBeInTheDocument()
        );
    });

    it('keeps the stale-list notice up when the manual refresh fails again', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedPantry.updatePantry.mockResolvedValue({ ...sauceItem, listed: false });
        await renderPantry();

        mockedPantry.getPantryItems.mockRejectedValue(new Error('still down'));
        archiveFirstRow();
        expect(await screen.findByText(/may be out of date/i)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Refresh/i }));

        await waitFor(() =>
            expect(mockedPantry.getPantryItems).toHaveBeenCalledTimes(3)
        );
        expect(screen.getByText(/may be out of date/i)).toBeInTheDocument();
    });

    it('shows the stale-list notice when the archived-toggle refetch fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await renderPantry();

        // The initial load already consumed a getPantryItems call; fail only
        // the refetch triggered by toggling "Show archived".
        mockedPantry.getPantryItems.mockRejectedValueOnce(new Error('toggle refetch down'));
        fireEvent.click(screen.getByRole('button', { name: /Show archived/i }));

        expect(await screen.findByText(/may be out of date/i)).toBeInTheDocument();
        // The panel stays up — no page-level error view.
        expect(screen.getByText('Ragu Sauce')).toBeInTheDocument();
    });

    it('enables "Add to Grocery List" as an icon with a per-row name and a tooltip', async () => {
        await renderPantry();

        const sauceButton = await screen.findByRole('button', {
            name: 'Add to Grocery List: Ragu Sauce'
        });
        expect(sauceButton).toBeEnabled();
        expect(sauceButton).not.toHaveAttribute('aria-disabled');
        expect(sauceButton).toHaveAttribute('title', 'Add to Grocery List');
        // Icon only: the name comes from the aria-label.
        expect(sauceButton).toHaveTextContent('');
        expect(sauceButton.querySelector('svg')).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Add to Grocery List: Black Beans' })
        ).toBeInTheDocument();
        expect(screen.getAllByRole('button', { name: /Add to Grocery List/i })).toHaveLength(2);
    });

    it('adds one container of the row\'s Product and then hides that row\'s button', async () => {
        mockedGrocery.getGroceryItems
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([productLine(sauceProduct)]);
        await renderPantry();

        fireEvent.click(
            await screen.findByRole('button', { name: 'Add to Grocery List: Ragu Sauce' })
        );

        await waitFor(() =>
            expect(mockedGrocery.createGroceryItem).toHaveBeenCalledWith({ product_id: 1, qty: 1 })
        );
        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2));
        await screen.findByRole('button', { name: 'Add to Grocery List: Black Beans' });
        await waitFor(() =>
            expect(
                screen.queryByRole('button', { name: 'Add to Grocery List: Ragu Sauce' })
            ).not.toBeInTheDocument()
        );
    });

    it('hides the button on a row whose Product already has an unchecked line', async () => {
        mockedGrocery.getGroceryItems.mockResolvedValueOnce([productLine(beansProduct)]);
        await renderPantry();

        expect(
            await screen.findByRole('button', { name: 'Add to Grocery List: Ragu Sauce' })
        ).toBeInTheDocument();
        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(1));
        expect(
            screen.queryByRole('button', { name: 'Add to Grocery List: Black Beans' })
        ).not.toBeInTheDocument();
    });

    it('shows a failed add in the action error spot and keeps the button', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedGrocery.createGroceryItem.mockRejectedValueOnce(new Error('Add failed'));
        await renderPantry();

        fireEvent.click(
            await screen.findByRole('button', { name: 'Add to Grocery List: Ragu Sauce' })
        );

        expect(await screen.findByText('Add failed')).toBeInTheDocument();
        expect(console.error).toHaveBeenCalledWith('Add to grocery list error:', expect.any(Error));
        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(1);
        expect(
            screen.getByRole('button', { name: 'Add to Grocery List: Ragu Sauce' })
        ).toBeEnabled();
    });

    it('hides every button and offers Retry when the grocery list fails to load', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedGrocery.getGroceryItems.mockRejectedValueOnce(new Error('grocery down'));
        await renderPantry();

        expect(await screen.findByText("Couldn't check the grocery list.")).toBeInTheDocument();
        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(1));
        expect(
            screen.queryAllByRole('button', { name: /Add to Grocery List/i })
        ).toHaveLength(0);

        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

        expect(
            await screen.findByRole('button', { name: 'Add to Grocery List: Ragu Sauce' })
        ).toBeInTheDocument();
        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2);
        expect(screen.queryByText("Couldn't check the grocery list.")).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Add to Grocery List: Black Beans' })
        ).toBeInTheDocument();
    });

    it('disables Retry while the grocery list reloads', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedGrocery.getGroceryItems.mockRejectedValueOnce(new Error('grocery down'));
        await renderPantry();
        expect(await screen.findByText("Couldn't check the grocery list.")).toBeInTheDocument();

        let resolveLoad: (lines: GroceryListItem[]) => void = () => {};
        mockedGrocery.getGroceryItems.mockImplementationOnce(
            () => new Promise<GroceryListItem[]>(resolve => { resolveLoad = resolve; })
        );
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

        const retrying = await screen.findByRole('button', { name: 'Retrying…' });
        expect(retrying).toBeDisabled();
        fireEvent.click(retrying);
        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2);

        await act(async () => { resolveLoad([]); });
        expect(screen.queryByText("Couldn't check the grocery list.")).not.toBeInTheDocument();
    });

    it('hides every button and shows the notice when the refetch after an add fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedGrocery.getGroceryItems
            .mockResolvedValueOnce([])
            .mockRejectedValueOnce(new Error('refetch down'));
        await renderPantry();

        fireEvent.click(
            await screen.findByRole('button', { name: 'Add to Grocery List: Ragu Sauce' })
        );

        expect(await screen.findByText("Couldn't check the grocery list.")).toBeInTheDocument();
        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2));
        expect(
            screen.queryAllByRole('button', { name: /Add to Grocery List/i })
        ).toHaveLength(0);
        // The add itself succeeded: no action error.
        expect(screen.queryByText('refetch down')).not.toBeInTheDocument();
    });

    it('skips the grocery reload when the add settles after unmount', async () => {
        const { unmount } = await renderPantry();
        const deferred = createDeferred<GroceryListItem>();
        mockedGrocery.createGroceryItem.mockReturnValueOnce(deferred.promise);

        fireEvent.click(
            await screen.findByRole('button', { name: 'Add to Grocery List: Ragu Sauce' })
        );
        expect(mockedGrocery.createGroceryItem).toHaveBeenCalledWith({ product_id: 1, qty: 1 });
        unmount();
        await act(async () => {
            deferred.resolve(productLine(sauceProduct));
        });

        // Only the initial load: _Pantry's mountedRef guard skips the reload.
        expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(1);
    });
});

describe('fetchPantry race guard', () => {
    it('discards a stale response that resolves after a newer, later-triggered fetch', async () => {
        await renderPantry();

        const staleFetch = createDeferred<PantryItem[]>();
        const freshFetch = createDeferred<PantryItem[]>();
        // Queue two deferred implementations ahead of the beforeEach default:
        // the "Show archived" toggle below fires them in this order, so the
        // first click's response is the stale one and the second is fresh.
        mockedPantry.getPantryItems
            .mockImplementationOnce(() => staleFetch.promise)
            .mockImplementationOnce(() => freshFetch.promise);

        // Two overlapping refetches, triggered in order: stale, then fresh.
        fireEvent.click(screen.getByRole('button', { name: /Show archived/i }));
        fireEvent.click(screen.getByRole('button', { name: /Show archived/i }));

        // Resolve out of order: the later-triggered ("fresh") request wins the race.
        await act(async () => {
            freshFetch.resolve([beansItem]);
            await freshFetch.promise;
        });
        expect(await screen.findByText('Black Beans')).toBeInTheDocument();
        expect(screen.queryByText('Ragu Sauce')).not.toBeInTheDocument();

        // Now let the earlier-triggered, slower request resolve. It must be
        // discarded by the fetchSeqRef guard rather than overwriting state.
        await act(async () => {
            staleFetch.resolve([sauceItem]);
            await staleFetch.promise;
        });

        expect(screen.queryByText('Ragu Sauce')).not.toBeInTheDocument();
        expect(screen.getByText('Black Beans')).toBeInTheDocument();
    });
});

describe('Edit modal validation and failure paths', () => {
    async function openEditModal() {
        await renderPantry();
        fireEvent.click(screen.getAllByLabelText('Edit item')[0]);
        expect(await screen.findByText('Edit Ragu Sauce')).toBeInTheDocument();
    }

    it('rejects a negative quantity without calling the API', async () => {
        await openEditModal();

        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '-1' } });
        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

        expect(await screen.findByText('Quantity must be 0 or more.')).toBeInTheDocument();
        expect(mockedPantry.updatePantry).not.toHaveBeenCalled();
    });

    it('rejects a blank quantity without calling the API', async () => {
        await openEditModal();

        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '' } });
        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

        expect(await screen.findByText('Quantity is required.')).toBeInTheDocument();
        expect(mockedPantry.updatePantry).not.toHaveBeenCalled();
    });

    it('rejects a cleared stocked-on date without calling the API', async () => {
        await openEditModal();

        // Clearing to '' is a real user action (the input's clear control) and
        // drives the JS branch that checks the empty value, so jsdom's native
        // date-input constraints don't get in the way.
        fireEvent.change(screen.getByLabelText('Stocked on'), { target: { value: '' } });
        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

        expect(await screen.findByText('Stocked-on date is required.')).toBeInTheDocument();
        expect(mockedPantry.updatePantry).not.toHaveBeenCalled();
    });

    it('shows a selected "(unknown room)" option when room_id matches no room', async () => {
        // Seed an item pointing at a room id absent from the rooms list
        // (deleted/orphaned room) — the modal must keep it visible and
        // selected rather than rendering an unselected select.
        const orphanedItem: PantryItem = { ...sauceItem, room_id: 99 };
        mockedPantry.getPantryItems.mockResolvedValue([orphanedItem]);
        await renderPantry();

        fireEvent.click(screen.getAllByLabelText('Edit item')[0]);
        expect(await screen.findByText('Edit Ragu Sauce')).toBeInTheDocument();

        const unknownOption = screen.getByRole<HTMLOptionElement>('option', {
            name: '(unknown room)'
        });
        expect(unknownOption.selected).toBe(true);
    });

    it('sends room_id: null when the Room select is changed to "No room"', async () => {
        mockedPantry.updatePantry.mockResolvedValue({ ...sauceItem, room_id: null });
        await openEditModal();

        fireEvent.change(screen.getByLabelText('Room'), { target: { value: '' } });
        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, {
                qty: 0.5,
                room_id: null,
                lastStocked: '2026-07-01',
                expiryDate: null
            })
        );
        // Modal closes on success.
        await waitFor(() => expect(screen.queryByText('Edit Ragu Sauce')).not.toBeInTheDocument());
    });

    it("shows the product's brand, size and unit read-only in the edit modal", async () => {
        await openEditModal();

        // Scoped to the modal: the table row also shows "24 fl oz".
        const modal = within(
            screen.getByRole('heading', { name: 'Edit Ragu Sauce' }).closest('form') as HTMLElement
        );
        expect(modal.getByText('Ragu · 24 fl oz')).toBeInTheDocument();
        expect(modal.queryByLabelText('Container Size')).not.toBeInTheDocument();
        expect(modal.queryByLabelText('Brand')).not.toBeInTheDocument();
    });

    it("shows an 'ea' product's size as x in the edit modal summary", async () => {
        mockedPantry.getPantryItems.mockResolvedValue([sauceItem, eggsItem]);
        await renderPantry();

        const eggsRow = screen.getByText('Eggs').parentElement as HTMLElement;
        fireEvent.click(within(eggsRow).getByLabelText('Edit item'));
        const modal = within(
            (await screen.findByRole('heading', { name: 'Edit Eggs' })).closest('form') as HTMLElement
        );
        expect(modal.getByText('Vital Farms · 12x')).toBeInTheDocument();
        expect(modal.queryByText(/(\b|\d)ea\b/)).not.toBeInTheDocument();
    });

    it('keeps the modal open and shows the error when the PUT fails', async () => {
        mockedPantry.updatePantry.mockRejectedValue(new Error('Server exploded'));
        await openEditModal();

        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

        expect(
            await screen.findByText('Could not update pantry item: Server exploded.')
        ).toBeInTheDocument();
        expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, {
            qty: 0.5,
            room_id: 2,
            lastStocked: '2026-07-01',
            expiryDate: null
        });
        expect(mockedProducts.updateProduct).not.toHaveBeenCalled();
        expect(screen.getByText('Edit Ragu Sauce')).toBeInTheDocument();
    });
});

describe('Edit modal product store and ingredient', () => {
    beforeEach(() => {
        mockedStores.getStores.mockResolvedValue([costco]);
        mockedProducts.updateProduct.mockImplementation(async (id, body) => ({
            ...sauceProduct,
            ...body,
            id
        }));
    });

    async function openEditModal() {
        const rendered = await renderPantry();
        fireEvent.click(screen.getAllByLabelText('Edit item')[0]);
        expect(await screen.findByText('Edit Ragu Sauce')).toBeInTheDocument();
        return rendered;
    }

    it("shows the product's current store and ingredient", async () => {
        await openEditModal();

        expect(await screen.findByLabelText(/^Store$/)).toHaveValue('');
        expect(screen.getByLabelText(/^Ingredient$/i)).toHaveValue('marinara (pasta)');
    });

    it('notes that the product fields apply to every pantry row of the product', async () => {
        await openEditModal();

        await screen.findByLabelText(/^Store$/);
        expect(screen.getByText(/changes apply to every pantry row of/)).toBeInTheDocument();
    });

    it('lists the stores sorted by name', async () => {
        mockedStores.getStores.mockResolvedValue([
            { id: 4, name: 'Walmart', color: '#1565c0' },
            costco
        ]);
        await openEditModal();

        const storeSelect = await screen.findByLabelText(/^Store$/);
        const optionNames = within(storeSelect)
            .getAllByRole('option')
            .map(option => option.textContent);
        expect(optionNames).toEqual(['No store', 'Costco', 'Walmart']);
    });

    it('shows a stores-load failure with Retry and keeps the stock fields editable', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedStores.getStores.mockRejectedValueOnce(new Error('down'));
        await openEditModal();

        expect(await screen.findByText('Could not load stores: down.')).toBeInTheDocument();
        const retryButton = screen.getByRole('button', { name: 'Retry' });
        expect(screen.queryByLabelText(/^Store$/)).not.toBeInTheDocument();
        expect(screen.getByLabelText('Quantity')).toBeEnabled();
        expect(consoleError).toHaveBeenCalledWith('Failed to load stores:', expect.any(Error));

        const retry = createDeferred<Store[]>();
        mockedStores.getStores.mockReturnValueOnce(retry.promise);
        fireEvent.click(retryButton);
        const pendingButton = screen.getByRole('button', { name: 'Retrying…' });
        expect(pendingButton).toBeDisabled();

        await act(async () => {
            retry.resolve([costco]);
        });
        expect(await screen.findByLabelText(/^Store$/)).toBeInTheDocument();
    });

    function saveChanges() {
        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    }

    async function waitForModalClose() {
        await waitFor(() => expect(screen.queryByText('Edit Ragu Sauce')).not.toBeInTheDocument());
    }

    async function chooseNewIngredient(name: string) {
        await chooseIngredient('new', '+ New ingredient');
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), { target: { value: name } });
    }

    it('saves a store change: the pantry PUT, then the product PUT with storeOrder reset', async () => {
        await openEditModal();
        const storeSelect = await screen.findByLabelText(/^Store$/);
        const fetchesBefore = mockedPantry.getPantryItems.mock.calls.length;

        fireEvent.change(storeSelect, { target: { value: '3' } });
        saveChanges();

        await waitFor(() =>
            expect(mockedProducts.updateProduct).toHaveBeenCalledWith(1, {
                ingredient_id: 7,
                store_id: 3,
                storeOrder: null
            })
        );
        expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, {
            qty: 0.5,
            room_id: 2,
            lastStocked: '2026-07-01',
            expiryDate: null
        });
        expect(mockedPantry.updatePantry.mock.invocationCallOrder[0]).toBeLessThan(
            mockedProducts.updateProduct.mock.invocationCallOrder[0]
        );
        await waitForModalClose();
        expect(mockedPantry.getPantryItems.mock.calls.length).toBeGreaterThan(fetchesBefore);
    });

    it('clears an existing store and resets storeOrder', async () => {
        mockedPantry.getPantryItems.mockResolvedValue([
            { ...sauceItem, product: { ...sauceProduct, store_id: 3 } }
        ]);
        await openEditModal();
        const storeSelect = await screen.findByLabelText(/^Store$/);
        expect(storeSelect).toHaveValue('3');

        fireEvent.change(storeSelect, { target: { value: '' } });
        saveChanges();

        await waitFor(() =>
            expect(mockedProducts.updateProduct).toHaveBeenCalledWith(1, {
                ingredient_id: 7,
                store_id: null,
                storeOrder: null
            })
        );
    });

    it('clears the ingredient without resetting storeOrder', async () => {
        await openEditModal();
        await screen.findByLabelText(/^Store$/);

        await chooseIngredient('no ing', 'No ingredient');
        saveChanges();

        await waitFor(() =>
            expect(mockedProducts.updateProduct).toHaveBeenCalledWith(1, {
                ingredient_id: null,
                store_id: null
            })
        );
        expect(mockedProducts.updateProduct.mock.calls[0][1]).not.toHaveProperty('storeOrder');
    });

    it('creates a new ingredient inline, then links it to the product', async () => {
        mockedIngredients.createIngredient.mockResolvedValue({ id: 20, name: 'tomato sauce' });
        const { checkDBForIngredient } = await openEditModal();
        await screen.findByLabelText(/^Store$/);

        await chooseNewIngredient('tomato sauce');
        saveChanges();

        await waitFor(() =>
            expect(mockedProducts.updateProduct).toHaveBeenCalledWith(1, {
                ingredient_id: 20,
                store_id: null
            })
        );
        expect(checkDBForIngredient).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'tomato sauce' })
        );
        expect(checkDBForIngredient.mock.invocationCallOrder[0]).toBeLessThan(
            mockedIngredients.createIngredient.mock.invocationCallOrder[0]
        );
    });

    it('saves a quantity-only edit without touching the product', async () => {
        await openEditModal();
        await screen.findByLabelText(/^Store$/);

        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '3' } });
        saveChanges();

        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, {
                qty: 3,
                room_id: 2,
                lastStocked: '2026-07-01',
                expiryDate: null
            })
        );
        await waitForModalClose();
        expect(mockedProducts.updateProduct).not.toHaveBeenCalled();
        expect(mockedIngredients.updateIngredient).not.toHaveBeenCalled();
    });

    it('names the failed product step, says the stock saved and keeps the modal open (U7)', async () => {
        mockedProducts.updateProduct.mockRejectedValue(
            new APIError('Referenced ingredient or store does not exist.', 409)
        );
        await openEditModal();
        const storeSelect = await screen.findByLabelText(/^Store$/);
        const fetchesBefore = mockedPantry.getPantryItems.mock.calls.length;

        fireEvent.change(storeSelect, { target: { value: '3' } });
        saveChanges();

        expect(
            await screen.findByText(
                'Could not update product: Referenced ingredient or store does not exist. Stock changes were saved.'
            )
        ).toBeInTheDocument();
        expect(screen.getByText('Edit Ragu Sauce')).toBeInTheDocument();
        expect(screen.getByLabelText(/^Store$/)).toHaveValue('3');
        // The pantry write landed, so the rows reload.
        expect(mockedPantry.getPantryItems.mock.calls.length).toBeGreaterThan(fetchesBefore);
    });

    it('says the ingredient was created when the product PUT fails after an inline create', async () => {
        mockedIngredients.createIngredient.mockResolvedValue({ id: 20, name: 'tomato sauce' });
        mockedProducts.updateProduct.mockRejectedValueOnce(new Error('boom'));
        await openEditModal();
        await screen.findByLabelText(/^Store$/);

        await chooseNewIngredient('tomato sauce');
        saveChanges();

        expect(
            await screen.findByText(
                'Could not update product: boom. Stock changes were saved. Ingredient was created.'
            )
        ).toBeInTheDocument();
    });

    it("saves an edit to the existing ingredient's density between the two PUTs", async () => {
        mockedIngredients.updateIngredient.mockResolvedValueOnce({
            id: 7,
            name: 'marinara',
            qualifiers: ['pasta'],
            density: 2
        });
        await openEditModal();
        await screen.findByLabelText(/^Store$/);

        inputDensity('2');
        saveChanges();

        await waitFor(() =>
            expect(mockedProducts.updateProduct).toHaveBeenCalledWith(1, {
                ingredient_id: 7,
                store_id: null
            })
        );
        expect(mockedProducts.updateProduct.mock.calls[0][1]).not.toHaveProperty('storeOrder');
        expect(mockedIngredients.updateIngredient).toHaveBeenCalledWith(7, { density: 2 });
        const pantryOrder = mockedPantry.updatePantry.mock.invocationCallOrder[0];
        const ingredientOrder = mockedIngredients.updateIngredient.mock.invocationCallOrder[0];
        const productOrder = mockedProducts.updateProduct.mock.invocationCallOrder[0];
        expect(pantryOrder).toBeLessThan(ingredientOrder);
        expect(ingredientOrder).toBeLessThan(productOrder);
    });

    it('blocks both writes on an unparseable density', async () => {
        await openEditModal();
        await screen.findByLabelText(/^Store$/);

        await chooseIngredient('mari', 'marinara (pasta)');
        inputDensity('', { badInput: true });
        saveChanges();

        expect(await screen.findByText('Ingredient density must be a number.')).toBeInTheDocument();
        expect(mockedPantry.updatePantry).not.toHaveBeenCalled();
        expect(mockedProducts.updateProduct).not.toHaveBeenCalled();
    });

    it('disables the controls and ignores Escape and backdrop clicks while saving (U6)', async () => {
        mockedPantry.updatePantry.mockReturnValueOnce(createDeferred<PantryItem>().promise);
        await openEditModal();
        await screen.findByLabelText(/^Store$/);

        saveChanges();

        expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Close edit modal' })).toBeDisabled();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.getByText('Edit Ragu Sauce')).toBeInTheDocument();
        const backdrop = screen.getByTestId('edit-pantry-item-backdrop');
        fireEvent.mouseDown(backdrop);
        fireEvent.click(backdrop);
        expect(screen.getByText('Edit Ragu Sauce')).toBeInTheDocument();
    });

    it('closes on Escape when idle (U9)', async () => {
        await openEditModal();

        fireEvent.keyDown(window, { key: 'Escape' });

        await waitForModalClose();
    });

    it('closes only the Ingredient listbox on Escape while it is open (U9)', async () => {
        await openEditModal();
        await screen.findByLabelText(/^Store$/);

        typeIngredientSearch('mari');
        await screen.findByRole('option', { name: 'marinara (pasta)' });
        fireEvent.keyDown(screen.getByLabelText(/^Ingredient$/i), { key: 'Escape' });

        await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
        expect(screen.getByText('Edit Ragu Sauce')).toBeInTheDocument();
    });

    it('closes on a backdrop click when idle, but not on a click inside the form (U9)', async () => {
        await openEditModal();

        fireEvent.click(screen.getByLabelText('Quantity'));
        expect(screen.getByText('Edit Ragu Sauce')).toBeInTheDocument();

        // A real click fires mousedown then click on the same target.
        const backdrop = screen.getByTestId('edit-pantry-item-backdrop');
        fireEvent.mouseDown(backdrop);
        fireEvent.click(backdrop);
        await waitForModalClose();
    });

    it('stays open when a press starts inside the dialog and is released on the backdrop (U9)', async () => {
        await openEditModal();

        // The browser fires click on the common ancestor, i.e. the backdrop.
        fireEvent.mouseDown(screen.getByLabelText('Quantity'));
        fireEvent.click(screen.getByTestId('edit-pantry-item-backdrop'));

        expect(screen.getByText('Edit Ragu Sauce')).toBeInTheDocument();
    });

    it("returns focus to the row's Edit item button on close (U9)", async () => {
        await renderPantry();
        const opener = screen.getAllByLabelText('Edit item')[0];
        // jsdom's fireEvent.click moves no focus; focus the opener first.
        opener.focus();
        fireEvent.click(opener);
        await screen.findByText('Edit Ragu Sauce');

        // Focus Cancel first so the assertion proves the modal returns focus.
        const cancel = screen.getByRole('button', { name: 'Cancel' });
        cancel.focus();
        fireEvent.click(cancel);

        await waitForModalClose();
        expect(opener).toHaveFocus();
    });

    it('is a labelled dialog panel that contains the form (U13)', async () => {
        await openEditModal();

        const heading = screen.getByRole('heading', { name: 'Edit Ragu Sauce' });
        const dialog = screen.getByRole('dialog', { name: 'Edit Ragu Sauce' });
        expect(dialog.tagName).toBe('DIV');
        expect(dialog).toContainElement(heading.closest('form'));
    });

    it('row actions still work after a product edit', async () => {
        await openEditModal();
        const storeSelect = await screen.findByLabelText(/^Store$/);

        fireEvent.change(storeSelect, { target: { value: '3' } });
        saveChanges();

        await waitFor(() =>
            expect(mockedProducts.updateProduct).toHaveBeenCalledWith(1, {
                ingredient_id: 7,
                store_id: 3,
                storeOrder: null
            })
        );
        await waitForModalClose();

        fireEvent.click(
            await screen.findByRole('button', { name: 'Add to Grocery List: Ragu Sauce' })
        );
        await waitFor(() =>
            expect(mockedGrocery.createGroceryItem).toHaveBeenCalledWith({ product_id: 1, qty: 1 })
        );
        // The initial load plus the post-add refetch; the edit save reloads no grocery list.
        await waitFor(() => expect(mockedGrocery.getGroceryItems).toHaveBeenCalledTimes(2));
        // sauceProduct has no barcode, so the attach action stays on its row, enabled once busy clears.
        await waitFor(() =>
            expect(
                screen.getByRole('button', { name: 'Attach barcode: Ragu Sauce' })
            ).toBeEnabled()
        );
    });
});

describe('Pantry product display and search', () => {
    function search(query: string) {
        fireEvent.change(screen.getByPlaceholderText('Search pantry...'), {
            target: { value: query }
        });
    }

    it('shows the container size and unit from the embedded product', async () => {
        await renderPantry();

        expect(screen.getByText('24 fl oz')).toBeInTheDocument();
        expect(screen.getByText('15 fl oz')).toBeInTheDocument();
    });

    it("shows an 'ea' product's size as x, never 'ea'", async () => {
        mockedPantry.getPantryItems.mockResolvedValue([sauceItem, eggsItem]);
        await renderPantry();

        expect(screen.getByText('Eggs')).toBeInTheDocument();
        expect(screen.getByText('12x')).toBeInTheDocument();
        expect(screen.queryByText(/(\b|\d)ea\b/)).not.toBeInTheDocument();
    });

    it('searches by product name', async () => {
        await renderPantry();
        search('black');

        expect(screen.getByText('Black Beans')).toBeInTheDocument();
        expect(screen.queryByText('Ragu Sauce')).not.toBeInTheDocument();
    });

    it('searches by brand', async () => {
        await renderPantry();
        search('goya');

        expect(screen.getByText('Black Beans')).toBeInTheDocument();
        expect(screen.queryByText('Ragu Sauce')).not.toBeInTheDocument();
    });

    it('searches by ingredient name', async () => {
        await renderPantry();
        search('marinara');

        expect(screen.getByText('Ragu Sauce')).toBeInTheDocument();
        expect(screen.queryByText('Black Beans')).not.toBeInTheDocument();
    });

    it('searches by ingredient qualifier', async () => {
        await renderPantry();
        search('pasta');

        expect(screen.getByText('Ragu Sauce')).toBeInTheDocument();
        expect(screen.queryByText('Black Beans')).not.toBeInTheDocument();
    });

    it('keeps rows whose product has no ingredient', async () => {
        const candleItem: PantryItem = {
            id: 14,
            qty: 1,
            lastStocked: '2026-07-21',
            listed: true,
            room_id: null,
            product_id: 3,
            product: candleProduct
        };
        mockedPantry.getPantryItems.mockResolvedValue([sauceItem, beansItem, candleItem]);
        await renderPantry();

        expect(screen.getByText('Candle')).toBeInTheDocument();

        search('candle');
        expect(screen.getByText('Candle')).toBeInTheDocument();
        expect(screen.queryByText('Ragu Sauce')).not.toBeInTheDocument();
        expect(screen.queryByText('Black Beans')).not.toBeInTheDocument();
    });
});

describe('Pantry attach barcode', () => {
    it('shows the action on every active barcode-less row only', async () => {
        await renderPantry();

        expect(screen.getByRole('button', { name: 'Attach barcode: Ragu Sauce' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Attach barcode: Black Beans' })).toBeInTheDocument();
    });

    it('hides the action on a row whose Product already has a barcode', async () => {
        mockedPantry.getPantryItems.mockResolvedValue([
            { ...sauceItem, product: { ...sauceProduct, barcode: '036200002506', format: 'ean_13' } },
            beansItem
        ]);
        await renderPantry();

        expect(screen.queryByRole('button', { name: 'Attach barcode: Ragu Sauce' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Attach barcode: Black Beans' })).toBeInTheDocument();
    });

    it('does not show the action on archived rows', async () => {
        await renderPantry();

        fireEvent.click(screen.getByRole('button', { name: /Show archived/i }));

        // Two rows read "Black Beans" (archivedItem reuses beansProduct), so
        // find the archived row through its Restore button.
        const restoreButton = await screen.findByRole('button', { name: /Restore/i });
        const archivedRow = restoreButton.closest('.grid') as HTMLElement;
        expect(within(archivedRow).getByText('Black Beans')).toBeInTheDocument();
        expect(within(archivedRow).queryByRole('button', { name: /Attach barcode/ })).toBeNull();
        expect(screen.getAllByRole('button', { name: 'Attach barcode: Black Beans' })).toHaveLength(1);
    });

    it('opens the scanner dialog, closes it and returns focus to the opener', async () => {
        await renderPantry();

        const opener = screen.getByRole('button', { name: 'Attach barcode: Ragu Sauce' });
        opener.focus();
        fireEvent.click(opener);

        expect(screen.getByRole('dialog', { name: 'Attach barcode to Ragu Sauce' })).toBeInTheDocument();

        // jsdom's fireEvent.click moves no focus; focus the close button first
        // so the focus assertion proves the modal returns it.
        const closeButton = screen.getByRole('button', { name: 'Close scanner' });
        closeButton.focus();
        fireEvent.click(closeButton);

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(opener).toHaveFocus();
    });

    it('gives the action a 48px touch target', async () => {
        await renderPantry();

        const button = screen.getByRole('button', { name: 'Attach barcode: Ragu Sauce' });
        expect(button).toHaveClass('min-h-12');
        expect(button).toHaveClass('min-w-12');
    });

    it('attaches the scanned barcode, closes the dialog and drops the row\'s action', async () => {
        scanState.detected = { value: '036200002506', format: 'upc_a' };
        mockedProducts.updateProduct.mockResolvedValue({
            ...sauceProduct,
            barcode: '036200002506',
            format: 'upc_a'
        });
        await renderPantry();
        mockedPantry.getPantryItems.mockResolvedValue([
            { ...sauceItem, product: { ...sauceProduct, barcode: '036200002506', format: 'upc_a' } },
            beansItem
        ]);

        fireEvent.click(screen.getByRole('button', { name: 'Attach barcode: Ragu Sauce' }));
        const dialog = screen.getByRole('dialog', { name: 'Attach barcode to Ragu Sauce' });
        fireEvent.click(await within(dialog).findByRole('button', { name: 'Attach barcode' }));

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(mockedProducts.updateProduct).toHaveBeenCalledWith(1, {
            barcode: '036200002506',
            format: 'upc_a'
        });
        await waitFor(() =>
            expect(
                screen.queryByRole('button', { name: 'Attach barcode: Ragu Sauce' })
            ).not.toBeInTheDocument()
        );
        expect(screen.getByRole('button', { name: 'Attach barcode: Black Beans' })).toBeInTheDocument();
    });
});
