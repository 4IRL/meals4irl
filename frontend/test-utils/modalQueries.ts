import { screen } from '@testing-library/react';
import { expect } from 'vitest';

// Every create modal's header close control renders a bare lucide <X> icon, so
// it has no accessible name to query by — but it is also the only button in the
// form with no text of its own, which makes that the stable way to find it.
export function getCloseButton(): HTMLElement {
    const closeButton = screen.getAllByRole('button').find((button) => button.textContent === '');
    expect(closeButton).toBeDefined();
    return closeButton as HTMLElement;
}
