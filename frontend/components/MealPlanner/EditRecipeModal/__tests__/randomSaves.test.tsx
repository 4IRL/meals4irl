import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { APIError } from '@/api/baseAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { recipesAPI } from '@/api/recipesAPI';
import EditRecipeModal from '@/components/MealPlanner/EditRecipeModal/_EditRecipeModal';
import { FakeRecipeServer } from '@/test-utils/fakeRecipeServer';
import { RealRecipeServer } from '@/test-utils/realRecipeServer';
import type { Ingredient, InstructionSegmentCreate, Recipe, RecipeIngredient, RecipeLineBase, RecipeUpdate } from '@/types/MealPlanTypes';

// The edit modal under random edits of its lines, steps and fields, saves, lost answers, failed reads and another device's changes.
// Whenever it closes or says something, what it did and said is compared with what is stored.
// More rounds by hand: VITE_RANDOM_ROUNDS=3000 npx vitest run randomSaves
const ROUNDS = Number(import.meta.env.VITE_RANDOM_ROUNDS ?? 60);
const FIRST_SEED = Number(import.meta.env.VITE_RANDOM_SEED ?? 1);
// Counts failing rounds instead of stopping at the first.
const COUNT = Boolean(import.meta.env.VITE_RANDOM_COUNT);
// The address of a backend on a throwaway database that has recipe kinds 1 and 2 and CATALOG as its first
// ingredients: plays against that one instead of FakeRecipeServer.
const BACKEND = import.meta.env.VITE_RANDOM_BACKEND as string | undefined;

vi.mock('@/api/recipesAPI', () => ({ recipesAPI: { getRecipe: vi.fn(), updateRecipe: vi.fn() } }));
vi.mock('@/api/ingredientsAPI', () => ({ ingredientsAPI: { getIngredients: vi.fn() } }));

const CATALOG: Ingredient[] = ['flour', 'salt', 'oil', 'butter', 'egg', 'milk', 'rice', 'sugar']
    .map((name, index) => ({ id: index + 1, name }));
// The other device adds milk and rice, this one butter and egg, and both add sugar: only sugar can be
// one line or two when both add the same.
const MINE = ['butter', 'egg', 'sugar'];
const THEIRS = ['milk', 'rice', 'sugar'];
const QTYS = [1, 5, 6];
const MY_WORDS = ['Stir', 'Chop', 'Fry'];
const THEIR_WORDS = ['Rest', 'Cool', 'Serve'];
// No unit word: the screen puts those in the plural (F52).
const UNITS = ['g', 'tbsp'];
const KINDS = [{ id: 1, name: 'Baking', color: '#3366ff' }, { id: 2, name: 'Fish', color: '#33ff66' }];

type Lines = Record<string, string[]>;
// The steps in words, "Mix [flour] in" and "Mix [flour 5 g] in" for a mention without and with its own amount.
type Shown = { title: string; kind: number; lines: Lines | null; order: string[]; steps: string[] | null };

const linesOf = (list: { name: string; amount: string }[]): Lines => {
    const lines: Lines = {};
    for (const { name, amount } of list) lines[name] = [...(lines[name] ?? []), amount].sort();
    return lines;
};
// What a line's substitutes are picked from; a line never gets its own ingredient.
const STAND_INS = ['oil', 'rice', 'egg'];
// A line's amount and its substitutes, which are saved, compared and kept together: "5 g/egg 1 cup".
const amountOf = (qty: unknown, unit: unknown, substitutes: string[] = []): string =>
    [`${qty} ${unit}`, ...[...substitutes].sort()].join('/');
const substitutesOf = ({ substitutes }: Pick<RecipeLineBase, 'substitutes'>): string[] =>
    (substitutes ?? []).map(({ substitute_id, qty, unit }) => `${CATALOG[substitute_id - 1].name} ${qty} ${unit}`);
const mentionOf = (name: string, qty?: unknown, unit?: unknown) => `[${[name, ...(qty ? [Number(qty), unit] : [])].join(' ')}]`;
const stepsOf = ({ instructions = [], recipeIngredients = [] }: Recipe): string[] => instructions.map(({ content }) => content.map(segment =>
    segment.t === 'text' ? segment.v : mentionOf(recipeIngredients.find(({ id }) => id === segment.ri_id)?.ingredient.name ?? '?', segment.qty, segment.unit)).join(''));
const stateOf = (recipe: Recipe): Shown => {
    const list = (recipe.recipeIngredients ?? []).map(({ qty, unit, ingredient, substitutes = [] }) => ({
        name: ingredient.name, amount: amountOf(qty, unit, substitutes.map(({ ingredient, qty, unit }) => `${ingredient.name} ${qty} ${unit}`))
    }));
    return { title: recipe.title, kind: recipe.recipe_kind_id, lines: linesOf(list), order: list.map(({ name }) => name), steps: stepsOf(recipe) };
};
// The order the first has the lines in that both have; an ingredient that is there twice says nothing.
const common = (first: Shown, second: Shown): string => {
    const once = ({ order }: Shown) => order.filter(name => order.indexOf(name) === order.lastIndexOf(name));
    return once(first).filter(name => once(second).includes(name)).join();
};
const stepsText = ({ steps }: Shown): string => JSON.stringify(steps);
const at = (lines: Lines | null, name: string): string => (lines?.[name] ?? []).join('+');

const playRound = async (seed: number): Promise<void> => {
    // mulberry32
    let state = seed * 7919;
    const random = () => {
        state = (state + 0x6D2B79F5) | 0;
        let value = Math.imul(state ^ (state >>> 15), 1 | state);
        value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
    const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
    const chance = (probability: number) => random() < probability;

    const log: string[] = [];
    const check = (holds: boolean, what: string) => {
        if (!holds) throw new Error(`seed ${seed}: ${what}\n${log.join('\n')}`);
    };
    const first: Recipe = { id: 5, title: 'Bread', recipe_kind_id: 1, abbreviation: null, lastAssigned: '2026-09-01' };
    const server = BACKEND ? new RealRecipeServer(BACKEND) : new FakeRecipeServer(first, CATALOG);
    if (server instanceof RealRecipeServer) await server.create(first);
    await server.put({
        recipeIngredients: [1, 2, 3].map(ingredient_id => ({ ingredient_id, qty: 1, unit: 'g', modifiers: null })),
        recipeIngredientsBase: [],
        instructions: [
            { content: [{ t: 'text', v: 'Mix ' }, { t: 'ref', ingredient_index: 0, qty: null, unit: null }, { t: 'text', v: ' well' }] },
            { content: [{ t: 'text', v: 'Add ' }, { t: 'ref', ingredient_index: 1, qty: 5, unit: 'g' }, { t: 'text', v: ' and ' }, { t: 'ref', ingredient_index: 2, qty: null, unit: null }] },
            { content: [{ t: 'text', v: 'Bake' }] },
        ],
        instructionsBase: []
    });
    const stored = async () => stateOf(await server.read());

    // What this device last read, what an unanswered save sent, and what the other device really changed:
    // since that read, and in all.
    let read = await stored();
    let unread: Shown | null = null;
    let theirs = new Set<string>();
    const everTheirs = new Set<string>();
    let answer: 'ok' | 'lost' | 'late' | 'never sent' | 'sent twice' = 'ok';
    // Every save without an answer, with what was read when it was sent; and those still on their way.
    let lost: { sent: Shown; read: Shown; done: boolean }[] = [];
    const late: { body: RecipeUpdate; store: () => Promise<Recipe> }[] = [];
    let everLost = false;
    let refused = false;
    let online = true;
    let puts = 0;
    let lastPutStored = false;
    let closed = false;
    let given: Recipe | null = null;

    vi.mocked(ingredientsAPI.getIngredients).mockResolvedValue(CATALOG);
    vi.mocked(recipesAPI.getRecipe).mockImplementation(async () => {
        const settled = refused;
        refused = false;
        if (!online) throw new Error('offline');
        const recipe = await server.read();
        read = stateOf(recipe);
        unread = null;
        // A refused save withdrew the ones before it, so this read shows all they did.
        lost = settled ? [] : lost.filter(({ done }) => !done);
        theirs = new Set();
        return recipe;
    });
    vi.mocked(recipesAPI.updateRecipe).mockImplementation(async (_id: number, body: RecipeUpdate) => {
        puts += 1;
        lastPutStored = false;
        const list = body.recipeIngredients?.map(line => ({
            name: CATALOG[('ingredient_id' in line ? line.ingredient_id : 0) - 1].name, amount: amountOf(line.qty, line.unit, substitutesOf(line))
        }));
        const sent: Shown = {
            title: body.title ?? read.title,
            kind: body.recipe_kind_id ?? read.kind,
            lines: list ? linesOf(list) : read.lines,
            order: list ? list.map(({ name }) => name) : read.order,
            steps: list && body.instructions ? body.instructions.map(({ content }) => content.map(segment =>
                segment.t === 'text' ? segment.v : mentionOf(list[segment.ingredient_index].name, segment.qty, segment.unit)).join('')) : read.steps
        };
        const saving = { sent, read, done: false };
        const store = async () => {
            saving.done = true;
            return server.put(body);
        };
        if (answer === 'never sent' || answer === 'late') {
            if (answer === 'late') late.push({ body, store });
        } else {
            const saved = await store().catch((error: APIError) => {
                refused = answer === 'ok';
                throw error;
            });
            lastPutStored = true;
            if (answer === 'ok') return saved;
            // As a browser does by itself when the connection closes: the page sees the second answer.
            if (answer === 'sent twice') return store().catch((error: APIError) => {
                unread = saving.sent;
                lost.push(saving);
                everLost = true;
                throw error;
            });
        }
        unread = saving.sent;
        lost.push(saving);
        everLost = true;
        throw new Error('network');
    });

    const listed = await server.read();
    if (chance(0.1)) online = false;
    render(<EditRecipeModal
        recipe={{ ...listed, recipeIngredients: undefined, instructions: undefined }}
        recipeKinds={KINDS}
        onClose={() => { closed = true; }}
        fetchRecipes={() => undefined}
        onRecipeSaved={recipe => { given = recipe; }}
    />);

    const dialog = () => document.querySelector('[role=dialog]')!;
    const button = (name: string | RegExp, within: ParentNode = document) => [...within.querySelectorAll('button')].find(element => {
        const label = element.getAttribute('aria-label') ?? element.textContent ?? '';
        return typeof name === 'string' ? label === name : name.test(label);
    });
    const rows = () => [...dialog().querySelectorAll('li')].filter(row => row.querySelector('[id^=recipe-line-]'));
    const rowName = (row: Element) => /[a-z]+$/.exec(row.querySelector('button span.block')?.textContent ?? '')![0];
    const openRow = (row: Element) => { if (!row.querySelector('select')) fireEvent.click(row.querySelector('button')!); };
    // Opened to be read, as they are hidden.
    const substitutesIn = (row: Element): string[] => {
        openRow(row);
        const toggle = button(/^Substitutes/, row)!;
        if (toggle.textContent === 'Substitutes') return [];
        if (toggle.getAttribute('aria-expanded') === 'false') fireEvent.click(toggle);
        return [...row.querySelectorAll('[aria-label^="Substitute "]')].map(group =>
            `${group.getAttribute('aria-label')!.split(' ')[1]} ${group.querySelector('input')!.value} ${group.querySelector('select')!.value}`);
    };
    const stepRows = () => [...dialog().querySelectorAll('li')].filter(row => row.querySelector('[id^=recipe-step-]'));
    const openStep = (row: Element) => { if (!row.querySelector('textarea')) fireEvent.click(row.querySelector('button')!); };
    const amountsIn = (row: Element) => {
        openStep(row);
        const toggle = button('Amounts', row);
        if (toggle?.getAttribute('aria-expanded') === 'false') fireEvent.click(toggle);
        return [...row.querySelectorAll('[aria-label^="Amount of "]')];
    };
    // Closed, a step shows its mentions apart from its text; open, their own amounts.
    const stepIn = (row: Element): string => {
        const amounts = amountsIn(row).map(group => mentionOf(
            group.getAttribute('aria-label')!.split(' ')[2], group.querySelector('input')!.value, group.querySelector('select')!.value));
        fireEvent.click(row.querySelector('button')!);
        return [...row.querySelectorAll('button span.whitespace-pre-wrap > span')]
            .map(part => (part.className ? amounts.shift() : part.textContent)).join('');
    };
    const screen = (): Shown => {
        const list = rows().map(row => {
            const [, qty, unit, name] = /^(\d+) (\w+) (\w+)$/.exec(row.querySelector('button span.block')?.textContent ?? '')!;
            return { name, amount: amountOf(qty, unit, substitutesIn(row)) };
        });
        return {
            title: dialog().querySelector<HTMLInputElement>('#title')!.value,
            kind: Number(dialog().querySelector<HTMLSelectElement>('#recipe_kind_id')!.value),
            lines: button('Add ingredient') ? linesOf(list) : null,
            order: list.map(({ name }) => name),
            steps: button('Add step') ? stepRows().map(stepIn) : null
        };
    };
    const settle = async () => {
        do await act(async () => { await new Promise(resolve => setTimeout(resolve)); });
        while (!closed && (dialog().querySelector('[role=progressbar]') || /Loading ingredients/.test(dialog().textContent ?? '')));
    };
    const click = (element: Element | undefined) => { check(element !== undefined, 'a button is missing'); fireEvent.click(element!); };
    const setAmount = (row: Element, qty: number, unit: string) => {
        openRow(row);
        const field = (label: string) => document.getElementById([...row.querySelectorAll('label')]
            .find(element => element.textContent === label)!.htmlFor)!;
        fireEvent.change(field('Amount'), { target: { value: String(qty) } });
        fireEvent.change(field('Unit'), { target: { value: unit.replace('cup', 'tbsp') } });
    };
    const pickOption = (input: Element, name: string) => {
        fireEvent.change(input, { target: { value: name } });
        click([...document.querySelectorAll('[role=option]')].find(option => option.textContent === name));
    };
    // "egg 5 g"; one that is there already is taken off first.
    const setSubstitutes = (row: Element, wanted: string[]) => {
        openRow(row);
        const toggle = button(/^Substitutes/, row)!;
        if (toggle.getAttribute('aria-expanded') === 'false') click(toggle);
        for (let old = button(/^Remove the substitute/, row); old; old = button(/^Remove the substitute/, row)) click(old);
        for (const substitute of wanted) {
            const [name, qty, unit] = substitute.split(' ');
            click(button('Add substitute', row));
            pickOption(row.querySelector('input[role=combobox]')!, name);
            const group = row.querySelector(`[aria-label="Substitute ${name}"]`)!;
            fireEvent.change(group.querySelector('input')!, { target: { value: qty } });
            fireEvent.change(group.querySelector('select')!, { target: { value: unit } });
        }
    };
    const pickSubstitutes = (name: string): string[] =>
        STAND_INS.filter(other => other !== name && chance(0.4)).map(other => `${other} ${pick(QTYS)} ${pick(UNITS)}`);
    // Changed here, in this device's eyes: on screen now, or in a save it does not know the fate of.
    const touched = (what: (state: Shown) => unknown, now: Shown) =>
        what(now) !== what(read) || lost.some(save => what(save.sent) !== what(save.read));

    const write = (row: Element, text: string) => {
        openStep(row);
        // A step without words cannot be saved.
        fireEvent.change(row.querySelector('textarea')!, { target: { value: text.trim() ? text : 'Wait' } });
    };
    const openMentions = (row: Element): Element => {
        openStep(row);
        const toggle = button('Mention an ingredient', row);
        if (toggle) click(toggle);
        return row.querySelector('[aria-label="Ingredient to mention"]') ?? document.createElement('div');
    };
    const rewrite = (row: Element, wanted: string) => {
        openStep(row);
        const area = row.querySelector('textarea')!;
        fireEvent.change(area, { target: { value: '' } });
        const mentions = wanted.match(/\[[^\]]+\]/g) ?? [];
        wanted.split(/\[[^\]]+\]/).forEach((text, index) => {
            fireEvent.change(area, { target: { value: area.value + text } });
            const name = mentions[index]?.slice(1, -1).split(' ')[0];
            area.focus();
            area.setSelectionRange(area.value.length, area.value.length);
            // One that is no longer on the list stays out.
            const option = name && button(new RegExp(` ${name}$`), openMentions(row));
            if (option) click(option);
        });
        const groups = amountsIn(row);
        if (groups.length === mentions.length) mentions.forEach((mention, index) => {
            const qty = mention.slice(1, -1).split(' ')[1];
            if (qty) fireEvent.change(amountsIn(row)[index].querySelector('input')!, { target: { value: qty } });
        });
    };
    // Key by key, as a phone does it: what is typed is what the box says, and every mention that is no longer
    // one is named once the step is closed.
    const typeInto = (row: Element) => {
        const before = stepIn(row);
        const warned = [...(row.querySelector('p.text-yellow-400')?.textContent ?? '').matchAll(/“[^”]*?(\w+)”/g)].map(([, name]) => name);
        const namesIn = (step: string) => [...step.matchAll(/\[(\w+)/g)].map(([, name]) => name);
        openStep(row);
        const area = row.querySelector('textarea')!;
        const history = [area.value];
        // Most often inside a mention.
        const words = /\d+ \w+ \w+/.exec(area.value);
        let cursor = words && chance(0.7) ? words.index + Math.floor(random() * (words[0].length + 1)) : Math.floor(random() * (area.value.length + 1));
        for (let key = 1 + Math.floor(random() * 6); key > 0; key -= 1) {
            const text = area.value;
            const what = pick(['type', 'type', 'back', 'back', 'replace', 'undo', 'undo']);
            let next = text;
            if (what === 'type') {
                next = `${text.slice(0, cursor)}${pick(['1', '5', '0', ' ', 'x', 'g', 'r'])}${text.slice(cursor)}`;
                cursor += 1;
            } else if (what === 'back' && cursor > 0) {
                cursor -= 1;
                next = text.slice(0, cursor) + text.slice(cursor + 1);
            } else if (what === 'replace') next = `${text.slice(0, cursor)}${pick(['5', 'Rub', ''])}${text.slice(Math.min(text.length, cursor + pick([1, 3, 100])))}`;
            else if (what === 'undo' && history.length > 1) next = history.splice(-2)[0];
            if (next === text || !next.trim()) continue;
            fireEvent.change(area, { target: { value: next } });
            check(area.value === next, `typed “${next}”, the box says “${area.value}”`);
            history.push(next);
            cursor = Math.min(cursor, next.length);
        }
        const after = stepIn(row);
        if (history.length === 1 || area.value === history[0]) check(before === after || area.value !== history[0], `“${before}” became “${after}” without a change`);
        const left = namesIn(after);
        const named = [...(row.querySelector('p.text-yellow-400')?.textContent ?? '').matchAll(/“[^”]*?(\w+)”/g)].map(([, name]) => name);
        for (const name of new Set([...namesIn(before), ...warned])) {
            const count = (names: string[]) => names.filter(each => each === name).length;
            check(count(left) + count(named) >= count(namesIn(before)) + count(warned), `a mention of ${name} ended without a word: “${before}” -> “${after}”`);
        }
    };
    const isStepsTouched = (now: Shown) => now.steps !== null && touched(stepsText, now);

    const isOrderTouched = (now: Shown) => now.lines !== null && [[now, read], ...(unread ? [[now, unread]] : []), ...lost.map(save => [save.sent, save.read])]
        .some(([first, second]) => first.lines && second.lines && common(first, second) !== common(second, first));

    const checkMessages = async () => {
        const now = await stored();
        const shown = screen();
        const alert = dialog().querySelector('form > div:last-child [role=alert]')?.textContent ?? '';
        if (alert) log.push(`  says: ${alert}`);
        const unknown = /may already be saved|may be stored or not/.test(alert);
        check(unknown === (unread !== null), unread ? 'it does not say that the outcome is unknown' : 'it says unknown, but it knows');
        if (/^Could not save|^Nothing was saved|Nothing was changed/.test(alert)) check(!lastPutStored, 'it says not saved, but it is');
        if (/another device/.test(alert)) check(everTheirs.size > 0, 'it blames another device');
        if (/What you see is stored/.test(alert)) check(JSON.stringify(now) === JSON.stringify(shown.lines ? shown : { ...now, title: shown.title, kind: shown.kind }) && everLost,
            `it says all is stored, but it is not: ${JSON.stringify(shown)}`);
        if (/not all saved/.test(alert)) check(JSON.stringify({ ...now, order: 0 }) !== JSON.stringify({ ...shown, order: 0 })
            || now.order.join() !== shown.order.join(), 'it says not all saved, but it is');
        const box = dialog().querySelector('[aria-label="Stored steps"]');
        if (online && /the steps were changed since/i.test(alert)) check(box !== null, 'it says that the steps were changed without showing them');
        if (box) {
            check(everTheirs.has('steps'), 'it says that the steps were changed, but nobody did');
            check(box.querySelectorAll('li').length === read.steps!.length, 'it does not show the stored steps');
        }
        for (const row of rows()) {
            const notice = [...row.querySelectorAll('p')].map(element => element.textContent ?? '').find(text => /stored|device|removed|changed/i.test(text));
            if (!notice) continue;
            log.push(`  row: ${notice}`);
            if (/device/.test(notice)) check(everTheirs.has(rowName(row)), 'a row blames another device');
            const quoted = /to “(\d+ \w+) (\w+)”/.exec(notice);
            if (quoted) check(read.lines![quoted[2]]?.includes(quoted[1]) ?? false, 'a row quotes something not stored');
        }
    };

    const save = async () => {
        const before = screen();
        const known = { read, unread, lost };
        const sentBefore = (name: string) => lost.map(({ sent }) => at(sent.lines, name));
        const sentSugar = lost.flatMap(({ sent }) => sent.lines?.sugar ?? []);
        const ownWords = CATALOG.map(({ name }) => sentBefore(name));
        const untouchedBefore = await stored();
        const names = CATALOG.map(({ name }) => name);
        const mine = names.filter(name => before.lines && touched(({ lines }) => at(lines, name), before));
        const ordered = isOrderTouched(before);
        const stepped = isStepsTouched(before);
        const sentSteps = lost.map(({ sent }) => stepsText(sent));
        const fields = { title: touched(({ title }) => title, before), kind: touched(({ kind }) => kind, before) };
        const since = theirs;
        puts = 0;
        log.push(`save (${answer}, ${online ? 'online' : 'offline'}) with ${JSON.stringify(before)}`);
        click(button('Save', dialog()));
        await settle();
        if (known.unread && !online) check(puts === 0, 'it sent a save before reading what the last one did');
        const now = await stored();
        log.push(`  stored ${JSON.stringify(now)}${closed ? ', closed' : ''}`);
        if (!closed) return checkMessages();
        for (const name of names) {
            const expected = mine.includes(name) ? at(before.lines, name) : at(untouchedBefore.lines, name);
            if (name === 'sugar') {
                for (const amount of [...(before.lines?.sugar ?? []), 
                    // What they added since the last read; an older one may have been removed here.
                    ...(untouchedBefore.lines?.sugar ?? []).filter(added => !known.read.lines?.sugar?.includes(added))]) {
                    // Their line may be the one the unanswered save sent.
                    if (!sentSugar.includes(amount) || before.lines?.sugar?.includes(amount)) {
                        check(now.lines?.sugar?.includes(amount) ?? false, `sugar ${amount} vanished`);
                    }
                }
                continue;
            }
            const amounts = before.lines?.[name] ?? [];
            if (amounts.length > 1 && since.has(name)) {
                // Two lines, and the other device had a hand in one: what was changed here must be there.
                for (const amount of amounts.filter(candidate => !known.read.lines?.[name]?.includes(candidate))) {
                    check(now.lines?.[name]?.includes(amount) ?? false, `${name} ${amount} vanished`);
                }
                continue;
            }
            check(at(now.lines, name) === expected, `${name} is stored as "${at(now.lines, name)}", not "${expected}"`);
            const other = at(untouchedBefore.lines, name);
            if (mine.includes(name) && other !== at(known.read.lines, name)) {
                check(other === expected || ownWords[names.indexOf(name)].includes(other), `their ${name} was replaced without a word`);
            }
        }
        // Nobody else moved a line since the last read, so every line has its place on screen, new ones too.
        const onlyMine = !since.has('move') && common(untouchedBefore, known.read) === common(known.read, untouchedBefore);
        if (ordered || onlyMine) check(common(now, before) === common(before, now), 'the order is not the one shown');
        else check(common(now, untouchedBefore) === common(untouchedBefore, now), 'their order is gone');
        check(stepsText(now) === stepsText(stepped ? before : untouchedBefore), `the steps are stored as ${stepsText(now)}`);
        if (stepped && stepsText(untouchedBefore) !== stepsText(known.read)) {
            check([stepsText(before), ...sentSteps].includes(stepsText(untouchedBefore)), 'their steps were replaced without a word');
        }
        check(now.title === (fields.title ? before.title : untouchedBefore.title), `the title is stored as "${now.title}"`);
        check(now.kind === (fields.kind ? before.kind : untouchedBefore.kind), 'the wrong kind is stored');
        check(given !== null && JSON.stringify(stateOf(given)) === JSON.stringify(now), 'the open recipe is not shown as stored');
        // It was called saved, so nothing that arrives now may change it.
        for (const { store } of late) {
            await store().catch(() => undefined);
            const after = await stored();
            check(JSON.stringify(after) === JSON.stringify(now), `a late save arrived after closing and stored ${JSON.stringify(after)}`);
        }
    };

    const cancel = async () => {
        const before = screen();
        const dirty = touched(({ title }) => title, before) || touched(({ kind }) => kind, before)
            || isOrderTouched(before) || isStepsTouched(before)
            || (before.lines !== null && CATALOG.some(({ name }) => touched(({ lines }) => at(lines, name), before)));
        click(button('Cancel', dialog()));
        await settle();
        const question = document.querySelector('[role=alertdialog]');
        log.push(`cancel: ${question?.textContent ?? 'closed'}`);
        if (closed) return check(!dirty, 'it closed without asking');
        check(question !== null, 'it neither closed nor asked');
        const unsure = /may already be saved|may be stored or not/.test(question!.textContent!);
        const now = JSON.stringify(await stored());
        for (const { body } of late) {
            const trial = new FakeRecipeServer(await server.read(), CATALOG);
            const after = await trial.put(body).catch(() => null);
            check(unsure || !after || JSON.stringify(stateOf(after)) === now, 'the question does not say that a save may still arrive');
        }
        check(unsure || unread === null, 'the question does not say that a save may be stored');
        check(!unsure || everLost, 'the question is unsure without a reason');
        click(button(chance(0.2) ? 'Discard' : 'Keep editing', question!));
        await settle();
    };

    const otherDevice = async () => {
        const recipe = await server.read();
        const before = stateOf(recipe);
        const base = (recipe.recipeIngredients ?? []).map(({ id, ingredient_id, qty, unit, modifiers, substitutes = [] }: RecipeIngredient): RecipeLineBase => ({
            id, ingredient_id, qty: qty ?? null, unit: unit ?? null, modifiers: modifiers ?? null,
            substitutes: substitutes.map(({ ingredient, qty, unit }) => ({ substitute_id: ingredient.id, qty: qty ?? null, unit: unit ?? null }))
        }));
        const wanted: NonNullable<RecipeUpdate['recipeIngredients']> = base.map(line => ({ ...line }));
        const instructionsBase = (recipe.instructions ?? []).map(({ content }) => ({ content }));
        // Their steps, each mention by the line's place in `base`.
        const steps = instructionsBase.map(({ content }) => content.map((segment): InstructionSegmentCreate => (segment.t === 'text'
            ? segment
            : { t: 'ref', ingredient_index: base.findIndex(({ id }) => id === segment.ri_id), qty: segment.qty ?? null, unit: segment.unit ?? null })));
        const position = Math.floor(random() * wanted.length);
        const what = pick(['change', 'change', 'substitutes', 'remove', 'add', 'move', 'title', 'kind', 'step', 'step', 'step out', 'step last']);
        const nameAt = () => CATALOG[base[position].ingredient_id - 1].name;
        if (what === 'title') await server.put({ title: pick(['Bread', 'Loaf', 'Toast']) });
        else if (what === 'kind') await server.put({ recipe_kind_id: pick([1, 2]) });
        else if (what.startsWith('step')) {
            const place = Math.floor(random() * steps.length);
            if (what === 'step') {
                const mention: InstructionSegmentCreate[] = base.length > 0 && chance(0.6)
                    ? [{ t: 'ref', ingredient_index: Math.floor(random() * base.length), qty: chance(0.5) ? pick(QTYS) : null, unit: 'g' }] : [];
                if (mention[0]?.t === 'ref' && mention[0].qty === null) mention[0].unit = null;
                steps.splice(place, chance(0.5) ? 1 : 0, [{ t: 'text', v: `${pick(THEIR_WORDS)} ` }, ...mention]);
            } else if (steps.length > 0) {
                const [step] = steps.splice(place, 1);
                if (what === 'step last') steps.push(step);
            }
            await server.put({ recipeIngredients: base, recipeIngredientsBase: base, instructions: steps.map(content => ({ content })), instructionsBase });
        } else if (what === 'add') {
            const name = pick(THEIRS);
            wanted.push({ ingredient_id: CATALOG.findIndex(ingredient => ingredient.name === name) + 1, qty: pick(QTYS), unit: pick(UNITS), modifiers: null });
            await server.put({ recipeIngredients: wanted, recipeIngredientsBase: base });
        } else if (what === 'move') {
            wanted.push(...wanted.splice(position, 1));
            await server.put({ recipeIngredients: wanted, recipeIngredientsBase: base });
        } else if (wanted.length > 0) {
            // Their hands stay off sugar, which cannot be told apart by name.
            if (nameAt() === 'sugar') return;
            if (what === 'remove') {
                // A step that mentions it gets a plain word.
                wanted.splice(position, 1);
                const without = steps.map(step => step.map((segment): InstructionSegmentCreate => (segment.t === 'text' ? segment
                    : segment.ingredient_index === position ? { t: 'text', v: 'some' }
                        : { ...segment, ingredient_index: segment.ingredient_index - Number(segment.ingredient_index > position) })));
                await server.put({
                    recipeIngredients: wanted, recipeIngredientsBase: base, instructions: without.map(content => ({ content })), instructionsBase
                });
            }
            else if (what === 'substitutes') {
                wanted[position].substitutes = pickSubstitutes(nameAt()).map(substitute => {
                    const [name, qty, unit] = substitute.split(' ');
                    return { substitute_id: CATALOG.findIndex(ingredient => ingredient.name === name) + 1, qty: Number(qty), unit };
                });
            }
            else wanted[position].qty = pick(QTYS);
            if (what !== 'remove') await server.put({ recipeIngredients: wanted, recipeIngredientsBase: base });
        }
        const after = await stored();
        if (stepsText(before) !== stepsText(after)) { theirs.add('steps'); everTheirs.add('steps'); }
        const changed = CATALOG.map(({ name }) => name).filter(name => at(before.lines, name) !== at(after.lines, name));
        if (before.title !== after.title || before.kind !== after.kind || before.order.join() !== after.order.join()) changed.push(what);
        for (const name of changed) { theirs.add(name); everTheirs.add(name); }
        log.push(`other device: ${what} -> ${JSON.stringify(after)}`);
    };

    const edit = async (takeBack = false) => {
        const what = pick(['amount', 'amount', 'amount', 'substitutes', 'substitutes', 'add', 'remove', 'move', 'title', 'kind',
            'step', 'step', 'step', 'mention', 'mention', 'step amount', 'step move', 'step split', 'step add', 'step out', 'keys', 'keys', 'keys', 'keys']);
        const row = rows().length > 0 ? pick(rows()) : null;
        const save = lost.at(-1);
        if (save && takeBack && row && chance(0.4)) {
            const direction = pick(['up', 'up', 'down']);
            const steps = pick([1, 2]);
            for (let step = 0; step < steps; step += 1) click(document.getElementById(`${row.querySelector('button')!.id}-${direction}`)!);
            await settle();
            log.push(`edit move ${direction} ${steps}: ${JSON.stringify(screen())}`);
            return;
        }
        if (save && takeBack && chance(0.4) && button('Add step')) {
            // The steps as they were before that save, rewritten where they differ.
            const old = save.read.steps ?? [];
            while (stepRows().length > old.length) {
                click(button(/^Remove step/, (openStep(stepRows().at(-1)!), stepRows().at(-1)!)));
                const question = document.querySelector('[role=alertdialog]');
                if (question) click(button('Remove', question));
            }
            while (stepRows().length < old.length) click(button('Add step'));
            old.forEach((wanted, index) => { if (stepIn(stepRows()[index]) !== wanted) rewrite(stepRows()[index], wanted); });
            await settle();
            log.push(`edit steps back: ${JSON.stringify(screen())}`);
            return;
        }
        if (save && takeBack) {
            const changed = rows().filter(candidate => at(save.sent.lines, rowName(candidate)) !== at(save.read.lines, rowName(candidate)));
            const candidate = changed.length > 0 ? pick(changed) : null;
            if (candidate) {
                const [amount, ...substitutes] = (save.read.lines?.[rowName(candidate)]?.[0] ?? `${pick(QTYS)} g`).split('/');
                const [qty, unit] = amount.split(' ');
                setAmount(candidate, Number(qty), unit);
                setSubstitutes(candidate, substitutes);
            } else {
                fireEvent.change(dialog().querySelector('#title')!, { target: { value: save.read.title } });
                fireEvent.change(dialog().querySelector('#recipe_kind_id')!, { target: { value: save.read.kind } });
            }
            await settle();
            log.push(`edit back: ${JSON.stringify(screen())}`);
            return;
        }
        if (what === 'title') fireEvent.change(dialog().querySelector('#title')!, { target: { value: pick(['Bread', 'Loaf', 'Toast']) } });
        else if (what === 'kind') fireEvent.change(dialog().querySelector('#recipe_kind_id')!, { target: { value: pick([1, 2]) } });
        else if (!button('Add ingredient')) { online = true; click(button('Retry')); await settle(); }
        else if (what === 'add') {
            const name = pick(MINE);
            if (rows().some(candidate => rowName(candidate) === name)) return;
            click(button('Add ingredient'));
            const added = rows().at(-1)!;
            pickOption(added.querySelector('input[role=combobox]')!, name);
            setAmount(added, pick(QTYS), pick(UNITS));
            if (chance(0.3)) setSubstitutes(added, pickSubstitutes(name));
        } else if (what === 'keys') {
            if (stepRows().length > 0) typeInto(pick(stepRows()));
        } else if (what === 'step add') {
            click(button('Add step'));
            write(stepRows().at(-1)!, `${pick(MY_WORDS)} `);
        } else if (what.startsWith('step') || what === 'mention') {
            const step = stepRows().length > 0 ? pick(stepRows()) : null;
            if (!step) return;
            openStep(step);
            const area = step.querySelector('textarea')!;
            const place = Math.floor(random() * (area.value.length + 1));
            area.focus();
            area.setSelectionRange(place, chance(0.3) ? area.value.length : place);
            if (what === 'step') write(step, chance(0.8) ? `${area.value.slice(0, place)}${pick(MY_WORDS)}${area.value.slice(place)}` : `${pick(MY_WORDS)} ${area.value.slice(place)}`);
            else if (what === 'step move') click(step.querySelector(`[id$=${pick(['up', 'down'])}]`)!);
            else if (what === 'step split') click(button(/^Split/, step));
            else if (what === 'step amount') {
                const groups = amountsIn(step);
                if (groups.length > 0) {
                    // Emptied first, as with Backspace; its unit is to stay.
                    const at = Math.floor(random() * groups.length);
                    const unitNow = () => amountsIn(step)[at].querySelector('select')!.value;
                    const unit = unitNow();
                    for (const qty of ['', ...(chance(0.3) ? [] : [String(pick(QTYS))])]) {
                        fireEvent.change(amountsIn(step)[at].querySelector('input')!, { target: { value: qty } });
                    }
                    check(!unit || unitNow() === unit, `typing an amount changed its unit from ${unit} to ${unitNow()}`);
                }
            } else if (what === 'step out') {
                click(button(/^Remove step/, step));
                const question = document.querySelector('[role=alertdialog]');
                if (question) click(button('Remove', question));
            } else {
                const options = [...openMentions(step).querySelectorAll('button')];
                if (options.length > 0) click(pick(options));
            }
        } else if (!row) return;
        else if (what === 'substitutes') setSubstitutes(row, pickSubstitutes(rowName(row)));
        else if (what === 'amount') setAmount(row, pick(QTYS), chance(0.8) ? 'g' : 'cup');
        else if (what === 'move') click(row.querySelector(`[id$=${pick(['up', 'down'])}]`)!);
        else {
            openRow(row);
            click(button(/^Remove (?!the substitute)/, row));
            const question = document.querySelector('[role=alertdialog]');
            if (question) click(button('Remove', question));
        }
        await settle();
        log.push(`edit ${what}: ${JSON.stringify(screen())}`);
    };

    await settle();
    for (let step = 0; step < 14 && !closed; step += 1) {
        if (late.length > 0 && chance(0.25)) {
            await late.shift()!.store().catch(() => undefined);
            log.push(`a late save arrives -> ${JSON.stringify(await stored())}`);
        }
        if (lost.length > 0 && chance(0.5)) {
            // Take back what a save without an answer changed and save again: where most can go wrong.
            await edit(true);
            if (late.length > 0 && chance(0.4)) {
                await late.shift()!.store().catch(() => undefined);
                log.push(`a late save arrives -> ${JSON.stringify(await stored())}`);
            }
            answer = 'ok';
            online = true;
            await save();
            continue;
        }
        const roll = random();
        if (roll < 0.45) await edit();
        else if (roll < 0.6) await otherDevice();
        else if (roll < 0.65) await cancel();
        else {
            answer = pick(['ok', 'lost', 'late', 'late', 'late', 'never sent', 'sent twice']);
            online = chance(0.6);
            await save();
        }
    }
    // With the connection back, saving ends it.
    answer = 'ok';
    online = true;
    for (let tries = 0; tries < 6 && !closed; tries += 1) await save();
    check(closed, 'saving never ended');
};

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined); });

it('stores what the screen shows and says only what is true, whatever happens to the answers', async () => {
    const failures: string[] = [];
    for (let seed = FIRST_SEED; seed < FIRST_SEED + ROUNDS; seed += 1) {
        try {
            await playRound(seed);
        } catch (error) {
            if (!COUNT) throw error;
            failures.push(String((error as Error).message));
        } finally {
            cleanup();
        }
    }
    if (COUNT) {
        const kinds = new Map<string, number>();
        for (const failure of failures) {
            const kind = failure.split('\n')[0].replace(/^seed \d+: /, '').replace(/"[^"]*"/g, '…');
            kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
        }
        process.stdout.write(`${failures.length} of ${ROUNDS} rounds failed\n${[...kinds].map(([kind, count]) => `${count}  ${kind}`).join('\n')}\n`);
    }
    expect(failures).toEqual([]);
}, 60_000 + ROUNDS * 1000);
