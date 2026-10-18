import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { Mock } from 'vitest';

import type { IngredientCreate, Product } from '@/types/MealPlanTypes';
import CreatePantryItemModal from '@/components/Pantry/CreatePantryItemModal/_CreatePantryItemModal';
import { pantryAPI } from '@/api/pantryAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { productsAPI } from '@/api/productsAPI';
import { getCloseButton } from '@/test-utils/modalQueries';

// The modal talks to both APIs on submit; these tests only exercise rendering,
// but the modules kick off real fetch-backed singletons at import time — mock
// them out following Pantry.test.tsx's convention.
vi.mock('@/api/pantryAPI', () => ({
    pantryAPI: { getPantryItems: vi.fn(), updatePantry: vi.fn(), createPantryItem: vi.fn() }
}));
vi.mock('@/api/ingredientsAPI', () => ({
    ingredientsAPI: { getIngredients: vi.fn(), createIngredient: vi.fn() }
}));
vi.mock('@/api/productsAPI', () => ({
    productsAPI: { getProducts: vi.fn(), createProduct: vi.fn() }
}));

const createIngredient = vi.mocked(ingredientsAPI.createIngredient);
const createPantryItem = vi.mocked(pantryAPI.createPantryItem);
const getProducts = vi.mocked(productsAPI.getProducts);
const createProduct = vi.mocked(productsAPI.createProduct);

const raguProduct: Product = {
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
const RAGU_LABEL = 'Ragu Sauce · Ragu (24 fl oz)';
const BEANS_LABEL = 'Black Beans · Goya (15 fl oz)';
const RETRY_MESSAGE = 'Product saved, but the pantry entry failed — submit again to retry.';

let setShowCreateIngredientModal: Mock<(show: boolean) => void>;
let checkDBForIngredient: Mock<(ingredientFormData: IngredientCreate) => Promise<number>>;

beforeEach(() => {
    setShowCreateIngredientModal = vi.fn();
    checkDBForIngredient = vi.fn().mockResolvedValue(0);
    // Set here, not in the mock factory: the afterEach's clearAllMocks /
    // restoreAllMocks do not reset vi.fn() implementations in Vitest 4.
    // Unsorted on purpose: the modal sorts the options by name.
    getProducts.mockResolvedValue([raguProduct, beansProduct]);
});

afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
});

function renderModal() {
    return render(
        <CreatePantryItemModal
            setShowCreateIngredientModal={setShowCreateIngredientModal}
            checkDBForIngredient={checkDBForIngredient}
            refreshPantry={vi.fn()}
        />
    );
}

// The ingredient name is `required`, so the form will not submit while it is empty.
async function fillRequiredFields() {
    const nameInput = document.querySelector<HTMLInputElement>('input[name="name"]');
    expect(nameInput).not.toBeNull();
    await userEvent.type(nameInput as HTMLInputElement, 'Cod fillet');
}

// The Density Unit pair has no ids and unassociated label htmlFor values, so
// getByLabelText/role-name queries can't find them — locate by name attribute
// and scope option queries to each select. Scoping matters for the 'ea'
// absence check in particular: the containerUnit select (hidden behind the
// unchecked "Add to Pantry" checkbox at initial render) validly offers 'ea'
// via packagingUnits.
function getUnitSelect(container: HTMLElement, name: string): HTMLSelectElement {
    const select = container.querySelector<HTMLSelectElement>(`select[name="${name}"]`);
    expect(select).not.toBeNull();
    return select as HTMLSelectElement;
}

function getNamedField<ElementType extends HTMLElement>(selector: string): ElementType {
    const element = document.querySelector<ElementType>(selector);
    expect(element).not.toBeNull();
    return element as ElementType;
}

function getProductSelect(): HTMLSelectElement {
    return getNamedField<HTMLSelectElement>('select[name="product"]');
}

// Checks "Add to Pantry" and waits for the product list to load.
async function openPantrySection() {
    fireEvent.click(screen.getByRole('checkbox'));
    await screen.findByRole('option', { name: RAGU_LABEL });
}

function chooseNewProduct() {
    fireEvent.change(getProductSelect(), { target: { value: 'new' } });
}

function fillNewProduct({ brand, size, unit }: { brand: string; size: string; unit: string }) {
    fireEvent.change(getNamedField('input[name="productBrand"]'), { target: { value: brand } });
    fireEvent.change(getNamedField('input[name="productContainerSize"]'), {
        target: { value: size }
    });
    fireEvent.change(getNamedField('select[name="productContainerUnit"]'), {
        target: { value: unit }
    });
}

async function submit() {
    await userEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }));
}

describe('CreatePantryItemModal density-unit vocabularies', () => {
    it('renders the corrected volumeUnits vocabulary in the volumeUnit select', () => {
        const { container } = renderModal();
        const volumeSelect = within(getUnitSelect(container, 'volumeUnit'));

        // Unicode cm³ replaced the old ASCII-caret cm^3 (matching backend
        // volumeUnitsEnum.CUBIC_CENTIMETERS), and the previously missing
        // members L/qt/pt are now offered.
        expect(volumeSelect.getByRole('option', { name: 'cm³' })).toBeInTheDocument();
        expect(volumeSelect.queryByRole('option', { name: 'cm^3' })).not.toBeInTheDocument();
        expect(volumeSelect.getByRole('option', { name: 'L' })).toBeInTheDocument();
        expect(volumeSelect.getByRole('option', { name: 'qt' })).toBeInTheDocument();
        expect(volumeSelect.getByRole('option', { name: 'pt' })).toBeInTheDocument();
        // 'ea' is a packaging descriptor, not a volume unit — the each/volume
        // conflation this vocabulary fix closed.
        expect(volumeSelect.queryByRole('option', { name: 'ea' })).not.toBeInTheDocument();
    });

    it('renders the massUnits vocabulary in the massUnit select', () => {
        const { container } = renderModal();
        const massSelect = within(getUnitSelect(container, 'massUnit'));

        expect(massSelect.getByRole('option', { name: 'g' })).toBeInTheDocument();
        expect(massSelect.getByRole('option', { name: 'kg' })).toBeInTheDocument();
    });
});

describe('CreatePantryItemModal containerUnit options', () => {
    it('renders containerUnit options from containerUnitOptions (no display-only x, packaging units present)', async () => {
        // Guards the containerUnitOptions 'x'-filtering against a regression
        // that reverts the pantry form back to the combined `units` array.
        const { container } = renderModal();

        // The new-product unit select only renders once "Add to Pantry" is
        // checked and "+ New product" is chosen.
        await openPantrySection();
        chooseNewProduct();

        const containerUnitSelect = within(getUnitSelect(container, 'productContainerUnit'));
        expect(containerUnitSelect.queryByRole('option', { name: 'x' })).not.toBeInTheDocument();
        expect(containerUnitSelect.getByRole('option', { name: 'jar' })).toBeInTheDocument();
    });
});

describe('CreatePantryItemModal submit spinner', () => {
    // Regression: setLoading(false) used to sit inside the `if (showPantryForm)`
    // branch inside the try, so a rejected request -- or simply creating an
    // ingredient without adding it to the pantry -- left the button spinning.
    it('re-enables the submit button after the create request fails', async () => {
        checkDBForIngredient.mockRejectedValue(new Error('Network request failed'));
        vi.spyOn(console, 'error').mockImplementation(() => undefined);

        renderModal();
        await fillRequiredFields();
        const submitButton = screen.getByRole('button', { name: 'Add Ingredient' });
        await userEvent.click(submitButton);

        await waitFor(() => expect(submitButton).not.toBeDisabled());
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
        expect(setShowCreateIngredientModal).not.toHaveBeenCalled();
    });

    it('disables the button and shows the spinner while the request is in flight', async () => {
        let rejectCheck: (reason: Error) => void = () => undefined;
        checkDBForIngredient.mockReturnValue(new Promise((_resolve, reject) => { rejectCheck = reject; }));
        vi.spyOn(console, 'error').mockImplementation(() => undefined);

        renderModal();
        await fillRequiredFields();
        const submitButton = screen.getByRole('button', { name: 'Add Ingredient' });
        await userEvent.click(submitButton);

        expect(submitButton).toBeDisabled();
        expect(screen.getByRole('progressbar')).toBeInTheDocument();

        rejectCheck(new Error('Network request failed'));

        await waitFor(() => expect(submitButton).not.toBeDisabled());
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });
});

describe('CreatePantryItemModal dismiss controls', () => {
    // Regression: Cancel and the header X carried no type attribute, so inside
    // the <form> they defaulted to type="submit" and could create a record.
    it('closes without creating anything when Cancel is clicked', async () => {
        renderModal();
        await fillRequiredFields();

        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(checkDBForIngredient).not.toHaveBeenCalled();
        expect(createIngredient).not.toHaveBeenCalled();
        expect(createPantryItem).not.toHaveBeenCalled();
        expect(setShowCreateIngredientModal).toHaveBeenCalledWith(false);
    });

    it('closes without creating anything when the header close button is clicked', async () => {
        renderModal();
        await fillRequiredFields();

        await userEvent.click(getCloseButton());

        expect(checkDBForIngredient).not.toHaveBeenCalled();
        expect(createIngredient).not.toHaveBeenCalled();
        expect(createPantryItem).not.toHaveBeenCalled();
        expect(setShowCreateIngredientModal).toHaveBeenCalledWith(false);
    });
});

describe('CreatePantryItemModal Stocked on date', () => {
    // Regression: updateLastStocked used to call e.format() unguarded, so
    // clearing the field -- which fires the DatePicker's onChange with null --
    // threw and took the form down with it.
    it('survives clearing the date field', async () => {
        renderModal();
        // The date picker only renders inside the pantry sub-form.
        await openPantrySection();

        // MUI X renders the field as a group of Month/Day/Year sections rather
        // than one textbox; select-all + Delete empties every section at once,
        // which is what makes the picker emit onChange(null).
        await userEvent.click(screen.getByRole('spinbutton', { name: 'Month' }));
        await userEvent.keyboard('{Control>}a{/Control}{Delete}');

        expect(screen.getByRole('spinbutton', { name: 'Month' })).not.toHaveAttribute('aria-valuenow');
        expect(screen.getByRole('button', { name: 'Add Ingredient' })).toBeInTheDocument();
    });
});

describe('CreatePantryItemModal product picker', () => {
    it('lists existing products in the pantry section', async () => {
        renderModal();
        await openPantrySection();

        expect(getProducts).toHaveBeenCalledTimes(1);
        const optionLabels = Array.from(getProductSelect().options).map(option => option.text);
        expect(optionLabels).toEqual([
            'Choose a product',
            BEANS_LABEL,
            RAGU_LABEL,
            '+ New product'
        ]);
        expect(getProductSelect().options[0].value).toBe('');
    });

    it('loads products when the section is opened from the label', async () => {
        renderModal();

        fireEvent.click(screen.getByText('Add to Pantry'));

        expect(await screen.findByRole('option', { name: RAGU_LABEL })).toBeInTheDocument();
        expect(getProducts).toHaveBeenCalledTimes(1);
    });

    it('sends typed qualifiers as a string array and density as a number', async () => {
        createIngredient.mockResolvedValue({ id: 9, name: 'Pasta Sauce' });
        renderModal();
        fireEvent.change(getNamedField('input[name="name"]'), { target: { value: 'Pasta Sauce' } });
        fireEvent.change(getNamedField('input[name="qualifiers"]'), { target: { value: 'Red, chunky' } });
        fireEvent.change(getNamedField('input[name="density"]'), { target: { value: '1.04' } });
        await submit();

        const expected = expect.objectContaining({
            name: 'Pasta Sauce',
            qualifiers: ['Red', 'chunky'],
            density: 1.04
        });
        await waitFor(() => expect(createIngredient).toHaveBeenCalledWith(expected));
        expect(checkDBForIngredient).toHaveBeenCalledWith(expected);
        await waitFor(() => expect(setShowCreateIngredientModal).toHaveBeenCalledWith(false));
    });

    it('leaves blank qualifiers and a cleared density unset', async () => {
        createIngredient.mockResolvedValue({ id: 9, name: 'Cod fillet' });
        renderModal();
        await fillRequiredFields();
        fireEvent.change(getNamedField('input[name="qualifiers"]'), { target: { value: ' , ' } });
        fireEvent.change(getNamedField('input[name="density"]'), { target: { value: '2' } });
        fireEvent.change(getNamedField('input[name="density"]'), { target: { value: '' } });
        await submit();

        await waitFor(() => expect(createIngredient).toHaveBeenCalled());
        const payload = createIngredient.mock.calls[0][0];
        expect(payload.qualifiers).toBeUndefined();
        expect(payload.density).toBeUndefined();
    });

    it('stocks an existing product', async () => {
        checkDBForIngredient.mockResolvedValue(5);
        createPantryItem.mockResolvedValue({
            id: 30,
            product_id: 1,
            qty: 2,
            lastStocked: '2026-10-18',
            listed: true,
            product: raguProduct
        });
        renderModal();
        await fillRequiredFields();
        await openPantrySection();

        fireEvent.change(getProductSelect(), { target: { value: '1' } });
        fireEvent.change(getNamedField('input[name="qty"]'), { target: { value: '2' } });
        await submit();

        await waitFor(() => expect(createPantryItem).toHaveBeenCalled());
        expect(createProduct).not.toHaveBeenCalled();
        expect(createPantryItem).toHaveBeenCalledWith({
            product_id: 1,
            qty: 2,
            lastStocked: expect.any(String),
            expiryDate: null
        });
        await waitFor(() => expect(setShowCreateIngredientModal).toHaveBeenCalledWith(false));
    });

    it('creates a barcode-less product then stocks it', async () => {
        checkDBForIngredient.mockResolvedValue(5);
        createProduct.mockResolvedValue({
            id: 9,
            name: 'Cod fillet',
            brand: 'Goya',
            containerSize: 15,
            containerUnit: 'fl oz',
            ingredient_id: 5
        });
        renderModal();
        await fillRequiredFields();
        await openPantrySection();

        chooseNewProduct();
        expect(getNamedField<HTMLInputElement>('input[name="productName"]').value).toBe(
            'Cod fillet'
        );
        fillNewProduct({ brand: 'Goya', size: '15', unit: 'fl oz' });
        await submit();

        await waitFor(() => expect(createPantryItem).toHaveBeenCalled());
        expect(createProduct).toHaveBeenCalledWith({
            name: 'Cod fillet',
            brand: 'Goya',
            containerSize: 15,
            containerUnit: 'fl oz',
            ingredient_id: 5
        });
        expect(createPantryItem).toHaveBeenCalledWith(
            expect.objectContaining({ product_id: 9 })
        );
    });

    it('requires a product when adding to pantry', async () => {
        renderModal();
        await fillRequiredFields();
        await openPantrySection();

        await submit();

        expect(await screen.findByText('Choose a product or create a new one.')).toBeInTheDocument();
        expect(checkDBForIngredient).not.toHaveBeenCalled();
        expect(createProduct).not.toHaveBeenCalled();
        expect(createPantryItem).not.toHaveBeenCalled();
    });

    it('rejects a new product with a blank name or non-positive size', async () => {
        renderModal();
        await fillRequiredFields();
        await openPantrySection();
        chooseNewProduct();

        function expectNoApiCalls() {
            expect(checkDBForIngredient).not.toHaveBeenCalled();
            expect(createProduct).not.toHaveBeenCalled();
            expect(createPantryItem).not.toHaveBeenCalled();
        }

        fireEvent.change(getNamedField('input[name="productName"]'), { target: { value: '  ' } });
        await submit();
        expect(await screen.findByText('New product needs a name.')).toBeInTheDocument();
        expectNoApiCalls();

        fireEvent.change(getNamedField('input[name="productName"]'), {
            target: { value: 'Cod fillet' }
        });
        for (const size of ['0', '-1']) {
            fireEvent.change(getNamedField('input[name="productContainerSize"]'), {
                target: { value: size }
            });
            await submit();
            expect(
                await screen.findByText('New product size must be greater than 0.')
            ).toBeInTheDocument();
            expectNoApiCalls();
        }
    });

    it('shows an inline error when products fail to load and still offers + New product', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        getProducts.mockRejectedValueOnce(new Error('products down'));
        renderModal();

        fireEvent.click(screen.getByRole('checkbox'));

        expect(
            await screen.findByText("Couldn't load products. You can still create a new one.")
        ).toBeInTheDocument();
        const optionLabels = Array.from(getProductSelect().options).map(option => option.text);
        expect(optionLabels).toEqual(['Choose a product', '+ New product']);

        // Closing and re-opening the section retries the load.
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByRole('checkbox'));

        expect(await screen.findByRole('option', { name: RAGU_LABEL })).toBeInTheDocument();
        expect(getProducts).toHaveBeenCalledTimes(2);
        expect(
            screen.queryByText("Couldn't load products. You can still create a new one.")
        ).not.toBeInTheDocument();
    });

    it('keeps the created product when the pantry POST fails, so a retry only stocks it', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        checkDBForIngredient.mockResolvedValue(5);
        createProduct.mockResolvedValue({
            id: 9,
            name: 'Cod fillet',
            brand: 'Goya',
            containerSize: 15,
            containerUnit: 'fl oz',
            ingredient_id: 5
        });
        createPantryItem
            .mockRejectedValueOnce(new Error('pantry write failed'))
            .mockResolvedValueOnce({
                id: 31,
                product_id: 9,
                qty: 0,
                lastStocked: '2026-10-18',
                listed: true,
                product: raguProduct
            });
        renderModal();
        await fillRequiredFields();
        await openPantrySection();
        chooseNewProduct();
        fillNewProduct({ brand: 'Goya', size: '15', unit: 'fl oz' });

        await submit();

        expect(await screen.findByText(RETRY_MESSAGE)).toBeInTheDocument();
        const submitButton = screen.getByRole('button', { name: 'Add Ingredient' });
        await waitFor(() => expect(submitButton).not.toBeDisabled());

        await submit();

        await waitFor(() => expect(createPantryItem).toHaveBeenCalledTimes(2));
        expect(createProduct).toHaveBeenCalledTimes(1);
        expect(createPantryItem.mock.calls[1][0]).toEqual(
            expect.objectContaining({ product_id: 9 })
        );
    });
});
