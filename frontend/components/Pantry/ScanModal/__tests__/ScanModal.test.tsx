import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

import ScanModal, { PantryItemModalMode } from '@/components/Pantry/ScanModal/_ScanModal';
import ProductCreateForm from '@/components/Pantry/ScanModal/ProductCreateForm';
import { APIError } from '@/api/baseAPI';
import { productsAPI } from '@/api/productsAPI';
import { pantryAPI } from '@/api/pantryAPI';
import { roomsAPI } from '@/api/roomsAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { storesAPI } from '@/api/storesAPI';
import { Ingredient, PantryItem, Product, Store } from '@/types/MealPlanTypes';
import { containerUnitOptions } from '@/assets/constants';

// The camera/scan-loop hooks are device-bound; tests drive the modal's modes by
// controlling what useScanLoop reports as detected (modeled on barcode-scanner's
// ScanModal.test.jsx, which injected `detected` as a prop).
const scanState: { detected: { value: string; format: string } | null } = { detected: null };
const clearDetected = vi.fn();
const startCamera = vi.fn();

vi.mock('@/hooks/useCamera', () => ({
    useCamera: () => ({
        cameraActive: false,
        supported: true,
        cameraError: null,
        videoRef: { current: null },
        detectorRef: { current: null },
        startCamera,
        stopCamera: vi.fn()
    })
}));

vi.mock('@/hooks/useScanLoop', () => ({
    useScanLoop: () => ({ detected: scanState.detected, clearDetected })
}));

vi.mock('@/api/productsAPI', () => ({
    productsAPI: {
        getProductByBarcode: vi.fn(),
        createProduct: vi.fn(),
        getProducts: vi.fn(),
        updateProduct: vi.fn()
    }
}));
vi.mock('@/api/pantryAPI', () => ({
    pantryAPI: { getPantryItems: vi.fn(), updatePantry: vi.fn(), createPantryItem: vi.fn() }
}));
vi.mock('@/api/roomsAPI', () => ({
    roomsAPI: { getRooms: vi.fn() }
}));
vi.mock('@/api/ingredientsAPI', () => ({
    ingredientsAPI: { getIngredients: vi.fn(), createIngredient: vi.fn(), updateIngredient: vi.fn() }
}));
vi.mock('@/api/storesAPI', () => ({ storesAPI: { getStores: vi.fn() } }));

const mockedProducts = vi.mocked(productsAPI);
const mockedPantry = vi.mocked(pantryAPI);
const mockedRooms = vi.mocked(roomsAPI);
const mockedIngredients = vi.mocked(ingredientsAPI);
const mockedStores = vi.mocked(storesAPI);

const ragu: Product = {
    id: 1,
    barcode: '036200002506',
    format: 'ean_13',
    name: 'Old World Style Traditional Spaghetti Sauce',
    brand: 'Ragu',
    containerSize: 24,
    containerUnit: 'fl oz',
    ingredient_id: 7
};

const raguInstance: PantryItem = {
    id: 11,
    product_id: 1,
    room_id: 1,
    qty: 0.5,
    lastStocked: '2026-07-01',
    listed: true,
    product: ragu
};

function renderModal(mode?: PantryItemModalMode) {
    const props = {
        onClose: vi.fn(),
        checkDBForIngredient: vi.fn().mockResolvedValue(0),
        refreshPantry: vi.fn()
    };
    const { unmount } = render(<ScanModal mode={mode} {...props} />);
    return { ...props, unmount };
}

// Type into the searchable Ingredient combobox, then pick the matching option
// (options load asynchronously with the reference data, hence findByRole).
// Focus first, as a real user typing would: MUI resyncs an unfocused input's
// text to the selected option's label on re-render.
function typeIngredientSearch(search: string) {
    const input = screen.getByLabelText(/^Ingredient$/i);
    act(() => input.focus());
    fireEvent.change(input, { target: { value: search } });
}

async function chooseIngredient(search: string, optionName: string) {
    typeIngredientSearch(search);
    fireEvent.click(await screen.findByRole('option', { name: optionName }));
}

// Simulate typing into the Density number input. jsdom never sets
// validity.badInput, so stub it: unparseable text (e.g. "1e") reads as value ''
// with badInput true in a real browser.
function inputDensity(value: string, { badInput = false }: { badInput?: boolean } = {}) {
    const input = screen.getByLabelText(/^Density$/i);
    Object.defineProperty(input, 'validity', {
        configurable: true,
        value: { badInput }
    });
    fireEvent.input(input, { target: { value } });
}

// Fill the create form's product name and new-ingredient name.
function fillNewProduct(name: string) {
    fireEvent.change(screen.getByLabelText(/Product Name/i), { target: { value: name } });
    fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
        target: { value: name.toLowerCase() }
    });
}

// Click Save the way a user would. For a value under an input's `min`, native
// constraint validation blocks that click (jsdom enforces it, as browsers do):
// pin that handleSubmit never ran, then submit the form directly so its own
// guard is exercised too. The density input's min="0" stops -1 natively; 0
// passes it, so the guard is the only check for 0.
function saveCreateForm({ blockedNatively }: { blockedNatively: boolean }) {
    const saveButton = screen.getByRole('button', { name: /^Save$/i });
    fireEvent.click(saveButton);
    if (!blockedNatively) return;
    expect(screen.queryByText(/must be greater than 0/i)).not.toBeInTheDocument();
    const form = saveButton.closest('form');
    if (!form) throw new Error('Save button is not inside a form');
    fireEvent.submit(form);
}

beforeEach(() => {
    scanState.detected = { value: '036200002506', format: 'ean_13' };
    mockedRooms.getRooms.mockResolvedValue([{ id: 1, name: 'Pantry', parent_id: null }]);
    mockedIngredients.getIngredients.mockResolvedValue([]);
    mockedStores.getStores.mockResolvedValue([]);
});

afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
});

describe('ScanModal mode switch', () => {
    it('shows the scanner view while nothing has been detected', async () => {
        scanState.detected = null;

        renderModal();
        // Flush the mount-time rooms/ingredients reference fetch.
        await act(async () => {});

        expect(screen.getByRole('button', { name: /Start Camera/i })).toBeInTheDocument();
        expect(mockedProducts.getProductByBarcode).not.toHaveBeenCalled();
    });

    it('enters list mode for a known product, fetching instances with include_unlisted', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(ragu);
        mockedPantry.getPantryItems.mockResolvedValue([raguInstance]);

        renderModal();

        expect(await screen.findByText(ragu.name)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Add another/i })).toBeInTheDocument();
        expect(mockedProducts.getProductByBarcode).toHaveBeenCalledWith('036200002506');
        expect(mockedPantry.getPantryItems).toHaveBeenCalledWith({
            product_id: 1,
            include_unlisted: true
        });
    });

    it('enters form mode for an unknown barcode', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);

        renderModal();

        expect(await screen.findByLabelText(/Product Name/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/Ingredient Name/i)).toBeInTheDocument();
        expect(mockedPantry.getPantryItems).not.toHaveBeenCalled();
    });
});

describe('ScanModal archive-at-zero', () => {
    beforeEach(() => {
        mockedProducts.getProductByBarcode.mockResolvedValue(ragu);
        mockedPantry.getPantryItems.mockResolvedValue([raguInstance]);
    });

    it('asks in an in-app dialog above the modal before archiving at 0, then archives on Archive', async () => {
        mockedPantry.updatePantry.mockResolvedValue({ ...raguInstance, qty: 0, listed: false });

        renderModal();
        await screen.findByText(ragu.name);

        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '0' } });
        fireEvent.click(screen.getByRole('button', { name: /Save quantity/i }));

        // One message for both modes, pointing at the archived section's label.
        const dialog = screen.getByRole('alertdialog', { name: 'Archive item?' });
        expect(dialog).toHaveTextContent(/archive this item\?.*"Previously removed"/);
        // Stacks above the full-screen scan modal (z-30).
        expect(screen.getByTestId('confirm-dialog-backdrop')).toHaveClass('z-50');
        expect(mockedPantry.updatePantry).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Archive' }));

        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, { qty: 0, listed: false })
        );
        await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    });

    it('clamps a directly-typed negative quantity to 0 before committing', async () => {
        mockedPantry.updatePantry.mockResolvedValue({ ...raguInstance, qty: 0, listed: false });

        renderModal();
        await screen.findByText(ragu.name);

        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '-5' } });
        fireEvent.click(screen.getByRole('button', { name: /Save quantity/i }));
        fireEvent.click(screen.getByRole('button', { name: 'Archive' }));

        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, { qty: 0, listed: false })
        );
    });

    it('does not archive when the dialog is cancelled, and keeps the scan modal open', async () => {
        renderModal();
        await screen.findByText(ragu.name);

        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '0' } });
        fireEvent.click(screen.getByRole('button', { name: /Save quantity/i }));
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(mockedPantry.updatePantry).not.toHaveBeenCalled();
        expect(screen.getByText(ragu.name)).toBeInTheDocument();
    });

    it('commits a fractional non-zero quantity without a dialog', async () => {
        mockedPantry.updatePantry.mockResolvedValue({ ...raguInstance, qty: 0.25 });

        renderModal();
        await screen.findByText(ragu.name);

        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '0.25' } });
        fireEvent.click(screen.getByRole('button', { name: /Save quantity/i }));

        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, { qty: 0.25 })
        );
    });
});

describe('ScanModal quantity stepper', () => {
    beforeEach(() => {
        mockedProducts.getProductByBarcode.mockResolvedValue(ragu);
        mockedPantry.getPantryItems.mockResolvedValue([raguInstance]);
    });

    it('increments and decrements via the +/- buttons, clamping at 0', async () => {
        renderModal();
        await screen.findByText(ragu.name);

        const qtyInput = screen.getByLabelText('Quantity') as HTMLInputElement;
        expect(qtyInput.value).toBe('0.5');

        fireEvent.click(screen.getByRole('button', { name: /Increase quantity/i }));
        expect(qtyInput.value).toBe('1.5');

        fireEvent.click(screen.getByRole('button', { name: /Decrease quantity/i }));
        expect(qtyInput.value).toBe('0.5');

        fireEvent.click(screen.getByRole('button', { name: /Decrease quantity/i }));
        expect(qtyInput.value).toBe('0');

        // Already at 0 — another decrement must clamp rather than go negative.
        fireEvent.click(screen.getByRole('button', { name: /Decrease quantity/i }));
        expect(qtyInput.value).toBe('0');
    });

    // Covers the other side of InstanceRow's mount-skip guard: skipping the
    // redundant mount pass must not stop a genuine server-side change from
    // reaching the input. The race the guard fixes (mount effect landing after
    // the user has typed) can't be reproduced under act(), which flushes effects
    // before any event can interleave; its detector was this suite's own 1-in-15
    // flake rate before the fix.
    it('re-syncs the stepper when the server stores a different quantity than was typed', async () => {
        mockedPantry.updatePantry.mockResolvedValue({ ...raguInstance, qty: 3 });

        renderModal();
        await screen.findByText(ragu.name);

        const qtyInput = screen.getByLabelText('Quantity') as HTMLInputElement;
        fireEvent.change(qtyInput, { target: { value: '2' } });
        fireEvent.click(screen.getByRole('button', { name: /Save quantity/i }));

        await waitFor(() => expect(mockedPantry.updatePantry).toHaveBeenCalledWith(11, { qty: 2 }));
        await waitFor(() => expect(qtyInput.value).toBe('3'));
    });
});

describe('ScanModal archived instances', () => {
    it('lists archived instances and restores them with listed:true', async () => {
        const archived: PantryItem = { ...raguInstance, id: 12, qty: 0, listed: false };
        mockedProducts.getProductByBarcode.mockResolvedValue(ragu);
        mockedPantry.getPantryItems.mockResolvedValue([archived]);
        mockedPantry.updatePantry.mockResolvedValue({ ...archived, qty: 1, listed: true });

        renderModal();

        expect(await screen.findByText(/Previously removed/i)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Restore/i }));

        await waitFor(() =>
            expect(mockedPantry.updatePantry).toHaveBeenCalledWith(12, { listed: true, qty: 1 })
        );
    });
});

describe('ScanModal unknown-product create flow', () => {
    it('POSTs ingredient → product → pantry item in order, awaiting each id', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'sauce' });
        mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9, ingredient_id: 42 });
        mockedPantry.createPantryItem.mockResolvedValue({
            ...raguInstance,
            id: 21,
            product_id: 9,
            qty: 1
        });

        const props = renderModal();
        await screen.findByLabelText(/Product Name/i);

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());

        // The freshly created ingredient id feeds the product POST, and the
        // awaited product id feeds the pantry-item POST (no create race).
        expect(mockedProducts.createProduct).toHaveBeenCalledWith(
            expect.objectContaining({
                barcode: '036200002506',
                format: 'ean_13',
                name: 'Spaghetti Sauce',
                ingredient_id: 42
            })
        );
        expect(mockedPantry.createPantryItem).toHaveBeenCalledWith({
            product_id: 9,
            qty: 1,
            room_id: null,
            lastStocked: expect.any(String)
        });
        expect(props.refreshPantry).toHaveBeenCalled();
        expect(await screen.findByText(/added to the pantry/i)).toBeInTheDocument();
    });

    it('reuses an existing ingredient id without creating a duplicate', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9, ingredient_id: 7 });
        mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 22 });

        const props = renderModal();
        props.checkDBForIngredient.mockResolvedValue(7);
        await screen.findByLabelText(/Product Name/i);

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(mockedIngredients.createIngredient).not.toHaveBeenCalled();
        expect(mockedProducts.createProduct).toHaveBeenCalledWith(
            expect.objectContaining({ ingredient_id: 7 })
        );
    });

    it('creates a new ingredient with its qualifiers, density and units', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'pasta sauce' });
        mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9, ingredient_id: 42 });
        mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 23 });

        const props = renderModal();
        await screen.findByLabelText(/Product Name/i);

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Marinara' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: ' pasta sauce ' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Qualifiers/i), {
            target: { value: 'red, tomato' }
        });
        fireEvent.change(screen.getByLabelText(/^Density$/i), { target: { value: '1.05' } });
        fireEvent.change(screen.getByLabelText(/Mass Unit/i), { target: { value: 'g' } });
        fireEvent.change(screen.getByLabelText(/Per Unit/i), { target: { value: 'mL' } });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        const expectedIngredient = {
            name: 'pasta sauce',
            qualifiers: ['red', 'tomato'],
            density: 1.05,
            massUnit: 'g',
            volumeUnit: 'mL'
        };
        expect(props.checkDBForIngredient).toHaveBeenCalledWith(expectedIngredient);
        expect(mockedIngredients.createIngredient).toHaveBeenCalledWith(expectedIngredient);
        expect(mockedProducts.createProduct).toHaveBeenCalledWith(
            expect.objectContaining({ ingredient_id: 42 })
        );
    });

    it('offers x (value ea) in Per Unit and creates a per-ea density ingredient', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedIngredients.createIngredient.mockResolvedValue({ id: 43, name: 'egg' });
        mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9, ingredient_id: 43 });
        mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 24 });

        renderModal();
        await screen.findByLabelText(/Product Name/i);

        const perUnit = screen.getByLabelText(/Per Unit/i);
        const countOption = within(perUnit).getByRole('option', { name: 'x' }) as HTMLOptionElement;
        expect(countOption.value).toBe('ea');
        expect(within(perUnit).queryByRole('option', { name: 'ea' })).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText(/Product Name/i), { target: { value: 'Eggs' } });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), { target: { value: 'egg' } });
        fireEvent.change(screen.getByLabelText(/^Density$/i), { target: { value: '50' } });
        fireEvent.change(screen.getByLabelText(/Mass Unit/i), { target: { value: 'g' } });
        fireEvent.change(perUnit, { target: { value: 'ea' } });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(mockedIngredients.createIngredient).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'egg', density: 50, massUnit: 'g', volumeUnit: 'ea' })
        );
    });

    it('links a picked existing ingredient without looking up or creating one', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedIngredients.getIngredients.mockResolvedValue([
            { id: 5, name: 'butter', qualifiers: ['salted'] }
        ]);
        mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9, ingredient_id: 5 });
        mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 24 });

        const props = renderModal();
        await screen.findByLabelText(/Product Name/i);

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Kerrygold' }
        });
        await chooseIngredient('butt', 'butter (salted)');
        expect(screen.queryByLabelText(/Ingredient Name/i)).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(props.checkDBForIngredient).not.toHaveBeenCalled();
        expect(mockedIngredients.createIngredient).not.toHaveBeenCalled();
        expect(mockedIngredients.updateIngredient).not.toHaveBeenCalled();
        expect(mockedProducts.createProduct).toHaveBeenCalledWith(
            expect.objectContaining({ ingredient_id: 5 })
        );
    });

    it('saves a product with no ingredient without looking up or creating one', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9, ingredient_id: null });
        mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 26, product_id: 9 });

        const props = renderModal();
        await screen.findByLabelText(/Product Name/i);

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Paper towels' }
        });
        await chooseIngredient('no ing', 'No ingredient');
        expect(screen.queryByLabelText(/Ingredient Name/i)).not.toBeInTheDocument();
        expect(screen.queryByLabelText(/^Density$/i)).not.toBeInTheDocument();
        expect(screen.getByText('This product is saved without an ingredient.')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(props.checkDBForIngredient).not.toHaveBeenCalled();
        expect(mockedIngredients.createIngredient).not.toHaveBeenCalled();
        expect(mockedIngredients.updateIngredient).not.toHaveBeenCalled();
        const created = mockedProducts.createProduct.mock.calls[0][0];
        expect(created.ingredient_id).toBeUndefined();
        expect(created.barcode).toBe('036200002506');
    });
});

describe('ScanModal create-form store select', () => {
    // Each test sets its own create mocks: vi.clearAllMocks() keeps
    // implementations, so relying on an earlier test's values would break a
    // test run alone. fillNewProduct types Ingredient Name too, and
    // renderModal's checkDBForIngredient resolves 0, so each save creates it.
    beforeEach(() => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'spaghetti sauce' });
        mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9 });
        mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 27, product_id: 9 });
    });

    it('sends the chosen store with the new product', async () => {
        mockedStores.getStores.mockResolvedValue([
            { id: 4, name: 'Trader Joe’s', color: '#b91c1c' },
            { id: 3, name: 'Costco', color: '#2e7d32' }
        ]);

        renderModal();
        await screen.findByLabelText(/Product Name/i);
        fillNewProduct('Spaghetti Sauce');

        const storeSelect = screen.getByLabelText(/^Store$/i);
        // Stores load with the other reference data; they list sorted by name.
        await within(storeSelect).findByRole('option', { name: 'Costco' });
        expect(
            within(storeSelect)
                .getAllByRole('option')
                .map(option => option.textContent)
        ).toEqual(['No store', 'Costco', 'Trader Joe’s']);

        fireEvent.change(storeSelect, { target: { value: '3' } });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(mockedProducts.createProduct).toHaveBeenCalledWith(
            expect.objectContaining({ store_id: 3 })
        );
    });

    it('omits store_id when no store is chosen', async () => {
        mockedStores.getStores.mockResolvedValue([{ id: 3, name: 'Costco', color: '#2e7d32' }]);

        renderModal();
        await screen.findByLabelText(/Product Name/i);
        fillNewProduct('Spaghetti Sauce');
        await within(screen.getByLabelText(/^Store$/i)).findByRole('option', { name: 'Costco' });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(mockedProducts.createProduct.mock.calls[0][0].store_id).toBeUndefined();
    });
});

describe('ProductCreateForm ingredient search', () => {
    beforeEach(() => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedIngredients.getIngredients.mockResolvedValue([
            { id: 3, name: 'strawberries' },
            { id: 5, name: 'butter', qualifiers: ['salted'] },
            { id: 6, name: 'apples', qualifiers: ['gala'] },
            { id: 7, name: 'butter', qualifiers: ['unsalted'] }
        ]);
    });

    async function optionNames() {
        const listbox = await screen.findByRole('listbox');
        return within(listbox)
            .getAllByRole('option')
            .map(option => option.textContent);
    }

    it('lists ingredients alphabetically under pinned "+ New ingredient" and "No ingredient"', async () => {
        renderModal();
        await screen.findByLabelText(/Product Name/i);
        await waitFor(() => expect(mockedIngredients.getIngredients).toHaveBeenCalled());

        fireEvent.keyDown(screen.getByLabelText(/^Ingredient$/i), { key: 'ArrowDown' });

        await waitFor(async () =>
            expect(await optionNames()).toEqual([
                '+ New ingredient',
                'No ingredient',
                'apples (gala)',
                'butter (salted)',
                'butter (unsalted)',
                'strawberries'
            ])
        );
    });

    it('filters as you type, case-insensitively, keeping "+ New ingredient"', async () => {
        renderModal();
        await screen.findByLabelText(/Product Name/i);

        typeIngredientSearch('BUT');
        await waitFor(async () =>
            expect(await optionNames()).toEqual([
                '+ New ingredient',
                'No ingredient',
                'butter (salted)',
                'butter (unsalted)'
            ])
        );

        typeIngredientSearch('zzz');
        await waitFor(async () => expect(await optionNames()).toEqual(['+ New ingredient', 'No ingredient']));
    });

    it('keeps "No ingredient" offered while searching', async () => {
        renderModal();
        await screen.findByLabelText(/Product Name/i);

        typeIngredientSearch('xyz');
        await waitFor(async () =>
            expect(await optionNames()).toEqual(['+ New ingredient', 'No ingredient'])
        );
    });

    it('switches back to the new-ingredient fields when "+ New ingredient" is picked', async () => {
        renderModal();
        await screen.findByLabelText(/Product Name/i);

        await chooseIngredient('straw', 'strawberries');
        expect(screen.queryByLabelText(/Ingredient Name/i)).not.toBeInTheDocument();

        // "+ New ingredient" survives any search text.
        await chooseIngredient('new', '+ New ingredient');
        expect(screen.getByLabelText(/Ingredient Name/i)).toBeInTheDocument();
    });

    it('reopens on the full list after a pick, with the picked ingredient selected', async () => {
        renderModal();
        await screen.findByLabelText(/Product Name/i);

        await chooseIngredient('straw', 'strawberries');
        const input = screen.getByLabelText(/^Ingredient$/i);
        expect(input).toHaveValue('strawberries');

        // The input still shows the picked label; reopening must not filter by it.
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        await waitFor(async () =>
            expect(await optionNames()).toEqual([
                '+ New ingredient',
                'No ingredient',
                'apples (gala)',
                'butter (salted)',
                'butter (unsalted)',
                'strawberries'
            ])
        );
        expect(screen.getByRole('option', { name: 'strawberries' })).toHaveAttribute('aria-selected', 'true');
    });

    it('matches a qualifier search, ignoring surrounding spaces and case', async () => {
        renderModal();
        await screen.findByLabelText(/Product Name/i);

        typeIngredientSearch('  Gala  ');
        await waitFor(async () => expect(await optionNames()).toEqual(['+ New ingredient', 'No ingredient', 'apples (gala)']));
    });

    it('sorts mixed-case ingredient names case-insensitively', async () => {
        mockedIngredients.getIngredients.mockResolvedValue([
            { id: 1, name: 'banana' },
            { id: 2, name: 'Date' },
            { id: 3, name: 'cherry' },
            { id: 4, name: 'Apple' }
        ]);
        renderModal();
        await screen.findByLabelText(/Product Name/i);
        await waitFor(() => expect(mockedIngredients.getIngredients).toHaveBeenCalled());

        fireEvent.keyDown(screen.getByLabelText(/^Ingredient$/i), { key: 'ArrowDown' });
        await waitFor(async () =>
            expect(await optionNames()).toEqual(['+ New ingredient', 'No ingredient', 'Apple', 'banana', 'cherry', 'Date'])
        );
    });

    it('picks an ingredient with the keyboard', async () => {
        renderModal();
        await screen.findByLabelText(/Product Name/i);

        typeIngredientSearch('butter');
        await waitFor(async () =>
            expect(await optionNames()).toEqual([
                '+ New ingredient',
                'No ingredient',
                'butter (salted)',
                'butter (unsalted)'
            ])
        );
        const input = screen.getByLabelText(/^Ingredient$/i);
        // The open popup highlights "+ New ingredient", so three ArrowDowns
        // walk past "No ingredient" and "butter (salted)" to "butter (unsalted)".
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        expect(screen.getByRole('option', { name: 'butter (unsalted)' })).toHaveClass('Mui-focused');
        fireEvent.keyDown(input, { key: 'Enter' });

        expect(input).toHaveValue('butter (unsalted)');
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
        expect(screen.queryByLabelText(/Ingredient Name/i)).not.toBeInTheDocument();
    });
});

describe('ProductCreateForm ingredient options and props', () => {
    const formProps = { rooms: [], saving: false, onSubmit: vi.fn(), onCancel: vi.fn() };

    it('keys options by id, so two same-label ingredients render without a duplicate-key warning', async () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const twins: Ingredient[] = [
            { id: 3, name: 'flour' },
            { id: 4, name: 'flour' }
        ];
        render(<ProductCreateForm {...formProps} ingredients={twins} />);

        fireEvent.keyDown(screen.getByLabelText(/^Ingredient$/i), { key: 'ArrowDown' });
        const listbox = await screen.findByRole('listbox');
        expect(within(listbox).getAllByRole('option', { name: 'flour' })).toHaveLength(2);
        const keyWarnings = consoleErrorSpy.mock.calls.filter(call =>
            call.some(argument => String(argument).includes('same key'))
        );
        expect(keyWarnings).toEqual([]);
    });

    it('falls back to "+ New ingredient" when the picked ingredient leaves the list', async () => {
        const ingredients: Ingredient[] = [
            { id: 3, name: 'strawberries' },
            { id: 5, name: 'butter' }
        ];
        const { rerender } = render(<ProductCreateForm {...formProps} ingredients={ingredients} />);

        await chooseIngredient('straw', 'strawberries');
        inputDensity('', { badInput: true });
        expect(screen.getByText('Density must be a number.')).toBeInTheDocument();
        expect(screen.queryByLabelText(/Ingredient Name/i)).not.toBeInTheDocument();

        rerender(<ProductCreateForm {...formProps} ingredients={[ingredients[1]]} />);

        expect(screen.getByLabelText(/^Ingredient$/i)).toHaveValue('+ New ingredient');
        expect(screen.getByLabelText(/Ingredient Name/i)).toBeInTheDocument();
        // The removed ingredient's density input took its unparseable flag with it.
        expect(screen.queryByText('Density must be a number.')).not.toBeInTheDocument();
    });
});

describe('ScanModal existing-ingredient match and edit', () => {
    const butter: Ingredient = {
        id: 5,
        name: 'butter',
        qualifiers: ['salted'],
        density: 0.9,
        massUnit: 'g',
        volumeUnit: 'mL'
    };

    beforeEach(() => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedIngredients.getIngredients.mockResolvedValue([butter]);
        mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9, ingredient_id: 5 });
        mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 25 });
    });

    async function openFormWithButter() {
        const props = renderModal();
        await screen.findByLabelText(/Product Name/i);
        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Kerrygold' }
        });
        return props;
    }

    it('warns when a new ingredient matches an existing one, and no warning otherwise', async () => {
        await openFormWithButter();

        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), { target: { value: 'butter' } });
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText(/Ingredient Qualifiers/i), {
            target: { value: 'salted' }
        });
        expect(screen.getByRole('alert')).toHaveTextContent(
            '“butter (salted)” already exists. Saving will link to it and ignore the density and units entered here.'
        );
    });

    it('edits the matching ingredient, carrying typed values over and sending only the changes', async () => {
        await openFormWithButter();

        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), { target: { value: 'butter' } });
        fireEvent.change(screen.getByLabelText(/Ingredient Qualifiers/i), {
            target: { value: 'salted' }
        });
        fireEvent.change(screen.getByLabelText(/^Density$/i), { target: { value: '0.95' } });
        fireEvent.click(screen.getByRole('button', { name: /Edit existing ingredient/i }));

        expect(screen.getByLabelText(/^Ingredient$/i)).toHaveValue('butter (salted)');
        expect(screen.queryByLabelText(/Ingredient Name/i)).not.toBeInTheDocument();
        // Typed density carried over; units untouched keep the stored values.
        expect(screen.getByLabelText(/^Density$/i)).toHaveValue(0.95);
        expect(screen.getByLabelText(/Mass Unit/i)).toHaveValue('g');

        fireEvent.change(screen.getByLabelText(/Per Unit/i), { target: { value: 'tbsp' } });
        mockedIngredients.updateIngredient.mockResolvedValue({
            ...butter,
            density: 0.95,
            volumeUnit: 'tbsp'
        });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(mockedIngredients.updateIngredient).toHaveBeenCalledWith(5, {
            density: 0.95,
            volumeUnit: 'tbsp'
        });
        expect(mockedIngredients.createIngredient).not.toHaveBeenCalled();
        expect(mockedProducts.createProduct).toHaveBeenCalledWith(
            expect.objectContaining({ ingredient_id: 5 })
        );
    });

    it('prefills a picked ingredient and sends null for a cleared density', async () => {
        await openFormWithButter();

        await chooseIngredient('butt', 'butter (salted)');
        expect(screen.getByLabelText(/^Density$/i)).toHaveValue(0.9);
        expect(screen.getByLabelText(/Per Unit/i)).toHaveValue('mL');

        fireEvent.change(screen.getByLabelText(/^Density$/i), { target: { value: '' } });
        mockedIngredients.updateIngredient.mockResolvedValue({ ...butter, density: undefined });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(mockedIngredients.updateIngredient).toHaveBeenCalledWith(5, { density: null });
    });

    it('carries typed units over to the matching ingredient and sends them in the update', async () => {
        await openFormWithButter();

        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), { target: { value: 'butter' } });
        fireEvent.change(screen.getByLabelText(/Ingredient Qualifiers/i), {
            target: { value: 'salted' }
        });
        fireEvent.change(screen.getByLabelText(/Mass Unit/i), { target: { value: 'kg' } });
        fireEvent.change(screen.getByLabelText(/Per Unit/i), { target: { value: 'tbsp' } });
        fireEvent.click(screen.getByRole('button', { name: /Edit existing ingredient/i }));

        // Typed units carried over; the untouched density keeps the stored value.
        expect(screen.getByLabelText(/Mass Unit/i)).toHaveValue('kg');
        expect(screen.getByLabelText(/Per Unit/i)).toHaveValue('tbsp');
        expect(screen.getByLabelText(/^Density$/i)).toHaveValue(0.9);

        mockedIngredients.updateIngredient.mockResolvedValue({ ...butter, massUnit: 'kg', volumeUnit: 'tbsp' });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(mockedIngredients.updateIngredient).toHaveBeenCalledWith(5, {
            massUnit: 'kg',
            volumeUnit: 'tbsp'
        });
    });

    it('shows x selected in Per Unit for an ingredient stored with a per-ea density', async () => {
        const egg: Ingredient = { id: 6, name: 'egg', density: 50, massUnit: 'g', volumeUnit: 'ea' };
        mockedIngredients.getIngredients.mockResolvedValue([butter, egg]);
        await openFormWithButter();

        await chooseIngredient('egg', 'egg');

        const perUnit = screen.getByLabelText(/Per Unit/i) as HTMLSelectElement;
        expect(perUnit).toHaveValue('ea');
        expect(perUnit.selectedOptions[0]).toHaveTextContent(/^x$/);
        expect(screen.getByLabelText(/^Density$/i)).toHaveValue(50);
    });

    it('sends volumeUnit ea when an existing per-volume ingredient switches Per Unit to x', async () => {
        await openFormWithButter();

        await chooseIngredient('butt', 'butter (salted)');
        fireEvent.change(screen.getByLabelText(/Per Unit/i), { target: { value: 'ea' } });
        mockedIngredients.updateIngredient.mockResolvedValue({ ...butter, volumeUnit: 'ea' });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(mockedIngredients.updateIngredient).toHaveBeenCalledWith(
            5,
            expect.objectContaining({ volumeUnit: 'ea' })
        );
    });

    it('sends null for a cleared mass unit', async () => {
        await openFormWithButter();

        await chooseIngredient('butt', 'butter (salted)');
        expect(screen.getByLabelText(/Mass Unit/i)).toHaveValue('g');

        fireEvent.change(screen.getByLabelText(/Mass Unit/i), { target: { value: '' } });
        mockedIngredients.updateIngredient.mockResolvedValue({ ...butter, massUnit: undefined });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(mockedIngredients.updateIngredient).toHaveBeenCalledWith(5, { massUnit: null });
    });

    it('shows the updated values when the ingredient is re-picked after a saved update', async () => {
        await openFormWithButter();

        await chooseIngredient('butt', 'butter (salted)');
        fireEvent.change(screen.getByLabelText(/^Density$/i), { target: { value: '1.1' } });
        fireEvent.change(screen.getByLabelText(/Per Unit/i), { target: { value: 'tbsp' } });
        mockedIngredients.updateIngredient.mockResolvedValue({ ...butter, density: 1.1, volumeUnit: 'tbsp' });
        // The product write fails, so the form stays open with the update saved.
        mockedProducts.createProduct.mockRejectedValueOnce(new Error('product write failed'));
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
        await screen.findByText(/Ingredient changes were saved\./);

        await chooseIngredient('new', '+ New ingredient');
        await chooseIngredient('butt', 'butter (salted)');
        expect(screen.getByLabelText(/^Density$/i)).toHaveValue(1.1);
        expect(screen.getByLabelText(/Per Unit/i)).toHaveValue('tbsp');

        // The refreshed ingredient is the new baseline: retrying sends no second update.
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(mockedIngredients.updateIngredient).toHaveBeenCalledTimes(1);
    });

    it.each([
        { density: '0', blockedNatively: false },
        { density: '-1', blockedNatively: true }
    ])('rejects an edited density of $density without calling the API', async ({ density, blockedNatively }) => {
        await openFormWithButter();

        await chooseIngredient('butt', 'butter (salted)');
        fireEvent.change(screen.getByLabelText(/^Density$/i), { target: { value: density } });
        saveCreateForm({ blockedNatively });

        expect(
            await screen.findByText('Ingredient density must be greater than 0.')
        ).toBeInTheDocument();
        expect(mockedIngredients.updateIngredient).not.toHaveBeenCalled();
        expect(mockedProducts.createProduct).not.toHaveBeenCalled();
    });

    it('flags unparseable edited density text and blocks the save until it is fixed', async () => {
        await openFormWithButter();

        await chooseIngredient('butt', 'butter (salted)');
        inputDensity('', { badInput: true });
        expect(screen.getByText('Density must be a number.')).toBeInTheDocument();
        expect(screen.getByLabelText(/^Density$/i)).toHaveAttribute('aria-invalid', 'true');

        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
        expect(
            await screen.findByText('Ingredient density must be a number.')
        ).toBeInTheDocument();
        expect(mockedIngredients.updateIngredient).not.toHaveBeenCalled();
        expect(mockedProducts.createProduct).not.toHaveBeenCalled();

        inputDensity('1.1');
        expect(screen.queryByText('Density must be a number.')).not.toBeInTheDocument();
        mockedIngredients.updateIngredient.mockResolvedValue({ ...butter, density: 1.1 });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(mockedIngredients.updateIngredient).toHaveBeenCalledWith(5, { density: 1.1 });
    });

    it('clears the unparseable-density flag when another ingredient is picked', async () => {
        await openFormWithButter();

        inputDensity('', { badInput: true });
        expect(screen.getByText('Density must be a number.')).toBeInTheDocument();

        await chooseIngredient('butt', 'butter (salted)');
        expect(screen.queryByText('Density must be a number.')).not.toBeInTheDocument();
        expect(screen.getByLabelText(/^Density$/i)).toHaveAttribute('aria-invalid', 'false');
    });

    it('clears the unparseable-density flag on "Edit existing ingredient"', async () => {
        await openFormWithButter();

        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), { target: { value: 'butter' } });
        fireEvent.change(screen.getByLabelText(/Ingredient Qualifiers/i), {
            target: { value: 'salted' }
        });
        inputDensity('', { badInput: true });
        expect(screen.getByText('Density must be a number.')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Edit existing ingredient/i }));
        expect(screen.queryByText('Density must be a number.')).not.toBeInTheDocument();
        // The unparseable text read as blank, so the stored density carries over.
        expect(screen.getByLabelText(/^Density$/i)).toHaveValue(0.9);
        expect(screen.getByLabelText(/^Density$/i)).toHaveAttribute('aria-invalid', 'false');
    });

    it('surfaces an ingredient update failure and creates nothing else', async () => {
        await openFormWithButter();

        await chooseIngredient('butt', 'butter (salted)');
        fireEvent.change(screen.getByLabelText(/^Density$/i), { target: { value: '1.1' } });
        mockedIngredients.updateIngredient.mockRejectedValue(new Error('Ingredient not found.'));
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        // Nothing was written, so there is no saved-changes note.
        expect(
            await screen.findByText('Could not update ingredient: Ingredient not found.')
        ).toBeInTheDocument();
        expect(mockedProducts.createProduct).not.toHaveBeenCalled();
        expect(mockedPantry.createPantryItem).not.toHaveBeenCalled();
    });

    it('says the ingredient changes were saved when the product create then fails', async () => {
        await openFormWithButter();

        await chooseIngredient('butt', 'butter (salted)');
        fireEvent.change(screen.getByLabelText(/^Density$/i), { target: { value: '1.1' } });
        mockedIngredients.updateIngredient.mockResolvedValue({ ...butter, density: 1.1 });
        mockedProducts.createProduct.mockRejectedValue(new Error('product write failed'));
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText(
                'Could not create product: product write failed. Ingredient changes were saved.'
            )
        ).toBeInTheDocument();
        expect(mockedPantry.createPantryItem).not.toHaveBeenCalled();
    });

    it('says the ingredient changes were saved when the pantry entry then fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await openFormWithButter();

        await chooseIngredient('butt', 'butter (salted)');
        fireEvent.change(screen.getByLabelText(/^Density$/i), { target: { value: '1.1' } });
        mockedIngredients.updateIngredient.mockResolvedValue({ ...butter, density: 1.1 });
        mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9, ingredient_id: 5 });
        mockedPantry.createPantryItem.mockRejectedValue(new Error('pantry write failed'));
        mockedPantry.getPantryItems.mockResolvedValue([]);
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText(
                'Could not add to pantry: pantry write failed. The product was saved — use "Add another" to retry. Ingredient changes were saved.'
            )
        ).toBeInTheDocument();
    });

    it('says the ingredient changes were saved on the 409 recovery notice', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        await openFormWithButter();

        await chooseIngredient('butt', 'butter (salted)');
        fireEvent.change(screen.getByLabelText(/^Density$/i), { target: { value: '1.1' } });
        mockedIngredients.updateIngredient.mockResolvedValue({ ...butter, density: 1.1 });
        mockedProducts.createProduct.mockRejectedValue(
            new APIError('Barcode already exists.', 409)
        );
        mockedProducts.getProductByBarcode.mockResolvedValue(ragu);
        mockedPantry.getPantryItems.mockResolvedValue([raguInstance]);
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText(
                'This barcode was just added elsewhere — showing the existing product. Ingredient changes were saved.'
            )
        ).toBeInTheDocument();
    });

    it('falls back to "Unknown error" when the failing step has a blank reason', async () => {
        await openFormWithButter();

        await chooseIngredient('butt', 'butter (salted)');
        mockedProducts.createProduct.mockRejectedValue(new APIError('', 500));
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText('Could not create product: Unknown error.')
        ).toBeInTheDocument();
    });

    it('adds no saved note when an unedited existing ingredient is linked and the product create fails', async () => {
        await openFormWithButter();

        await chooseIngredient('butt', 'butter (salted)');
        mockedProducts.createProduct.mockRejectedValue(new Error('product write failed'));
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText('Could not create product: product write failed.')
        ).toBeInTheDocument();
        expect(mockedIngredients.updateIngredient).not.toHaveBeenCalled();
    });
});

describe('ProductCreateForm same-name warning in scan mode', () => {
    it('does not warn about same-named products when a barcode was scanned', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        renderModal();
        await screen.findByLabelText(/Product Name/i);

        fireEvent.change(screen.getByLabelText(/Product Name/i), { target: { value: ragu.name } });

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(mockedProducts.getProducts).not.toHaveBeenCalled();
    });
});

describe('ProductCreateForm validation', () => {
    // Land the modal in unknown-barcode form mode, then drive the create form.
    async function openCreateForm() {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        renderModal();
        await screen.findByLabelText(/Product Name/i);
    }

    function expectNoCreateCalls() {
        expect(mockedIngredients.createIngredient).not.toHaveBeenCalled();
        expect(mockedProducts.createProduct).not.toHaveBeenCalled();
        expect(mockedPantry.createPantryItem).not.toHaveBeenCalled();
    }

    it('renders containerUnit options as mass, volume and x (no packaging)', async () => {
        // Guards the containerUnitOptions vocabulary (F31): the select offers
        // exactly mass + volume + the count unit 'ea', which is displayed as
        // 'x' while its value stays 'ea'; packaging descriptors (e.g. 'jar')
        // are gone.
        await openCreateForm();

        const select = screen.getByLabelText('Container Unit');
        const unitSelect = within(select);
        const optionValues = unitSelect
            .getAllByRole('option')
            .map(option => (option as HTMLOptionElement).value);
        expect(optionValues).toEqual([...containerUnitOptions]);
        expect(optionValues).not.toContain('jar');
        expect((unitSelect.getByRole('option', { name: 'x' }) as HTMLOptionElement).value).toBe('ea');
        expect(unitSelect.queryByRole('option', { name: 'ea' })).not.toBeInTheDocument();
    });

    it('rejects a blank product name without calling the API', async () => {
        await openCreateForm();

        // Whitespace passes the native `required` check but fails trim().
        fireEvent.change(screen.getByLabelText(/Product Name/i), { target: { value: '   ' } });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(await screen.findByText('Product name is required.')).toBeInTheDocument();
        expectNoCreateCalls();
    });

    it('rejects a cleared (zero) container size without calling the API', async () => {
        await openCreateForm();

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        // A literal '0' is blocked by the input's native min="0.01" before the
        // JS handler runs; a cleared input (Number('') === 0) reaches the
        // <= 0 branch in handleSubmit, matching real-browser behavior.
        fireEvent.change(screen.getByLabelText('Container Size'), { target: { value: '' } });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText('Container size must be greater than 0.')
        ).toBeInTheDocument();
        expectNoCreateCalls();
    });

    it('rejects a blank new-ingredient name without calling the API', async () => {
        await openCreateForm();

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: '   ' }
        });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText('Enter an ingredient name, or choose "No ingredient".')
        ).toBeInTheDocument();
        expectNoCreateCalls();
    });

    it.each([
        { density: '0', blockedNatively: false },
        { density: '-1', blockedNatively: true }
    ])('rejects an ingredient density of $density without calling the API', async ({ density, blockedNatively }) => {
        await openCreateForm();

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        fireEvent.change(screen.getByLabelText(/^Density$/i), { target: { value: density } });
        saveCreateForm({ blockedNatively });

        expect(
            await screen.findByText('Ingredient density must be greater than 0.')
        ).toBeInTheDocument();
        expectNoCreateCalls();
    });

    it('flags unparseable new-ingredient density text instead of dropping it', async () => {
        await openCreateForm();

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        inputDensity('', { badInput: true });
        expect(screen.getByText('Density must be a number.')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText('Ingredient density must be a number.')
        ).toBeInTheDocument();
        expectNoCreateCalls();

        inputDensity('0.9');
        expect(screen.queryByText('Density must be a number.')).not.toBeInTheDocument();
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'sauce' });
        mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9, ingredient_id: 42 });
        mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 23 });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(mockedIngredients.createIngredient).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'sauce', density: 0.9 })
        );
    });

    it('offers mass units without the display-only x', async () => {
        await openCreateForm();

        const massSelect = within(screen.getByLabelText(/Mass Unit/i));
        expect(massSelect.queryByRole('option', { name: 'x' })).not.toBeInTheDocument();
        expect(massSelect.getByRole('option', { name: 'g' })).toBeInTheDocument();
    });

    it('rejects a cleared (zero) quantity without calling the API', async () => {
        await openCreateForm();

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        // Cleared input → Number('') === 0 → exercises the qty <= 0 branch
        // (a literal '0' is blocked by the native min="0.01" constraint).
        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '' } });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText('Quantity must be greater than 0.')
        ).toBeInTheDocument();
        expectNoCreateCalls();
    });
});

describe("ScanModal instance list for an 'ea' product", () => {
    const eggs: Product = {
        id: 2,
        barcode: '000000000012',
        format: 'ean_13',
        name: 'Large Eggs',
        brand: 'Vital Farms',
        containerSize: 12,
        containerUnit: 'ea',
        ingredient_id: null
    };
    const eggsInstance: PantryItem = { ...raguInstance, id: 21, product_id: 2, qty: 1, product: eggs };

    it('shows the size as x, never ea, in the row and the Add another heading', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(eggs);
        mockedPantry.getPantryItems.mockResolvedValue([eggsInstance]);

        renderModal();
        await screen.findByText(eggs.name);

        // The size, brand and room render as one paragraph, so match its start.
        expect(screen.getByText(/^12x/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Add another/i }));
        expect(screen.getByText('Add another 12x Large Eggs')).toBeInTheDocument();
        expect(screen.queryByText(/(\b|\d)ea\b/)).not.toBeInTheDocument();
    });

    it('shows the size as x, never ea, in an archived row', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(eggs);
        mockedPantry.getPantryItems.mockResolvedValue([{ ...eggsInstance, qty: 0, listed: false }]);

        renderModal();
        await screen.findByText(/Previously removed/i);

        expect(screen.getByText(/^12x.*Was in:/)).toBeInTheDocument();
        expect(screen.queryByText(/(\b|\d)ea\b/)).not.toBeInTheDocument();
    });
});

describe('ScanModal add-another', () => {
    beforeEach(() => {
        mockedProducts.getProductByBarcode.mockResolvedValue(ragu);
        mockedPantry.getPantryItems.mockResolvedValue([raguInstance]);
        mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 13, qty: 1 });
    });

    it('creates a new instance prefilled from the product on submit with defaults', async () => {
        const props = renderModal();
        await screen.findByText(ragu.name);

        fireEvent.click(screen.getByRole('button', { name: /Add another/i }));
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() =>
            expect(mockedPantry.createPantryItem).toHaveBeenCalledWith({
                product_id: 1,
                qty: 1,
                room_id: null,
                lastStocked: expect.any(String)
            })
        );
        expect(props.refreshPantry).toHaveBeenCalled();
        // The add form closed again after the successful save.
        expect(
            await screen.findByRole('button', { name: /Add another/i })
        ).toBeInTheDocument();
    });

    it('still closes the form and reports success when the post-create refetch fails', async () => {
        mockedPantry.getPantryItems
            .mockResolvedValueOnce([raguInstance]) // initial lookup
            .mockRejectedValueOnce(new Error('refetch failed')); // post-create refresh

        const props = renderModal();
        await screen.findByText(ragu.name);

        fireEvent.click(screen.getByRole('button', { name: /Add another/i }));
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        // The POST succeeded, so the failed display refetch must not surface as
        // a failure (a retry would create a duplicate row).
        expect(
            await screen.findByRole('button', { name: /Add another/i })
        ).toBeInTheDocument();
        expect(props.refreshPantry).toHaveBeenCalled();
        expect(screen.queryByText(/Failed to add pantry item/i)).not.toBeInTheDocument();
    });

    it('adds an instance of an ingredient-less product', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue({ ...ragu, ingredient_id: null });

        renderModal();
        await screen.findByText(ragu.name);

        fireEvent.click(screen.getByRole('button', { name: /Add another/i }));
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() =>
            expect(mockedPantry.createPantryItem).toHaveBeenCalledWith({
                product_id: 1,
                qty: 1,
                room_id: null,
                lastStocked: expect.any(String)
            })
        );
        expect(screen.queryByText(/no ingredient linked/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/Failed to add pantry item/i)).not.toBeInTheDocument();
    });
});

describe('ScanModal scan-another', () => {
    it('clears the detection dedupe and restarts the camera', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(ragu);
        mockedPantry.getPantryItems.mockResolvedValue([raguInstance]);

        renderModal();
        await screen.findByText(ragu.name);

        fireEvent.click(screen.getByRole('button', { name: /Scan another/i }));

        expect(clearDetected).toHaveBeenCalledTimes(1);
        // Once on mount (auto-start) + once from "Scan another".
        expect(startCamera).toHaveBeenCalledTimes(2);
    });

    it('offers an ingredient created this session on the next scanned create form', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'sauce' });
        mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9, ingredient_id: 42 });
        mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 21, product_id: 9 });

        renderModal();
        await screen.findByLabelText(/Product Name/i);
        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
        expect(await screen.findByText(/added to the pantry/i)).toBeInTheDocument();

        // The next scan is another unknown barcode; the re-render from
        // "Scan another" picks up the new detection.
        scanState.detected = { value: '012345678905', format: 'upc_a' };
        fireEvent.click(screen.getByRole('button', { name: /Scan another/i }));
        await screen.findByLabelText(/Product Name/i);
        expect(mockedProducts.getProductByBarcode).toHaveBeenLastCalledWith('012345678905');

        // Offered from local state: the reference data is not refetched.
        typeIngredientSearch('sau');
        expect(await screen.findByRole('option', { name: 'sauce' })).toBeInTheDocument();
        expect(mockedIngredients.getIngredients).toHaveBeenCalledTimes(1);
    });
});

describe('ScanModal sad paths', () => {
    it('logs and surfaces a non-blocking notice when the rooms/ingredients fetch rejects', async () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedRooms.getRooms.mockRejectedValue(new Error('rooms down'));
        scanState.detected = null;

        renderModal();
        // Flush the mount-time rooms/ingredients reference fetch.
        await act(async () => {});

        expect(
            await screen.findByText(/Failed to load rooms — pickers may be empty/i)
        ).toBeInTheDocument();
        expect(consoleErrorSpy).toHaveBeenCalledWith('Failed to load rooms:', 'rooms down');
        // Products loaded fine, so the duplicate check isn't reported as off.
        expect(screen.queryByText(/same-name product check is off/i)).not.toBeInTheDocument();
    });

    it('surfaces a non-blocking notice when the stores fetch rejects', async () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedStores.getStores.mockRejectedValue(new Error('stores down'));
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'spaghetti sauce' });
        mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9 });
        mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 27, product_id: 9 });

        renderModal();

        expect(
            await screen.findByText(/Failed to load stores — pickers may be empty/i)
        ).toBeInTheDocument();
        expect(consoleErrorSpy).toHaveBeenCalledWith('Failed to load stores:', 'stores down');

        // The form still saves, with no store.
        await screen.findByLabelText(/Product Name/i);
        fillNewProduct('Spaghetti Sauce');
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalled());
        expect(mockedProducts.createProduct.mock.calls[0][0].store_id).toBeUndefined();
    });

    it('shows the lookup error and offers Scan another when the barcode lookup fails', async () => {
        mockedProducts.getProductByBarcode.mockRejectedValue(new Error('boom'));

        renderModal();

        expect(await screen.findByText('boom')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Scan another/i })).toBeInTheDocument();
    });

    it('surfaces the error when a quantity commit fails', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(ragu);
        mockedPantry.getPantryItems.mockResolvedValue([raguInstance]);
        mockedPantry.updatePantry.mockRejectedValue(new Error('update failed'));

        renderModal();
        await screen.findByText(ragu.name);

        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '2' } });
        fireEvent.click(screen.getByRole('button', { name: /Save quantity/i }));

        expect(await screen.findByText('update failed')).toBeInTheDocument();

        // Opening the edit form clears the earlier error.
        fireEvent.click(await screen.findByRole('button', { name: 'Edit product' }));
        await screen.findByRole('heading', { name: 'Edit Product' });
        expect(screen.queryByText('update failed')).not.toBeInTheDocument();
    });

    it('surfaces the fallback error when a restore fails', async () => {
        const archived: PantryItem = { ...raguInstance, id: 12, qty: 0, listed: false };
        mockedProducts.getProductByBarcode.mockResolvedValue(ragu);
        mockedPantry.getPantryItems.mockResolvedValue([archived]);
        // Non-Error rejection exercises the fallback message branch.
        mockedPantry.updatePantry.mockRejectedValue('restore blew up');

        renderModal();
        await screen.findByText(/Previously removed/i);

        fireEvent.click(screen.getByRole('button', { name: /Restore/i }));

        expect(await screen.findByText('Failed to restore item')).toBeInTheDocument();
    });

    it('scrolls the save error into view when the product save fails', async () => {
        const scrollIntoViewSpy = vi.spyOn(Element.prototype, 'scrollIntoView');
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'sauce' });
        mockedProducts.createProduct.mockRejectedValue(new Error('product write failed'));

        renderModal();
        await screen.findByLabelText(/Product Name/i);
        expect(scrollIntoViewSpy).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        const error = await screen.findByText(
            'Could not create product: product write failed. Ingredient was created.'
        );
        // The user stays on the create form (Save is still there to retry).
        expect(screen.getByRole('button', { name: /^Save$/i })).toBeInTheDocument();
        expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1);
        expect(scrollIntoViewSpy.mock.contexts[0]).toBe(error);
        expect(scrollIntoViewSpy).toHaveBeenCalledWith({ block: 'nearest' });

        // A retry that fails the same way clears and re-sets the error, so it
        // scrolls into view again.
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
        await waitFor(() => expect(scrollIntoViewSpy).toHaveBeenCalledTimes(2));
        expect(scrollIntoViewSpy.mock.contexts[1]).toBe(
            screen.getByText('Could not create product: product write failed. Ingredient was created.')
        );
    });

    it('recovers from a concurrent-create 409 by showing the existing product', async () => {
        const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        mockedProducts.getProductByBarcode
            .mockResolvedValueOnce(null) // initial lookup: unknown → create form
            .mockResolvedValueOnce(ragu); // re-lookup after the 409
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'sauce' });
        mockedProducts.createProduct.mockRejectedValue(
            new APIError('Barcode already exists.', 409)
        );
        mockedPantry.getPantryItems.mockResolvedValue([raguInstance]);

        renderModal();
        await screen.findByLabelText(/Product Name/i);

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        // FIX behavior: instead of a resubmit-forever 409 dead-end on the create
        // form, the modal re-resolves the barcode and drops into list mode.
        expect(
            await screen.findByRole('button', { name: /Add another/i })
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                'This barcode was just added elsewhere — showing the existing product. Ingredient was created.'
            )
        ).toBeInTheDocument();
        expect(mockedPantry.createPantryItem).not.toHaveBeenCalled();
        // The original conflict is logged before the recovery replaces it.
        expect(consoleWarnSpy).toHaveBeenCalledWith(
            'Product create conflicted (409) for barcode',
            '036200002506',
            '— loading the existing product:',
            'Barcode already exists.'
        );
    });

    it('names the product step when a 409 re-lookup finds nothing', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'sauce' });
        mockedProducts.createProduct.mockRejectedValue(
            new APIError('Barcode already exists.', 409)
        );

        renderModal();
        await screen.findByLabelText(/Product Name/i);
        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText(
                'Could not create product: Barcode already exists. Ingredient was created.'
            )
        ).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /^Save$/i })).toBeInTheDocument();
    });

    it('names the existing-product lookup when the 409 re-lookup fails', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        mockedProducts.getProductByBarcode
            .mockResolvedValueOnce(null)
            .mockRejectedValueOnce(new Error('lookup down'));
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'sauce' });
        mockedProducts.createProduct.mockRejectedValue(
            new APIError('Barcode already exists.', 409)
        );

        renderModal();
        await screen.findByLabelText(/Product Name/i);
        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText(
                'Could not load the existing product: lookup down. Ingredient was created.'
            )
        ).toBeInTheDocument();
    });

    it('names the ingredient step when creating the new ingredient fails', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedIngredients.createIngredient.mockRejectedValue(new Error('ingredient write failed'));

        renderModal();
        await screen.findByLabelText(/Product Name/i);
        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText('Could not create ingredient: ingredient write failed.')
        ).toBeInTheDocument();
        expect(mockedProducts.createProduct).not.toHaveBeenCalled();
    });

    it('names the lookup step when checking for an existing ingredient fails', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        render(
            <ScanModal
                onClose={vi.fn()}
                checkDBForIngredient={vi.fn().mockRejectedValue(new Error('ingredients down'))}
                refreshPantry={vi.fn()}
            />
        );
        await screen.findByLabelText(/Product Name/i);
        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText('Could not look up ingredient: ingredients down.')
        ).toBeInTheDocument();
        expect(mockedIngredients.createIngredient).not.toHaveBeenCalled();
        expect(mockedProducts.createProduct).not.toHaveBeenCalled();
    });

    it('lands in list mode with a retry hint when the product saves but the pantry entry fails', async () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedProducts.getProductByBarcode.mockResolvedValue(null);
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'sauce' });
        mockedProducts.createProduct.mockResolvedValue({ ...ragu, id: 9, ingredient_id: 42 });
        mockedPantry.createPantryItem.mockRejectedValue(new Error('pantry write failed'));
        // Post-failure best-effort instance fetch for the just-created product.
        mockedPantry.getPantryItems.mockResolvedValue([]);

        renderModal();
        await screen.findByLabelText(/Product Name/i);

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Spaghetti Sauce' }
        });
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), {
            target: { value: 'sauce' }
        });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        // FIX 2 behavior: the modal transitions to list mode for the created
        // product instead of stranding the user on the create form (409 dead-end).
        expect(
            await screen.findByRole('button', { name: /Add another/i })
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                'Could not add to pantry: pantry write failed. The product was saved — use "Add another" to retry. Ingredient was created.'
            )
        ).toBeInTheDocument();
        expect(consoleErrorSpy).toHaveBeenCalledWith(
            'Failed to create pantry item for product',
            9,
            'pantry write failed'
        );
    });
});

describe('ScanModal manual mode (Add Item)', () => {
    const strawberries: Product = {
        id: 4,
        barcode: null,
        name: 'Strawberries',
        brand: 'Driscoll',
        containerSize: 8,
        containerUnit: 'ozm',
        ingredient_id: 3
    };
    const blueberries: Product = {
        id: 9,
        barcode: null,
        name: 'Blueberries',
        containerSize: 6,
        containerUnit: 'ozm',
        ingredient_id: 42
    };

    beforeEach(() => {
        scanState.detected = null;
        mockedProducts.getProducts.mockResolvedValue([ragu, strawberries]);
    });

    it('shows a sorted, searchable product picker without starting the camera', async () => {
        renderModal('manual');

        expect(screen.getByRole('heading', { name: 'Add Item' })).toBeInTheDocument();
        const strawberryButton = await screen.findByRole('button', { name: /Strawberries/ });
        const raguButton = screen.getByRole('button', { name: /Old World Style/ });
        // Sorted by name: "Old World…" before "Strawberries".
        expect(raguButton.compareDocumentPosition(strawberryButton)).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING
        );
        expect(startCamera).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText(/Find a product/i), { target: { value: 'driscoll' } });
        expect(screen.getByRole('button', { name: /Strawberries/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Old World Style/ })).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText(/Find a product/i), { target: { value: 'zzz' } });
        expect(screen.getByText('No products match.')).toBeInTheDocument();
    });

    it('opens the pantry list for a picked product, like a scanned known product', async () => {
        mockedPantry.getPantryItems.mockResolvedValue([
            { ...raguInstance, id: 30, product_id: 4, product: strawberries }
        ]);
        renderModal('manual');

        fireEvent.click(await screen.findByRole('button', { name: /Strawberries/ }));

        expect(await screen.findByRole('heading', { name: 'In Pantry' })).toBeInTheDocument();
        expect(mockedPantry.getPantryItems).toHaveBeenCalledWith({
            product_id: 4,
            include_unlisted: true
        });
        expect(screen.getByRole('button', { name: /Add another/i })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Choose another/i }));
        expect(screen.getByLabelText(/Find a product/i)).toBeInTheDocument();
    });

    it('names the product in a failed instance load, logs it and offers Choose another', async () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedPantry.getPantryItems.mockRejectedValue(new Error('pantry fetch failed'));
        renderModal('manual');

        fireEvent.click(await screen.findByRole('button', { name: /Strawberries/ }));

        expect(
            await screen.findByText('Could not load pantry items for Strawberries: pantry fetch failed.')
        ).toBeInTheDocument();
        expect(consoleErrorSpy).toHaveBeenCalledWith(
            'Failed to load pantry items for product',
            4,
            'pantry fetch failed'
        );
        expect(screen.getByRole('button', { name: /Choose another/i })).toBeInTheDocument();
    });

    it('drops a pick response that arrives after the modal closed', async () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        let rejectPick: (err: Error) => void = () => {};
        mockedPantry.getPantryItems.mockReturnValue(
            new Promise((_resolve, reject) => {
                rejectPick = reject;
            })
        );
        const { unmount } = renderModal('manual');

        fireEvent.click(await screen.findByRole('button', { name: /Strawberries/ }));
        expect(screen.getByText('Loading pantry items…')).toBeInTheDocument();
        unmount();
        await act(async () => {
            rejectPick(new Error('late failure'));
        });

        expect(consoleErrorSpy).not.toHaveBeenCalledWith(
            'Failed to load pantry items for product',
            expect.anything(),
            expect.anything()
        );
    });

    it('creates a new product without a barcode and offers it on Choose another', async () => {
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'blueberries' });
        mockedProducts.createProduct.mockResolvedValue(blueberries);
        mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 31, product_id: 9 });
        renderModal('manual');

        fireEvent.click(await screen.findByRole('button', { name: /New product/i }));
        expect(screen.getByRole('heading', { level: 2, name: 'New Product' })).toBeInTheDocument();
        fillNewProduct('Blueberries');
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(await screen.findByText(/Blueberries added to the pantry/i)).toBeInTheDocument();
        const created = mockedProducts.createProduct.mock.calls[0][0];
        expect(created.barcode).toBeUndefined();
        expect(created.format).toBeUndefined();
        expect(created).toEqual(expect.objectContaining({ name: 'Blueberries', ingredient_id: 42 }));

        fireEvent.click(screen.getByRole('button', { name: /Choose another/i }));
        expect(screen.getByRole('button', { name: /Blueberries/ })).toBeInTheDocument();
    });

    it('retries a failed pantry entry with "Add another" without re-creating the barcode-less product', async () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'blueberries' });
        mockedProducts.createProduct.mockResolvedValue(blueberries);
        mockedPantry.createPantryItem
            .mockRejectedValueOnce(new Error('pantry write failed'))
            .mockResolvedValueOnce({ ...raguInstance, id: 31, product_id: 9 });
        mockedPantry.getPantryItems.mockResolvedValue([]);
        renderModal('manual');

        fireEvent.click(await screen.findByRole('button', { name: /New product/i }));
        fillNewProduct('Blueberries');
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        expect(
            await screen.findByText(
                'Could not add to pantry: pantry write failed. The product was saved — use "Add another" to retry. Ingredient was created.'
            )
        ).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'In Pantry' })).toBeInTheDocument();
        expect(consoleErrorSpy).toHaveBeenCalledWith(
            'Failed to create pantry item for product',
            9,
            'pantry write failed'
        );

        fireEvent.click(screen.getByRole('button', { name: /Add another/i }));
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        await waitFor(() => expect(mockedPantry.createPantryItem).toHaveBeenCalledTimes(2));
        expect(mockedPantry.createPantryItem).toHaveBeenLastCalledWith(
            expect.objectContaining({ product_id: 9 })
        );
        expect(mockedProducts.createProduct).toHaveBeenCalledTimes(1);

        // The created product is in the picker even though its first pantry
        // entry failed.
        fireEvent.click(await screen.findByRole('button', { name: /Choose another/i }));
        expect(screen.getByRole('button', { name: /Blueberries/ })).toBeInTheDocument();
    });

    it('returns to the product picker on Cancel without creating anything', async () => {
        renderModal('manual');

        fireEvent.click(await screen.findByRole('button', { name: /New product/i }));
        expect(screen.getByRole('heading', { level: 2, name: 'New Product' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(screen.getByRole('heading', { level: 2, name: 'Add Item' })).toBeInTheDocument();
        expect(screen.getByLabelText(/Find a product/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Strawberries/ })).toBeInTheDocument();
        expect(mockedProducts.createProduct).not.toHaveBeenCalled();
    });

    it('shows "Saving…" on a disabled Save while saving, and re-enables Save after a failure', async () => {
        mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'blueberries' });
        let rejectCreate: (err: Error) => void = () => {};
        mockedProducts.createProduct.mockReturnValueOnce(
            new Promise((_resolve, reject) => {
                rejectCreate = reject;
            })
        );
        renderModal('manual');

        fireEvent.click(await screen.findByRole('button', { name: /New product/i }));
        fillNewProduct('Blueberries');
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

        const savingButton = await screen.findByRole('button', { name: 'Saving…' });
        expect(savingButton).toBeDisabled();
        await act(async () => {
            rejectCreate(new Error('products down'));
        });

        expect(
            await screen.findByText('Could not create product: products down. Ingredient was created.')
        ).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /^Save$/i })).toBeEnabled();
        expect(screen.queryByRole('button', { name: 'Saving…' })).not.toBeInTheDocument();
    });

    it('falls back to today when "Stocked on" is cleared', async () => {
        // Fake only Date, so the testing-library waits keep real timers.
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
            vi.setSystemTime(new Date(2026, 9, 18, 12));
            mockedIngredients.createIngredient.mockResolvedValue({ id: 42, name: 'blueberries' });
            mockedProducts.createProduct.mockResolvedValue(blueberries);
            mockedPantry.createPantryItem.mockResolvedValue({ ...raguInstance, id: 31, product_id: 9 });
            renderModal('manual');

            fireEvent.click(await screen.findByRole('button', { name: /New product/i }));
            fillNewProduct('Blueberries');
            const stockedOn = screen.getByLabelText(/Stocked on/i);
            expect(stockedOn).toHaveValue('2026-10-18');
            fireEvent.change(stockedOn, { target: { value: '' } });
            // "Today" is read at submit time, not when the form opened.
            vi.setSystemTime(new Date(2026, 9, 19, 12));
            fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

            await waitFor(() =>
                expect(mockedPantry.createPantryItem).toHaveBeenCalledWith(
                    expect.objectContaining({ lastStocked: '2026-10-19' })
                )
            );
        } finally {
            vi.useRealTimers();
        }
    });

    it('offers one Use button per same-named product and opens the one chosen', async () => {
        const otherStrawberries: Product = {
            ...strawberries,
            id: 5,
            brand: 'Naturipe',
            containerSize: 16
        };
        mockedProducts.getProducts.mockResolvedValue([ragu, strawberries, otherStrawberries]);
        mockedPantry.getPantryItems.mockResolvedValue([]);
        renderModal('manual');

        fireEvent.click(await screen.findByRole('button', { name: /New product/i }));
        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Strawberries' }
        });

        const useButtons = within(screen.getByRole('alert')).getAllByRole('button', { name: /^Use / });
        expect(useButtons.map(button => button.textContent)).toEqual([
            'Use Strawberries · Driscoll (8 ozm)',
            'Use Strawberries · Naturipe (16 ozm)'
        ]);
        fireEvent.click(useButtons[1]);

        expect(await screen.findByRole('heading', { name: 'In Pantry' })).toBeInTheDocument();
        expect(mockedPantry.getPantryItems).toHaveBeenCalledWith({
            product_id: 5,
            include_unlisted: true
        });
        expect(mockedProducts.createProduct).not.toHaveBeenCalled();
    });

    it('puts the search box above the New product button', async () => {
        renderModal('manual');

        const search = await screen.findByLabelText(/Find a product/i);
        const newProduct = screen.getByRole('button', { name: /New product/i });
        expect(search.compareDocumentPosition(newProduct)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });

    it('warns about a same-named product and switches to it on request', async () => {
        mockedPantry.getPantryItems.mockResolvedValue([]);
        renderModal('manual');

        fireEvent.click(await screen.findByRole('button', { name: /New product/i }));
        fireEvent.change(screen.getByLabelText(/Product Name/i), { target: { value: 'Straw' } });
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: '  strawberries ' }
        });
        expect(screen.getByRole('alert')).toHaveTextContent(
            'A product with this name already exists.'
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Use Strawberries · Driscoll (8 ozm)' })
        );

        expect(await screen.findByRole('heading', { name: 'In Pantry' })).toBeInTheDocument();
        expect(mockedPantry.getPantryItems).toHaveBeenCalledWith({
            product_id: 4,
            include_unlisted: true
        });
        expect(mockedProducts.createProduct).not.toHaveBeenCalled();
    });

    it('warns when the product list fails to load but still offers New product', async () => {
        mockedProducts.getProducts.mockRejectedValue(new Error('products down'));
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        renderModal('manual');

        const warning = 'Failed to load products — pickers may be empty; the same-name product check is off';
        expect(await screen.findByText(warning)).toBeInTheDocument();
        expect(consoleErrorSpy).toHaveBeenCalledWith('Failed to load products:', 'products down');
        // A failed load is not reported as an empty catalog.
        expect(screen.getByText("Couldn't load products.")).toBeInTheDocument();
        expect(screen.queryByText('No products yet.')).not.toBeInTheDocument();

        // The create form still opens, and the notice that the duplicate check
        // is off stays visible above it.
        fireEvent.click(screen.getByRole('button', { name: /New product/i }));
        fireEvent.change(screen.getByLabelText(/Product Name/i), {
            target: { value: 'Strawberries' }
        });
        expect(screen.getByText(warning)).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('says "No products yet." when the product list loads empty', async () => {
        mockedProducts.getProducts.mockResolvedValue([]);
        renderModal('manual');
        // Flush the mount-time reference fetch so the assertions see its result.
        await act(async () => {});

        expect(mockedProducts.getProducts).toHaveBeenCalled();
        expect(screen.getByText('No products yet.')).toBeInTheDocument();
        expect(screen.queryByText("Couldn't load products.")).not.toBeInTheDocument();
        expect(screen.queryByText(/Failed to load/i)).not.toBeInTheDocument();
    });
});

describe('ScanModal edit product', () => {
    // ragu's ingredient_id (7) stays as is for the other suites.
    const raguEdit: Product = { ...ragu, ingredient_id: 5, store_id: null };
    const sauce: Ingredient = { id: 5, name: 'sauce' };
    const costco: Store = { id: 3, name: 'Costco', color: '#2e7d32' };

    beforeEach(() => {
        mockedProducts.getProductByBarcode.mockResolvedValue(raguEdit);
        mockedPantry.getPantryItems.mockResolvedValue([{ ...raguInstance, product: raguEdit }]);
        mockedIngredients.getIngredients.mockResolvedValue([sauce]);
        mockedStores.getStores.mockResolvedValue([costco]);
        // Each PUT resolves to the product with the sent fields applied.
        mockedProducts.updateProduct.mockImplementation(async (id, body) => ({
            ...raguEdit,
            ...body,
            id
        }) as Product);
    });

    // Edit product renders only once the reference data has settled.
    async function openEditForm() {
        const props = renderModal();
        fireEvent.click(await screen.findByRole('button', { name: 'Edit product' }));
        await screen.findByRole('heading', { name: 'Edit Product' });
        return props;
    }

    const storeSelect = () => screen.getByLabelText(/^Store$/i);

    function chooseStore(storeId: string) {
        fireEvent.change(storeSelect(), { target: { value: storeId } });
    }

    function saveEditForm() {
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    }

    it("opens with the product's current store and ingredient", async () => {
        await openEditForm();

        expect(storeSelect()).toHaveValue('');
        expect(screen.getByLabelText(/^Ingredient$/i)).toHaveValue('sauce');
    });

    it('saves a store change with one PUT', async () => {
        const props = await openEditForm();

        chooseStore('3');
        saveEditForm();

        await waitFor(() =>
            expect(mockedProducts.updateProduct).toHaveBeenCalledWith(raguEdit.id, {
                ingredient_id: 5,
                store_id: 3,
                storeOrder: null
            })
        );
        expect(await screen.findByText('Costco · sauce')).toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: 'Edit Product' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Add another/i })).toBeInTheDocument();
        expect(props.refreshPantry).toHaveBeenCalled();

        // The PUT response reached state: reopening shows the saved store.
        fireEvent.click(screen.getByRole('button', { name: 'Edit product' }));
        await screen.findByRole('heading', { name: 'Edit Product' });
        expect(storeSelect()).toHaveValue('3');
    });

    it('opens on the stored store and keeps it on an ingredient-only save', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue({ ...raguEdit, store_id: 3 });
        await openEditForm();

        expect(storeSelect()).toHaveValue('3');
        await chooseIngredient('no ing', 'No ingredient');
        saveEditForm();

        // No storeOrder key: the store did not change.
        await waitFor(() =>
            expect(mockedProducts.updateProduct).toHaveBeenCalledWith(raguEdit.id, {
                ingredient_id: null,
                store_id: 3
            })
        );
    });

    it('clears an existing store and resets storeOrder', async () => {
        mockedProducts.getProductByBarcode.mockResolvedValue({ ...raguEdit, store_id: 3 });
        await openEditForm();

        expect(storeSelect()).toHaveValue('3');
        chooseStore('');
        saveEditForm();

        // A store change (here to none) always resets storeOrder.
        await waitFor(() =>
            expect(mockedProducts.updateProduct).toHaveBeenCalledWith(raguEdit.id, {
                ingredient_id: 5,
                store_id: null,
                storeOrder: null
            })
        );
    });

    it('clears the ingredient with "No ingredient"', async () => {
        await openEditForm();

        await chooseIngredient('no ing', 'No ingredient');
        saveEditForm();

        await waitFor(() =>
            expect(mockedProducts.updateProduct).toHaveBeenCalledWith(raguEdit.id, {
                ingredient_id: null,
                store_id: null
            })
        );
    });

    it('creates a new ingredient inline, then PUTs its id', async () => {
        mockedIngredients.createIngredient.mockResolvedValue({ id: 12, name: 'marinara' });
        const props = await openEditForm();

        await chooseIngredient('new', '+ New ingredient');
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), { target: { value: 'marinara' } });
        saveEditForm();

        await waitFor(() =>
            expect(mockedProducts.updateProduct).toHaveBeenCalledWith(raguEdit.id, {
                ingredient_id: 12,
                store_id: null
            })
        );
        expect(props.checkDBForIngredient).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'marinara' })
        );
        expect(mockedIngredients.createIngredient).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'marinara' })
        );
        expect(mockedIngredients.createIngredient.mock.invocationCallOrder[0]).toBeLessThan(
            mockedProducts.updateProduct.mock.invocationCallOrder[0]
        );
    });

    it('rejects an unparseable density without any write', async () => {
        await openEditForm();

        inputDensity('', { badInput: true });
        saveEditForm();

        expect(await screen.findByText('Ingredient density must be a number.')).toBeInTheDocument();
        expect(mockedIngredients.updateIngredient).not.toHaveBeenCalled();
        expect(mockedProducts.updateProduct).not.toHaveBeenCalled();
    });

    it('keeps the form open with an error when the PUT fails', async () => {
        await openEditForm();
        chooseStore('3');
        mockedProducts.updateProduct.mockRejectedValue(
            new APIError('Referenced ingredient or store does not exist.', 409)
        );

        saveEditForm();

        expect(
            await screen.findByText(/Could not update product: Referenced ingredient or store does not exist/i)
        ).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Edit Product' })).toBeInTheDocument();
        expect(storeSelect()).toHaveValue('3');
    });

    it('locks Save, Cancel and close while saving', async () => {
        let resolvePut: (product: Product) => void = () => {};
        mockedProducts.updateProduct.mockReturnValueOnce(
            new Promise(resolve => {
                resolvePut = resolve;
            })
        );
        await openEditForm();

        chooseStore('3');
        saveEditForm();

        const savingButton = await screen.findByRole('button', { name: 'Saving…' });
        expect(savingButton).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Close scanner' })).toBeDisabled();
        await act(async () => {
            resolvePut({ ...raguEdit, store_id: 3 });
        });
    });

    it('Cancel returns to the instance list without a PUT', async () => {
        await openEditForm();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(screen.queryByRole('heading', { name: 'Edit Product' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Edit product' })).toBeInTheDocument();
        expect(mockedProducts.updateProduct).not.toHaveBeenCalled();

        // Cancel also clears a failed save's error.
        mockedProducts.updateProduct.mockRejectedValueOnce(
            new APIError('Referenced ingredient or store does not exist.', 409)
        );
        fireEvent.click(screen.getByRole('button', { name: 'Edit product' }));
        await screen.findByRole('heading', { name: 'Edit Product' });
        chooseStore('3');
        saveEditForm();
        expect(
            await screen.findByText(/Could not update product: Referenced ingredient or store does not exist/i)
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(screen.queryByText(/Could not update product/i)).not.toBeInTheDocument();
        expect(mockedProducts.updateProduct).toHaveBeenCalledTimes(1);
    });

    it('sets a store on an ingredient-less product', async () => {
        const ingredientLess: Product = { ...raguEdit, ingredient_id: null };
        mockedProducts.getProductByBarcode.mockResolvedValue(ingredientLess);
        mockedPantry.getPantryItems.mockResolvedValue([{ ...raguInstance, product: ingredientLess }]);
        renderModal();

        // The edit form replaces the In Pantry line, so check the line first.
        expect(await screen.findByText('No store · No ingredient')).toBeInTheDocument();
        fireEvent.click(await screen.findByRole('button', { name: 'Edit product' }));
        await screen.findByRole('heading', { name: 'Edit Product' });

        expect(screen.getByLabelText(/^Ingredient$/i)).toHaveValue('No ingredient');
        expect(screen.queryByLabelText(/Ingredient Name/i)).toBeNull();
        chooseStore('3');
        saveEditForm();

        await waitFor(() =>
            expect(mockedProducts.updateProduct).toHaveBeenCalledWith(raguEdit.id, {
                ingredient_id: null,
                store_id: 3,
                storeOrder: null
            })
        );
        expect(await screen.findByText('Costco · No ingredient')).toBeInTheDocument();
    });

    it('names the PUT as the failed step after an inline ingredient create', async () => {
        mockedIngredients.createIngredient.mockResolvedValue({ id: 12, name: 'marinara' });
        mockedProducts.updateProduct.mockRejectedValue(
            new APIError('Referenced ingredient or store does not exist.', 409)
        );
        await openEditForm();

        await chooseIngredient('new', '+ New ingredient');
        fireEvent.change(screen.getByLabelText(/Ingredient Name/i), { target: { value: 'marinara' } });
        saveEditForm();

        expect(
            await screen.findByText(
                'Could not update product: Referenced ingredient or store does not exist. Ingredient was created.'
            )
        ).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Edit Product' })).toBeInTheDocument();
    });

    it('shows Edit product only once the reference data loads', async () => {
        let resolveIngredients: (list: Ingredient[]) => void = () => {};
        mockedIngredients.getIngredients.mockReturnValueOnce(
            new Promise(resolve => {
                resolveIngredients = resolve;
            })
        );
        renderModal();

        await screen.findByRole('heading', { name: 'In Pantry' });
        expect(screen.queryByRole('button', { name: 'Edit product' })).toBeNull();

        await act(async () => {
            resolveIngredients([sauce]);
        });

        expect(await screen.findByRole('button', { name: 'Edit product' })).toBeInTheDocument();
    });

    it('keeps the edit when the product is picked again in manual mode', async () => {
        scanState.detected = null;
        mockedProducts.getProducts.mockResolvedValue([raguEdit]);
        renderModal('manual');

        fireEvent.click(await screen.findByRole('button', { name: /Old World Style/ }));
        fireEvent.click(await screen.findByRole('button', { name: 'Edit product' }));
        await screen.findByRole('heading', { name: 'Edit Product' });
        chooseStore('3');
        saveEditForm();
        await screen.findByText('Costco · sauce');

        fireEvent.click(screen.getByRole('button', { name: /Choose another/i }));
        fireEvent.click(await screen.findByRole('button', { name: /Old World Style/ }));

        // A stale picker list would show "No store · sauce".
        expect(await screen.findByText('Costco · sauce')).toBeInTheDocument();
    });
});
