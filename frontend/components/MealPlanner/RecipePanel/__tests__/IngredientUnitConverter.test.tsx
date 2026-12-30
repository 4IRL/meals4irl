import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import IngredientUnitConverter from '@/components/MealPlanner/RecipePanel/IngredientUnitConverter';
import { APIError } from '@/api/baseAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { massUnitsWithoutX, volumeUnits } from '@/assets/constants';
import { useRecipeUnits } from '@/components/MealPlanner/RecipePanel/useRecipeUnits';
import { IngredientConversionResult, RecipeIngredient, RefSegment } from '@/types/MealPlanTypes';

vi.mock('@/api/ingredientsAPI', () => ({
    ingredientsAPI: { convertIngredientUnit: vi.fn() }
}));

const mockedIngredients = vi.mocked(ingredientsAPI);

// The converter in a recipe that uses the ingredient once: its line, or a step's reference to it.
const Converter = ({ recipeIngredient, segment }: { recipeIngredient: RecipeIngredient; segment?: RefSegment }) => {
    const units = useRecipeUnits({
        id: 1, title: 'Dish', recipe_kind_id: 1, lastAssigned: '2026-01-01',
        recipeIngredients: [recipeIngredient],
        instructions: segment && [{ order: 0, content: [segment] }],
    });
    return <IngredientUnitConverter recipeIngredient={recipeIngredient} segment={segment} units={units} />;
};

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
        fromUnit: 'cup',
        toUnit: 'mL',
        convertedQty: 473.176,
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
        render(<Converter recipeIngredient={makeRecipeIngredient()} />);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        await user.selectOptions(await screen.findByLabelText('Unit for flour'), 'mL');

        await waitFor(() => {
            expect(mockedIngredients.convertIngredientUnit).toHaveBeenCalledWith(1, 2, 'cup', 'mL');
        });
    });

    it('a successful response updates the displayed qty and unit', async () => {
        mockedIngredients.convertIngredientUnit.mockResolvedValue(
            conversionResult({ convertedQty: 473.176, toUnit: 'mL' })
        );
        const user = userEvent.setup();
        render(<Converter recipeIngredient={makeRecipeIngredient()} />);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        await user.selectOptions(await screen.findByLabelText('Unit for flour'), 'mL');

        await waitFor(() => {
            expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent('473.18 mL');
        });
    });

    it('an APIError surfaces its message inline and leaves the previous qty/unit unchanged', async () => {
        mockedIngredients.convertIngredientUnit.mockRejectedValue(
            new APIError('Cross-family conversion requires ingredient density', 400)
        );
        const user = userEvent.setup();
        render(<Converter recipeIngredient={makeRecipeIngredient()} />);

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
        render(<Converter recipeIngredient={makeRecipeIngredient()} />);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        const select = await screen.findByLabelText('Unit for flour');
        await user.selectOptions(select, 'mL');

        // Held promise: the loading state must be visible in the rendered
        // output (the select is disabled), not just tracked internally.
        await waitFor(() => {
            expect(select).toBeDisabled();
        });

        resolveConversion(conversionResult({ convertedQty: 473.176, toUnit: 'mL' }));

        // Resolving clears the loading state: the dropdown closes and the
        // converted display renders.
        await waitFor(() => {
            expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent('473.18 mL');
        });
    });

    it('ignores a second unit change fired while a conversion is in flight', async () => {
        let resolveConversion!: (result: IngredientConversionResult) => void;
        mockedIngredients.convertIngredientUnit.mockImplementation(
            () => new Promise<IngredientConversionResult>((resolve) => {
                resolveConversion = resolve;
            })
        );
        const user = userEvent.setup();
        render(<Converter recipeIngredient={makeRecipeIngredient()} />);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        const select = await screen.findByLabelText('Unit for flour');
        await user.selectOptions(select, 'mL');
        await waitFor(() => {
            expect(select).toBeDisabled();
        });

        // userEvent refuses to operate a disabled control, so dispatch the
        // change event directly — modeling a raced/programmatic change that
        // bypasses the disabled attribute. The handler's `if (loading) return;`
        // guard must drop it: still exactly one API call.
        fireEvent.change(select, { target: { value: 'g' } });
        expect(mockedIngredients.convertIngredientUnit).toHaveBeenCalledTimes(1);

        resolveConversion(conversionResult({ convertedQty: 473.176, toUnit: 'mL' }));

        // The first conversion's result lands (not the ignored 'g' change),
        // and no second request was issued after loading cleared.
        await waitFor(() => {
            expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent('473.18 mL');
        });
        expect(mockedIngredients.convertIngredientUnit).toHaveBeenCalledTimes(1);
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
            render(<Converter recipeIngredient={makeRecipeIngredient()} />);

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

describe('IngredientUnitConverter — family-filtered target units', () => {
    it('offers both families as targets when the ingredient has a density', async () => {
        const user = userEvent.setup();
        render(<Converter recipeIngredient={makeRecipeIngredient()} />);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        const select = await screen.findByLabelText('Unit for flour');

        // 'cup' is volume-family; density enables cross-family mass targets too.
        expect(screen.getByRole('option', { name: 'mL' })).toBeInTheDocument();
        expect(screen.getByRole('option', { name: 'g' })).toBeInTheDocument();

        // The current unit's family renders first, then the family the density
        // bridges to: volume-then-mass in DOM order for a volume starting unit.
        const renderedOptions = within(select).getAllByRole('option').map((option) => option.textContent);
        expect(renderedOptions).toEqual([...volumeUnits, ...massUnitsWithoutX]);
    });

    it('falls back to the first mass unit when the ingredient has no unit and no override', () => {
        // RecipeIngredient.unit is optional, so an ingredient with no unit
        // recorded is reachable in production. Overriding it to undefined
        // strips the helper's default 'cup' so the fallback path is exercised.
        const unitless = makeRecipeIngredient({ unit: undefined });
        render(<Converter recipeIngredient={unitless} />);

        // The fallback is the first mass unit — never 'undefined' rendered as text.
        expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent(`2 ${massUnitsWithoutX[0]}`);
        expect(screen.getByTestId('ingredient-unit-1')).not.toHaveTextContent('undefined');
    });

    it('offers both families as targets from a mass-family starting unit with a density', async () => {
        const weighed = makeRecipeIngredient({ unit: 'g' });
        const user = userEvent.setup();
        render(<Converter recipeIngredient={weighed} />);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        await screen.findByLabelText('Unit for flour');

        // With a per-volume density, the mass family bridges to volume, so this
        // only checks that 'g' is recognized at all; the no-density companion
        // below is what pins 'g' to the mass family specifically.
        expect(screen.getByRole('option', { name: 'kg' })).toBeInTheDocument();
        expect(screen.getByRole('option', { name: 'mL' })).toBeInTheDocument();
        // 'x' (the count family) is never offered without a per-ea density.
        expect(screen.queryByRole('option', { name: 'x' })).not.toBeInTheDocument();
    });

    it('offers only mass-family targets from a mass-family starting unit without a density', async () => {
        // density/massUnit/volumeUnit omitted so cross-family targets are
        // withheld — the only path where the mass branch of the family lookup
        // is observable as distinct from the volume branch.
        const weighedNoDensity = makeRecipeIngredient({
            unit: 'g',
            ingredient: {
                id: 1,
                name: 'flour',
                qualifiers: ['all-purpose'],
            },
        });
        const user = userEvent.setup();
        render(<Converter recipeIngredient={weighedNoDensity} />);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        await screen.findByLabelText('Unit for flour');

        expect(screen.getByRole('option', { name: 'kg' })).toBeInTheDocument();
        expect(screen.queryByRole('option', { name: 'mL' })).not.toBeInTheDocument();
    });

    it('offers only same-family targets when the ingredient has no density', async () => {
        mockedIngredients.convertIngredientUnit.mockResolvedValue(
            conversionResult({ convertedQty: 473.176, toUnit: 'mL' })
        );
        // density/massUnit/volumeUnit omitted — the optional fields are absent
        // for an ingredient that has never had a density recorded.
        const noDensity = makeRecipeIngredient({
            ingredient: {
                id: 1,
                name: 'flour',
                qualifiers: ['all-purpose'],
            },
        });
        const user = userEvent.setup();
        render(<Converter recipeIngredient={noDensity} />);

        // Same-family conversion (cup -> mL) needs no density, so the dropdown
        // still opens — but cross-family mass targets are not offered, so an
        // impossible conversion can't even be selected.
        await user.click(screen.getByTestId('ingredient-unit-1'));
        const select = await screen.findByLabelText('Unit for flour');
        expect(screen.getByRole('option', { name: 'mL' })).toBeInTheDocument();
        expect(screen.queryByRole('option', { name: 'g' })).not.toBeInTheDocument();

        // And the same-family conversion goes through end to end.
        await user.selectOptions(select, 'mL');
        await waitFor(() => {
            expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent('473.18 mL');
        });
    });

    it("converts a recipe unit 'x' to mass through a per-ea density", async () => {
        mockedIngredients.convertIngredientUnit.mockResolvedValue(
            conversionResult({ qty: 3, fromUnit: 'ea', toUnit: 'g', convertedQty: 150 })
        );
        const eggs = makeRecipeIngredient({
            qty: 3,
            unit: 'x',
            ingredient: { id: 1, name: 'egg', density: 50, massUnit: 'g', volumeUnit: 'ea' },
        });
        const user = userEvent.setup();
        render(<Converter recipeIngredient={eggs} />);

        // 'x' is how 'ea' is shown: the count family first, then the bridged
        // mass family, and no volume units.
        await user.click(screen.getByTestId('ingredient-unit-1'));
        const select = await screen.findByLabelText('Unit for egg');
        const renderedOptions = within(select).getAllByRole('option').map((option) => option.textContent);
        expect(renderedOptions).toEqual(['x', ...massUnitsWithoutX]);

        await user.selectOptions(select, 'g');
        await waitFor(() => {
            expect(mockedIngredients.convertIngredientUnit).toHaveBeenCalledWith(1, 3, 'ea', 'g');
        });
        await waitFor(() => {
            expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent('150 g');
        });
    });

    it("honors a step's own unit 'x' over the recipe unit and converts it as 'ea'", async () => {
        mockedIngredients.convertIngredientUnit.mockResolvedValue(
            conversionResult({ qty: 2, fromUnit: 'ea', toUnit: 'g', convertedQty: 100 })
        );
        // The recipe's own unit is 'g', so a component that ignored the step's unit
        // would offer mass units first and send 'g' as the source unit.
        const eggs = makeRecipeIngredient({
            unit: 'g',
            ingredient: { id: 1, name: 'egg', density: 50, massUnit: 'g', volumeUnit: 'ea' },
        });
        const user = userEvent.setup();
        render(<Converter recipeIngredient={eggs} segment={{ t: 'ref', ri_id: 1, unit: 'x' }} />);

        expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent(/^2x$/);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        const select = await screen.findByLabelText('Unit for egg');
        const renderedOptions = within(select).getAllByRole('option').map((option) => option.textContent);
        expect(renderedOptions).toEqual(['x', ...massUnitsWithoutX]);

        await user.selectOptions(select, 'g');
        await waitFor(() => {
            expect(mockedIngredients.convertIngredientUnit).toHaveBeenCalledWith(1, 2, 'ea', 'g');
        });
    });

    it("keeps a recipe unit 'x' plain text with a per-volume density", async () => {
        const counted = makeRecipeIngredient({ unit: 'x' });
        const user = userEvent.setup();
        render(<Converter recipeIngredient={counted} />);

        // Volume and count are never bridged, so the only option would be 'x'
        // itself: clicking must not open the dropdown.
        await user.click(screen.getByTestId('ingredient-unit-1'));
        expect(screen.queryByLabelText('Unit for flour')).not.toBeInTheDocument();
    });

    it("keeps a recipe unit 'x' plain text with no density", async () => {
        const counted = makeRecipeIngredient({
            unit: 'x',
            ingredient: { id: 1, name: 'flour', qualifiers: ['all-purpose'] },
        });
        const user = userEvent.setup();
        render(<Converter recipeIngredient={counted} />);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        expect(screen.queryByLabelText('Unit for flour')).not.toBeInTheDocument();
    });

    it('offers only volume units from a volume unit with a per-ea density', async () => {
        const eggs = makeRecipeIngredient({
            unit: 'cup',
            ingredient: { id: 1, name: 'egg', density: 50, massUnit: 'g', volumeUnit: 'ea' },
        });
        const user = userEvent.setup();
        render(<Converter recipeIngredient={eggs} />);

        // A per-ea density bridges mass and count only, never volume.
        await user.click(screen.getByTestId('ingredient-unit-1'));
        const select = await screen.findByLabelText('Unit for egg');
        const renderedOptions = within(select).getAllByRole('option').map((option) => option.textContent);
        expect(renderedOptions).toEqual([...volumeUnits]);
    });

    it('offers mass then x from a mass unit with a per-ea density, and shows the result as x', async () => {
        mockedIngredients.convertIngredientUnit.mockResolvedValue(
            conversionResult({ qty: 100, fromUnit: 'g', toUnit: 'ea', convertedQty: 2 })
        );
        const eggs = makeRecipeIngredient({
            qty: 100,
            unit: 'g',
            ingredient: { id: 1, name: 'egg', density: 50, massUnit: 'g', volumeUnit: 'ea' },
        });
        const user = userEvent.setup();
        render(<Converter recipeIngredient={eggs} />);

        await user.click(screen.getByTestId('ingredient-unit-1'));
        const select = await screen.findByLabelText('Unit for egg');
        const renderedOptions = within(select).getAllByRole('option').map((option) => option.textContent);
        expect(renderedOptions).toEqual([...massUnitsWithoutX, 'x']);

        // The 'x' option carries the raw 'ea' value, which the request sends.
        await user.selectOptions(select, 'ea');
        await waitFor(() => {
            expect(mockedIngredients.convertIngredientUnit).toHaveBeenCalledWith(1, 100, 'g', 'ea');
        });
        await waitFor(() => {
            expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent(/^2x$/);
        });
    });

    it("shows a recipe unit 'ea' as x and never renders 'ea'", () => {
        const eggs = makeRecipeIngredient({ qty: 3, unit: 'ea' });
        render(<Converter recipeIngredient={eggs} />);

        expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent(/^3x$/);
        expect(screen.queryByText(/ea/)).not.toBeInTheDocument();
    });

    it('falls back to the first mass unit when the API sends a null unit', () => {
        // The API sends null for a unit-less link; RecipeIngredient.unit is
        // typed optional, hence the cast.
        const unitless = makeRecipeIngredient({ unit: null as unknown as string });
        render(<Converter recipeIngredient={unitless} />);

        expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent(`2 ${massUnitsWithoutX[0]}`);
        expect(screen.getByTestId('ingredient-unit-1')).not.toHaveTextContent('null');
    });
});

describe('IngredientUnitConverter — state isolation between instances', () => {
    it('changing one instance does not affect the other', async () => {
        mockedIngredients.convertIngredientUnit.mockResolvedValue(
            conversionResult({ convertedQty: 473.176, toUnit: 'mL' })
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
                    <Converter recipeIngredient={ri} key={ri.id} />
                ))}
            </div>
        );

        // Sanity: instance B starts with "1 cup".
        const flourBefore = screen.getByTestId('ingredient-unit-1');
        const waterBefore = screen.getByTestId('ingredient-unit-2');
        expect(flourBefore).toHaveTextContent('2 cups');
        expect(waterBefore).toHaveTextContent('1 cup');

        // Open instance A's dropdown and change its unit selection.
        await user.click(flourBefore);
        const flourSelect = await screen.findByLabelText('Unit for flour');
        await user.selectOptions(flourSelect, 'mL');

        // After the conversion resolves, the dropdown closes and instance A
        // re-renders with the converted value.
        await waitFor(() => {
            expect(screen.getByTestId('ingredient-unit-1')).toHaveTextContent('473.18 mL');
        });

        // Instance B (water) must still show its ORIGINAL qty + unit — proves
        // there is no state-sharing between IngredientUnitConverter instances.
        const waterAfter = screen.getByTestId('ingredient-unit-2');
        expect(waterAfter).toHaveTextContent('1 cup');
    });
});
