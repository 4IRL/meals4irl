import { render, screen, fireEvent, within } from '@testing-library/react';
import { vi, describe, it, expect, afterEach } from 'vitest';

import CreatePantryItemModal from '../_CreatePantryItemModal';

// The modal talks to both APIs on submit; these tests only exercise rendering,
// but the modules kick off real fetch-backed singletons at import time — mock
// them out following Pantry.test.tsx's convention.
vi.mock('../../../../apiServiceClasses/pantryAPI', () => ({
    pantryAPI: { getPantryItems: vi.fn(), updatePantry: vi.fn(), createPantryItem: vi.fn() }
}));
vi.mock('../../../../apiServiceClasses/ingredientsAPI', () => ({
    ingredientsAPI: { getIngredients: vi.fn(), createIngredient: vi.fn() }
}));

afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
});

function renderModal() {
    return render(
        <CreatePantryItemModal
            setShowCreateIngredientModal={vi.fn()}
            checkDBForIngredient={vi.fn().mockResolvedValue(0)}
            refreshPantry={vi.fn()}
        />
    );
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
