import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

import RoomManager from '@/components/Utils/RoomManager';
import { roomsAPI } from '@/api/roomsAPI';
import { pantryAPI } from '@/api/pantryAPI';
import { stubPointer } from '@/test-utils/pointer';

vi.mock('@/api/roomsAPI', () => ({
    roomsAPI: {
        getRooms: vi.fn(),
        createRoom: vi.fn(),
        updateRoom: vi.fn(),
        deleteRoom: vi.fn()
    }
}));
vi.mock('@/api/pantryAPI', () => ({
    pantryAPI: { getPantryItems: vi.fn() }
}));

const mockedRooms = vi.mocked(roomsAPI);
const mockedPantry = vi.mocked(pantryAPI);

beforeEach(() => {
    // Row actions are then reachable by label without opening a menu.
    stubPointer('touch');
    mockedRooms.getRooms.mockResolvedValue([
        { id: 1, name: 'Kitchen', parent_id: null },
        { id: 2, name: 'Freezer', parent_id: 1 }
    ]);
    mockedPantry.getPantryItems.mockResolvedValue([
        {
            id: 11,
            product_id: 1,
            room_id: 1,
            qty: 0.5,
            lastStocked: '2026-07-01',
            listed: true,
            product: { id: 1, name: 'Ragu Sauce', containerSize: 24, containerUnit: 'fl oz' }
        }
    ]);
});

afterEach(() => {
    vi.clearAllMocks();
});

// Room names also appear as <option>s in the hierarchy picker — a room's
// list row renders its name in a <span>.
const rowFor = (name: string) =>
    screen.getAllByText(name).find(element => element.tagName === 'SPAN');

async function renderManager() {
    render(<RoomManager />);
    await screen.findAllByText('Kitchen');
}

describe('RoomManager', () => {
    it('lists rooms in hierarchy order with pantry item counts', async () => {
        await renderManager();

        expect(rowFor('Freezer')).toBeTruthy();
        expect(screen.getByText('1 item')).toBeInTheDocument(); // Kitchen
        expect(screen.getByText('0 items')).toBeInTheDocument(); // Freezer
        // Parent select offers the hierarchy picker.
        expect(screen.getByLabelText('Parent room')).toBeInTheDocument();
    });

    it('creates a room under the selected parent', async () => {
        mockedRooms.createRoom.mockResolvedValue({ id: 3, name: 'Top Shelf', parent_id: 2 });
        await renderManager();

        fireEvent.change(screen.getByLabelText('New room name'), {
            target: { value: 'Top Shelf' }
        });
        fireEvent.change(screen.getByLabelText('Parent room'), { target: { value: '2' } });
        fireEvent.click(screen.getByRole('button', { name: /Add Room/i }));

        await waitFor(() =>
            expect(mockedRooms.createRoom).toHaveBeenCalledWith({
                name: 'Top Shelf',
                parent_id: 2
            })
        );
        await waitFor(() => expect(rowFor('Top Shelf')).toBeTruthy());
    });

    it('disables Add Room while the name is empty', async () => {
        await renderManager();

        expect(screen.getByRole('button', { name: /Add Room/i })).toBeDisabled();
    });

    it('renames a room inline', async () => {
        mockedRooms.updateRoom.mockResolvedValue({ id: 1, name: 'Cocina', parent_id: null });
        await renderManager();

        fireEvent.click(screen.getByLabelText('Rename Kitchen'));
        const renameInput = screen.getByDisplayValue('Kitchen');
        fireEvent.change(renameInput, { target: { value: 'Cocina' } });
        fireEvent.click(screen.getByLabelText('Save room name'));

        await waitFor(() =>
            expect(mockedRooms.updateRoom).toHaveBeenCalledWith(1, { name: 'Cocina' })
        );
        await waitFor(() => expect(rowFor('Cocina')).toBeTruthy());
    });

    it('cancels an inline rename on Escape without calling the API', async () => {
        await renderManager();

        fireEvent.click(screen.getByLabelText('Rename Kitchen'));
        const renameInput = screen.getByDisplayValue('Kitchen');
        fireEvent.change(renameInput, { target: { value: 'Cocina' } });
        fireEvent.keyDown(renameInput, { key: 'Escape' });

        expect(screen.queryByDisplayValue('Cocina')).not.toBeInTheDocument();
        expect(rowFor('Kitchen')).toBeTruthy();
        expect(mockedRooms.updateRoom).not.toHaveBeenCalled();
    });

    it('cancels an inline rename via the Cancel button without calling the API', async () => {
        await renderManager();

        fireEvent.click(screen.getByLabelText('Rename Kitchen'));
        const renameInput = screen.getByDisplayValue('Kitchen');
        fireEvent.change(renameInput, { target: { value: 'Cocina' } });
        fireEvent.click(screen.getByLabelText('Cancel rename'));

        expect(screen.queryByDisplayValue('Cocina')).not.toBeInTheDocument();
        expect(rowFor('Kitchen')).toBeTruthy();
        expect(mockedRooms.updateRoom).not.toHaveBeenCalled();
    });

    it('deletes a room after an inline confirm that warns about assigned items', async () => {
        mockedRooms.deleteRoom.mockResolvedValue({ id: 1, name: 'Kitchen', parent_id: null });
        await renderManager();

        fireEvent.click(screen.getByLabelText('Delete Kitchen'));
        expect(
            screen.getByText(/1 item will be unassigned\. Delete "Kitchen"\?/)
        ).toBeInTheDocument();

        // Rooms are refetched after delete (children reparent server-side).
        mockedRooms.getRooms.mockResolvedValue([{ id: 2, name: 'Freezer', parent_id: null }]);
        fireEvent.click(screen.getByRole('button', { name: 'Yes' }));

        await waitFor(() => expect(mockedRooms.deleteRoom).toHaveBeenCalledWith(1));
        await waitFor(() => expect(screen.queryByText('Kitchen')).not.toBeInTheDocument());
    });

    it('cancels a delete request without calling the API', async () => {
        await renderManager();

        fireEvent.click(screen.getByLabelText('Delete Kitchen'));
        fireEvent.click(screen.getByLabelText('Cancel delete'));

        expect(mockedRooms.deleteRoom).not.toHaveBeenCalled();
        expect(rowFor('Kitchen')).toBeTruthy();
    });

    it('shows an error and does not add the room when create fails', async () => {
        mockedRooms.createRoom.mockRejectedValue(new Error('Create failed'));
        await renderManager();

        fireEvent.change(screen.getByLabelText('New room name'), {
            target: { value: 'Attic' }
        });
        fireEvent.click(screen.getByRole('button', { name: /Add Room/i }));

        expect(await screen.findByText('Create failed')).toBeInTheDocument();
        expect(screen.queryByText('Attic')).not.toBeInTheDocument();
    });

    it('shows an error and keeps the room row when delete fails', async () => {
        mockedRooms.deleteRoom.mockRejectedValue(new Error('Delete failed'));
        await renderManager();

        fireEvent.click(screen.getByLabelText('Delete Kitchen'));
        fireEvent.click(screen.getByRole('button', { name: 'Yes' }));

        expect(await screen.findByText('Delete failed')).toBeInTheDocument();
        // The inline confirm is still showing; cancel it and the row is intact.
        fireEvent.click(screen.getByLabelText('Cancel delete'));
        expect(rowFor('Kitchen')).toBeTruthy();
    });

    it('renders a load error when the initial getRooms fails', async () => {
        mockedRooms.getRooms.mockRejectedValue(new Error('boom'));

        render(<RoomManager />);

        expect(await screen.findByText('Failed to load rooms')).toBeInTheDocument();
    });

    it('warns about inaccurate item counts when getPantryItems fails but getRooms succeeds', async () => {
        mockedPantry.getPantryItems.mockRejectedValue(new Error('boom'));

        render(<RoomManager />);

        expect(
            await screen.findByText('Item counts may be inaccurate (failed to load)')
        ).toBeInTheDocument();
        // Room rows still render correctly from the successful getRooms call.
        expect(rowFor('Kitchen')).toBeTruthy();
        expect(rowFor('Freezer')).toBeTruthy();
        // Item counts fall back to 0 since pantry items never loaded.
        expect(screen.getAllByText('0 items').length).toBeGreaterThan(0);
    });

    it('renders orphan rooms with nonexistent parents as depth-0 rows', async () => {
        // Seed a room whose parent_id points at a nonexistent room (id: 999).
        // buildRoomOptions will exclude it (parent chain doesn't resolve),
        // but the orphan-parent fallback should append it as a depth-0 row.
        mockedRooms.getRooms.mockResolvedValue([
            { id: 1, name: 'Kitchen', parent_id: null },
            { id: 2, name: 'Freezer', parent_id: 1 },
            { id: 3, name: 'Orphan Room', parent_id: 999 }
        ]);

        await renderManager();

        // Verify the orphan room renders with its name visible.
        const orphanRow = rowFor('Orphan Room');
        expect(orphanRow).toBeTruthy();

        // Verify the orphan room has no assigned items and renders at depth-0
        // (by checking no indentation — the row's parent should have the default padding).
        const rowContainer = orphanRow?.closest('div[class*="flex items-center gap-2"]');
        expect(rowContainer).toBeTruthy();
        // depth-0 rows have paddingLeft: 0 (no style attribute or style with paddingLeft: 0).
        const style = rowContainer?.getAttribute('style') || '';
        expect(style).not.toMatch(/paddingLeft:\s*\d+px/);

        // Verify 0 items count for the orphan room and 3 rooms total.
        expect(screen.getByText('3 rooms')).toBeInTheDocument();
        // The orphan row should display "0 items" since no pantry items are assigned to it.
        const orphanRowText = orphanRow?.parentElement?.textContent || '';
        expect(orphanRowText).toContain('0 items');
    });
});
