import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

import StoreManager from '@/components/Utils/StoreManager';
import { storesAPI } from '@/api/storesAPI';
import { APIError } from '@/api/baseAPI';
import { STORE_COLOR_PALETTE } from '@/lib/storeColors';
import { stubPointer } from '@/test-utils/pointer';

vi.mock('@/api/storesAPI', () => ({
    storesAPI: {
        getStores: vi.fn(),
        createStore: vi.fn(),
        updateStore: vi.fn(),
        deleteStore: vi.fn()
    }
}));

const mockedStores = vi.mocked(storesAPI);

beforeEach(() => {
    // Row actions are then reachable by label without opening a menu.
    stubPointer('touch');
    // Costco first on purpose: the component must sort by name.
    mockedStores.getStores.mockResolvedValue([
        { id: 1, name: 'Costco', color: '#2e7d32' },
        { id: 2, name: 'Aldi', color: '#1e40af' }
    ]);
});

afterEach(() => {
    vi.clearAllMocks();
});

const renderedNames = (pattern: RegExp): (string | null)[] =>
    screen.getAllByText(pattern).map(element => element.textContent);

async function renderManager() {
    render(<StoreManager />);
    await screen.findByText('Costco');
}

describe('StoreManager', () => {
    it('lists stores sorted by name with a color swatch and a count', async () => {
        await renderManager();

        expect(renderedNames(/^(Aldi|Costco)$/)).toEqual(['Aldi', 'Costco']);
        expect(screen.getByText('2 stores')).toBeInTheDocument();
        const costcoRow = screen.getByText('Costco').parentElement;
        const swatch = costcoRow?.querySelector<HTMLElement>('span[data-swatch]');
        expect(swatch).toBeTruthy();
        expect(swatch?.style.backgroundColor).toBe('rgb(46, 125, 50)');
    });

    it('shows an empty-state message when there are no stores', async () => {
        mockedStores.getStores.mockResolvedValue([]);
        render(<StoreManager />);

        expect(await screen.findByText('No stores yet. Add one above.')).toBeInTheDocument();
        expect(screen.getByText('0 stores')).toBeInTheDocument();
    });

    it('renders a load error when getStores fails', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedStores.getStores.mockRejectedValue(new Error('boom'));
        render(<StoreManager />);

        expect(await screen.findByText('Failed to load stores')).toBeInTheDocument();
        consoleError.mockRestore();
    });

    it('adds a store, sorts it in, clears the name and offers an unused color', async () => {
        mockedStores.createStore.mockResolvedValue({ id: 3, name: 'Albertsons', color: '#aa0000' });
        await renderManager();

        const addButton = screen.getByRole('button', { name: /Add Store/i });
        expect(addButton).toBeDisabled();

        fireEvent.change(screen.getByLabelText('New store name'), {
            target: { value: 'Albertsons' }
        });
        fireEvent.change(screen.getByLabelText('New store color'), {
            target: { value: '#aa0000' }
        });
        fireEvent.click(addButton);

        await waitFor(() =>
            expect(mockedStores.createStore).toHaveBeenCalledWith({
                name: 'Albertsons',
                color: '#aa0000'
            })
        );
        await screen.findByText('Albertsons');
        expect(renderedNames(/^(Albertsons|Aldi|Costco)$/)).toEqual([
            'Albertsons',
            'Aldi',
            'Costco'
        ]);
        expect(screen.getByLabelText('New store name')).toHaveValue('');
        expect(screen.getByLabelText('New store color')).toHaveValue(STORE_COLOR_PALETTE[1]);
    });

    it('disables Add Store while the name is blank', async () => {
        await renderManager();

        fireEvent.change(screen.getByLabelText('New store name'), { target: { value: '   ' } });
        expect(screen.getByRole('button', { name: /Add Store/i })).toBeDisabled();
    });

    it('shows the backend message and adds no row when create fails', async () => {
        mockedStores.createStore.mockRejectedValue(new APIError('Store already exists.', 409));
        await renderManager();

        fireEvent.change(screen.getByLabelText('New store name'), {
            target: { value: 'Albertsons' }
        });
        fireEvent.click(screen.getByRole('button', { name: /Add Store/i }));

        expect(await screen.findByText('Store already exists.')).toBeInTheDocument();
        expect(screen.queryByText('Albertsons')).not.toBeInTheDocument();
    });

    it('edits a store name and color', async () => {
        mockedStores.updateStore.mockResolvedValue({
            id: 1,
            name: 'Costco Wholesale',
            color: '#00ff00'
        });
        await renderManager();

        fireEvent.click(screen.getByLabelText('Edit Costco'));
        fireEvent.change(screen.getByLabelText('Store name'), {
            target: { value: 'Costco Wholesale' }
        });
        fireEvent.change(screen.getByLabelText('Store color'), { target: { value: '#00ff00' } });
        fireEvent.click(screen.getByLabelText('Save store'));

        await waitFor(() =>
            expect(mockedStores.updateStore).toHaveBeenCalledWith(1, {
                name: 'Costco Wholesale',
                color: '#00ff00'
            })
        );
        expect(await screen.findByText('Costco Wholesale')).toBeInTheDocument();
        expect(screen.queryByLabelText('Store name')).not.toBeInTheDocument();
    });

    it('sends the unchanged seeded color on a rename-only edit', async () => {
        mockedStores.updateStore.mockResolvedValue({
            id: 1,
            name: 'Costco Wholesale',
            color: '#2e7d32'
        });
        await renderManager();

        fireEvent.click(screen.getByLabelText('Edit Costco'));
        fireEvent.change(screen.getByLabelText('Store name'), {
            target: { value: 'Costco Wholesale' }
        });
        fireEvent.click(screen.getByLabelText('Save store'));

        await waitFor(() =>
            expect(mockedStores.updateStore).toHaveBeenCalledWith(1, {
                name: 'Costco Wholesale',
                color: '#2e7d32'
            })
        );
    });

    it('re-sorts the edited row after a rename', async () => {
        mockedStores.updateStore.mockResolvedValue({ id: 1, name: 'Acme', color: '#2e7d32' });
        await renderManager();

        fireEvent.click(screen.getByLabelText('Edit Costco'));
        fireEvent.change(screen.getByLabelText('Store name'), { target: { value: 'Acme' } });
        fireEvent.click(screen.getByLabelText('Save store'));

        await screen.findByText('Acme');
        expect(renderedNames(/^(Acme|Aldi)$/)).toEqual(['Acme', 'Aldi']);
    });

    it('leaves edit mode on Escape without calling the API', async () => {
        await renderManager();

        fireEvent.click(screen.getByLabelText('Edit Costco'));
        const nameInput = screen.getByLabelText('Store name');
        fireEvent.change(nameInput, { target: { value: 'Changed' } });
        fireEvent.keyDown(nameInput, { key: 'Escape' });

        expect(screen.queryByLabelText('Store name')).not.toBeInTheDocument();
        expect(screen.getByText('Costco')).toBeInTheDocument();
        expect(mockedStores.updateStore).not.toHaveBeenCalled();
    });

    it('leaves edit mode via Cancel edit without calling the API', async () => {
        await renderManager();

        fireEvent.click(screen.getByLabelText('Edit Costco'));
        fireEvent.change(screen.getByLabelText('Store name'), { target: { value: 'Changed' } });
        fireEvent.click(screen.getByLabelText('Cancel edit'));

        expect(screen.queryByLabelText('Store name')).not.toBeInTheDocument();
        expect(screen.getByText('Costco')).toBeInTheDocument();
        expect(mockedStores.updateStore).not.toHaveBeenCalled();
    });

    it('seeds the edit inputs from the store being edited', async () => {
        await renderManager();

        fireEvent.click(screen.getByLabelText('Edit Costco'));
        fireEvent.click(screen.getByLabelText('Cancel edit'));
        fireEvent.click(screen.getByLabelText('Edit Aldi'));

        expect(screen.getByLabelText('Store name')).toHaveValue('Aldi');
        expect(screen.getByLabelText('Store color')).toHaveValue('#1e40af');
    });

    it('shows the backend message when update fails', async () => {
        mockedStores.updateStore.mockRejectedValue(new APIError('Store already exists.', 409));
        await renderManager();

        fireEvent.click(screen.getByLabelText('Edit Costco'));
        fireEvent.change(screen.getByLabelText('Store name'), { target: { value: 'Aldi' } });
        fireEvent.click(screen.getByLabelText('Save store'));

        expect(await screen.findByText('Store already exists.')).toBeInTheDocument();
    });

    it('deletes a store after an inline confirm', async () => {
        mockedStores.deleteStore.mockResolvedValue({ id: 1, name: 'Costco', color: '#2e7d32' });
        await renderManager();

        fireEvent.click(screen.getByLabelText('Delete Costco'));
        expect(screen.getByText('Delete "Costco"?')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Yes' }));

        await waitFor(() => expect(mockedStores.deleteStore).toHaveBeenCalledWith(1));
        await waitFor(() => expect(screen.queryByText('Costco')).not.toBeInTheDocument());
        expect(screen.getByText('1 store')).toBeInTheDocument();
    });

    it('shows the 409 message and keeps the row when delete is refused', async () => {
        mockedStores.deleteStore.mockRejectedValue(
            new APIError('Store is used by 2 products.', 409)
        );
        await renderManager();

        fireEvent.click(screen.getByLabelText('Delete Costco'));
        fireEvent.click(screen.getByRole('button', { name: 'Yes' }));

        expect(await screen.findByText('Store is used by 2 products.')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('Cancel delete'));
        expect(screen.getByText('Costco')).toBeInTheDocument();
    });

    it('clears an earlier error when an edit starts', async () => {
        mockedStores.createStore.mockRejectedValue(new APIError('Store already exists.', 409));
        await renderManager();

        fireEvent.change(screen.getByLabelText('New store name'), { target: { value: 'Costco' } });
        fireEvent.click(screen.getByRole('button', { name: /Add Store/i }));
        expect(await screen.findByText('Store already exists.')).toBeInTheDocument();

        fireEvent.click(screen.getByLabelText('Edit Aldi'));
        expect(screen.queryByText('Store already exists.')).not.toBeInTheDocument();
    });

    it('clears an earlier error when a delete starts', async () => {
        mockedStores.createStore.mockRejectedValue(new APIError('Store already exists.', 409));
        await renderManager();

        fireEvent.change(screen.getByLabelText('New store name'), { target: { value: 'Costco' } });
        fireEvent.click(screen.getByRole('button', { name: /Add Store/i }));
        expect(await screen.findByText('Store already exists.')).toBeInTheDocument();

        fireEvent.click(screen.getByLabelText('Delete Aldi'));
        expect(screen.getByText('Delete "Aldi"?')).toBeInTheDocument();
        expect(screen.queryByText('Store already exists.')).not.toBeInTheDocument();
    });

    it('hides the empty state and the count after a failed load', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedStores.getStores.mockRejectedValue(new Error('boom'));
        render(<StoreManager />);

        expect(await screen.findByText('Failed to load stores')).toBeInTheDocument();
        expect(screen.queryByText('No stores yet. Add one above.')).not.toBeInTheDocument();
        expect(screen.queryByText('0 stores')).not.toBeInTheDocument();
        consoleError.mockRestore();
    });

    it('adds a store when Enter is pressed in the name field', async () => {
        mockedStores.createStore.mockResolvedValue({ id: 3, name: 'Albertsons', color: STORE_COLOR_PALETTE[1] });
        await renderManager();

        const nameInput = screen.getByLabelText('New store name');
        fireEvent.change(nameInput, { target: { value: 'Albertsons' } });
        fireEvent.keyDown(nameInput, { key: 'Enter' });

        await waitFor(() =>
            expect(mockedStores.createStore).toHaveBeenCalledWith({
                name: 'Albertsons',
                color: STORE_COLOR_PALETTE[1]
            })
        );
        expect(await screen.findByText('Albertsons')).toBeInTheDocument();
        expect(nameInput).toHaveValue('');
    });

    it('disables Save store while the edit name is blank', async () => {
        await renderManager();

        fireEvent.click(screen.getByLabelText('Edit Costco'));
        fireEvent.change(screen.getByLabelText('Store name'), { target: { value: '   ' } });
        expect(screen.getByLabelText('Save store')).toBeDisabled();
    });

    it('offers the first palette color when no store uses it', async () => {
        mockedStores.getStores.mockResolvedValue([{ id: 1, name: 'Costco', color: '#aa0000' }]);
        await renderManager();

        expect(screen.getByLabelText('New store color')).toHaveValue(STORE_COLOR_PALETTE[0]);
    });

    it('moves the default color on after each add', async () => {
        mockedStores.createStore
            .mockResolvedValueOnce({ id: 3, name: 'Lidl', color: STORE_COLOR_PALETTE[1] })
            .mockResolvedValueOnce({ id: 4, name: 'Wegmans', color: STORE_COLOR_PALETTE[2] });
        await renderManager();

        // Costco already uses the first palette color.
        expect(screen.getByLabelText('New store color')).toHaveValue(STORE_COLOR_PALETTE[1]);
        for (const name of ['Lidl', 'Wegmans']) {
            fireEvent.change(screen.getByLabelText('New store name'), { target: { value: name } });
            fireEvent.click(screen.getByRole('button', { name: /Add Store/i }));
            await screen.findByText(name);
        }

        expect(mockedStores.createStore.mock.calls.map(([store]) => store.color)).toEqual([
            STORE_COLOR_PALETTE[1],
            STORE_COLOR_PALETTE[2]
        ]);
        expect(screen.getByLabelText('New store color')).toHaveValue(STORE_COLOR_PALETTE[3]);
    });

    it('keeps a picked color while the name is typed and after a failed add', async () => {
        mockedStores.createStore.mockRejectedValue(new APIError('Store already exists.', 409));
        await renderManager();

        fireEvent.change(screen.getByLabelText('New store color'), {
            target: { value: '#aa0000' }
        });
        fireEvent.change(screen.getByLabelText('New store name'), { target: { value: 'Costco' } });
        expect(screen.getByLabelText('New store color')).toHaveValue('#aa0000');

        fireEvent.click(screen.getByRole('button', { name: /Add Store/i }));
        await screen.findByText('Store already exists.');
        expect(screen.getByLabelText('New store color')).toHaveValue('#aa0000');
    });

    it('frees a deleted store color and resets a picked one', async () => {
        mockedStores.deleteStore.mockResolvedValue({ id: 1, name: 'Costco', color: '#2e7d32' });
        await renderManager();

        fireEvent.change(screen.getByLabelText('New store color'), {
            target: { value: '#aa0000' }
        });
        fireEvent.click(screen.getByLabelText('Delete Costco'));
        fireEvent.click(screen.getByRole('button', { name: 'Yes' }));

        await waitFor(() => expect(screen.queryByText('Costco')).not.toBeInTheDocument());
        expect(screen.getByLabelText('New store color')).toHaveValue(STORE_COLOR_PALETTE[0]);
    });

    it('names the store that already uses a picked color and still adds', async () => {
        mockedStores.getStores.mockResolvedValue([{ id: 1, name: 'Costco', color: '#2E7D32' }]);
        mockedStores.createStore.mockResolvedValue({ id: 3, name: 'Lidl', color: '#2e7d32' });
        await renderManager();

        const hint = screen.getByRole('status');
        const colorInput = screen.getByLabelText('New store color');
        expect(hint).toBeEmptyDOMElement();

        fireEvent.change(colorInput, { target: { value: '#2e7d32' } });
        expect(hint).toHaveTextContent('Color already used by Costco');
        expect(colorInput).toHaveAccessibleDescription('Color already used by Costco');

        fireEvent.change(colorInput, { target: { value: '#aa0000' } });
        expect(hint).toBeEmptyDOMElement();

        fireEvent.change(colorInput, { target: { value: '#2e7d32' } });
        fireEvent.change(screen.getByLabelText('New store name'), { target: { value: 'Lidl' } });
        fireEvent.click(screen.getByRole('button', { name: /Add Store/i }));
        await screen.findByText('Lidl');
        expect(mockedStores.createStore).toHaveBeenCalledWith({ name: 'Lidl', color: '#2e7d32' });
        expect(hint).toBeEmptyDOMElement();
    });

    it('hints at a duplicate color in an edit row, ignoring the edited store', async () => {
        mockedStores.updateStore.mockResolvedValue({ id: 1, name: 'Costco', color: '#1e40af' });
        await renderManager();

        fireEvent.click(screen.getByLabelText('Edit Costco'));
        const colorInput = screen.getByLabelText('Store color');
        expect(colorInput).toHaveAccessibleDescription('');

        fireEvent.change(colorInput, { target: { value: '#1e40af' } });
        expect(colorInput).toHaveAccessibleDescription('Color already used by Aldi');

        fireEvent.change(colorInput, { target: { value: '#00ff00' } });
        expect(colorInput).toHaveAccessibleDescription('');

        fireEvent.change(colorInput, { target: { value: '#1e40af' } });
        fireEvent.click(screen.getByLabelText('Save store'));
        await waitFor(() =>
            expect(mockedStores.updateStore).toHaveBeenCalledWith(1, {
                name: 'Costco',
                color: '#1e40af'
            })
        );
    });
});
