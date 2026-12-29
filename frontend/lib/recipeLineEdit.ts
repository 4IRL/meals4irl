import { ingredientLineUnitOptions } from '@/assets/constants';
import { formatQtyUnit } from '@/lib/format';
import { catalogMatches, ingredientText, lineAmountError, parseAmount, ReviewIngredient, toReviewIngredient } from '@/lib/recipeDraft';
import type { RecipeIngredient, RecipeInstruction, RecipeLineBase, RecipeLineUpdate } from '@/types/MealPlanTypes';

// The state behind the ingredient lines of the recipe edit modal (F38). The backend saves the
// difference between the lines as shown (`base`) and as edited, so an untouched field always goes
// back exactly as it was stored, whatever the form displays.

export interface EditLine {
    key: number;
    // The line as last read from the backend; null for one added here.
    stored: RecipeIngredient | null;
    ingredient: ReviewIngredient | null;
    qty: string;
    unit: string;
    modifiers: string;
    // What another device did to a line that is also changed here.
    notice: string | null;
}

export interface LineEdit {
    base: RecipeIngredient[];
    lines: EditLine[];
    nextKey: number;
}

// Same limit as the backend's MAX_LINE_QTY.
const MAX_QTY = 1_000_000;

const qtyText = (qty: number | null | undefined): string => {
    if (qty == null) return '';
    const short = Number(qty.toFixed(3));
    return String(short === 0 ? qty : short);
};

const fromStored = (stored: RecipeIngredient, key: number, notice: string | null = null): EditLine => ({
    key,
    stored,
    ingredient: toReviewIngredient(stored.ingredient),
    qty: qtyText(stored.qty),
    unit: stored.unit ?? '',
    modifiers: stored.modifiers ?? '',
    notice
});

export const startLineEdit = (stored: RecipeIngredient[]): LineEdit => ({
    base: stored,
    lines: stored.map((line, key) => fromStored(line, key)),
    nextKey: stored.length
});

const toBase = ({ id, ingredient_id, qty, unit, modifiers }: RecipeIngredient): RecipeLineBase => ({
    id, ingredient_id, qty: qty ?? null, unit: unit ?? null, modifiers: modifiers ?? null
});

// --- One line --------------------------------------------------------------------

const amountTouched = ({ stored, qty, unit }: EditLine): boolean =>
    !stored || qty.trim() !== qtyText(stored.qty) || unit !== (stored.unit ?? '');

/** What the line saves. Call only when `lineError` is null. */
const toUpdate = (line: EditLine): RecipeLineUpdate => {
    const { stored, ingredient } = line;
    if (!ingredient) throw new Error('The line has no ingredient.');
    const qty = stored && line.qty.trim() === qtyText(stored.qty) ? stored.qty ?? null : parseAmount(line.qty);
    const modifiers = stored && line.modifiers === (stored.modifiers ?? '')
        ? stored.modifiers ?? null
        : line.modifiers.trim() || null;
    return {
        ...(stored && { id: stored.id }),
        ...(ingredient.id === null
            ? { newIngredient: { name: ingredient.name, qualifiers: ingredient.qualifiers } }
            : { ingredient_id: ingredient.id }),
        qty,
        // A unit means nothing without an amount.
        unit: stored && !amountTouched(line) ? stored.unit ?? null : qty === null ? null : line.unit || null,
        modifiers
    };
};

const sameAsStored = (update: RecipeLineUpdate, stored: RecipeIngredient): boolean =>
    ('ingredient_id' in update
        ? update.ingredient_id === stored.ingredient_id
        : catalogMatches([stored.ingredient], update.newIngredient.name, update.newIngredient.qualifiers).length > 0)
    && update.qty === (stored.qty ?? null)
    && update.unit === (stored.unit ?? null)
    && update.modifiers === (stored.modifiers ?? null);

export const lineError = (line: EditLine): string | null => {
    if (!line.ingredient) return 'Choose an ingredient, or remove this line.';
    if (!amountTouched(line)) return null;
    return lineAmountError(line)
        ?? ((parseAmount(line.qty) ?? 0) > MAX_QTY ? `Enter at most ${MAX_QTY.toLocaleString('en-US')}.` : null);
};

/** The line has something to save; one just added and still blank does not. */
export const isLineChanged = (line: EditLine): boolean => {
    const { stored, ingredient } = line;
    if (!stored) return Boolean(ingredient || line.qty.trim() || line.unit || line.modifiers.trim());
    return lineError(line) !== null || !sameAsStored(toUpdate(line), stored);
};

export const editedLineName = (line: EditLine): string =>
    line.ingredient ? ingredientText(line.ingredient) : 'New ingredient';

const amountAndName = (qty: string, unit: string, name: string): string =>
    [qty && (unit ? formatQtyUnit(qty, unit) : qty), name].filter(Boolean).join(' ');

export const lineText = (line: EditLine): string =>
    amountAndName(line.qty.trim(), line.unit, editedLineName(line));

/**
 * The units to offer: the known ones and, for an old line, the free text it was stored with. A
 * stored `x` stands in for `ea`, which is shown as `x` too.
 */
export const lineUnits = ({ stored, unit: chosen }: EditLine): readonly string[] => {
    const own = stored ? stored.unit : chosen;
    if (own === 'x') return ingredientLineUnitOptions.map(unit => (unit === 'ea' ? own : unit));
    return !own || ingredientLineUnitOptions.some(unit => unit === own)
        ? ingredientLineUnitOptions
        : [own, ...ingredientLineUnitOptions];
};

// --- The list --------------------------------------------------------------------

export const editLine = (
    edit: LineEdit,
    key: number,
    patch: Partial<Pick<EditLine, 'ingredient' | 'qty' | 'unit' | 'modifiers'>>
): LineEdit => ({
    ...edit,
    lines: edit.lines.map(line => (line.key === key ? { ...line, ...patch } : line))
});

/** Adds a blank line at the end, under the key `edit.nextKey`. */
export const addLine = (edit: LineEdit): LineEdit => ({
    ...edit,
    nextKey: edit.nextKey + 1,
    lines: [...edit.lines, {
        key: edit.nextKey, stored: null, ingredient: null, qty: '', unit: '', modifiers: '', notice: null
    }]
});

export const removeLine = (edit: LineEdit, key: number): LineEdit => ({
    ...edit,
    lines: edit.lines.filter(line => line.key !== key)
});

export const moveLine = (edit: LineEdit, key: number, by: -1 | 1): LineEdit => {
    const from = edit.lines.findIndex(line => line.key === key);
    const to = from + by;
    if (from === -1 || to < 0 || to >= edit.lines.length) return edit;
    const lines = [...edit.lines];
    [lines[from], lines[to]] = [lines[to], lines[from]];
    return { ...edit, lines };
};

const keptIds = (edit: LineEdit): number[] => edit.lines.flatMap(({ stored }) => (stored ? [stored.id] : []));

export const isEdited = (edit: LineEdit): boolean => {
    const ids = keptIds(edit);
    return edit.lines.some(isLineChanged)
        || ids.length !== edit.base.length
        || ids.some((id, index) => id !== edit.base[index].id);
};

/** The `PUT /recipe/{id}` fields that save the lines; none when nothing changed. */
export const toLineSave = (
    edit: LineEdit
): { recipeIngredients: RecipeLineUpdate[]; recipeIngredientsBase: RecipeLineBase[] } | null =>
    isEdited(edit)
        ? { recipeIngredients: edit.lines.map(toUpdate), recipeIngredientsBase: edit.base.map(toBase) }
        : null;

// --- What changed elsewhere ------------------------------------------------------

/** `lead`, plus each item only `other` has, right after the one it follows there. */
const mergeOrder = (lead: EditLine[], other: EditLine[]): EditLine[] => {
    const merged = [...lead];
    other.forEach((line, index) => {
        if (merged.some(({ key }) => key === line.key)) return;
        const previous = index === 0 ? -1 : merged.findIndex(({ key }) => key === other[index - 1].key);
        merged.splice(previous + 1, 0, line);
    });
    return merged;
};

/**
 * Carries the edits over to the lines as they are stored now. Lines not edited here take their
 * stored values. An edit to a line someone else also changed is kept and explained in its `notice`,
 * so that saving again replaces theirs knowingly.
 *
 * `sent` is a save that got no answer: a new line it did store is recognised, not added twice.
 */
export const mergeLatest = (edit: LineEdit, latest: RecipeIngredient[], sent: LineEdit | null = null): LineEdit => {
    const shown = new Map(edit.base.map(line => [line.id, line]));
    const current = new Map(latest.map(line => [line.id, line]));
    let unclaimed = latest.filter(({ id }) => !shown.has(id));
    let { nextKey } = edit;

    // The new lines the unanswered save stored, by key. One can carry the id of a line shown here that
    // another device removed, because SQLite reuses ids: its values then differ from the shown ones.
    const saved = new Map<number, RecipeIngredient>();
    for (const line of sent?.lines ?? []) {
        if (line.stored) continue;
        const wasSent = (candidate: RecipeIngredient) => sameAsStored(toUpdate(line), candidate);
        const found = unclaimed.find(wasSent) ?? [...current.values()].find(candidate => {
            const before = shown.get(candidate.id);
            const kept = sent?.lines.find(({ stored }) => stored?.id === candidate.id);
            return before && !sameAsStored(toBase(before), candidate)
                && !(kept && sameAsStored(toUpdate(kept), candidate)) && wasSent(candidate);
        });
        if (!found) continue;
        saved.set(line.key, found);
        unclaimed = unclaimed.filter(candidate => candidate !== found);
        if (shown.has(found.id)) current.delete(found.id);
    }

    const mine = edit.lines.flatMap((line): EditLine[] => {
        if (!line.stored) {
            const found = saved.get(line.key);
            // Under a shown id it is either this line, or the shown one that another device changed to the
            // same while the save was lost. Nothing tells them apart, so the user looks before it counts,
            // unless the shown line was removed here anyway or its own row below speaks for it.
            const before = found && shown.get(found.id);
            const row = before && edit.lines.find(({ stored }) => stored?.id === before.id);
            return [{
                ...line,
                stored: found ?? null,
                notice: before && row && !isLineChanged(row)
                    ? `This is stored, but your “${storedText(before)}” may be missing: another device removed it or changed it to this. Add it again if you need it.`
                    : null
            }];
        }
        const now = current.get(line.stored.id);
        const changedHere = isLineChanged(line);
        if (!now) {
            return changedHere
                ? [{ ...line, stored: null, notice: 'Another device removed this ingredient. Saving adds it back.' }]
                : [];
        }
        if (!changedHere) return [fromStored(now, line.key)];
        const moved = { ...line, stored: now, notice: null };
        if (sameAsStored(toBase(line.stored), now) || !isLineChanged(moved)) return [moved];
        return [{ ...moved, notice: `Another device changed this to “${storedText(now)}”. Saving replaces that with yours.` }];
    });

    const kept = new Set(keptIds(edit));
    const others = [
        ...unclaimed.map(line => fromStored(line, nextKey++)),
        // Removed here, but changed elsewhere since: shown again rather than lost.
        ...edit.base.flatMap(before => {
            const now = current.get(before.id);
            return !now || kept.has(before.id) || sameAsStored(toBase(before), now) ? [] : [
                fromStored(now, nextKey++, 'You removed this, but another device changed it. Remove it again if it should go.')
            ];
        })
    ];

    const byId = new Map([...mine, ...others].flatMap(line => (line.stored ? [[line.stored.id, line]] : [])));
    const theirOrder = latest.flatMap(({ id }) => byId.get(id) ?? []);
    const reordered = keptIds(edit).join() !== edit.base.filter(({ id }) => kept.has(id)).map(({ id }) => id).join();
    return {
        base: latest,
        lines: reordered ? mergeOrder(mine, theirOrder) : mergeOrder(theirOrder, mine),
        nextKey
    };
};

const storedText = (stored: RecipeIngredient): string => {
    const text = lineText(fromStored(stored, 0));
    return stored.modifiers ? `${text}, ${stored.modifiers}` : text;
};

// --- Steps -----------------------------------------------------------------------

export interface StepUse {
    number: number;
    // The step's first words, since the recipe shows its steps without numbers.
    words: string;
    // The step's own amounts of the ingredient; they do not change with the line.
    amounts: string[];
}

const WORDS_LENGTH = 40;

/** The steps that refer to a stored line. */
export const stepsUsing = (steps: RecipeInstruction[], stored: RecipeIngredient[], lineId: number): StepUse[] =>
    steps.flatMap(({ content }, index) => {
        const refs = content.flatMap(segment => (segment.t === 'ref' && segment.ri_id === lineId ? [segment] : []));
        if (refs.length === 0) return [];
        const text = content.map(segment => segment.t === 'text'
            ? segment.v
            : stored.find(({ id }) => id === segment.ri_id)?.ingredient.name ?? '').join('').trim();
        const unit = stored.find(({ id }) => id === lineId)?.unit ?? '';
        return [{
            number: index + 1,
            words: text.length > WORDS_LENGTH ? `${text.slice(0, WORDS_LENGTH).trimEnd()}…` : text,
            amounts: refs.flatMap(ref => (ref.qty == null ? [] : [amountAndName(qtyText(ref.qty), ref.unit ?? unit, '')]))
        }];
    });
