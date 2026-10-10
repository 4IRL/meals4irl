import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { Mock } from 'vitest';

import type { IngredientCreate } from '@/types/MealPlanTypes';
import CreatePantryItemModal from '@/components/Pantry/CreatePantryItemModal/_CreatePantryItemModal';
import { pantryAPI } from '@/api/pantryAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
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

const createIngredient = vi.mocked(ingredientsAPI.createIngredient);
const createPantryItem = vi.mocked(pantryAPI.createPantryItem);

let setShowCreateIngredientModal: Mock<(show: boolean) => void>;
let checkDBForIngredient: Mock<(ingredientFormData: IngredientCreate) => Promise<number>>;

beforeEach(() => {
    setShowCreateIngredientModal = vi.fn();
    checkDBForIngredient = vi.fn().mockResolvedValue(0);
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
    it('renders containerUnit options from containerUnitOptions (no display-only x, packaging units present)', () => {
        // Guards the containerUnitOptions 'x'-filtering against a regression
        // that reverts the pantry form back to the combined `units` array.
        const { container } = renderModal();

        // The pantry sub-form (and its containerUnit select) only renders once
        // "Add to Pantry" is checked.
        fireEvent.click(screen.getByRole('checkbox'));

        const containerUnitSelect = within(getUnitSelect(container, 'containerUnit'));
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
        fireEvent.click(screen.getByRole('checkbox'));

        // MUI X renders the field as a group of Month/Day/Year sections rather
        // than one textbox; select-all + Delete empties every section at once,
        // which is what makes the picker emit onChange(null).
        await userEvent.click(screen.getByRole('spinbutton', { name: 'Month' }));
        await userEvent.keyboard('{Control>}a{/Control}{Delete}');

        expect(screen.getByRole('spinbutton', { name: 'Month' })).not.toHaveAttribute('aria-valuenow');
        expect(screen.getByRole('button', { name: 'Add Ingredient' })).toBeInTheDocument();
    });
});
