import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { APIError } from '@/api/baseAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { recipesAPI } from '@/api/recipesAPI';
import EditRecipeModal from '@/components/MealPlanner/EditRecipeModal/_EditRecipeModal';
import { FakeRecipeServer } from '@/test-utils/fakeRecipeServer';
import type { Ingredient, Recipe, RecipeIngredient, RecipeLineBase, RecipeUpdate } from '@/types/MealPlanTypes';

// The edit modal under random edits, saves, lost answers, failed reads and another device's changes.
// Whenever it closes or says something, what it did and said is compared with what is stored.
// More rounds by hand: VITE_RANDOM_ROUNDS=3000 npx vitest run randomSaves
const ROUNDS = Number(import.meta.env.VITE_RANDOM_ROUNDS ?? 60);
const FIRST_SEED = Number(import.meta.env.VITE_RANDOM_SEED ?? 1);
// Counts failing rounds instead of stopping at the first.
const COUNT = Boolean(import.meta.env.VITE_RANDOM_COUNT);

vi.mock('@/api/recipesAPI', () => ({ recipesAPI: { getRecipe: vi.fn(), updateRecipe: vi.fn() } }));
vi.mock('@/api/ingredientsAPI', () => ({ ingredientsAPI: { getIngredients: vi.fn() } }));

const CATALOG: Ingredient[] = ['flour', 'salt', 'oil', 'butter', 'egg', 'milk', 'rice', 'sugar']
    .map((name, index) => ({ id: index + 1, name }));
// The other device adds milk and rice, this one butter and egg, and both add sugar: only sugar can be
// one line or two when both add the same.
const MINE = ['butter', 'egg', 'sugar'];
const THEIRS = ['milk', 'rice', 'sugar'];
const QTYS = [1, 5, 6];
// No unit word: the screen puts those in the plural (F52).
const UNITS = ['g', 'tbsp'];
const KINDS = [{ id: 1, name: 'Baking', color: '#3366ff' }, { id: 2, name: 'Fish', color: '#33ff66' }];

type Lines = Record<string, string[]>;
type Shown = { title: string; kind: number; lines: Lines | null; order: string[] };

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
const stateOf = (recipe: Recipe): Shown => {
    const list = (recipe.recipeIngredients ?? []).map(({ qty, unit, ingredient, substitutes = [] }) => ({
        name: ingredient.name, amount: amountOf(qty, unit, substitutes.map(({ ingredient, qty, unit }) => `${ingredient.name} ${qty} ${unit}`))
    }));
    return { title: recipe.title, kind: recipe.recipe_kind_id, lines: linesOf(list), order: list.map(({ name }) => name) };
};
// The order the first has the lines in that both have; an ingredient that is there twice says nothing.
const common = (first: Shown, second: Shown): string => {
    const once = ({ order }: Shown) => order.filter(name => order.indexOf(name) === order.lastIndexOf(name));
    return once(first).filter(name => once(second).includes(name)).join();
};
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
    const server = new FakeRecipeServer({ id: 5, title: 'Bread', recipe_kind_id: 1, abbreviation: null, lastAssigned: '2026-09-01' }, CATALOG);
    await server.put({
        recipeIngredients: [1, 2, 3].map(ingredient_id => ({ ingredient_id, qty: 1, unit: 'g', modifiers: null })),
        recipeIngredientsBase: []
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
    let online = true;
    let puts = 0;
    let lastPutStored = false;
    let closed = false;
    let given: Recipe | null = null;

    vi.mocked(ingredientsAPI.getIngredients).mockResolvedValue(CATALOG);
    vi.mocked(recipesAPI.getRecipe).mockImplementation(async () => {
        if (!online) throw new Error('offline');
        const recipe = await server.read();
        read = stateOf(recipe);
        unread = null;
        lost = lost.filter(({ done }) => !done);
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
            order: list ? list.map(({ name }) => name) : read.order
        };
        const saving = { sent, read, done: false };
        const store = async () => {
            saving.done = true;
            return server.put(body);
        };
        if (answer === 'never sent' || answer === 'late') {
            if (answer === 'late') late.push({ body, store });
        } else {
            const saved = await store();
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
    const screen = (): Shown => {
        const list = rows().map(row => {
            const [, qty, unit, name] = /^(\d+) (\w+) (\w+)$/.exec(row.querySelector('button span.block')?.textContent ?? '')!;
            return { name, amount: amountOf(qty, unit, substitutesIn(row)) };
        });
        return {
            title: dialog().querySelector<HTMLInputElement>('#title')!.value,
            kind: Number(dialog().querySelector<HTMLSelectElement>('#recipe_kind_id')!.value),
            lines: button('Add ingredient') ? linesOf(list) : null,
            order: list.map(({ name }) => name)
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
        const onlyMine = common(untouchedBefore, known.read) === common(known.read, untouchedBefore);
        if (ordered || onlyMine) check(common(now, before) === common(before, now), 'the order is not the one shown');
        else check(common(now, untouchedBefore) === common(untouchedBefore, now), 'their order is gone');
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
            || isOrderTouched(before)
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
        const position = Math.floor(random() * wanted.length);
        const what = pick(['change', 'change', 'substitutes', 'remove', 'add', 'move', 'title', 'kind']);
        const nameAt = () => CATALOG[base[position].ingredient_id - 1].name;
        if (what === 'title') await server.put({ title: pick(['Bread', 'Loaf', 'Toast']) });
        else if (what === 'kind') await server.put({ recipe_kind_id: pick([1, 2]) });
        else if (what === 'add') {
            const name = pick(THEIRS);
            wanted.push({ ingredient_id: CATALOG.findIndex(ingredient => ingredient.name === name) + 1, qty: pick(QTYS), unit: pick(UNITS), modifiers: null });
            await server.put({ recipeIngredients: wanted, recipeIngredientsBase: base });
        } else if (what === 'move') {
            wanted.push(...wanted.splice(position, 1));
            await server.put({ recipeIngredients: wanted, recipeIngredientsBase: base });
        } else if (wanted.length > 0) {
            // Their hands stay off sugar, which cannot be told apart by name.
            if (nameAt() === 'sugar') return;
            if (what === 'remove') wanted.splice(position, 1);
            else if (what === 'substitutes') {
                wanted[position].substitutes = pickSubstitutes(nameAt()).map(substitute => {
                    const [name, qty, unit] = substitute.split(' ');
                    return { substitute_id: CATALOG.findIndex(ingredient => ingredient.name === name) + 1, qty: Number(qty), unit };
                });
            }
            else wanted[position].qty = pick(QTYS);
            await server.put({ recipeIngredients: wanted, recipeIngredientsBase: base });
        }
        const after = await stored();
        const changed = CATALOG.map(({ name }) => name).filter(name => at(before.lines, name) !== at(after.lines, name));
        if (before.title !== after.title || before.kind !== after.kind || before.order.join() !== after.order.join()) changed.push(what);
        for (const name of changed) { theirs.add(name); everTheirs.add(name); }
        log.push(`other device: ${what} -> ${JSON.stringify(after)}`);
    };

    const edit = async (takeBack = false) => {
        const what = pick(['amount', 'amount', 'amount', 'substitutes', 'substitutes', 'add', 'remove', 'move', 'title', 'kind']);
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
