import { ingredientLineUnitOptions } from '@/assets/constants';
import { formatQtyUnit } from '@/lib/format';
import { catalogMatches, ingredientText, lineAmountError, parseAmount, ReviewIngredient, toReviewIngredient } from '@/lib/recipeDraft';
import type {
    Ingredient, RecipeIngredient, RecipeInstruction, RecipeLineBase, RecipeLineSubstitute, RecipeLineUpdate, RecipeSubstitute
} from '@/types/MealPlanTypes';

// The state behind the ingredient lines of the recipe edit modal (F38). The backend saves the
// difference between the lines as shown (`base`) and as edited, so an untouched field always goes
// back exactly as it was stored, whatever the form displays. A line's substitutes (F37) are one of
// its values, as its amount is: whatever is compared, sent or read again covers them.

export interface EditSubstitute {
    ingredient: Ingredient;
    qty: string;
    unit: string;
}

export interface EditLine {
    key: number;
    // The line as last read from the backend; null for one added here.
    stored: RecipeIngredient | null;
    ingredient: ReviewIngredient | null;
    qty: string;
    unit: string;
    modifiers: string;
    substitutes: EditSubstitute[];
    // What is stored instead of this line, when saving would replace something the user has not seen.
    notice: string | null;
    // Moved here, or another line past it.
    moved: boolean;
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
    substitutes: (stored.substitutes ?? []).map(({ ingredient, qty, unit }) => ({ ingredient, qty: qtyText(qty), unit: unit ?? '' })),
    notice,
    moved: false
});

export const startLineEdit = (stored: RecipeIngredient[]): LineEdit => ({
    base: stored,
    lines: stored.map((line, key) => fromStored(line, key)),
    nextKey: stored.length
});

const withSubstitutes = (substitutes: RecipeLineSubstitute[]) => (substitutes.length > 0 ? { substitutes } : {});

export const toBase = ({ id, ingredient_id, qty, unit, modifiers, substitutes = [] }: RecipeIngredient): RecipeLineBase => ({
    id, ingredient_id, qty: qty ?? null, unit: unit ?? null, modifiers: modifiers ?? null,
    ...withSubstitutes(substitutes.map(({ ingredient, qty, unit }) => ({ substitute_id: ingredient.id, qty: qty ?? null, unit: unit ?? null })))
});

// --- One line --------------------------------------------------------------------

// An amount in the form, a line's or a substitute's, and what it was stored as.
interface EditAmount {
    stored: { qty?: number | null; unit?: string | null } | null;
    qty: string;
    unit: string;
}

const amountTouched = ({ stored, qty, unit }: EditAmount): boolean =>
    !stored || qty.trim() !== qtyText(stored.qty) || unit !== (stored.unit ?? '');

const toAmount = (amount: EditAmount): { qty: number | null; unit: string | null } => {
    const { stored, qty: text, unit } = amount;
    const qty = stored && text.trim() === qtyText(stored.qty) ? stored.qty ?? null : parseAmount(text);
    // A unit means nothing without an amount.
    return { qty, unit: stored && !amountTouched(amount) ? stored.unit ?? null : qty === null ? null : unit || null };
};

const amountError = (amount: EditAmount): string | null => {
    if (!amountTouched(amount)) return null;
    return lineAmountError(amount)
        ?? ((parseAmount(amount.qty) ?? 0) > MAX_QTY ? `Enter at most ${MAX_QTY.toLocaleString('en-US')}.` : null);
};

/** The substitute's amount beside what the line has stored for that ingredient. */
export const substituteAmount = ({ stored }: EditLine, { ingredient, qty, unit }: EditSubstitute): EditAmount => {
    const same = stored?.substitutes?.find((substitute: RecipeSubstitute) => substitute.ingredient.id === ingredient.id);
    return { stored: same ?? null, qty, unit };
};

/** What the line saves. Call only when `lineError` is null. */
const toUpdate = (line: EditLine): RecipeLineUpdate => {
    const { stored, ingredient } = line;
    if (!ingredient) throw new Error('The line has no ingredient.');
    const modifiers = stored && line.modifiers === (stored.modifiers ?? '')
        ? stored.modifiers ?? null
        : line.modifiers.trim() || null;
    return {
        ...(stored && { id: stored.id }),
        ...(ingredient.id === null
            ? { newIngredient: { name: ingredient.name, qualifiers: ingredient.qualifiers } }
            : { ingredient_id: ingredient.id }),
        ...toAmount(line),
        modifiers,
        ...withSubstitutes(line.substitutes.map(substitute =>
            ({ substitute_id: substitute.ingredient.id, ...toAmount(substituteAmount(line, substitute)) })))
    };
};

const substitutesKey = (substitutes: RecipeLineSubstitute[] = []): string =>
    substitutes.map(({ substitute_id, qty, unit }) => JSON.stringify([substitute_id, qty, unit])).sort().join();

const sameAsStored = (update: RecipeLineUpdate, stored: RecipeIngredient): boolean =>
    ('ingredient_id' in update
        ? update.ingredient_id === stored.ingredient_id
        : catalogMatches([stored.ingredient], update.newIngredient.name, update.newIngredient.qualifiers).length > 0)
    && update.qty === (stored.qty ?? null)
    && update.unit === (stored.unit ?? null)
    && update.modifiers === (stored.modifiers ?? null)
    && substitutesKey(update.substitutes) === substitutesKey(toBase(stored).substitutes);

export const substituteError = (line: EditLine, substitute: EditSubstitute): string | null => {
    const { id } = substitute.ingredient;
    const amount = substituteAmount(line, substitute);
    // One stored so already is not this edit's doing.
    if (id === line.ingredient?.id && !(amount.stored && line.stored?.ingredient_id === id)) {
        return 'This is the ingredient of the line itself. Remove it here, or change the line.';
    }
    return amountError(amount);
};

/** What is wrong with the line without its substitutes. */
export const ownLineError = (line: EditLine): string | null =>
    line.ingredient ? amountError(line) : 'Choose an ingredient, or remove this line.';

export const lineError = (line: EditLine): string | null => {
    const own = ownLineError(line);
    if (own) return own;
    const wrong = line.substitutes.find(substitute => substituteError(line, substitute));
    return wrong ? `Substitute ${substituteName(wrong)}: ${substituteError(line, wrong)}` : null;
};

/** The line has something to save; one just added and still blank does not. */
export const isLineChanged = (line: EditLine): boolean => {
    const { stored, ingredient } = line;
    if (!stored) return Boolean(ingredient || line.qty.trim() || line.unit || line.modifiers.trim());
    return lineError(line) !== null || !sameAsStored(toUpdate(line), stored);
};

export const editedLineName = (line: EditLine): string =>
    line.ingredient ? ingredientText(line.ingredient) : 'New ingredient';

export const substituteName = ({ ingredient }: { ingredient: Ingredient }): string => ingredientText(toReviewIngredient(ingredient));

const amountAndName = (qty: string, unit: string, name: string): string =>
    [qty && (unit ? formatQtyUnit(qty, unit) : qty), name].filter(Boolean).join(' ');

export const lineText = (line: EditLine): string =>
    amountAndName(line.qty.trim(), line.unit, editedLineName(line));

/**
 * The units to offer: the known ones and, for an old line, the free text it was stored with. A
 * stored `x` stands in for `ea`, which is shown as `x` too.
 */
export const lineUnits = ({ stored, unit: chosen }: EditAmount): readonly string[] => {
    const own = stored ? stored.unit : chosen;
    if (own === 'x') return ingredientLineUnitOptions.map(unit => (unit === 'ea' ? own : unit));
    return !own || ingredientLineUnitOptions.some(unit => unit === own)
        ? ingredientLineUnitOptions
        : [own, ...ingredientLineUnitOptions];
};

// --- The list --------------------------------------------------------------------

export type LinePatch = Partial<Pick<EditLine, 'ingredient' | 'qty' | 'unit' | 'modifiers' | 'substitutes'>>;

export const editLine = (
    edit: LineEdit,
    key: number,
    patch: LinePatch
): LineEdit => ({
    ...edit,
    lines: edit.lines.map(line => (line.key === key ? { ...line, ...patch } : line))
});

/** Adds a blank line at the end, under the key `edit.nextKey`. */
export const addLine = (edit: LineEdit): LineEdit => ({
    ...edit,
    nextKey: edit.nextKey + 1,
    lines: [...edit.lines, {
        key: edit.nextKey, stored: null, ingredient: null, qty: '', unit: '', modifiers: '', substitutes: [], notice: null, moved: false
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
    [lines[from], lines[to]] = [{ ...lines[to], moved: true }, { ...lines[from], moved: true }];
    return { ...edit, lines };
};

const keptIds = (edit: LineEdit): number[] => edit.lines.flatMap(({ stored }) => (stored ? [stored.id] : []));

const isReordered = (edit: LineEdit): boolean => {
    const ids = keptIds(edit);
    return ids.join() !== edit.base.map(({ id }) => id).filter(id => ids.includes(id)).join();
};

export const isEdited = (edit: LineEdit): boolean =>
    edit.lines.some(isLineChanged) || keptIds(edit).length !== edit.base.length || isReordered(edit);

/** The `PUT /recipe/{id}` fields that save the lines; none when nothing changed. */
export const toLineSave = (
    edit: LineEdit
): { recipeIngredients: RecipeLineUpdate[]; recipeIngredientsBase: RecipeLineBase[] } | null =>
    isEdited(edit)
        ? { recipeIngredients: edit.lines.map(toUpdate), recipeIngredientsBase: edit.base.map(toBase) }
        : null;

// --- Reading the recipe again ------------------------------------------------------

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

const REMOVED_NOTICE = 'This was removed since you opened the recipe. Saving adds it back.';
// A line removed here, or one that got the id of a removed line.
const STILL_STORED_NOTICE = 'This is stored, but was not on this screen. Remove it if it should go.';
const MAYBE_STORED_NOTICE = 'This may be one of the other lines already, stored and then changed. Saving adds it as one more.';

/**
 * Makes `latest`, the lines as stored now, the lines that were shown; the screen stays what is wanted.
 * A line changed on screen, or in one of `sent` (saves that got no answer), keeps what the screen says.
 * Any other takes its stored values. What is stored as it was shown or sent needs no word; anything else
 * that saving would replace gets a `notice`, so nothing is replaced unseen. Only the saves in `out` can
 * have been stored since the last read; what an older one sent, someone else stored.
 */
export const mergeLatest = (edit: LineEdit, latest: RecipeIngredient[], sent: LineEdit[] = [], out = sent): LineEdit => {
    const before = new Map(edit.base.map(line => [line.id, line]));
    const now = new Map(latest.map(line => [line.id, line]));
    const differs = (line: EditLine, stored: RecipeIngredient) => isLineChanged({ ...line, stored });
    const sentAs = (matches: (line: EditLine) => boolean) => sent.flatMap(({ lines }) => lines.filter(matches));
    // Stored as it was neither shown nor changed by a save that was still out.
    const isNews = (stored: RecipeIngredient) => {
        const shown = before.get(stored.id);
        return !(shown && sameAsStored(toBase(shown), stored))
            && !out.some(({ lines }) => lines.some(line =>
                line.stored?.id === stored.id && isLineChanged(line) && !differs(line, stored)));
    };
    let { nextKey } = edit;

    // The new lines `sent` stored, by key.
    const saved = new Map<number, RecipeIngredient>();
    for (const line of sentAs(({ stored }) => !stored)) {
        if (saved.has(line.key) || edit.lines.some(({ key, stored }) => key === line.key && stored)) continue;
        const match = latest.find(candidate =>
            !before.has(candidate.id) && ![...saved.values()].includes(candidate) && !differs(line, candidate));
        if (match) saved.set(line.key, match);
    }

    const mine = edit.lines.flatMap((line): EditLine[] => {
        const asSent = sentAs(({ key }) => key === line.key);
        const stored = line.stored ? now.get(line.stored.id) : saved.get(line.key);
        if (!line.stored && !stored) {
            // It may be stored after all: changed by someone since, or under a shown id, as SQLite reuses
            // ids. Nothing tells, so if there is any line it could be, the user looks before it is added.
            const maybe = asSent.length > 0 && latest.some(candidate => isNews(candidate) && ![...saved.values()].includes(candidate));
            return [{ ...line, notice: maybe ? MAYBE_STORED_NOTICE : null }];
        }
        if (line.stored && !isLineChanged(line) && !asSent.some(isLineChanged)) {
            return stored ? [fromStored(stored, line.key)] : [];
        }
        if (!stored) return [{ ...line, stored: null, notice: REMOVED_NOTICE }];
        return [{
            ...line,
            stored,
            notice: isNews(stored) && differs(line, stored)
                ? `Stored now: “${storedText(stored, line)}”. Saving replaces that with this.`
                : null
        }];
    });

    const onScreen = new Set([...edit.lines, ...mine].flatMap(({ stored }) => (stored ? [stored.id] : [])));
    // A new line that was sent, removed here since and not found stored: any line added may be it, changed.
    const untraced = sentAs(({ key, stored }) => !stored && !saved.has(key) && !edit.lines.some(line => line.key === key)).length > 0;
    // Lines added elsewhere, and lines removed here that turn out to be stored as news.
    const others = latest
        .filter(stored => !onScreen.has(stored.id) && isNews(stored))
        .map(stored => fromStored(stored, nextKey++,
            untraced || before.has(stored.id) || [...saved.values()].includes(stored) ? STILL_STORED_NOTICE : null));

    const byId = new Map([...mine, ...others].flatMap(line => (line.stored ? [[line.stored.id, line]] : [])));
    const theirOrder = latest.flatMap(({ id }) => byId.get(id) ?? []);
    // A new line had no stored place to compare with until now, so whether it was moved is remembered.
    const moved = [edit, ...out].some(isReordered) || edit.lines.some(line => line.moved && saved.has(line.key));
    const merged = moved ? mergeOrder(mine, theirOrder) : mergeOrder(theirOrder, mine);
    return { base: latest, lines: merged, nextKey };
};

/** What is stored, in words; its substitutes only where it or the line on screen has any. */
const storedText = (stored: RecipeIngredient, line: EditLine): string => {
    const now = fromStored(stored, 0);
    const substitutes = now.substitutes.map(substitute => amountAndName(substitute.qty, substitute.unit, substituteName(substitute)));
    return [
        lineText(now),
        ...(stored.modifiers ? [stored.modifiers] : []),
        ...(substitutes.length > 0 ? [`or ${substitutes.join(' or ')}`] : line.substitutes.length > 0 ? ['no substitutes'] : [])
    ].join(', ');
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
