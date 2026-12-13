import { act, fireEvent, screen } from '@testing-library/react';

// Type into the searchable Ingredient combobox, then pick the matching option
// (options load asynchronously with the reference data, hence findByRole).
// Focus first, as a real user typing would: MUI resyncs an unfocused input's
// text to the selected option's label on re-render.
export function typeIngredientSearch(search: string) {
    const input = screen.getByLabelText(/^Ingredient$/i);
    act(() => input.focus());
    fireEvent.change(input, { target: { value: search } });
}

export async function chooseIngredient(search: string, optionName: string) {
    typeIngredientSearch(search);
    fireEvent.click(await screen.findByRole('option', { name: optionName }));
}

// Simulate typing into the Density number input. jsdom never sets
// validity.badInput, so stub it: unparseable text (e.g. "1e") reads as value ''
// with badInput true in a real browser.
export function inputDensity(value: string, { badInput = false }: { badInput?: boolean } = {}) {
    const input = screen.getByLabelText(/^Density$/i);
    Object.defineProperty(input, 'validity', {
        configurable: true,
        value: { badInput }
    });
    fireEvent.input(input, { target: { value } });
}
