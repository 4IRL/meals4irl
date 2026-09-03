import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

import Pantry from '../_Pantry';
import { pantryAPI } from '../../../apiServiceClasses/pantryAPI';
import { ingredientsAPI } from '../../../apiServiceClasses/ingredientsAPI';
import { roomsAPI } from '../../../apiServiceClasses/roomsAPI';
import { PantryItem } from '../../../types/MealPlanTypes';

// _Pantry imports ScanModal, whose camera hooks are device-bound (and whose
// detector lib kicks off a ponyfill import at module load) — mock them out.
vi.mock('../../../hooks/useCamera', () => ({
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
vi.mock('../../../hooks/useScanLoop', () => ({
    useScanLoop: () => ({ detected: null, clearDetected: vi.fn() })
}));

vi.mock('../../../apiServiceClasses/pantryAPI', () => ({
    pantryAPI: { getPantryItems: vi.fn(), updatePantry: vi.fn(), createPantryItem: vi.fn() }
}));
vi.mock('../../../apiServiceClasses/ingredientsAPI', () => ({
    ingredientsAPI: { getIngredients: vi.fn(), createIngredient: vi.fn() }
}));
vi.mock('../../../apiServiceClasses/roomsAPI', () => ({
    roomsAPI: { getRooms: vi.fn() }
}));

const mockedPantry = vi.mocked(pantryAPI);
const mockedIngredients = vi.mocked(ingredientsAPI);
const mockedRooms = vi.mocked(roomsAPI);

const sauceItem: PantryItem = {
    id: 11,
    ingredient_id: 7,
    product_id: 1,
    room_id: 2,
    containerSize: 24,
    containerUnit: 'fl oz',
    qty: 0.5,
    brand: 'Ragu',
    lastStocked: '2026-07-01',
    listed: true
};

const beansItem: PantryItem = {
    id: 12,
    ingredient_id: 8,
    room_id: null,
    containerSize: 15,
    containerUnit: 'fl oz',
    qty: 2,
    lastStocked: '2026-07-02',
    listed: true
};

const archivedItem: PantryItem = {
    id: 13,
    ingredient_id: 8,
    room_id: 1,
    containerSize: 15,
    containerUnit: 'fl oz',
    qty: 0,
    lastStocked: '2026-06-01',
    listed: false
};

beforeEach(() => {
    mockedRooms.getRooms.mockResolvedValue([
        { id: 1, name: 'Kitchen', parent_id: null },
        { id: 2, name: 'Freezer', parent_id: 1 }
    ]);
    mockedIngredients.getIngredients.mockResolvedValue([
        { id: 7, name: 'sauce', qualifiers: ['pasta'] },
        { id: 8, name: 'beans' }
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

async function renderPantry() {
    render(<Pantry checkDBForIngredient={vi.fn().mockResolvedValue(0)} />);
    // Wait past the initial-load fetch (Loading... early return).
    await screen.findByText('sauce');
}

describe('Pantry room column and filter', () => {
    it('shows hierarchical room paths and an em-dash for unassigned items', async () => {
        await renderPantry();

        // The path also appears as a room-filter <option>; assert the table cell.
        const pathMatches = screen.getAllByText('Kitchen › Freezer');
        expect(pathMatches.some(element => element.tagName !== 'OPTION')).toBe(true);
        expect(screen.getByText('—')).toBeInTheDocument();
    });

    it('filters to unassigned items via the (unassigned) option', async () => {
        await renderPantry();

        fireEvent.change(screen.getByLabelText('Filter by room'), {
            target: { value: 'unassigned' }
        });

        expect(screen.getByText('beans')).toBeInTheDocument();
        expect(screen.queryByText('sauce')).not.toBeInTheDocument();
    });

    it('filters to a specific room by id', async () => {
        await renderPantry();

        fireEvent.change(screen.getByLabelText('Filter by room'), { target: { value: '2' } });

        expect(screen.getByText('sauce')).toBeInTheDocument();
        expect(screen.queryByText('beans')).not.toBeInTheDocument();
    });
});

describe('Pantry row actions', () => {
    it('archives a row via the X button after confirm', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        mockedPantry.updatePantry.mockResolvedValue({ ...sauceItem, listed: false });
        await renderPantry();

        fireEvent.click(screen.getAllByLabelText('Archive item')[0]);

        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, { listed: false })
        );
    });

    it('does not archive when the confirm is declined', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(false);
        await renderPantry();

        fireEvent.click(screen.getAllByLabelText('Archive item')[0]);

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
        expect(await screen.findByText('Edit sauce')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '3' } });
        fireEvent.change(screen.getByLabelText('Store'), { target: { value: 'Costco' } });
        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, {
                qty: 3,
                containerSize: 24,
                containerUnit: 'fl oz',
                room_id: 2,
                brand: 'Ragu',
                store: 'Costco',
                lastStocked: '2026-07-01',
                expiryDate: null
            })
        );
        // Modal closes on success.
        await waitFor(() => expect(screen.queryByText('Edit sauce')).not.toBeInTheDocument());
    });

    it('surfaces the action error in the panel when archiving fails', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        mockedPantry.updatePantry.mockRejectedValue(new Error('Archive failed'));
        await renderPantry();

        fireEvent.click(screen.getAllByLabelText('Archive item')[0]);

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
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedPantry.updatePantry.mockResolvedValue({ ...sauceItem, listed: false });
        await renderPantry();

        // The initial load already consumed a getPantryItems call; fail only
        // the post-archive background refetch, then fall back to the default
        // implementation for the manual refresh.
        mockedPantry.getPantryItems.mockRejectedValueOnce(new Error('refresh down'));
        fireEvent.click(screen.getAllByLabelText('Archive item')[0]);

        expect(await screen.findByText(/may be out of date/i)).toBeInTheDocument();
        // The mutation itself succeeded: no action error, no error page.
        expect(screen.queryByText('refresh down')).not.toBeInTheDocument();
        expect(screen.getByText('sauce')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Refresh/i }));
        await waitFor(() =>
            expect(screen.queryByText(/may be out of date/i)).not.toBeInTheDocument()
        );
    });

    it('keeps the stale-list notice up when the manual refresh fails again', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedPantry.updatePantry.mockResolvedValue({ ...sauceItem, listed: false });
        await renderPantry();

        mockedPantry.getPantryItems.mockRejectedValue(new Error('still down'));
        fireEvent.click(screen.getAllByLabelText('Archive item')[0]);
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
        expect(screen.getByText('sauce')).toBeInTheDocument();
    });

    it('keeps "Add to Grocery List" as a tooltipped placeholder', async () => {
        await renderPantry();

        const groceryButtons = screen.getAllByRole('button', { name: /Add to Grocery List/i });
        expect(groceryButtons[0]).toHaveAttribute(
            'title',
            'Grocery list generation is coming in a future plan'
        );
    });
});

describe('fetchPantry race guard', () => {
    // A manually resolvable promise, so the test controls exactly when each
    // overlapping getPantryItems call settles (independent of trigger order).
    function createDeferred<T>() {
        let resolve!: (value: T) => void;
        const promise = new Promise<T>(res => { resolve = res; });
        return { promise, resolve };
    }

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
        expect(await screen.findByText('beans')).toBeInTheDocument();
        expect(screen.queryByText('sauce')).not.toBeInTheDocument();

        // Now let the earlier-triggered, slower request resolve. It must be
        // discarded by the fetchSeqRef guard rather than overwriting state.
        await act(async () => {
            staleFetch.resolve([sauceItem]);
            await staleFetch.promise;
        });

        expect(screen.queryByText('sauce')).not.toBeInTheDocument();
        expect(screen.getByText('beans')).toBeInTheDocument();
    });
});

describe('Edit modal validation and failure paths', () => {
    async function openEditModal() {
        await renderPantry();
        fireEvent.click(screen.getAllByLabelText('Edit item')[0]);
        expect(await screen.findByText('Edit sauce')).toBeInTheDocument();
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

    it('rejects a zero container size without calling the API', async () => {
        await openEditModal();

        fireEvent.change(screen.getByLabelText('Container Size'), { target: { value: '0' } });
        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

        expect(
            await screen.findByText('Container size must be greater than 0.')
        ).toBeInTheDocument();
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
        expect(await screen.findByText('Edit sauce')).toBeInTheDocument();

        const unknownOption = screen.getByRole<HTMLOptionElement>('option', {
            name: '(unknown room)'
        });
        expect(unknownOption.selected).toBe(true);
    });

    it('shows a selected nonstandard containerUnit option not in the standard units list', async () => {
        // Seed an item with a unit outside the containerUnitOptions vocabulary
        // (e.g. a legacy or scanned-in value) — the modal must keep it visible
        // and selected rather than silently falling back to another unit.
        // 'unlisted-unit' is a deliberately-synthetic placeholder guaranteed to
        // stay outside the real vocabulary ('jar' graduated into packagingUnits),
        // hence the cast past the closed ContainerUnit union.
        const nonstandardUnitItem: PantryItem = {
            ...sauceItem,
            containerUnit: 'unlisted-unit' as PantryItem['containerUnit']
        };
        mockedPantry.getPantryItems.mockResolvedValue([nonstandardUnitItem]);
        mockedPantry.updatePantry.mockResolvedValue(nonstandardUnitItem);
        await renderPantry();

        fireEvent.click(screen.getAllByLabelText('Edit item')[0]);
        expect(await screen.findByText('Edit sauce')).toBeInTheDocument();

        const nonstandardOption = screen.getByRole<HTMLOptionElement>('option', {
            name: 'unlisted-unit'
        });
        expect(nonstandardOption.selected).toBe(true);

        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, {
                qty: 0.5,
                containerSize: 24,
                containerUnit: 'unlisted-unit',
                room_id: 2,
                brand: 'Ragu',
                store: null,
                lastStocked: '2026-07-01',
                expiryDate: null
            })
        );
        // Modal closes on success.
        await waitFor(() => expect(screen.queryByText('Edit sauce')).not.toBeInTheDocument());
    });

    it('renders containerUnit options from containerUnitOptions (no display-only x, packaging units present)', async () => {
        // Guards the containerUnitOptions 'x'-filtering against a regression
        // that reverts the edit modal to the combined `units` array: the
        // display-only 'x' pseudo-unit must not be offered, while the
        // packagingUnits members (e.g. 'jar') must be.
        await openEditModal();

        const unitSelect = within(screen.getByLabelText('Container Unit'));
        expect(unitSelect.queryByRole('option', { name: 'x' })).not.toBeInTheDocument();
        expect(unitSelect.getByRole('option', { name: 'jar' })).toBeInTheDocument();
    });

    it('sends room_id: null when the Room select is changed to "No room"', async () => {
        mockedPantry.updatePantry.mockResolvedValue({ ...sauceItem, room_id: null });
        await openEditModal();

        fireEvent.change(screen.getByLabelText('Room'), { target: { value: '' } });
        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, {
                qty: 0.5,
                containerSize: 24,
                containerUnit: 'fl oz',
                room_id: null,
                brand: 'Ragu',
                store: null,
                lastStocked: '2026-07-01',
                expiryDate: null
            })
        );
        // Modal closes on success.
        await waitFor(() => expect(screen.queryByText('Edit sauce')).not.toBeInTheDocument());
    });

    it('keeps the modal open and shows the error when the PUT fails', async () => {
        mockedPantry.updatePantry.mockRejectedValue(new Error('Server exploded'));
        await openEditModal();

        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

        expect(await screen.findByText('Server exploded')).toBeInTheDocument();
        expect(screen.getByText('Edit sauce')).toBeInTheDocument();
    });
});
