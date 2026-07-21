import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

import RoomManager from '../RoomManager';
import { roomsAPI } from '../../../apiServiceClasses/roomsAPI';
import { pantryAPI } from '../../../apiServiceClasses/pantryAPI';

vi.mock('../../../apiServiceClasses/roomsAPI', () => ({
    roomsAPI: {
        getRooms: vi.fn(),
        createRoom: vi.fn(),
        updateRoom: vi.fn(),
        deleteRoom: vi.fn()
    }
}));
vi.mock('../../../apiServiceClasses/pantryAPI', () => ({
    pantryAPI: { getPantryItems: vi.fn() }
}));

const mockedRooms = vi.mocked(roomsAPI);
const mockedPantry = vi.mocked(pantryAPI);

beforeEach(() => {
    mockedRooms.getRooms.mockResolvedValue([
        { id: 1, name: 'Kitchen', parent_id: null },
        { id: 2, name: 'Freezer', parent_id: 1 }
    ]);
    mockedPantry.getPantryItems.mockResolvedValue([
        {
            id: 11,
            ingredient_id: 7,
            room_id: 1,
            containerSize: 24,
            containerUnit: 'fl oz',
            qty: 0.5,
            lastStocked: '2026-07-01',
            listed: true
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
});
