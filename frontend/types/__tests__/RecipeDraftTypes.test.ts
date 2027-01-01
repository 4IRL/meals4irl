// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ingredientLineUnitOptions } from '@/assets/constants';
import type { TextSegment } from '@/types/MealPlanTypes';
import type {
    DraftIngredientLine,
    DraftInstruction,
    DraftMeasure,
    DraftOffer,
    DraftRefSegment,
    DraftSource,
    DraftSourceKind,
    DraftTimes,
    DraftWarning,
    DraftWarningCode,
    DraftYield,
    RecipeDraft,
    RecipeDraftRequest,
    RecipeUrlDraftRequest,
} from '@/types/RecipeDraftTypes';
// The pinned backend contract (backend/tests/test_recipe_draft_contract.py regenerates it).
import schema from '../../../backend/tests/snapshots/recipe_draft_schema.json';

// From docs/recipe-format.md §8 (a): the sourdough draft's first three ingredient
// lines and its first instruction, which refs all three.
const sourdough = {
    title: null,
    notes: 'Yields 2x loaves\nFull process 7 hrs. 2 hr active time\n50 min bake each + 20 min rest',
    recipeKindId: null,
    recipeYield: null,
    times: null,
    sources: [],
    recipeIngredients: [
        {
            raw: '750g flour, whole wheat',
            parsed: true,
            qty: 750,
            qtyMax: null,
            qtyText: null,
            unit: 'g',
            unitRaw: 'g',
            alt: null,
            extraAmount: null,
            name: 'flour',
            qualifiers: ['whole wheat'],
            modifiers: null,
            ingredientId: null,
            offer: null,
            groupIndex: 0,
            groupTitle: null,
        },
        {
            raw: '250g flour, all-purpose',
            parsed: true,
            qty: 250,
            qtyMax: null,
            qtyText: null,
            unit: 'g',
            unitRaw: 'g',
            alt: null,
            extraAmount: null,
            name: 'flour',
            qualifiers: ['all-purpose'],
            modifiers: null,
            ingredientId: null,
            offer: null,
            groupIndex: 0,
            groupTitle: null,
        },
        {
            raw: '800g water',
            parsed: true,
            qty: 800,
            qtyMax: null,
            qtyText: null,
            unit: 'g',
            unitRaw: 'g',
            alt: null,
            extraAmount: null,
            name: 'water',
            qualifiers: [],
            modifiers: null,
            ingredientId: null,
            offer: null,
            groupIndex: 0,
            groupTitle: null,
        },
    ],
    instructions: [
        {
            order: 0,
            content: [
                { t: 'text', v: 'Autolyse ' },
                { t: 'ref', ingredientIndex: 0, qty: null, unit: null },
                { t: 'text', v: ', ' },
                { t: 'ref', ingredientIndex: 1, qty: null, unit: null },
                { t: 'text', v: ', and ' },
                { t: 'ref', ingredientIndex: 2, qty: null, unit: null },
                { t: 'text', v: '. Rest 20-30 min.' },
            ],
            groupIndex: 0,
            groupTitle: null,
        },
    ],
    warnings: [],
} satisfies RecipeDraft;

const codes = [
    'UNPARSED_INGREDIENT',
    'AMBIGUOUS_UNIT',
    'PRE_HEADER_TEXT',
    'UNKNOWN_SECTION',
    'WARNINGS_TRUNCATED',
    'REF_UNIT_MISMATCH',
    'REF_AMOUNT_RESTATED',
    'SUSPECT_SIZE_WORD',
    'ALT_MEASURE',
    'REF_NAME_PARTIAL',
    'UNMATCHED_INGREDIENT',
    'SEVERAL_RECIPES',
    'PAGE_PARTLY_READ',
] as const satisfies readonly DraftWarningCode[];

const kinds = ['text', 'url', 'video', 'image'] as const satisfies readonly DraftSourceKind[];

// One complete literal per interface; `satisfies` rejects a missing or extra key at typecheck.
// Known limit: only key names are mirrored, not each key's type or nullability.
const textSegment = { t: 'text', v: '' } satisfies TextSegment;
const measure = { qty: 1, qtyMax: null, unit: 'cup', unitRaw: 'cup' } satisfies DraftMeasure;
const ingredientLine = sourdough.recipeIngredients[0] satisfies DraftIngredientLine;
const offer = { ingredientId: 1, name: 'rice', qualifiers: [], modifiers: 'cooked', setAside: ['cooked'] } satisfies DraftOffer;
const refSegment = { t: 'ref', ingredientIndex: 0, qty: 30, unit: 'g' } satisfies DraftRefSegment;
const instruction = sourdough.instructions[0] satisfies DraftInstruction;
const recipeYield = { qty: 2, qtyMax: null, unit: 'loaves', raw: 'Yields 2 loaves' } satisfies DraftYield;
const times = { prepMin: 10, cookMin: 50, activeMin: null, totalMin: null, raw: null } satisfies DraftTimes;
const source = { kind: 'url', url: 'https://example.com/', label: null, originalUrl: null } satisfies DraftSource;
const warning = { code: 'AMBIGUOUS_UNIT', message: 'm', path: 'recipeIngredients[0]' } satisfies DraftWarning;
const request = { rawText: '' } satisfies RecipeDraftRequest;
const urlRequest = { url: '' } satisfies RecipeUrlDraftRequest;

const sortedKeys = (value: object) => Object.keys(value).sort();
const defs = schema.response.$defs;

describe('RecipeDraftTypes', () => {
    it('keeps every ref index inside recipeIngredients', () => {
        const refIndexes: number[] = [];
        for (const step of sourdough.instructions) {
            for (const segment of step.content) {
                if (segment.t === 'ref') refIndexes.push(segment.ingredientIndex);
            }
        }
        expect(refIndexes).toEqual([0, 1, 2]);
        for (const index of refIndexes) {
            expect(index).toBeLessThan(sourdough.recipeIngredients.length);
        }
    });

    it('lists the thirteen warning codes', () => {
        expect(codes).toHaveLength(13);
        expect(new Set(codes).size).toBe(13);
    });

    it('mirrors every model key of the pinned backend schema', () => {
        expect(sortedKeys(measure)).toEqual(sortedKeys(defs.DraftMeasure.properties));
        expect(sortedKeys(ingredientLine)).toEqual(sortedKeys(defs.DraftIngredientLine.properties));
        expect(sortedKeys(offer)).toEqual(sortedKeys(defs.DraftOffer.properties));
        expect(sortedKeys(textSegment)).toEqual(sortedKeys(defs.TextSegment.properties));
        expect(sortedKeys(refSegment)).toEqual(sortedKeys(defs.DraftRefSegment.properties));
        expect(sortedKeys(instruction)).toEqual(sortedKeys(defs.DraftInstruction.properties));
        expect(sortedKeys(recipeYield)).toEqual(sortedKeys(defs.DraftYield.properties));
        expect(sortedKeys(times)).toEqual(sortedKeys(defs.DraftTimes.properties));
        expect(sortedKeys(source)).toEqual(sortedKeys(defs.DraftSource.properties));
        expect(sortedKeys(warning)).toEqual(sortedKeys(defs.DraftWarning.properties));
        expect(sortedKeys(sourdough)).toEqual(sortedKeys(schema.response.properties));
        expect(sortedKeys(request)).toEqual(sortedKeys(schema.request.properties));
        // Not in the snapshot; pinned by test_recipe_draft_contract.py.
        expect(sortedKeys(urlRequest)).toEqual(['url']);
    });

    it('mirrors the closed vocabularies of the pinned backend schema', () => {
        expect([...codes].sort()).toEqual([...defs.draftWarningCodeEnum.enum].sort());
        expect([...kinds].sort()).toEqual([...defs.DraftSource.properties.kind.enum].sort());
        const lineUnits = [
            ...defs.massUnitsEnum.enum,
            ...defs.volumeUnitsEnum.enum,
            ...defs.countUnitsEnum.enum,
        ];
        expect([...ingredientLineUnitOptions].sort()).toEqual(lineUnits.sort());
    });
});
