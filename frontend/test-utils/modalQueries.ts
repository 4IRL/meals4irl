import { screen } from '@testing-library/react';

// Every create modal's header close control is an icon-only button labelled
// exactly "Close" (the name match is exact, so a modal that qualifies its label
// the way EditPantryItemModal does would not be found by this helper).
export function getCloseButton(): HTMLElement {
    return screen.getByRole('button', { name: 'Close' });
}
