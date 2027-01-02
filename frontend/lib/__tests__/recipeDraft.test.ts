import { describe, expect, it } from 'vitest';

import {
    appendRef,
    canConvert,
    catalogMatches,
    chooseAmount,
    clearMatch,
    confirmFlag,
    confirmLink,
    confirmRef,
    dropQualifier,
    editLine,
    extraQualifiers,
    flagMessage,
    foldedNotes,
    ingredientsToCreate,
    lineAmountError,
    linkAnchor,
    linkChoices,
    linkMention,
    measureText,
    openItems,
    parseAmount,
    pickIngredient,
    recordCreated,
    removeLine,
    removeStep,
    ReviewRef,
    ReviewState,
    setLinkOriginal,
    setRefAmount,
    setStepText,
    startReview,
    stepsUsing,
    toRecipeCreate,
    unlinkRef
} from '@/lib/recipeDraft';
import { draftLine, draftStep, recipeDraft } from '@/test-utils/recipeDraft';
import type { Ingredient } from '@/types/MealPlanTypes';
import type { RecipeDraft } from '@/types/RecipeDraftTypes';

const TODAY = '2026-01-02';
const FLOUR = draftLine({
    raw: '1 1/2 cups (180g) flour, AP', name: 'flour', qualifiers: ['AP'], qty: 180, unit: 'g', unitRaw: 'g',
    alt: { qty: 1.5, qtyMax: null, unit: 'cup', unitRaw: 'cups' }, ingredientId: 1
});
const SALT = draftLine({ raw: '5 tsp salt', name: 'salt', qty: 5, unit: 'tsp', ingredientId: 2 });
const EGGS = draftLine({ raw: '2 eggs', name: 'egg', qty: 2, unit: 'ea', ingredientId: 3 });

const refsOf = (state: ReviewState): ReviewRef[] =>
    state.steps.flatMap(step => step.content.filter((segment): segment is ReviewRef => segment.t === 'ref'));
const textOf = (state: ReviewState, step = 0): string =>
    state.steps[step].content.map(segment => (segment.t === 'text' ? segment.v : '<ref>')).join('');
const ready = (state: ReviewState): ReviewState => ({ ...state, title: 'Dish', recipeKindId: 4 });

describe('parseAmount', () => {
    it.each([['1.5', 1.5], ['1/2', 0.5], ['1 1/2', 1.5], ['1½', 1.5], ['½', 0.5], [' 3 ', 3], ['.5', 0.5]])(
        'reads %s', (text, amount) => expect(parseAmount(text)).toBe(amount));
    it('reads a blank as no amount', () => expect(parseAmount('  ')).toBeNull());
    it.each(['a few', '0', '-1', '1/0', '1e3', '1 2', '½0', '¼20'])('rejects %s', text => expect(parseAmount(text)).toBeNaN());
});

describe('a link that lost its tracking', () => {
    const PASTED = 'https://youtu.be/abc?si=$&x';
    const SHORT = 'https://youtu.be/abc';
    const VIDEO = { kind: 'video', url: SHORT, label: null, originalUrl: PASTED } as const;
    const start = (notes: string | null) => ready(startReview(recipeDraft({
        notes,
        sources: [{ kind: 'url', url: 'https://a.example/pie', label: null, originalUrl: null }, VIDEO]
    })));

    it('waits to be confirmed, and an untouched link does not', () => {
        const state = start(null);
        expect(state.links).toMatchObject([{ key: 1, url: SHORT, originalUrl: PASTED, isVideo: true }]);
        expect(openItems(state)).toEqual([linkAnchor(1)]);
        const confirmed = confirmLink(state, 1, true);
        expect(openItems(confirmed)).toEqual([]);
        expect(openItems(confirmLink(confirmed, 1, false))).toEqual([linkAnchor(1)]);
    });

    it('is saved short, in the notes too', () => {
        expect(toRecipeCreate(start(null), TODAY).notes).toBe(`Source: https://a.example/pie\nSource: ${SHORT}`);
        const state = start(`Watch ${PASTED}. Not ${PASTED}2`);
        expect(state.notes).toBe(`Watch ${SHORT}. Not ${PASTED}2`);
        expect(foldedNotes(state)).toEqual(['Source: https://a.example/pie']);
    });

    it('can be put back and shortened again, keeping what the user typed in the notes', () => {
        const typed = { ...confirmLink(start(`Watch ${PASTED}`), 1, true) };
        const back = setLinkOriginal({ ...typed, notes: `${typed.notes} twice` }, 1, true);
        expect(back.notes).toBe(`Watch ${PASTED} twice`);
        expect(openItems(back)).toEqual([]);
        expect(foldedNotes(setLinkOriginal(start(null), 1, true))).toContain(`Source: ${PASTED}`);
        // Shortened again, it has to be checked again.
        const again = setLinkOriginal(back, 1, false);
        expect(again.notes).toBe(`Watch ${SHORT} twice`);
        expect(openItems(again)).toEqual([linkAnchor(1)]);
    });
});

describe('the amount of a line with two', () => {
    const start = () => startReview(recipeDraft({
        recipeIngredients: [FLOUR],
        instructions: [draftStep(['Mix ', { line: 0 }, ', then ', { line: 0, qty: 0.5, unit: 'cup' }, '.'])]
    }));

    it('preselects the primary amount, restates step amounts in it and waits for a choice', () => {
        const state = ready(start());
        expect(state.lines[0]).toMatchObject({ qty: '180', unit: 'g', amountConfirmed: false });
        expect(refsOf(state)[1]).toMatchObject({ qty: '60', unit: 'g', written: '0.5 cups', confirmed: false });
        expect(openItems(state)).toHaveLength(2);
    });

    it('switches the line and its step amounts to the other amount and back without drift', () => {
        const alt = chooseAmount(start(), 0, true);
        expect(alt.lines[0]).toMatchObject({ qty: '1.5', unit: 'cup', amountConfirmed: true });
        expect(refsOf(alt)[1]).toMatchObject({ qty: '0.5', unit: 'cup' });
        expect(refsOf(chooseAmount(alt, 0, false))[1]).toMatchObject({ qty: '60', unit: 'g', confirmed: false });
    });

    it('keeps an edited amount when the selected one is confirmed', () => {
        const state = chooseAmount(editLine(start(), 0, { qty: '200' }), 0, false);
        expect(state.lines[0]).toMatchObject({ qty: '200', amountConfirmed: true });
    });

    it('reads a step that wrote the whole other amount as the whole line', () => {
        const state = startReview(recipeDraft({
            recipeIngredients: [FLOUR], instructions: [draftStep([{ line: 0, qty: 1.5, unit: 'cup' }])]
        }));
        expect(refsOf(state)[0]).toMatchObject({ whole: true, confirmed: false });
    });

    it('maps the ends of a range to the ends of the other', () => {
        const water = draftLine({
            raw: '3 to 5 tbsp (43g to 71g) water', name: 'water', qty: 43, qtyMax: 71, unit: 'g', ingredientId: 5,
            alt: { qty: 3, qtyMax: 5, unit: 'tbsp', unitRaw: 'tbsp' }
        });
        const state = startReview(recipeDraft({
            recipeIngredients: [water],
            instructions: [draftStep([{ line: 0, qty: 3, unit: 'tbsp' }, ' to ', { line: 0, qty: 5, unit: 'tbsp' }])]
        }));
        expect(refsOf(state).map(ref => ref.qty)).toEqual(['43', '71']);
        expect(foldedNotes(state)).toEqual(['Range: 43–71 g water']);
        expect(foldedNotes(chooseAmount(state, 0, true))).toEqual(['Range: 3–5 tbsp water']);
    });
});

describe('canConvert', () => {
    const plain: Ingredient = { id: 1, name: 'egg' };
    const perEach: Ingredient = { ...plain, density: 50, massUnit: 'g', volumeUnit: 'ea' };
    const perVolume: Ingredient = { ...plain, density: 0.5, massUnit: 'g', volumeUnit: 'mL' };
    it.each([
        [plain, 'g', 'lbm', true], [plain, 'g', 'cup', false],
        [perVolume, 'g', 'cup', true], [perVolume, 'g', 'ea', false],
        [perEach, 'ea', 'g', true], [perEach, 'cup', 'ea', false]
    ])('%o %s to %s: %s', (ingredient, first, second, expected) =>
        expect(canConvert(ingredient, first, second)).toBe(expected));
});

describe('step amounts', () => {
    const start = () => ready(startReview(recipeDraft({
        recipeIngredients: [SALT], instructions: [draftStep(['Add ', { line: 0, qty: 1, unit: 'tsp' }, '.'])]
    })));

    it('blocks until each partial amount is confirmed', () => {
        const state = start();
        const [ref] = refsOf(state);
        expect(openItems(state)).toEqual([`import-ref-${ref.key}`]);
        expect(openItems(confirmRef(state, ref.key, true))).toEqual([]);
    });

    it('blocks a confirmed amount again when the unit of its line changes', () => {
        const state = start();
        const [ref] = refsOf(state);
        const changed = editLine(confirmRef(state, ref.key, true), 0, { unit: 'tbsp' });
        expect(openItems(changed)).toHaveLength(1);
        const fixed = confirmRef(setRefAmount(changed, ref.key, '1/3'), ref.key, true);
        expect(openItems(fixed)).toEqual([]);
        expect(refsOf(fixed)[0].unit).toBe('tbsp');
    });

    it('turns a ref into the words the recipe would show', () => {
        const state = start();
        expect(textOf(unlinkRef(state, refsOf(state)[0].key))).toBe('Add 1tsp salt.');
    });

    it('adds a link at the end of a step', () => {
        const state = setStepText(appendRef(start(), 0, 0), start().nextKey + 2, ' to taste');
        expect(refsOf(state)).toHaveLength(2);
        expect(textOf(state)).toBe('Add <ref>. <ref> to taste');
    });
});

describe('amounts a step wrote in another unit', () => {
    const start = (message: string, code: 'REF_UNIT_MISMATCH' | 'REF_NAME_PARTIAL', text: string) =>
        ready(startReview(recipeDraft({
            recipeIngredients: [EGGS, SALT],
            instructions: [draftStep([text])],
            warnings: [{ code, message, path: 'instructions[0]' }]
        })));
    const mismatch = () => start(
        "No line accepts the unit of '2 tbsp salt'; it names recipeIngredients[1] '5 tsp salt'. Kept as text.",
        'REF_UNIT_MISMATCH', 'Add 2 tbsp salt now.');

    it('names ingredients by their number on screen', () => {
        const state = mismatch();
        expect(flagMessage(state, state.flags[0])).toContain("ingredient 2 '5 tsp salt'");
        expect(flagMessage(removeLine(state, 0), state.flags[0])).toContain("ingredient 1 '5 tsp salt'");
        expect(flagMessage(removeLine(state, 1), state.flags[0])).toContain('removed ingredient');
    });

    it('links the words to the line and waits for an amount in its unit', () => {
        const state = mismatch();
        const [flag] = state.flags;
        expect(linkChoices(state, flag)).toMatchObject({ text: '2 tbsp salt', lines: [{ key: 1 }] });
        const linked = linkMention(state, flag.key, 1);
        const [ref] = refsOf(linked);
        expect(textOf(linked)).toBe('Add <ref> now.');
        expect(ref).toMatchObject({ lineKey: 1, unit: 'tsp', qty: '', written: '2 tbsp salt' });
        expect(openItems(linked)).toEqual([`import-ref-${ref.key}`]);
        expect(linkChoices(linked, flag)).toBeNull();
        expect(textOf(unlinkRef(linked, ref.key))).toBe('Add 2 tbsp salt now.');
    });

    it('can also be kept as words', () => {
        const state = mismatch();
        expect(openItems(confirmFlag(state, state.flags[0].key, true))).toEqual([]);
    });

    it.each([
        ['Add 2 tsp salt.', 'Add <ref>.', '2 tsp salt'],
        ['Add 1½ tsp salt.', 'Add <ref>.', '1½ tsp salt'],
        ['Add 1 1/2 salt.', 'Add <ref>.', '1 1/2 salt'],
        ['Add 1 to 2 fl. oz salt.', 'Add <ref>.', '1 to 2 fl. oz salt']
    ])('takes the amount written before an unclear name: %s', (text, result, written) => {
        const state = start(
            "Step names 'salt', which could be recipeIngredients[0] '2 eggs', recipeIngredients[1] '5 tsp salt'; kept as text.",
            'REF_NAME_PARTIAL', text);
        const linked = linkMention(state, state.flags[0].key, 1);
        expect(textOf(linked)).toBe(result);
        expect(refsOf(linked)[0].written).toBe(written);
    });
});

describe('linking changes exactly the flagged words, or nothing', () => {
    // Steps and warnings as the parser writes them.
    const OLIVE = draftLine({ raw: '2 tbsp olive oil', name: 'olive oil', qty: 2, unit: 'tbsp', ingredientId: 1 });
    const CANOLA = draftLine({ raw: '1 cup canola oil', name: 'canola oil', qty: 1, unit: 'cup', ingredientId: 2 });
    const oil = {
        code: 'REF_NAME_PARTIAL' as const, path: 'instructions[0]',
        message: "Step names 'oil', which could be recipeIngredients[0] '2 tbsp olive oil', recipeIngredients[1] '1 cup canola oil'; kept as text."
    };
    const salt = (mention: string) => ({
        code: 'REF_UNIT_MISMATCH' as const, path: 'instructions[0]',
        message: `No line accepts the unit of '${mention}'; it names recipeIngredients[0] '5 tsp salt'. Kept as text.`
    });
    const start = (text: string, recipeIngredients: RecipeDraft['recipeIngredients'], warnings: RecipeDraft['warnings']) =>
        ready(startReview(recipeDraft({ recipeIngredients, instructions: [draftStep([text])], warnings })));
    // Links flag `index` to the first line, enters the amount and returns the step as words.
    const linkedText = (state: ReviewState, index: number, amount: string): string => {
        const linked = linkMention(state, state.flags[index].key, 0);
        return refsOf(linked).reduce((next, { key }) => unlinkRef(setRefAmount(next, key, amount), key), linked)
            .steps[0].content.map(segment => (segment.t === 'text' ? segment.v : '')).join('');
    };

    it('does not take "oil" out of "boil"', () => {
        const state = start('Bring to a boil, then add 1 tbsp oil.', [OLIVE, CANOLA], [oil]);
        expect(linkChoices(state, state.flags[0])?.text).toBe('1 tbsp oil');
        expect(linkedText(state, 0, '1')).toBe('Bring to a boil, then add 1tbsp olive oil.');
    });

    it('does not take a name that has no amount', () => {
        const state = start('Heat the oil pan. Then add 1 tbsp oil.', [OLIVE, CANOLA], [oil]);
        expect(linkedText(state, 0, '1')).toBe('Heat the oil pan. Then add 1tbsp olive oil.');
        const bare = start('Heat the oil at 350F with oil.', [OLIVE, CANOLA], [oil]);
        expect(linkMention(bare, bare.flags[0].key, 0)).toBe(bare);
    });

    it('does not take "2 tbsp salt" out of "12 tbsp salt"', () => {
        const state = start('Add 12 tbsp salt to the water and 2 tbsp salt to the dough.', [SALT],
            [salt('12 tbsp salt'), salt('2 tbsp salt')]);
        const kept = confirmFlag(state, state.flags[0].key, true);
        expect(linkedText(kept, 1, '6')).toBe('Add 12 tbsp salt to the water and 6tsp salt to the dough.');
        expect(linkedText(state, 0, '36')).toBe('Add 36tsp salt to the water and 2 tbsp salt to the dough.');
    });

    it.each(['1 to 2 tbsp', '1-2 tbsp', '1 tbsp to 2 tbsp', '1.2 tbsp', '1/2 tbsp', '1 2 tbsp'])(
        'does not take "2 tbsp salt" out of "%s salt"', amount => {
            const state = start(`Add ${amount} salt.`, [SALT], [salt('2 tbsp salt')]);
            expect(linkChoices(state, state.flags[0])).toBeNull();
            expect(linkMention(state, state.flags[0].key, 0)).toBe(state);
        });

    it.each([
        ['the same words', 'Add 2 tbsp salt, then 2 tbsp salt.', [SALT], [salt('2 tbsp salt'), salt('2 tbsp salt')]],
        ['one name with two amounts', 'Add 1 tbsp oil, then 2 tbsp oil.', [OLIVE, CANOLA], [oil, oil]]
    ])('refuses %s, even once an edit leaves only one', (_case, text, lines, warnings) => {
        const state = start(text, lines, warnings);
        const [segment] = state.steps[0].content;
        const edited = setStepText(state, segment.key, text.replace(/, then.*/, '.'));
        for (const current of [state, edited]) {
            expect(current.flags[0].unlinked?.repeated).toBe(true);
            expect(linkChoices(current, current.flags[0])).toBeNull();
            expect(linkMention(current, current.flags[0].key, 0)).toBe(current);
        }
    });

    it('refuses when an edit adds the same words again', () => {
        const state = start('Add 2 tbsp salt.', [SALT], [salt('2 tbsp salt')]);
        const edited = setStepText(state, state.steps[0].content[0].key, 'Add 2 tbsp salt. Add 2 tbsp salt.');
        expect(linkMention(edited, edited.flags[0].key, 0)).toBe(edited);
    });

    it('looks through a step full of numbers quickly', () => {
        const state = start(`${'1 '.repeat(12_000)}then add 1 tbsp oil.`, [OLIVE, CANOLA], [oil]);
        const began = performance.now();
        for (let call = 0; call < 20; call++) linkChoices(state, state.flags[0]);
        // Quadratic scanning took about 0.6 s for each call.
        expect(performance.now() - began).toBeLessThan(1000);
    });
});

describe('words left behind by a step amount that was cleared', () => {
    const flour = draftLine({ raw: '450g flour', name: 'flour', qty: 450, unit: 'g', ingredientId: 1 });
    const cleared = () => {
        const state = startReview(recipeDraft({
            recipeIngredients: [flour], instructions: [draftStep(['Dust with ', { line: 0, qty: 30, unit: 'g' }, '.'])]
        }));
        return setRefAmount(state, refsOf(state)[0].key, '');
    };

    it('keep the ingredient name when kept as words', () => {
        const state = cleared();
        expect(textOf(unlinkRef(state, refsOf(state)[0].key))).toBe('Dust with 30g flour.');
    });

    it('keep it when the line is removed', () => {
        expect(textOf(removeLine(cleared(), 0))).toBe('Dust with 30g flour.');
    });
});

describe('open items', () => {
    it('counts the title, the kind, unread and unmatched lines and every other warning', () => {
        const state = startReview(recipeDraft({
            recipeIngredients: [draftLine({ raw: 'a handful of basil', name: 'a handful of basil', parsed: false })],
            instructions: [draftStep(['Stir.'])],
            warnings: [
                { code: 'UNPARSED_INGREDIENT', message: 'Could not parse', path: 'recipeIngredients[0]' },
                { code: 'WARNINGS_TRUNCATED', message: 'Additional warnings suppressed (cap 50 reached).', path: null },
                { code: 'PRE_HEADER_TEXT', message: 'Text before', path: 'notes' }
            ]
        }));
        expect(state.flags.map(flag => flag.code)).toEqual(['UNPARSED_INGREDIENT', 'WARNINGS_TRUNCATED', 'PRE_HEADER_TEXT']);
        expect(openItems(state)).toHaveLength(6);
        expect(openItems(state).slice(0, 2)).toEqual(['import-title', 'import-kind']);
        expect(openItems(removeLine(state, 0))).toHaveLength(4);
    });

    it('blocks a step emptied by an edit until it is removed', () => {
        const state = ready(startReview(recipeDraft({ instructions: [draftStep(['Stir.']), draftStep(['Bake.'])] })));
        const [segment] = state.steps[0].content;
        const emptied = setStepText(state, segment.key, ' ');
        expect(openItems(emptied)).toEqual(['import-step-0']);
        expect(openItems(removeStep(emptied, 0))).toEqual([]);
    });

    it('needs a unit with an amount', () => {
        const [line] = startReview(recipeDraft({ recipeIngredients: [SALT] })).lines;
        expect(lineAmountError({ ...line, unit: '' })).toBe('Choose a unit.');
        expect(lineAmountError({ ...line, qty: 'some' })).toMatch(/Enter an amount/);
        expect(lineAmountError({ ...line, qty: '', unit: '' })).toBeNull();
    });
});

describe('matching', () => {
    const catalog: Ingredient[] = [
        { id: 1, name: 'Flour', qualifiers: ['ap'] },
        { id: 2, name: 'flour', qualifiers: ['bread'] },
        { id: 3, name: 'butter' }
    ];
    const start = () => startReview(recipeDraft({
        recipeIngredients: [draftLine({
            raw: 'flour', name: 'flour', qualifiers: ['AP', 'King Arthur'], modifiers: 'sifted', qty: 1, unit: 'cup'
        })]
    }));

    it('compares name and qualifiers in any case and order', () => {
        expect(catalogMatches(catalog, ' FLOUR ', ['AP']).map(({ id }) => id)).toEqual([1]);
        expect(catalogMatches(catalog, 'butter', []).map(({ id }) => id)).toEqual([3]);
    });

    it('matches the line once the brand is taken out, keeping it in the prep note if asked', () => {
        expect(dropQualifier(start(), 0, 1, false, catalog).lines[0]).toMatchObject({ ingredient: { id: 1 }, modifiers: 'sifted' });
        expect(dropQualifier(start(), 0, 1, true, catalog).lines[0]).toMatchObject({
            ingredient: { id: 1 }, modifiers: 'sifted, King Arthur'
        });
    });

    it('keeps the qualifiers a picked ingredient lacks, for that pick only', () => {
        const wrong = pickIngredient(start(), 0, { id: 2, name: 'flour', qualifiers: ['bread'] });
        expect(extraQualifiers(wrong.lines[0])).toEqual(['AP', 'King Arthur']);
        const right = pickIngredient(wrong, 0, { id: 1, name: 'Flour', qualifiers: ['ap'] });
        expect(extraQualifiers(right.lines[0])).toEqual(['King Arthur']);
        expect(toRecipeCreate(ready(right), TODAY).recipeIngredients[0].modifiers).toBe('sifted, King Arthur');
    });

    it('creates an ingredient planned on two lines once', () => {
        const lines = [SALT, SALT].map(line => ({ ...line, ingredientId: null }));
        let state = startReview(recipeDraft({ recipeIngredients: lines }));
        state = pickIngredient(state, 0, { id: null, name: 'salt', qualifiers: ['kosher'] });
        state = pickIngredient(state, 1, { id: null, name: 'Salt', qualifiers: ['Kosher'] });
        const planned = ingredientsToCreate(state);
        expect(planned).toEqual([{ name: 'salt', qualifiers: ['kosher'] }]);
        state = recordCreated(state, planned[0], { id: 9, name: 'salt', qualifiers: ['kosher'] });
        expect(state.lines.map(line => line.ingredient?.id)).toEqual([9, 9]);
        expect(ingredientsToCreate(state)).toEqual([]);
    });
});

describe('an offered match', () => {
    const COOKED_RICE = draftLine({
        raw: '3 cups cooked rice, fresh, rinsed', name: 'cooked rice', qualifiers: ['fresh'], modifiers: 'rinsed', qty: 3, unit: 'cup',
        offer: { ingredientId: 6, name: 'rice', qualifiers: [], modifiers: 'cooked, fresh, rinsed', setAside: ['cooked', 'fresh', 'rinsed'] }
    });
    const start = () => ready(startReview(recipeDraft({ recipeIngredients: [COOKED_RICE] })));

    it('blocks saving until it is confirmed, and again when that is taken back', () => {
        const state = start();
        expect(openItems(state)).toEqual(['import-line-0']);
        expect(() => toRecipeCreate(state, TODAY)).toThrow('Not confirmed');
        const confirmed = editLine(state, 0, { offerConfirmed: true });
        expect(openItems(confirmed)).toEqual([]);
        expect(toRecipeCreate(confirmed, TODAY).recipeIngredients[0]).toMatchObject({
            ingredient_id: 6, qty: 3, modifiers: 'cooked, fresh, rinsed'
        });
        expect(openItems(editLine(confirmed, 0, { offerConfirmed: false }))).toEqual(['import-line-0']);
    });

    it('leaves the line as written when it is turned down', () => {
        const state = clearMatch(start(), 0);
        expect(state.lines[0]).toMatchObject({ ingredient: null, qualifiers: ['fresh'], modifiers: 'rinsed' });
        expect(openItems(state)).toEqual(['import-line-0']);
        // A note that was edited stays.
        const edited = clearMatch(editLine(start(), 0, { modifiers: 'cooked well' }), 0);
        expect(edited.lines[0].modifiers).toBe('cooked well');
    });

    it('keeps every word whichever ingredient is taken instead', () => {
        const turnedDown = clearMatch(start(), 0);
        const saved = (name: string, qualifiers: string[] = []) => {
            const state = pickIngredient(turnedDown, 0, { id: 8, name, qualifiers });
            expect(openItems(state)).toEqual([]);
            return toRecipeCreate(state, TODAY).recipeIngredients[0].modifiers;
        };
        expect(saved('brown rice')).toBe('cooked, rinsed, fresh');
        expect(saved('cooked rice')).toBe('rinsed, fresh');
        expect(saved('rice', ['Cooked', 'fresh'])).toBe('rinsed');
    });
});

describe('a second amount in a line', () => {
    it('is confirmed on its own, whatever the match and the warnings say', () => {
        const line = draftLine({ raw: '1 cup salt, plus 2 tbsp', name: 'salt', qty: 1, unit: 'cup', ingredientId: 2, extraAmount: 'plus 2 tbsp' });
        const state = ready(startReview(recipeDraft({
            recipeIngredients: [line],
            warnings: [{ code: 'ALT_MEASURE', message: 'Line has a second amount', path: 'recipeIngredients[0]' }]
        })));
        expect(state.flags).toHaveLength(1);
        expect(state.flags[0].message).toContain('“plus 2 tbsp”');
        expect(openItems(state)).toHaveLength(1);
        expect(openItems(confirmFlag(state, state.flags[0].key, true))).toEqual([]);
    });
});

describe('saving', () => {
    it('removes a line: its refs become words, later refs still point at their line', () => {
        const state = ready(startReview(recipeDraft({
            recipeIngredients: [EGGS, SALT],
            instructions: [draftStep(['Beat ', { line: 0 }, ' with ', { line: 1 }, '.']), draftStep(['Rest.'])]
        })));
        expect(stepsUsing(state, 0)).toEqual([1]);
        const body = toRecipeCreate(removeLine(state, 0), TODAY);
        expect(body.recipeIngredients).toEqual([{ ingredient_id: 2, order: 0, qty: 5, unit: 'tsp', modifiers: null }]);
        expect(body.instructions).toEqual([
            {
                order: 0, content: [
                    { t: 'text', v: 'Beat 2x egg with ' },
                    { t: 'ref', ingredient_index: 0, qty: null, unit: null },
                    { t: 'text', v: '.' }
                ]
            },
            { order: 1, content: [{ t: 'text', v: 'Rest.' }] }
        ]);
    });

    it('sends the title, kind, date and a partial amount', () => {
        const body = toRecipeCreate({
            ...startReview(recipeDraft({
                recipeIngredients: [SALT], instructions: [draftStep([{ line: 0, qty: 1, unit: 'tsp' }])]
            })), title: ' Brine ', abbreviation: ' BR ', recipeKindId: 4
        }, TODAY);
        expect(body).toMatchObject({ title: 'Brine', abbreviation: 'BR', recipe_kind_id: 4, lastAssigned: TODAY, notes: null });
        expect(body.instructions[0].content).toEqual([{ t: 'ref', ingredient_index: 0, qty: 1, unit: 'tsp' }]);
    });

    it('adds every draft-only field but the unused amount to the notes', () => {
        const state = ready(startReview(recipeDraft({
            notes: 'See https://a.example/pie.',
            recipeYield: { qty: 2, qtyMax: null, unit: 'loaves', raw: '2 loaves' },
            times: { prepMin: 10, cookMin: 30, activeMin: null, totalMin: null, raw: null },
            sources: [
                { kind: 'url', url: 'https://a.example/pie', label: null, originalUrl: null },
                { kind: 'url', url: 'https://a.example', label: 'A', originalUrl: null }
            ],
            recipeIngredients: [
                { ...FLOUR, groupIndex: 0, groupTitle: 'Crust' },
                { ...draftLine({ raw: 'pepper to taste', name: 'pepper', qtyText: 'to taste', ingredientId: 6 }), groupIndex: 1 }
            ],
            instructions: [
                { ...draftStep(['Mix.']), groupTitle: 'Crust' }, { ...draftStep(['Roll.']), groupTitle: 'Crust' },
                { ...draftStep(['Bake.']), groupIndex: 1, groupTitle: 'Pie' }
            ]
        })));
        expect(toRecipeCreate(state, TODAY).notes).toBe([
            'See https://a.example/pie.',
            '',
            'Yield: 2 loaves',
            'Time: prep 10 min, cook 30 min',
            'Source: A, https://a.example',
            'Ingredients for Crust: flour, AP',
            'Ingredients for Group 2: pepper',
            'Steps for Crust: 1–2',
            'Steps for Pie: 3',
            'pepper: to taste'
        ].join('\n'));
    });
});

describe('unit words in amounts', () => {
    const measure = (qty: number, qtyMax: number | null, unit: 'cup' | 'ea' | 'g') => measureText({ qty, qtyMax, unit });

    it('are plural unless the amount is exactly 1', () => {
        expect([measure(1, null, 'cup'), measure(2, null, 'cup'), measure(0.5, 1, 'cup'), measure(2, 3, 'ea'), measure(2, 3, 'g')])
            .toEqual(['1 cup', '2 cups', '0.5–1 cups', '2–3x', '2–3 g']);
    });

    it('stay so in the words an unlinked amount leaves, spelled as the canonical text is', () => {
        const line = draftLine({ raw: '2 cups rice', name: 'rice', qty: 2, unit: 'cup', ingredientId: 1 });
        const start = startReview(recipeDraft({
            recipeIngredients: [line], instructions: [draftStep(['Add ', { line: 0 }, ', then ', { line: 0, qty: 1, unit: 'cup' }, '.'])]
        }));
        const words = refsOf(start).reduce((state, ref) => unlinkRef(state, ref.key), start);
        expect(textOf(words)).toBe('Add 2cups rice, then 1cup rice.');
        // The unit that is saved does not change.
        expect(toRecipeCreate(ready(words), TODAY).recipeIngredients[0].unit).toBe('cup');
    });
});
