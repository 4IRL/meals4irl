import { describe, expect, it } from 'vitest';

import {
    addLine, editLine, isEdited, isLineChanged, LineEdit, lineError, lineText, lineUnits, mergeLatest, moveLine,
    removeLine, startLineEdit, stepsUsing, toLineSave
} from '@/lib/recipeLineEdit';
import type { RecipeIngredient } from '@/types/MealPlanTypes';

const NAMES: Record<number, string> = { 1: 'flour', 2: 'salt', 3: 'oil', 4: 'butter', 5: 'egg' };

// Values as the API sends them: null, not undefined, for what is missing.
const stored = (
    id: number, ingredientId: number, qty: number | null = 1, unit: string | null = 'g', modifiers: string | null = null
) => ({
    id, order: id, ingredient_id: ingredientId, qty, unit, modifiers, ingredient: { id: ingredientId, name: NAMES[ingredientId] }
}) as RecipeIngredient;

const LINES = [stored(11, 1, 2, 'cup', 'sifted'), stored(12, 2, 1, 'x'), stored(13, 3, 3, 'tbsp')];
const butter = { id: 4, name: 'butter', qualifiers: [] };
const ids = (edit: LineEdit) => edit.lines.map(line => line.stored?.id ?? null);
const texts = (edit: LineEdit) => edit.lines.map(lineText);
const withButter = (edit: LineEdit, qty = '1') =>
    editLine(addLine(edit), edit.nextKey, { ingredient: butter, qty, unit: 'g' });
const ingredient = (id: number) => ({ id, name: NAMES[id] });
const swap = (id: number, qty: number | null = null, unit: string | null = null) => ({ ingredient: ingredient(id), qty, unit });

describe('what a save sends', () => {
    it('is nothing when nothing changed, also after a change is taken back', () => {
        const edit = startLineEdit(LINES);
        expect(toLineSave(edit)).toBeNull();
        expect(toLineSave(editLine(editLine(edit, 0, { qty: '9' }), 0, { qty: '2' }))).toBeNull();
        expect(toLineSave(moveLine(moveLine(edit, 0, 1), 0, -1))).toBeNull();
        expect(toLineSave(editLine(edit, 0, { qty: '4/2' }))).toBeNull();
    });

    it('covers a removal of the last line alone', () => {
        expect(toLineSave(removeLine(startLineEdit(LINES), 2))?.recipeIngredients.map(({ id }) => id)).toEqual([11, 12]);
    });

    it('is the wanted lines in order and the lines as shown', () => {
        let edit = editLine(startLineEdit(LINES), 0, { qty: '1 1/2', modifiers: '  ' });
        edit = removeLine(edit, 2);
        edit = editLine(addLine(edit), 3, { ingredient: { id: null, name: 'egg', qualifiers: ['large'] }, unit: 'g' });
        edit = moveLine(edit, 1, -1);

        expect(toLineSave(edit)).toEqual({
            recipeIngredients: [
                { id: 12, ingredient_id: 2, qty: 1, unit: 'x', modifiers: null },
                { id: 11, ingredient_id: 1, qty: 1.5, unit: 'cup', modifiers: null },
                // No amount, so no unit either.
                { newIngredient: { name: 'egg', qualifiers: ['large'] }, qty: null, unit: null, modifiers: null },
            ],
            recipeIngredientsBase: [
                { id: 11, ingredient_id: 1, qty: 2, unit: 'cup', modifiers: 'sifted' },
                { id: 12, ingredient_id: 2, qty: 1, unit: 'x', modifiers: null },
                { id: 13, ingredient_id: 3, qty: 3, unit: 'tbsp', modifiers: null },
            ],
        });
    });

    it('keeps odd stored values exactly, whatever the form shows', () => {
        const odd = [stored(1, 1, 1 / 3, 'cup'), stored(2, 2, 0, 'pinch'), stored(3, 3, null, 'g', ' raw '), stored(4, 4, 0.0004, null)];
        const edit = startLineEdit(odd);
        expect(edit.lines.map(({ qty }) => qty)).toEqual(['0.333', '0', '', '0.0004']);
        expect(edit.lines.map(lineError)).toEqual([null, null, null, null]);
        const saved = toLineSave(editLine(edit, 0, { modifiers: 'x' }))?.recipeIngredients;
        expect(saved?.map(({ qty, unit, modifiers }) => [qty, unit, modifiers]))
            .toEqual([[1 / 3, 'cup', 'x'], [0, 'pinch', null], [null, 'g', ' raw '], [0.0004, null, null]]);
    });
});

describe('amounts and units', () => {
    it.each([
        ['1/2', 'cup', null], ['', '', null], ['', 'cup', null], ['1000000', 'g', null],
        ['0', 'g', /amount such as/], ['-1', 'g', /amount such as/], ['1/0', 'g', /amount such as/], ['some', 'g', /amount such as/],
        ['1000001', 'g', /at most 1,000,000/], ['9'.repeat(400), 'g', /amount such as/], ['5', '', /Choose a unit/],
    ])('checks %s %s', (qty, unit, message) => {
        const error = lineError(editLine(startLineEdit(LINES), 0, { qty, unit }).lines[0]);
        if (message) expect(error).toMatch(message);
        else expect(error).toBeNull();
    });

    it('offers an old free-text unit on its own line only, and a stored x once', () => {
        const [plain, count, clove] = startLineEdit([stored(1, 1), stored(2, 2, 1, 'x'), stored(3, 3, 1, 'clove')]).lines;
        expect(lineUnits(plain)).not.toContain('clove');
        expect(lineUnits(clove)[0]).toBe('clove');
        expect(lineUnits(count)).toContain('x');
        expect(lineUnits(count)).not.toContain('ea');
        expect(lineUnits({ ...count, unit: 'g' })).toContain('x');
        expect(lineUnits({ ...clove, stored: null })).toContain('clove');
    });

    it('needs an ingredient, but a blank new line is no change', () => {
        const edit = addLine(startLineEdit(LINES));
        expect(lineError(edit.lines[3])).toMatch('Choose an ingredient');
        expect(isLineChanged(edit.lines[3])).toBe(false);
        expect(isEdited(edit)).toBe(false);
    });
});

it('moves a line no further than the ends', () => {
    const edit = startLineEdit(LINES);
    expect(ids(moveLine(edit, 0, 1))).toEqual([12, 11, 13]);
    expect(moveLine(edit, 0, -1)).toBe(edit);
    expect(moveLine(edit, 2, 1)).toBe(edit);
});

describe('carrying edits over to lines changed elsewhere', () => {
    const LATEST = [stored(14, 5), stored(11, 1, 9, 'cup'), stored(12, 2, 1, 'x'), stored(13, 3, 3, 'tbsp')];

    it('takes what others did to lines not edited here and keeps the edits', () => {
        const edit = withButter(editLine(startLineEdit(LINES), 1, { qty: '5' }));
        const merged = mergeLatest(edit, LATEST);
        expect(texts(merged)).toEqual(['1 g egg', '9 cups flour', '5x salt', '3 tbsp oil', '1 g butter']);
        expect(merged.lines.map(({ notice }) => notice)).toEqual([null, null, null, null, null]);
        expect(merged.base).toBe(LATEST);
        expect(new Set(merged.lines.map(({ key }) => key)).size).toBe(5);
        expect(merged.nextKey).toBeGreaterThan(Math.max(...merged.lines.map(({ key }) => key)));
    });

    it('keeps an order made here, with their new line in it', () => {
        expect(ids(mergeLatest(moveLine(startLineEdit(LINES), 2, -1), LATEST))).toEqual([14, 11, 13, 12]);
    });

    it('explains a line changed on both sides, and a second save then replaces theirs', () => {
        const merged = mergeLatest(editLine(startLineEdit(LINES), 0, { qty: '7' }), LATEST);
        expect(merged.lines[1].notice).toContain('Stored now: “9 cups flour”');
        const save = toLineSave(merged);
        expect(save?.recipeIngredients[1]).toMatchObject({ id: 11, qty: 7 });
        expect(save?.recipeIngredientsBase[1]).toMatchObject({ id: 11, qty: 9 });
    });

    it('says nothing when both made the same change', () => {
        const merged = mergeLatest(editLine(startLineEdit(LINES), 0, { qty: '9', modifiers: '' }), LATEST);
        expect(merged.lines[1].notice).toBeNull();
        expect(isEdited(merged)).toBe(false);
    });

    it('drops a line removed elsewhere, unless it was edited here', () => {
        const latest = LINES.slice(1);
        expect(ids(mergeLatest(startLineEdit(LINES), latest))).toEqual([12, 13]);
        const merged = mergeLatest(editLine(startLineEdit(LINES), 0, { qty: '7' }), latest);
        expect(merged.lines[0]).toMatchObject({ stored: null, qty: '7', notice: expect.stringContaining('adds it back') });
        expect(toLineSave(merged)?.recipeIngredients[0]).not.toHaveProperty('id');
    });

    it('keeps a removal, but shows the line again when it was changed elsewhere', () => {
        const merged = mergeLatest(removeLine(removeLine(startLineEdit(LINES), 0), 1), LATEST);
        expect(ids(merged)).toEqual([14, 11, 13]);
        expect(merged.lines[1].notice).toContain('was not on this screen');
        expect(toLineSave(merged)?.recipeIngredientsBase).toHaveLength(4);
    });
});

describe('a save that got no answer', () => {
    const sent = removeLine(withButter(editLine(startLineEdit(LINES), 0, { qty: '7' })), 2);
    const SAVED = [stored(11, 1, 7, 'cup', 'sifted'), stored(12, 2, 1, 'x'), stored(14, 4)];

    it('leaves nothing to save once it turns out to have worked', () => {
        const merged = mergeLatest(sent, SAVED, [sent]);
        expect(isEdited(merged)).toBe(false);
        expect(ids(merged)).toEqual([11, 12, 14]);
    });

    it('recognises its new line even if that was edited since, new ingredient included', () => {
        const key = sent.lines[2].key;
        const planned = editLine(sent, key, { ingredient: { id: null, name: 'Butter', qualifiers: [] } });
        const merged = mergeLatest(editLine(planned, key, { qty: '2' }), SAVED, [planned]);
        expect(toLineSave(merged)?.recipeIngredients).toHaveLength(3);
        expect(toLineSave(merged)?.recipeIngredients[2]).toMatchObject({ id: 14, qty: 2 });
    });

    it.each([
        ['under the reused id of a line someone removed', [LINES[0], LINES[1], stored(13, 4)]],
        ['changed by someone since', [...LINES, stored(14, 4, 9)]],
    ])('asks about a new line that may be stored %s', (_where, latest) => {
        const added = withButter(startLineEdit(LINES));
        const merged = mergeLatest(added, latest, [added]);
        // Both stay on screen: nothing tells whether the stored one is this one.
        expect(texts(merged).filter(text => text.endsWith('butter'))).toHaveLength(2);
        expect(merged.lines.find(line => !line.stored)?.notice).toContain('may be one of the other lines');
    });

    it('goes by the screen for a change put back since', () => {
        const merged = mergeLatest(startLineEdit(LINES), [stored(11, 1, 7, 'cup', 'sifted'), ...LINES.slice(1)], [editLine(startLineEdit(LINES), 0, { qty: '7' })]);
        expect(toLineSave(merged)?.recipeIngredients[0]).toMatchObject({ id: 11, qty: 2 });
        expect(merged.lines[0].notice).toBeNull();
    });

    it('keeps new lines in the order on screen when they moved since', () => {
        const butter = withButter(startLineEdit(LINES));
        const added = editLine(addLine(butter), butter.nextKey, { ingredient: { id: 5, name: 'egg', qualifiers: [] }, qty: '1', unit: 'g' });
        const merged = mergeLatest(moveLine(added, butter.nextKey, -1), [...LINES, stored(14, 4), stored(15, 5)], [added]);
        expect(ids(merged)).toEqual([11, 12, 13, 15, 14]);
        expect(isEdited(merged)).toBe(true);
    });

    it('keeps a new line where it was moved to after a read that did not find it yet', () => {
        const sent = withButter(startLineEdit(LINES));
        const key = sent.lines[3].key;
        const read = mergeLatest(sent, [...LINES], [sent]);
        const merged = mergeLatest(moveLine(moveLine(read, key, -1), key, -1), [...LINES, stored(14, 4)], [sent]);
        expect(ids(merged)).toEqual([11, 14, 12, 13]);
        expect(isEdited(merged)).toBe(true);
    });

    it('does not take an order that a read brought for a move of the new line', () => {
        const sent = withButter(startLineEdit(LINES));
        const read = mergeLatest(sent, [LINES[1], LINES[0], LINES[2]], [sent]);
        const theirs = [LINES[2], LINES[1], LINES[0], stored(14, 4)];
        expect(ids(mergeLatest(read, theirs, [sent]))).toEqual([13, 12, 11, 14]);
    });

    it('shows a new line again that was stored but removed here since', () => {
        const added = withButter(startLineEdit(LINES));
        const merged = mergeLatest(startLineEdit(LINES), [...LINES, stored(14, 4)], [added]);
        expect(merged.lines[3]).toMatchObject({ stored: { id: 14 }, notice: expect.stringContaining('was not on this screen') });
    });

    it('does not take a shown line for its new one when that did not change, or changed as asked', () => {
        const same = editLine(addLine(startLineEdit(LINES)), 3, { ingredient: { id: 3, name: 'oil', qualifiers: [] }, qty: '3', unit: 'tbsp' });
        expect(ids(mergeLatest(same, LINES, [same]))).toEqual([11, 12, 13, null]);
        const replaced = removeLine(same, 2);
        expect(ids(mergeLatest(replaced, LINES, [replaced]))).toEqual([11, 12, null]);
        const both = editLine(editLine(same, 2, { qty: '7' }), 3, { qty: '7' });
        expect(ids(mergeLatest(both, [LINES[0], LINES[1], stored(13, 3, 7, 'tbsp')], [both]))).toEqual([11, 12, 13, null]);
    });

    it('marks an added line when a new line removed here since was not found', () => {
        const added = withButter(startLineEdit(LINES));
        // Perhaps the butter, stored and then changed by someone.
        const merged = mergeLatest(startLineEdit(LINES), [...LINES, stored(14, 4, 6)], [added]);
        expect(merged.lines[3].notice).toContain('was not on this screen');
        expect(mergeLatest(startLineEdit(LINES), [...LINES, stored(14, 4, 6)], []).lines[3].notice).toBeNull();
    });

    it('leaves a new order alone when the lost save that moved a line was found before', () => {
        const sent = moveLine(startLineEdit(LINES), 2, -1);
        const read = mergeLatest(sent, [LINES[0], LINES[2], LINES[1]], [sent]);
        const theirs = [LINES[2], LINES[1], LINES[0]];
        expect(ids(mergeLatest(read, theirs, [sent], []))).toEqual([13, 12, 11]);
    });

    it('takes no order read since a lost save for a move made here', () => {
        const sent = editLine(startLineEdit(LINES), 0, { qty: '7' });
        const read = mergeLatest(sent, [LINES[2], LINES[0], LINES[1]], [sent]);
        expect(ids(read)).toEqual([13, 11, 12]);
        expect(ids(mergeLatest(read, [LINES[1], LINES[2], LINES[0]], [sent]))).toEqual([12, 13, 11]);
    });

    it('names no removal for a line that got the id of a removed one', () => {
        // Line 13 was removed on both devices; the other one then added egg, which got its id.
        const merged = mergeLatest(removeLine(startLineEdit(LINES), 2), [LINES[0], LINES[1], stored(13, 5)]);
        expect(texts(merged)[2]).toBe('1 g egg');
        expect(merged.lines[2].notice).toBe('This is stored, but was not on this screen. Remove it if it should go.');
    });

    it('keeps every edit when it did not work', () => {
        const merged = mergeLatest(sent, LINES, [sent]);
        expect(toLineSave(merged)).toEqual(toLineSave(sent));
        expect(merged.lines.every(({ notice }) => notice === null)).toBe(true);
    });
});

it('names the steps that use a line, with their own amounts', () => {
    const steps = [
        { order: 0, content: [{ t: 'text' as const, v: 'Preheat.' }] },
        { order: 1, content: [
            { t: 'text' as const, v: 'Mix ' }, { t: 'ref' as const, ri_id: 11, qty: 0.5, unit: 'cup' },
            { t: 'text' as const, v: ' with ' }, { t: 'ref' as const, ri_id: 12 },
            { t: 'text' as const, v: ' until it comes together' },
        ] },
    ];
    expect(stepsUsing(steps, LINES, 11)).toEqual([
        { number: 2, words: 'Mix flour with salt until it comes toget…', amounts: ['0.5 cups'] },
    ]);
    expect(stepsUsing(steps, LINES, 12)[0].amounts).toEqual([]);
    expect(stepsUsing(steps, LINES, 13)).toEqual([]);
});

describe('substitutes, one more value of their line', () => {
    const LINE = { ...stored(11, 1, 2, 'cup'), substitutes: [swap(3, 1 / 3, 'pinch'), swap(4)] };
    const start = () => startLineEdit([LINE, stored(12, 2)]);
    const oil = { ingredient: ingredient(3), qty: '0.333', unit: 'pinch' };
    const sent = (edit: LineEdit) => toLineSave(edit)?.recipeIngredients[0].substitutes;

    it('go back exactly as stored with another change of the line, and as shown', () => {
        const save = toLineSave(editLine(start(), 0, { qty: '3' }));
        const asStored = [{ substitute_id: 3, qty: 1 / 3, unit: 'pinch' }, { substitute_id: 4, qty: null, unit: null }];
        expect(save?.recipeIngredients[0].substitutes).toEqual(asStored);
        expect(save?.recipeIngredientsBase[0].substitutes).toEqual(asStored);
        expect(save?.recipeIngredients[1]).not.toHaveProperty('substitutes');
    });

    it('are a change when one is added, changed or removed, and none in another order', () => {
        const [first, second] = start().lines[0].substitutes;
        expect(isEdited(editLine(start(), 0, { substitutes: [second, first] }))).toBe(false);
        expect(sent(editLine(start(), 0, { substitutes: [{ ...first, qty: '1 1/2', unit: 'tbsp' }, second] })))
            .toEqual([{ substitute_id: 3, qty: 1.5, unit: 'tbsp' }, { substitute_id: 4, qty: null, unit: null }]);
        expect(sent(editLine(start(), 0, { substitutes: [second] }))).toEqual([{ substitute_id: 4, qty: null, unit: null }]);
        expect(isEdited(editLine(start(), 0, { substitutes: [] }))).toBe(true);
        expect(sent(editLine(start(), 0, { substitutes: [] }))).toBeUndefined();
    });

    it('are checked as the amount of the line is, but only when touched', () => {
        const withOil = (patch: object) => lineError(editLine(start(), 0, { substitutes: [{ ...oil, ...patch }] }).lines[0]);
        expect(withOil({})).toBeNull();
        expect(withOil({ qty: '0' })).toBe('Substitute oil: Enter an amount such as 1.5 or 1 1/2, or leave it empty.');
        expect(withOil({ qty: '2000000' })).toMatch(/^Substitute oil: Enter at most/);
        expect(withOil({ unit: '' })).toBe('Substitute oil: Choose a unit.');
    });

    it('cannot hold the ingredient of the line, whichever of the two was changed', () => {
        const changed = editLine(start(), 0, { ingredient: butter });
        expect(lineError(changed.lines[0])).toMatch(/^Substitute butter: This is the ingredient of the line itself/);
        expect(lineError(editLine(start(), 0, { ingredient: butter, substitutes: [oil] }).lines[0])).toBeNull();
        // One stored so before this was refused does not block a save of something else.
        const odd = startLineEdit([{ ...LINE, substitutes: [swap(1)] }]);
        expect(isLineChanged(odd.lines[0])).toBe(false);
    });

    it('read again: theirs are taken for an untouched line, and named beside a touched one', () => {
        const theirs = [{ ...LINE, substitutes: [swap(3, 5, 'g')] }, stored(12, 2)];
        const untouched = mergeLatest(editLine(start(), 1, { qty: '9' }), theirs);
        expect(untouched.lines[0].substitutes).toEqual([{ ingredient: ingredient(3), qty: '5', unit: 'g' }]);
        expect(untouched.lines[0].notice).toBeNull();

        const touched = editLine(start(), 0, { qty: '9' });
        expect(mergeLatest(touched, theirs).lines[0].notice).toMatch(/^Stored now: “2 cups? flour, or 5 g oil”\. Saving replaces that with this\.$/);
        expect(mergeLatest(touched, [stored(11, 1, 2, 'cup')]).lines[0].notice).toMatch(/“2 cups? flour, no substitutes”/);
        expect(mergeLatest(touched, theirs).lines[0].substitutes).toHaveLength(2);
    });

    it('of a new line whose save got no answer tell whether it is stored', () => {
        const added = editLine(withButter(start()), 2, { substitutes: [oil] });
        const found = stored(20, 4);
        const again = (line: RecipeIngredient) => mergeLatest(added, [LINE, stored(12, 2), line], [added]);
        expect(isEdited(again({ ...found, substitutes: [swap(3, 0.333, 'pinch')] }))).toBe(false);
        expect(isEdited(again(found))).toBe(true);
    });
});
