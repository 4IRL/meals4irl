import { fireEvent, render, screen } from '@testing-library/react';
import { vi, describe, it, expect } from 'vitest';
import dayjs from 'dayjs';

import ProductCreateForm from '@/components/Pantry/ScanModal/ProductCreateForm';
import { Ingredient, Product } from '@/types/MealPlanTypes';

const flour: Ingredient = { id: 41, name: 'flour' };
const alphaFlour: Product = {
    id: 52,
    name: 'Alpha Flour',
    containerSize: 2,
    containerUnit: 'lbm',
    ingredient_id: 41,
    store_id: null,
    storeOrder: null
};

const renderFixedForm = (overrides: Partial<React.ComponentProps<typeof ProductCreateForm>> = {}) => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    render(
        <ProductCreateForm
            rooms={[]}
            ingredients={[]}
            fixedIngredient={flour}
            includePantryEntry={false}
            saving={false}
            onSubmit={onSubmit}
            onCancel={onCancel}
            {...overrides}
        />
    );
    return { onSubmit, onCancel };
};

describe('ProductCreateForm with a fixed ingredient and no pantry entry', () => {
    it('renders neither the ingredient-link fields nor the pantry entry section', () => {
        renderFixedForm();

        expect(screen.getByLabelText(/Product Name/i)).toBeInTheDocument();
        expect(screen.queryByText('Ingredient Link')).not.toBeInTheDocument();
        expect(screen.queryByLabelText('Ingredient')).not.toBeInTheDocument();
        expect(screen.queryByText('Pantry Entry')).not.toBeInTheDocument();
        expect(screen.queryByLabelText('Quantity')).not.toBeInTheDocument();
        expect(screen.queryByLabelText('Room')).not.toBeInTheDocument();
    });

    it('submits the fixed ingredient as an existing link without quantity validation', () => {
        const { onSubmit } = renderFixedForm();

        fireEvent.change(screen.getByLabelText(/Product Name/i), { target: { value: 'Gamma Flour' } });
        fireEvent.change(screen.getByLabelText('Container Size'), { target: { value: '5' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(onSubmit.mock.calls[0][0]).toMatchObject({
            name: 'Gamma Flour',
            containerSize: 5,
            ingredient: { kind: 'existing', id: flour.id },
            // Placeholders the check-off dialog ignores.
            qty: 1,
            room_id: null,
            lastStocked: dayjs().format('YYYY-MM-DD')
        });
        expect(screen.queryByText(/Quantity must be greater than 0/)).not.toBeInTheDocument();
    });

    it('gives Save and Cancel a 48px touch target', () => {
        renderFixedForm();

        expect(screen.getByRole('button', { name: 'Save' })).toHaveClass('min-h-12');
        expect(screen.getByRole('button', { name: 'Cancel' })).toHaveClass('min-h-12');
    });

    it('disables Cancel and the same-name "Use" button while saving', () => {
        const onUse = vi.fn();
        const { onCancel } = renderFixedForm({
            saving: true,
            sameNameMatch: { products: [alphaFlour], onUse }
        });

        fireEvent.change(screen.getByLabelText(/Product Name/i), { target: { value: 'Alpha Flour' } });

        const useButton = screen.getByRole('button', { name: 'Use Alpha Flour (2 lbm)' });
        const cancelButton = screen.getByRole('button', { name: 'Cancel' });
        expect(useButton).toBeDisabled();
        expect(cancelButton).toBeDisabled();

        fireEvent.click(useButton);
        fireEvent.click(cancelButton);
        expect(onUse).not.toHaveBeenCalled();
        expect(onCancel).not.toHaveBeenCalled();
    });

    it('enables Cancel and the same-name "Use" button when not saving', () => {
        const onUse = vi.fn();
        renderFixedForm({ sameNameMatch: { products: [alphaFlour], onUse } });

        fireEvent.change(screen.getByLabelText(/Product Name/i), { target: { value: 'Alpha Flour' } });

        expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
        fireEvent.click(screen.getByRole('button', { name: 'Use Alpha Flour (2 lbm)' }));
        expect(onUse).toHaveBeenCalledWith(alphaFlour);
    });
});
