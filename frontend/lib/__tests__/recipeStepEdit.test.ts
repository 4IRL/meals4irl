import { describe, expect, it } from 'vitest';

import { isRecipeChanged, readAgain, RecipeEdit, startRecipeEdit, STEPS_NOTICE, takeStoredSteps, toAsRead, toRecipeSave, withLines } from '@/lib/recipeEdit';
import { addLine, editLine, moveLine, removeLine, startLineEdit } from '@/lib/recipeLineEdit';
import {
    addStep, editMention, EditStep, followLines, insertMention, lostMentions, Mention, mentionsOf, mentionText, moveStep, removeStep, setStepText, splitStep, startSteps,
    stepError, stepsKey, stepsUsing, stepText, toStepSave
} from '@/lib/recipeStepEdit';
import type { InstructionSegment, Recipe, RecipeIngredient, RecipeInstruction } from '@/types/MealPlanTypes';

const line = (id: number, name: string, qty: number | null, unit: string | null) =>
    ({ id, order: id, ingredient_id: id, qty, unit, modifiers: null, ingredient: { id, name } }) as unknown as RecipeIngredient;
const text = (v: string): InstructionSegment => ({ t: 'text', v });
const ref = (ri_id: number, qty: number | null = null, unit: string | null = null): InstructionSegment => ({ t: 'ref', ri_id, qty, unit });
const step = (...content: InstructionSegment[]): RecipeInstruction => ({ order: 0, content });

const STORED = [line(11, 'flour', 200, 'g'), line(12, 'egg', 2, 'x'), line(13, 'oil', 1 / 3, 'cup')];
const LINES = startLineEdit(STORED).lines;
const start = (...content: InstructionSegment[]): EditStep => startSteps([step(...content)], STORED, LINES)[0];
// What the step holds, "[11]" for a mention of line 11.
const held = ({ content }: EditStep): string =>
    content.map(part => (part.t === 'text' ? part.v : part.t === 'lost' ? '' : `[${LINES[part.line].stored?.id}${part.qty && ` ${part.qty} ${part.unit}`}]`)).join('');

const stepsKeyOf = (edited: EditStep) => stepsKey([edited], String);

describe('a step as text', () => {
    it('words a mention as the open recipe does', () => {
        expect(stepText(start(text('Mix '), ref(11), text(' and '), ref(12), text('.')), LINES)).toBe('Mix 200 g flour and 2x egg.');
        expect(stepText(start(ref(11, 50, 'g'), text(', then '), ref(13, 2, 'tbsp')), LINES)).toBe('50 g flour, then 2 tbsp oil');
        // Without a unit of its own it has the line's.
        expect(stepText(start(ref(11, 50)), LINES)).toBe('50 g flour');
    });

    it.each([
        ['a typo before a mention', 'Mixx 200 g flour in.', 'Mixx [11] in.'],
        ['a typo after a mention', 'Mix 200 g flour inn.', 'Mix [11] inn.'],
        ['words right after a mention', 'Mix 200 g floury in.', 'Mix [11]y in.'],
        ['a number right before an amount', 'Mix 2200 g flour in.', 'Mix [11 2200 g] in.'],
        ['another amount', 'Mix 250 g flour in.', 'Mix [11 250 g] in.'],
        ['another unit', 'Mix 200 tsp flour in.', 'Mix [11 200 tsp] in.'],
        ['an amount that is none', 'Mix 0 g flour in.', 'Mix 0 g flour in.'],
        ['a new line', 'Mix\n200 g flour in.', 'Mix\n[11] in.'],
        ['the mention taken out', 'Mix  in.', 'Mix  in.'],
        ['a letter of the mention taken out', 'Mix 200 g flou in.', 'Mix 200 g flou in.'],
        ['a letter put into the mention', 'Mix 200 g fflour in.', 'Mix 200 g fflour in.'],
        ['everything replaced', 'Rest.', 'Rest.'],
        ['everything taken out', '', ''],
    ])('keeps what was not touched: %s', (_what, next, expected) => {
        const edited = setStepText(start(text('Mix '), ref(11), text(' in.')), LINES, next);
        expect(held(edited)).toBe(expected);
        expect(stepText(edited, LINES)).toBe(next);
    });

    it('deletes one of two equal characters beside a mention without touching it', () => {
        expect(held(setStepText(start(text('2 '), ref(11)), LINES, '200 g flour'))).toBe('[11]');
    });

    it('takes a mention back when its words are, whatever came between', () => {
        const shown = 'Mix 200 g flour and 2x egg.';
        const before = start(text('Mix '), ref(11), text(' and '), ref(12), text('.'));
        for (const between of [['Mix 200 xg flour and 2x egg.'], ['Mix 20 g flour and 2x egg.', 'Mix 2 g flour and 2x egg.', 'Mix  g flour and 2x egg.'],
            ['Mix  and 2x egg.'], [''], ['Rest.', 'Re'], ['Mix 200 g flouand 2x egg.']]) {
            const away = between.reduce((state, next) => setStepText(state, LINES, next), before);
            expect(stepsKeyOf(setStepText(away, LINES, shown)), between.join()).toBe(stepsKeyOf(before));
            expect(lostMentions(setStepText(away, LINES, shown))).toEqual([]);
        }
    });

    it('marks a mention whose words are gone until it is mentioned again, and never saves the mark', () => {
        let edited = setStepText(start(text('Mix '), ref(11), text(' in.')), LINES, 'Mix 200 g flouur in.');
        for (const next of ['Mix 200 g flouur in. N', 'Mix 200 g flouur in. No']) edited = setStepText(edited, LINES, next);
        expect(lostMentions(edited).map(mention => mentionText(mention, LINES))).toEqual(['200 g flour']);
        expect(toStepSave([edited], LINES)[0].content).toEqual([text('Mix 200 g flouur in. No')]);
        const again = insertMention(edited, LINES, 0, 4, 16).step;
        expect([held(again), lostMentions(again)]).toEqual(['Mix [11] in. No', []]);
    });

    it('reads an amount as it was typed, and stores what it says', () => {
        const cups = start(ref(13, 1, 'cup'), text(' in'));
        const typed = ['1 cup oi in', ' cup oil in', '2 cup oil in'].reduce((state, next) => setStepText(state, LINES, next), cups);
        expect([stepText(typed, LINES), lostMentions(typed)]).toEqual(['2 cup oil in', []]);
        expect(toStepSave([typed], LINES)[0].content[0]).toEqual({ t: 'ref', ingredient_index: 2, qty: 2, unit: 'cup' });
        expect(held(setStepText(start(ref(12)), LINES, '3x egg'))).toBe('[12 3 x]');
        expect(held(setStepText(cups, LINES, '2 1/2 cups oil in'))).toBe('[13 2 1/2 cup] in');
    });

    it.each([
        ['.5 cups oil', '1.5 cups oil', [{ t: 'ref', ingredient_index: 2, qty: 1.5, unit: 'cup' }], 0],
        ['0.5 cups oil', '1,0.5 cups oil', [text('1,0.5 cups oil')], 1],
        ['0.5 cups oil', '½0.5 cups oil', [text('½0.5 cups oil')], 1],
        ['0.5 cups oil', '1 /0.5 cups oil', [text('1 /0.5 cups oil')], 1],
        ['0.5 cups oil', '1 / 0.5 cups oil', [text('1 / 0.5 cups oil')], 1],
        ['½ cup oil', '1 ½ cup oil', [{ t: 'ref', ingredient_index: 2, qty: 1.5, unit: 'cup' }], 0],
        ['½ cup oil', '½0 cup oil', [text('½0 cup oil')], 1],
        ['0.5 cups oil', '0,5 cups oil', [text('0,5 cups oil')], 1],
    ])('never stores another amount than the box says: %s, then %s', (first, next, content, lost) => {
        const typed = [first, next].reduce((state, each) => setStepText(state, LINES, each), start(ref(13, 0.5, 'cup')));
        expect(toStepSave([typed], LINES)[0].content).toEqual(content);
        expect(lostMentions(typed)).toHaveLength(lost);
        expect(stepText(typed, LINES)).toBe(next);
    });

    it('shows the new name once the ingredient of its line changes, also after an amount was typed', () => {
        const named = (name: string) => startLineEdit([line(11, name, 200, 'g')]).lines;
        const typed = setStepText(startSteps([step(ref(11))], [line(11, 'bread flour', 200, 'g')], named('bread flour'))[0], named('bread flour'), '250 g bread flour');
        expect(stepText(followLines([typed], named('bread flour'), named('flour'))[0], named('flour'))).toBe('250 g flour');
    });

    it('shows and stores no unit where there is none, also when the amount is typed anew', () => {
        const plain = [line(11, 'egg', 2, null)];
        const { lines } = startLineEdit(plain);
        const [eggs] = startSteps([step(text('Beat '), ref(11, 2))], plain, lines);
        expect(stepText(eggs, lines)).toBe('Beat 2 egg');
        const stored = (edited: EditStep) => toStepSave([edited], lines)[0].content[1];
        const typed = setStepText(eggs, lines, 'Beat 3 egg');
        const amount = editMention([eggs], 0, mentionsOf(eggs)[0], { qty: '3', unit: '' })[0];
        for (const edited of [typed, amount]) {
            expect(stepError(edited, lines)).toBeNull();
            expect(stored(edited)).toEqual({ t: 'ref', ingredient_index: 0, qty: 3, unit: null });
        }
        expect(held(followLines([eggs], lines, [])[0])).toBe('Beat 2 egg');
        // Typed without a unit, it says something else once the line has one.
        const weighed = startLineEdit([line(11, 'egg', 2, 'g')]).lines;
        const [after] = followLines([typed], lines, weighed);
        expect([stepText(after, weighed), mentionsOf(after), lostMentions(after).length]).toEqual(['Beat 3 egg', [], 1]);
    });

    it('takes a unit in any letter case', () => {
        const typed = setStepText(start(ref(13, 1, 'mL')), LINES, '5 ml oil');
        expect(toStepSave([typed], LINES)[0].content).toEqual([{ t: 'ref', ingredient_index: 2, qty: 5, unit: 'mL' }]);
    });

    it('always reads as it was typed, and never changes a mention the typing did not reach', () => {
        let seed = 39;
        const random = (below: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % below; };
        const letters = ['2', '0', ' ', 'g', 'f', 'x', 'e', ''];
        for (let round = 0; round < 3000; round += 1) {
            const before = start(text('2 g '), ref(11), text(' '), ref(12), text(' x'), ref(11, 2, 'g'), text('r'));
            const shown = stepText(before, LINES);
            const from = random(shown.length + 1);
            const to = Math.min(shown.length, from + random(4));
            const next = shown.slice(0, from) + letters[random(letters.length)] + letters[random(letters.length)] + shown.slice(to);
            const after = setStepText(before, LINES, next);
            expect(stepText(after, LINES)).toBe(next);
            let end = 0;
            const whole = before.content.filter((segment): segment is Mention => {
                const first = end;
                end += segment.t === 'text' ? segment.v.length : segment.t === 'ref' ? mentionText(segment, LINES).length : 0;
                // A number typed right before an amount belongs to it.
                return segment.t === 'ref' && (end <= from || (first >= to && !/\d$/.test(next.slice(0, first - shown.length + next.length))));
            });
            expect(mentionsOf(after), `${shown} -> ${next}`).toEqual(expect.arrayContaining(whole));
        }
    });

    it('puts a mention at the cursor, in place of selected words, with the spaces it needs', () => {
        const mix = start(text('Mix flour in.'));
        expect(held(insertMention(mix, LINES, 0, 4, 9).step)).toBe('Mix [11] in.');
        expect(held(insertMention(mix, LINES, 0, 3, 3).step)).toBe('Mix [11] flour in.');
        expect(held(insertMention(start(text('Add')), LINES, 1, 3, 3).step)).toBe('Add [12]');
        expect(held(insertMention(start(), LINES, 1, 0, 0).step)).toBe('[12]');
        const { step: both, caret } = insertMention(start(text('Mix '), ref(11), text('.')), LINES, 1, 7, 7);
        // Not into the middle of another mention.
        expect(held(both)).toBe('Mix [11] [12].');
        expect(stepText(both, LINES).slice(0, caret)).toBe('Mix 200 g flour 2x egg');
    });
});

describe('the list', () => {
    const steps = startSteps([step(text('Mix '), ref(11), text(' well. Then rest.')), step(text('Bake.'))], STORED, LINES);

    it('splits at the cursor, never through a mention', () => {
        const at = (place: number) => splitStep(steps, LINES, 0, place).map(held);
        expect(at('Mix 200 g flour well.'.length)).toEqual(['Mix [11] well.', 'Then rest.', 'Bake.']);
        expect(at(6)).toEqual(['Mix [11]', 'well. Then rest.', 'Bake.']);
        expect(at(0)).toHaveLength(2);
        expect(at(Infinity)).toHaveLength(2);
        expect(new Set(splitStep(steps, LINES, 0, 20).map(({ key }) => key)).size).toBe(3);
    });

    it('adds, moves and removes', () => {
        expect(addStep(steps).map(held)).toEqual(['Mix [11] well. Then rest.', 'Bake.', '']);
        expect(moveStep(steps, 0, 1).map(held)).toEqual(['Bake.', 'Mix [11] well. Then rest.']);
        expect(moveStep(steps, 0, -1)).toBe(steps);
        expect(removeStep(steps, 0).map(held)).toEqual(['Bake.']);
    });

    it('says what is wrong: no words, or an amount that cannot be read', () => {
        expect(stepError(addStep([])[0], LINES)).toBe('This step is empty. Write it or remove it.');
        const [mention] = mentionsOf(steps[0]);
        const wrong = editMention(steps, 0, mention, { qty: 'some', unit: 'g' });
        expect(stepError(wrong[0], LINES)).toMatch(/^flour: Enter an amount/);
        expect(stepError(editMention(steps, 0, mention, { qty: '5', unit: '' })[0], LINES)).toBe('flour: Choose a unit.');
        // One stored so is not this edit's doing.
        expect(stepError(start(ref(11, 50)), LINES)).toBeNull();
    });

    it('sends an untouched amount exactly as it was stored', () => {
        const third = startSteps([step(ref(13, 1 / 3, 'cup'), ref(11, 50))], STORED, LINES);
        expect(toStepSave(third, LINES)[0].content).toEqual([
            { t: 'ref', ingredient_index: 2, qty: 1 / 3, unit: 'cup' }, { t: 'ref', ingredient_index: 0, qty: 50, unit: null },
        ]);
    });

    it('names the steps that use a line, with their own amounts', () => {
        const using = startSteps([step(text('Heat.')), step(ref(11, 0.5), ref(12)), step(ref(11))], STORED, LINES);
        expect(stepsUsing(using, LINES, 0)).toEqual([{ number: 2, amounts: ['0.5 g'] }, { number: 3, amounts: [] }]);
        expect(stepsUsing(using, LINES, 2)).toEqual([]);
    });
});

describe('in the recipe', () => {
    const recipe = (instructions: RecipeInstruction[], recipeIngredients = STORED): Recipe =>
        ({ id: 5, title: 'Bread', recipe_kind_id: 1, lastAssigned: '2026-09-01', recipeIngredients, instructions });
    const BREAD = recipe([step(text('Mix '), ref(11), text('.')), step(text('Bake.'))]);
    const open = (stored = BREAD) => readAgain(startRecipeEdit(stored), stored, []);
    const write = (edit: RecipeEdit, key: number, next: string): RecipeEdit =>
        ({ ...edit, steps: edit.steps!.map(each => (each.key === key ? setStepText(each, edit.lines!.lines, next) : each)) });
    const words = (edit: RecipeEdit) => edit.steps!.map(each => stepText(each, edit.lines!.lines));

    it('sends the steps with the lines they point into, and nothing when they are as stored', () => {
        expect(toRecipeSave(open())).toBeNull();
        const edit = write(open(), 1, 'Bake longer.');
        expect(toRecipeSave(edit)).toEqual({
            recipeIngredients: expect.any(Array), recipeIngredientsBase: expect.any(Array),
            instructions: [
                { content: [text('Mix '), { t: 'ref', ingredient_index: 0, qty: null, unit: null }, text('.')] }, { content: [text('Bake longer.')] },
            ],
            instructionsBase: BREAD.instructions!.map(({ content }) => ({ content }))
        });
        expect(isRecipeChanged(write(edit, 1, 'Bake.'))).toBe(false);
    });

    it('sends the steps that were not touched exactly as they were stored', () => {
        const odd = recipe([step(text('a\r\nb'), text('c'), { t: 'ref', ri_id: 11 }), step(text('Bake.'))]);
        expect(toRecipeSave(write(open(odd), 1, 'Bake longer.'))?.instructions?.[0].content).toEqual(
            [text('a\r\nb'), text('c'), { t: 'ref', ingredient_index: 0, qty: null, unit: null }]);
    });

    it('says when a line that a step here mentions was removed elsewhere', () => {
        const mine = write(open(), 1, 'Bake longer.');
        const read = readAgain(mine, recipe([step(text('Mix.'))], STORED.slice(1)), [mine]);
        expect(words(read)).toEqual(['Mix 200 g flour.', 'Bake longer.']);
        expect(read.notices).toContain('flour was removed from the recipe since you opened it; your steps name it as plain words.');
    });

    it('does not take odd stored text for a change', () => {
        expect(isRecipeChanged(open(recipe([step(text('a\r\nb'), text('c'), text('')), step({ t: 'ref', ri_id: 11 }), step()])))).toBe(false);
    });

    it('takes an amount that cannot be read for a change', () => {
        const edit = open();
        const [mention] = mentionsOf(edit.steps![0]);
        expect(isRecipeChanged({ ...edit, steps: editMention(edit.steps!, 0, mention, { qty: 'some', unit: '' }) })).toBe(true);
    });

    it('keeps the words of a removed line, and of one that is mentioned elsewhere by now', () => {
        const edit = withLines(open(), removeLine(open().lines!, 0));
        expect(words(edit)).toEqual(['Mix 200 g flour.', 'Bake.']);
        const noEgg = withLines(open(), removeLine(open().lines!, 1));
        const read = readAgain(noEgg, recipe([step(text('Beat '), ref(12), text('.'))]), []);
        expect(words(read)).toEqual(['Beat 2x egg.']);
        expect(read.notices).toEqual([STEPS_NOTICE]);
    });

    it('takes steps changed elsewhere, unless they were changed here too', () => {
        const theirs = recipe([step(text('Mix '), ref(11), text('.')), step(text('Bake hot.'))]);
        const untouched = readAgain(open(), theirs, []);
        expect([words(untouched), untouched.notices, isRecipeChanged(untouched)]).toEqual([['Mix 200 g flour.', 'Bake hot.'], [], false]);
        const mine = readAgain(write(open(), 1, 'Bake longer.'), theirs, []);
        expect([words(mine), mine.notices]).toEqual([['Mix 200 g flour.', 'Bake longer.'], [STEPS_NOTICE]]);
        const taken = takeStoredSteps(mine);
        expect([words(taken), taken.notices, isRecipeChanged(taken)]).toEqual([['Mix 200 g flour.', 'Bake hot.'], [], false]);
    });

    it('points into the lines in the order they are sent in', () => {
        const moved = withLines(open(), moveLine(open().lines!, 0, 1));
        expect(toRecipeSave(moved)).not.toHaveProperty('instructions');
        const body = toRecipeSave(write(moved, 1, 'Bake longer.'));
        expect(body?.recipeIngredients?.map(({ id }) => id)).toEqual([12, 11, 13]);
        expect(body?.instructions?.[0].content[1]).toEqual({ t: 'ref', ingredient_index: 1, qty: null, unit: null });
    });

    it('keeps what was put back after a lost save changed it, stored or not, without a word', () => {
        const sent = write(open(), 1, 'Bake longer.');
        const back = write(sent, 1, 'Bake.');
        const stored = recipe([BREAD.instructions![0], step(text('Bake longer.'))]);
        const read = readAgain(back, stored, [sent]);
        expect([words(read), read.notices, isRecipeChanged(read)]).toEqual([['Mix 200 g flour.', 'Bake.'], [], true]);
        expect(toAsRead(read).instructions).toEqual(stored.instructions!.map(({ content }) => ({ content })));
        expect(isRecipeChanged(readAgain(back, BREAD, [sent]))).toBe(false);
    });

    it('finds a lost save that mentions the line it added, also when that line is gone again here', () => {
        const added = withLines(open(), addLine(open().lines!));
        const key = added.lines!.lines.at(-1)!.key;
        const butter = { id: 9, name: 'butter', qualifiers: [] };
        const sent = write(withLines(added, editLine(added.lines!, key, { ingredient: butter, qty: '5', unit: 'g' })), 1, 'Melt ');
        sent.steps = sent.steps!.map(each => (each.key === 1 ? insertMention(each, sent.lines!.lines, key, 5, 5).step : each));
        const latest = recipe([BREAD.instructions![0], step(text('Melt '), ref(14))],
            [...STORED, { ...line(14, 'butter', 5, 'g'), ingredient_id: 9, ingredient: { id: 9, name: 'butter' } }]);
        expect(isRecipeChanged(readAgain(sent, latest, [sent]))).toBe(false);
        const gone = withLines(sent, removeLine(sent.lines!, key));
        const read = readAgain(gone, latest, [sent]);
        expect(words(read)).toEqual(['Mix 200 g flour.', 'Melt 5 g butter']);
        expect(read.notices).toEqual([]);
        expect(isRecipeChanged(read)).toBe(true);
    });
});
