import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import NavBar from '@/components/NavBar';

const tabs = [
    { id: 'meals', name: 'Meals' },
    { id: 'pantry', name: 'Pantry' },
    { id: 'groceries', name: 'Groceries' },
    { id: 'utils', name: 'Utilities' },
] as const;

describe('NavBar', () => {
    it.each(tabs)('marks only the $name tab current when view is $id', ({ id, name }) => {
        render(<NavBar view={id} onClick={vi.fn()} />);

        const buttons = screen.getAllByRole('button');
        const current = buttons.filter((button) => button.getAttribute('aria-current') === 'page');
        expect(current).toHaveLength(1);
        expect(current[0]).toHaveAccessibleName(name);
    });

    it('does not mark Utilities current on the Groceries tab', () => {
        render(<NavBar view="groceries" onClick={vi.fn()} />);

        expect(screen.getByRole('button', { name: 'Utilities' })).not.toHaveAttribute('aria-current');
        expect(screen.getByRole('button', { name: 'Groceries' })).toHaveAttribute('aria-current', 'page');
    });

    it('marks no tab current when the view matches none', () => {
        render(<NavBar view="unknown" onClick={vi.fn()} />);

        for (const button of screen.getAllByRole('button')) {
            expect(button).not.toHaveAttribute('aria-current');
        }
    });

    it('renders the four tabs in order with their labels', () => {
        render(<NavBar view="meals" onClick={vi.fn()} />);

        expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(
            tabs.map((tab) => tab.name),
        );
    });

    it.each(tabs)('calls onClick with $id when $name is clicked', ({ id, name }) => {
        const onClick = vi.fn();
        render(<NavBar view="meals" onClick={onClick} />);

        fireEvent.click(screen.getByRole('button', { name }));

        expect(onClick).toHaveBeenCalledTimes(1);
        expect(onClick).toHaveBeenCalledWith(id);
    });
});
