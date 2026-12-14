import { fireEvent, render, screen } from '@testing-library/react';
import { vi, describe, it, expect } from 'vitest';

import ProductPicker from '@/components/Pantry/ScanModal/ProductPicker';
import { Product } from '@/types/MealPlanTypes';

// Name order differs from preferred order: 'Alpha Bread' sorts first by name,
// so only the isPreferred grouping puts 'Zeta Flour' ahead of it.
const zetaFlour: Product = {
    id: 51,
    name: 'Zeta Flour',
    containerSize: 5,
    containerUnit: 'lbm',
    ingredient_id: 41,
    store_id: null,
    storeOrder: null
};
const betaFlour: Product = {
    id: 52,
    name: 'Beta Flour',
    containerSize: 2,
    containerUnit: 'lbm',
    ingredient_id: 41,
    store_id: null,
    storeOrder: null
};
const alphaBread: Product = {
    id: 61,
    name: 'Alpha Bread',
    containerSize: 1,
    containerUnit: 'ea',
    ingredient_id: 7,
    store_id: null,
    storeOrder: null
};
const omegaOil: Product = {
    id: 62,
    name: 'Omega Oil',
    containerSize: 1,
    containerUnit: 'L',
    ingredient_id: null,
    store_id: null,
    storeOrder: null
};
const products = [omegaOil, zetaFlour, alphaBread, betaFlour];
const isFlour = (product: Product): boolean => product.ingredient_id === 41;

const productNames = (): string[] =>
    screen
        .getAllByRole('listitem')
        .map(item => item.textContent ?? '')
        .map(text => text.split(' (')[0]);

describe('ProductPicker', () => {
    it('lists preferred products first, each group sorted by name', () => {
        render(<ProductPicker products={products} isPreferred={isFlour} onPick={vi.fn()} onNew={vi.fn()} />);

        expect(productNames()).toEqual(['Beta Flour', 'Zeta Flour', 'Alpha Bread', 'Omega Oil']);
    });

    it('sorts by name alone without isPreferred', () => {
        render(<ProductPicker products={products} onPick={vi.fn()} onNew={vi.fn()} />);

        expect(productNames()).toEqual(['Alpha Bread', 'Beta Flour', 'Omega Oil', 'Zeta Flour']);
    });

    it('filters both groups by the search while keeping preferred first', () => {
        render(<ProductPicker products={products} isPreferred={isFlour} onPick={vi.fn()} onNew={vi.fn()} />);

        fireEvent.change(screen.getByLabelText('Find a product'), { target: { value: 'a' } });
        // 'Omega Oil' has an 'a' too; 'Zeta Flour', 'Beta Flour', 'Alpha Bread' all match.
        expect(productNames()).toEqual(['Beta Flour', 'Zeta Flour', 'Alpha Bread', 'Omega Oil']);

        fireEvent.change(screen.getByLabelText('Find a product'), { target: { value: 'zeta' } });
        expect(productNames()).toEqual(['Zeta Flour']);

        fireEvent.change(screen.getByLabelText('Find a product'), { target: { value: 'bread' } });
        expect(productNames()).toEqual(['Alpha Bread']);
    });

    it('gives product rows and "New product" a 48px touch target', () => {
        render(<ProductPicker products={products} onPick={vi.fn()} onNew={vi.fn()} />);

        expect(screen.getByRole('button', { name: /Zeta Flour/ })).toHaveClass('min-h-12');
        expect(screen.getByRole('button', { name: 'New product' })).toHaveClass('min-h-12');
    });

    it('disables every button and calls nothing when disabled', () => {
        const onPick = vi.fn();
        const onNew = vi.fn();
        render(<ProductPicker products={products} disabled onPick={onPick} onNew={onNew} />);

        const rowButton = screen.getByRole('button', { name: /Zeta Flour/ });
        const newButton = screen.getByRole('button', { name: 'New product' });
        expect(rowButton).toBeDisabled();
        expect(newButton).toBeDisabled();

        fireEvent.click(rowButton);
        fireEvent.click(newButton);
        expect(onPick).not.toHaveBeenCalled();
        expect(onNew).not.toHaveBeenCalled();
    });

    it('enables the buttons when not disabled', () => {
        const onPick = vi.fn();
        render(<ProductPicker products={products} onPick={onPick} onNew={vi.fn()} />);

        const rowButton = screen.getByRole('button', { name: /Zeta Flour/ });
        expect(rowButton).toBeEnabled();
        expect(screen.getByRole('button', { name: 'New product' })).toBeEnabled();

        fireEvent.click(rowButton);
        expect(onPick).toHaveBeenCalledWith(zetaFlour);
    });
});
