import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import IngredientUnitConverter from '../IngredientUnitConverter';
import { APIError } from '../../../../apiServiceClasses/baseAPI';
import { ingredientsAPI } from '../../../../apiServiceClasses/ingredientsAPI';
import { IngredientConversionResult, RecipeIngredient } from '../../../../types/MealPlanTypes';

vi.mock('../../../../apiServiceClasses/ingredientsAPI', () => ({
    ingredientsAPI: { convertIngredientUnit: vi.fn() }
}));

const mockedIngredients = vi.mocked(ingredientsAPI);

// Minimal typing for the Node `process` global: this project's tsconfig has no
// @types/node (it targets the browser), but vitest runs tests in Node where
// `process` exists — the non-APIError test below needs its rejection hooks.
type UnhandledRejectionListener = (reason: unknown) => void;
interface NodeProcessLike {
    listeners(event: 'unhandledRejection'): UnhandledRejectionListener[];
    removeAllListeners(event: 'unhandledRejection'): void;
    on(event: 'unhandledRejection', listener: UnhandledRejectionListener): void;
    removeListener(event: 'unhandledRejection', listener: UnhandledRejectionListener): void;
}
const nodeProcess = (globalThis as unknown as { process: NodeProcessLike }).process;

function makeRecipeIngredient(overrides: Partial<RecipeIngredient> = {}): RecipeIngredient {
    return {
        id: 1,
        order: 1,
        ingredient_id: 1,
        qty: 2,
        unit: 'cup',
        ingredient: {
            id: 1,
            name: 'flour',
            qualifiers: ['all-purpose'],
            density: 0.5,
            massUnit: 'g',
            volumeUnit: 'mL',
        },
        ...overrides,
    };
}

function conversionResult(overrides: Partial<IngredientConversionResult> = {}): IngredientConversionResult {
    return {
        ingredient_id: 1,
        qty: 2,
        from_unit: 'cup',
        to_unit: 'mL',
        converted_qty: 473.176,
        ...overrides,
    };
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('IngredientUnitConverter — backend-driven conversion', () => {
    it('selecting a new unit calls convertIngredientUnit with id, current qty, current unit, new unit', async () => {
        mockedIngredients.convertIngredientUnit.mockResolvedValue(conversionResult());
        const user = userEvent.setup();
        render(<IngredientUnitConverter recipeIngredient={makeRecipeIngredient()} />);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        await user.selectOptions(await screen.findByLabelText('Unit for flour'), 'mL');

        await waitFor(() => {
            expect(mockedIngredients.convertIngredientUnit).toHaveBeenCalledWith(1, 2, 'cup', 'mL');
        });
    });

    it('a successful response updates the displayed qty and unit', async () => {
        mockedIngredients.convertIngredientUnit.mockResolvedValue(
            conversionResult({ converted_qty: 473.176, to_unit: 'mL' })
        );
        const user = userEvent.setup();
        render(<IngredientUnitConverter recipeIngredient={makeRecipeIngredient()} />);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        await user.selectOptions(await screen.findByLabelText('Unit for flour'), 'mL');

        await waitFor(() => {
            expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent('473.176 mL');
        });
    });

    it('an APIError surfaces its message inline and leaves the previous qty/unit unchanged', async () => {
        mockedIngredients.convertIngredientUnit.mockRejectedValue(
            new APIError('Cross-family conversion requires ingredient density', 400)
        );
        const user = userEvent.setup();
        render(<IngredientUnitConverter recipeIngredient={makeRecipeIngredient()} />);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        const select = await screen.findByLabelText('Unit for flour');
        await user.selectOptions(select, 'mL');

        // Error text renders inline; the dropdown stays open on the previous
        // unit and the previous qty stays displayed — no silent coercion to 0.
        expect(
            await screen.findByText('Cross-family conversion requires ingredient density')
        ).toBeInTheDocument();
        expect(select).toHaveValue('cup');
        expect(screen.getByText('2')).toBeInTheDocument();
        expect(select).not.toBeDisabled();
    });

    it('shows the disabled-control loading state while the conversion is in flight', async () => {
        let resolveConversion!: (result: IngredientConversionResult) => void;
        mockedIngredients.convertIngredientUnit.mockImplementation(
            () => new Promise<IngredientConversionResult>((resolve) => {
                resolveConversion = resolve;
            })
        );
        const user = userEvent.setup();
        render(<IngredientUnitConverter recipeIngredient={makeRecipeIngredient()} />);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        const select = await screen.findByLabelText('Unit for flour');
        await user.selectOptions(select, 'mL');

        // Held promise: the loading state must be visible in the rendered
        // output (the select is disabled), not just tracked internally.
        await waitFor(() => {
            expect(select).toBeDisabled();
        });

        resolveConversion(conversionResult({ converted_qty: 473.176, to_unit: 'mL' }));

        // Resolving clears the loading state: the dropdown closes and the
        // converted display renders.
        await waitFor(() => {
            expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent('473.176 mL');
        });
    });

    it('a non-APIError rejection propagates out of the handler instead of the inline error state', async () => {
        const nonApiError = new Error('unexpected bug');
        mockedIngredients.convertIngredientUnit.mockRejectedValue(nonApiError);

        // The async onChange handler's promise is discarded by React, so the
        // re-thrown non-APIError surfaces as an unhandled rejection. jsdom's
        // window 'unhandledrejection' event never fires here (the promises are
        // Node-realm, outside jsdom's rejection tracking — verified
        // empirically), so capture at the process level instead, temporarily
        // swapping out vitest's own listeners so the deliberate escape isn't
        // reported as a test-run error.
        const priorListeners = nodeProcess.listeners('unhandledRejection');
        nodeProcess.removeAllListeners('unhandledRejection');
        const captured: unknown[] = [];
        const captureRejection = (reason: unknown) => {
            captured.push(reason);
        };
        nodeProcess.on('unhandledRejection', captureRejection);

        try {
            const user = userEvent.setup();
            render(<IngredientUnitConverter recipeIngredient={makeRecipeIngredient()} />);

            await user.click(screen.getByTestId('ingredient-unit-1'));
            const select = await screen.findByLabelText('Unit for flour');
            await user.selectOptions(select, 'mL');

            // Give Node a macrotask to emit the unhandledRejection event.
            await new Promise((resolve) => setTimeout(resolve, 20));

            // Primary check: the inline error text is NOT rendered and the
            // previous qty/unit stay displayed — the catch narrows to APIError
            // and does not fold unrelated bugs into the user-facing message.
            expect(screen.queryByText('unexpected bug')).not.toBeInTheDocument();
            expect(select).toHaveValue('cup');
            expect(screen.getByText('2')).toBeInTheDocument();

            // The rejection escaped the handler rather than being swallowed.
            expect(captured).toContain(nonApiError);
        } finally {
            nodeProcess.removeListener('unhandledRejection', captureRejection);
            for (const listener of priorListeners) {
                nodeProcess.on('unhandledRejection', listener);
            }
        }
    });
});

describe('IngredientUnitConverter — state isolation between instances', () => {
    it('changing one instance does not affect the other', async () => {
        mockedIngredients.convertIngredientUnit.mockResolvedValue(
            conversionResult({ converted_qty: 473.176, to_unit: 'mL' })
        );
        const flour = makeRecipeIngredient();
        const water = makeRecipeIngredient({
            id: 2,
            order: 2,
            ingredient_id: 2,
            qty: 1,
            ingredient: {
                id: 2,
                name: 'water',
                density: 0.5,
                massUnit: 'g',
                volumeUnit: 'mL',
            },
        });

        const user = userEvent.setup();

        render(
            <div>
                {[flour, water].map((ri) => (
                    <IngredientUnitConverter recipeIngredient={ri} key={ri.id} />
                ))}
            </div>
        );

        // Sanity: instance B starts with "1 cup".
        const flourBefore = screen.getByTestId('ingredient-unit-1');
        const waterBefore = screen.getByTestId('ingredient-unit-2');
        expect(flourBefore).toHaveTextContent('2 cup');
        expect(waterBefore).toHaveTextContent('1 cup');

        // Open instance A's dropdown and change its unit selection.
        await user.click(flourBefore);
        const flourSelect = await screen.findByLabelText('Unit for flour');
        await user.selectOptions(flourSelect, 'mL');

        // After the conversion resolves, the dropdown closes and instance A
        // re-renders with the converted value.
        await waitFor(() => {
            expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent('473.176 mL');
        });

        // Instance B (water) must still show its ORIGINAL qty + unit — proves
        // there is no state-sharing between IngredientUnitConverter instances.
        const waterAfter = screen.getByTestId('ingredient-unit-2');
        expect(waterAfter).toHaveTextContent('1 cup');
    });
});
