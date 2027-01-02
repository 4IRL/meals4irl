import {
    Ingredient,
    IngredientLineUnit,
    IngredientCreate,
    InstructionSegmentCreate,
    RecipeCreateWithNested
} from '@/types/MealPlanTypes';
import type {
    DraftIngredientLine,
    DraftInstruction,
    DraftMeasure,
    DraftOffer,
    DraftWarning,
    DraftWarningCode,
    RecipeDraft
} from '@/types/RecipeDraftTypes';
import { massUnitsWithoutX } from '@/assets/constants';
import { formatQtyUnit, unitAfter } from '@/lib/format';

// The state behind the draft review screen (F24) and its save mapping. The rules are
// docs/recipe-format.md §5 and §6. Lines and steps are found by a `key` (their index in the
// draft), so removing one never re-indexes a ref; positions are worked out on save.

type UnitFamily = 'mass' | 'volume' | 'count';
const familyOf = (unit: string): UnitFamily =>
    unit === 'ea' ? 'count' : massUnitsWithoutX.some(mass => mass === unit) ? 'mass' : 'volume';

/** Whether the app can show an amount of this ingredient in the other unit: a density links mass to
 *  volume or to a count, never a count to a volume (backend `services/unit_conversion.py`). */
export const canConvert = (ingredient: Ingredient, first: string, second: string): boolean => {
    const families = [familyOf(first), familyOf(second)];
    if (families[0] === families[1]) return true;
    const { density, massUnit, volumeUnit } = ingredient;
    return Boolean(density && massUnit && volumeUnit)
        && families.includes('mass') && families.includes(familyOf(volumeUnit ?? ''));
};

/** The ingredient a line is matched to. `id` null: it is created when the recipe is saved. */
export interface ReviewIngredient {
    id: number | null;
    name: string;
    qualifiers: string[];
}

export interface ReviewLine {
    key: number;
    draft: DraftIngredientLine;
    // As written in the source. A qualifier the matched ingredient lacks is kept in the prep note.
    qualifiers: string[];
    ingredient: ReviewIngredient | null;
    // Set while `ingredient` is the parser's offer: the line fits it only with words set aside, so it
    // blocks saving until confirmed. Null once the user changes the match.
    offer: DraftOffer | null;
    offerConfirmed: boolean;
    modifiers: string;
    qty: string;
    unit: IngredientLineUnit | '';
    // Which of the source's two amounts is stored; meaningless without `draft.alt`.
    useAlt: boolean;
    amountConfirmed: boolean;
}

export type ReviewText = { t: 'text'; key: number; v: string };

export interface ReviewRef {
    t: 'ref';
    key: number;
    lineKey: number;
    // Stands for the line's whole amount; `qty` and `unit` are then unused.
    whole: boolean;
    qty: string;
    unit: IngredientLineUnit | '';
    // The amount the step itself gave, as the parser read it.
    source: { qty: number; unit: IngredientLineUnit } | null;
    // What the step said, for the user: the source amount, or the whole words a link replaced.
    written: string | null;
    confirmed: boolean;
}

export type ReviewSegment = ReviewText | ReviewRef;

export interface ReviewStep {
    key: number;
    draft: DraftInstruction;
    content: ReviewSegment[];
}

export type FlagPlace = { kind: 'line' | 'step'; key: number } | { kind: 'recipe' };

export interface UnlinkedMention {
    mention: string;
    lineKeys: number[];
    // The warning gives only the ingredient's name, not the amount written before it.
    nameOnly: boolean;
    // The step has these words more than once, so which ones the warning means is unknown.
    repeated: boolean;
}

/** A draft warning the user has to confirm. */
export interface ReviewFlag {
    key: number;
    code: DraftWarningCode;
    message: string;
    place: FlagPlace;
    confirmed: boolean;
    // The words in the step the warning is about and the lines they could mean, when it is about
    // an amount that was left as plain text.
    unlinked: UnlinkedMention | null;
}

/** A source link that lost its tracking parameters. `key` is its index in the draft's sources. */
export interface ReviewLink {
    key: number;
    url: string;
    originalUrl: string;
    isVideo: boolean;
    // The user put the link back as it was written.
    useOriginal: boolean;
    confirmed: boolean;
}

export interface ReviewState {
    draft: RecipeDraft;
    links: ReviewLink[];
    title: string;
    abbreviation: string;
    recipeKindId: number | null;
    notes: string;
    lines: ReviewLine[];
    steps: ReviewStep[];
    flags: ReviewFlag[];
    nextKey: number;
}

// --- Amounts ---------------------------------------------------------------------

const UNICODE_FRACTIONS: Record<string, string> = {
    '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅛': '1/8'
};

/** "1.5", "1/2", "1 1/2" or "1½" as a positive number; null for a blank; NaN for anything else. */
export const parseAmount = (text: string): number | null => {
    const plain = text.replace(/[½⅓⅔¼¾⅛]/g, fraction => ` ${UNICODE_FRACTIONS[fraction]} `).trim();
    if (plain === '') return null;
    const match = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(plain);
    const amount = match
        ? Number(match[1] ?? 0) + Number(match[2]) / Number(match[3])
        : /^(?:\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : NaN;
    return Number.isFinite(amount) && amount > 0 ? amount : NaN;
};

const roundAmount = (amount: number): number =>
    Number(amount < 0.1 ? amount.toPrecision(2) : amount.toFixed(2));

const amountText = (qty: number | null, unit: string | null): string => {
    if (qty === null) return '';
    if (!unit) return String(qty);
    return formatQtyUnit(qty, unit);
};

export const measureText = ({ qty, qtyMax, unit }: Pick<DraftMeasure, 'qty' | 'qtyMax' | 'unit'>): string =>
    qtyMax === null || qty === null
        ? amountText(qty, unit)
        : formatQtyUnit(`${qty}–${qtyMax}`, unit ?? 'ea');

export const lineAmountText = (line: ReviewLine): string => {
    const qty = parseAmount(line.qty);
    return qty === null || Number.isNaN(qty) ? line.qty.trim() : amountText(qty, line.unit);
};

const storedMeasure = (line: DraftIngredientLine, useAlt: boolean): DraftMeasure =>
    useAlt && line.alt ? line.alt : line;

export const draftMeasures = (line: DraftIngredientLine): { primary: string; alt: string } => ({
    primary: measureText(line),
    alt: line.alt ? measureText(line.alt) : ''
});

// The step's own amount in the measure the line stores. The source gives the line twice
// ("180g" = "1 1/2 cups"), so those two amounts convert any step amount between them.
const refAmountFor = (
    source: { qty: number; unit: IngredientLineUnit },
    line: DraftIngredientLine,
    useAlt: boolean
): Pick<ReviewRef, 'whole' | 'qty' | 'unit'> => {
    const target = storedMeasure(line, useAlt);
    if (source.unit === target.unit) return { whole: false, qty: String(source.qty), unit: source.unit };
    const other = storedMeasure(line, !useAlt);
    if (source.unit !== other.unit || !other.qty || !target.qty || !target.unit) {
        return { whole: false, qty: String(source.qty), unit: source.unit };
    }
    if (source.qty === other.qty && other.qtyMax === null) return { whole: true, qty: '', unit: '' };
    const amount =
        source.qty === other.qty ? target.qty
        : source.qty === other.qtyMax && target.qtyMax !== null ? target.qtyMax
        : roundAmount((source.qty * target.qty) / other.qty);
    return { whole: false, qty: String(amount), unit: target.unit };
};

// --- Building the review ---------------------------------------------------------

// Shown on the line itself, whatever the warnings say (they are capped at 50).
const LINE_STATE_CODES: ReadonlySet<DraftWarningCode> = new Set([
    'UNPARSED_INGREDIENT', 'UNMATCHED_INGREDIENT', 'ALT_MEASURE'
]);

const placeOf = (path: string | null): FlagPlace => {
    const match = /^(recipeIngredients|instructions)\[(\d+)\]$/.exec(path ?? '');
    if (!match) return { kind: 'recipe' };
    return { kind: match[1] === 'instructions' ? 'step' : 'line', key: Number(match[2]) };
};

const LINE_POINTER = /recipeIngredients\[(\d+)\](?= ')/g;

// The two "kept as text" messages of docs/recipe-format.md §4.
const unlinkedMention = ({ code, message }: DraftWarning): Omit<UnlinkedMention, 'repeated'> | null => {
    const match = code === 'REF_UNIT_MISMATCH'
        ? /^No line accepts the unit of '(.+?)'; it names (.*)$/s.exec(message)
        : code === 'REF_NAME_PARTIAL' ? /^Step names '(.+?)', which could be (.*)$/s.exec(message) : null;
    if (!match) return null;
    const lineKeys = [...new Set([...match[2].matchAll(LINE_POINTER)].map(pointer => Number(pointer[1])))];
    return { mention: match[1], lineKeys, nameOnly: code === 'REF_NAME_PARTIAL' };
};

/** The warning in the user's terms: "ingredient 3" (its number on screen) for "recipeIngredients[2]". */
export const flagMessage = (state: ReviewState, { message }: ReviewFlag): string =>
    message.replace(LINE_POINTER, (_pointer, index: string) => {
        const position = state.lines.findIndex(line => line.key === Number(index));
        return position === -1 ? 'removed ingredient' : `ingredient ${position + 1}`;
    });

/** Why the parser could not match the line, in its own words; null when it did not say. */
export const unmatchedReason = (state: ReviewState, lineKey: number): string | null =>
    state.draft.warnings.find(({ code, path }) =>
        code === 'UNMATCHED_INGREDIENT' && path === `recipeIngredients[${lineKey}]`)?.message ?? null;

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The whole link in a text, not the start of a longer one.
const linkPattern = (url: string): RegExp =>
    new RegExp(`${escapeRegExp(url)}(?=[.,;:!?)]*(?:[\\s<>"]|$))`, 'g');

// The notes are where a link is stored, so the one written there follows the review's choice.
const swapInNotes = (notes: string, from: string, to: string): string => notes.replace(linkPattern(from), () => to);

export const startReview = (draft: RecipeDraft): ReviewState => {
    let nextKey = 0;
    const newKey = () => nextKey++;
    const lines = draft.recipeIngredients.map((line, index): ReviewLine => ({
        key: index,
        draft: line,
        qualifiers: (line.offer ?? line).qualifiers,
        ingredient: line.offer
            ? { id: line.offer.ingredientId, name: line.offer.name, qualifiers: line.offer.qualifiers }
            : line.ingredientId === null
                ? null
                : { id: line.ingredientId, name: line.name, qualifiers: line.qualifiers },
        offer: line.offer,
        offerConfirmed: false,
        modifiers: (line.offer ?? line).modifiers ?? '',
        qty: line.qty === null ? '' : String(line.qty),
        unit: line.unit ?? '',
        useAlt: false,
        amountConfirmed: line.alt === null
    }));
    const steps = draft.instructions.map((step, index): ReviewStep => ({
        key: index,
        draft: step,
        content: step.content.map((segment): ReviewSegment => {
            if (segment.t === 'text') return { t: 'text', key: newKey(), v: segment.v };
            const line = draft.recipeIngredients[segment.ingredientIndex];
            const source = segment.qty !== null && segment.unit !== null
                ? { qty: segment.qty, unit: segment.unit }
                : null;
            return {
                t: 'ref',
                key: newKey(),
                lineKey: segment.ingredientIndex,
                ...(source ? refAmountFor(source, line, false) : { whole: true, qty: '', unit: '' as const }),
                source,
                written: source ? amountText(source.qty, source.unit) : null,
                confirmed: source === null
            };
        })
    }));
    const unread = draft.recipeIngredients.flatMap((line, index): Omit<ReviewFlag, 'key'>[] => line.parsed ? [] : [{
        code: 'UNPARSED_INGREDIENT',
        message: 'This line could not be read. Set its ingredient and amount, or remove it.',
        place: { kind: 'line', key: index },
        confirmed: false,
        unlinked: null
    }]);
    const secondAmounts = draft.recipeIngredients.flatMap((line, index): Omit<ReviewFlag, 'key'>[] => line.extraAmount === null ? [] : [{
        code: 'ALT_MEASURE',
        message: `This line has a second amount: “${line.extraAmount}”. Check the amount below.`,
        place: { kind: 'line', key: index },
        confirmed: false,
        unlinked: null
    }]);
    const warned = draft.warnings
        .filter(warning => !LINE_STATE_CODES.has(warning.code))
        .map((warning): Omit<ReviewFlag, 'key'> => {
            const place = placeOf(warning.path);
            const mention = unlinkedMention(warning);
            const step = place.kind === 'step' ? steps.find(({ key }) => key === place.key) : undefined;
            return {
                code: warning.code,
                message: warning.message,
                place,
                confirmed: false,
                unlinked: mention && { ...mention, repeated: step !== undefined && findMentions(step, mention).length > 1 }
            };
        });
    const links = draft.sources.flatMap(({ kind, url, originalUrl }, index): ReviewLink[] =>
        url && originalUrl
            ? [{ key: index, url, originalUrl, isVideo: kind === 'video', useOriginal: false, confirmed: false }]
            : []);
    return {
        draft,
        links,
        title: draft.title ?? '',
        abbreviation: '',
        recipeKindId: draft.recipeKindId,
        notes: links.reduce((notes, link) => swapInNotes(notes, link.originalUrl, link.url), draft.notes ?? ''),
        lines,
        steps,
        flags: [...unread, ...secondAmounts, ...warned].map(flag => ({ ...flag, key: newKey() })),
        nextKey
    };
};

// --- Links -----------------------------------------------------------------------

export const linkUrl = (link: ReviewLink): string => (link.useOriginal ? link.originalUrl : link.url);

const patchLink = (state: ReviewState, key: number, patch: Partial<ReviewLink>): ReviewState => ({
    ...state,
    links: state.links.map(link => (link.key === key ? { ...link, ...patch } : link))
});

export const confirmLink = (state: ReviewState, key: number, confirmed: boolean): ReviewState =>
    patchLink(state, key, { confirmed });

/** Puts the link back as it was written, or shortens it again. */
export const setLinkOriginal = (state: ReviewState, key: number, useOriginal: boolean): ReviewState => {
    const link = state.links.find(candidate => candidate.key === key);
    if (!link || link.useOriginal === useOriginal) return state;
    const next = { ...link, useOriginal };
    return {
        ...patchLink(state, key, { useOriginal, confirmed: false }),
        notes: swapInNotes(state.notes, linkUrl(link), linkUrl(next))
    };
};

// --- Lines -----------------------------------------------------------------------

export const ingredientText = ({ name, qualifiers }: { name: string; qualifiers: string[] }): string =>
    [name, ...qualifiers].join(', ');

export const lineName = (line: ReviewLine): string =>
    line.ingredient
        ? ingredientText(line.ingredient)
        : ingredientText({ name: line.draft.name, qualifiers: line.qualifiers });

const patchLine = (state: ReviewState, key: number, patch: Partial<ReviewLine>): ReviewState => ({
    ...state,
    lines: state.lines.map(line => (line.key === key ? { ...line, ...patch } : line))
});

export const editLine = (
    state: ReviewState,
    key: number,
    patch: Partial<Pick<ReviewLine, 'qty' | 'unit' | 'modifiers' | 'amountConfirmed' | 'offerConfirmed'>>
): ReviewState => patchLine(state, key, patch);

const sameText = (first: string, second: string): boolean =>
    first.trim().toLowerCase() === second.trim().toLowerCase();

const words = (text: string): string => text.trim().toLowerCase().split(/\s+/).join(' ');

const qualifierKey = (qualifiers: string[] | null | undefined): string =>
    JSON.stringify([...new Set((qualifiers ?? []).map(qualifier => qualifier.trim().toLowerCase()))].sort());

/** Catalog rows with this name and qualifier set, compared as the parser does (spec §3). */
export const catalogMatches = (catalog: Ingredient[], name: string, qualifiers: string[]): Ingredient[] =>
    catalog.filter(ingredient =>
        words(ingredient.name) === words(name) && qualifierKey(ingredient.qualifiers) === qualifierKey(qualifiers));

export const toReviewIngredient = (ingredient: Ingredient): ReviewIngredient => ({
    id: ingredient.id,
    name: ingredient.name,
    qualifiers: ingredient.qualifiers ?? []
});

/** Written qualifiers the matched ingredient lacks (a brand, a size). They go to the prep note. */
export const extraQualifiers = (line: ReviewLine): string[] =>
    line.ingredient
        ? line.qualifiers.filter(written => !line.ingredient?.qualifiers.some(known => sameText(known, written)))
        : [];

/**
 * Takes one written qualifier off the line, or moves it to the prep note, then matches the line if
 * exactly one catalog row now fits.
 */
export const dropQualifier = (
    state: ReviewState,
    key: number,
    index: number,
    toModifiers: boolean,
    catalog: Ingredient[]
): ReviewState => {
    const line = state.lines.find(candidate => candidate.key === key);
    if (!line) return state;
    const qualifiers = line.qualifiers.filter((_qualifier, position) => position !== index);
    const matches = line.ingredient ? [] : catalogMatches(catalog, line.draft.name, qualifiers);
    return patchLine(state, key, {
        qualifiers,
        ...(toModifiers && {
            modifiers: [line.modifiers.trim(), line.qualifiers[index]].filter(Boolean).join(', ')
        }),
        ...(matches.length === 1 && { ingredient: toReviewIngredient(matches[0]) })
    });
};

const wordsOf = (text: string): string[] => text.toLowerCase().split(/[\s,;]+/);

/** Matches a line to the ingredient the user picked or planned. */
export const pickIngredient = (state: ReviewState, key: number, ingredient: ReviewIngredient): ReviewState => {
    const line = state.lines.find(candidate => candidate.key === key);
    if (!line) return state;
    // Words set aside for an offer that was turned down go to the prep note, unless they are kept elsewhere.
    const kept = new Set(wordsOf([ingredientText(ingredient), ...line.qualifiers, line.modifiers].join(' ')));
    const lost = (line.draft.offer?.setAside ?? []).filter(phrase => !wordsOf(phrase).every(word => kept.has(word)));
    return patchLine(state, key, {
        ingredient, offer: null, modifiers: [...lost, line.modifiers.trim()].filter(Boolean).join(', ')
    });
};

/** Takes the match off a line. One that was only offered leaves the line as it is written. */
export const clearMatch = (state: ReviewState, key: number): ReviewState => {
    const line = state.lines.find(candidate => candidate.key === key);
    if (!line) return state;
    return patchLine(state, key, {
        ingredient: null,
        ...(line.offer && {
            offer: null,
            qualifiers: line.draft.qualifiers,
            // A note the user has edited is theirs.
            ...(line.modifiers === (line.offer.modifiers ?? '') && { modifiers: line.draft.modifiers ?? '' })
        })
    });
};

/** Picks which of the source's two amounts is stored; step amounts are restated in that measure. */
export const chooseAmount = (state: ReviewState, key: number, useAlt: boolean): ReviewState => {
    const line = state.lines.find(candidate => candidate.key === key);
    if (!line) return state;
    const measure = storedMeasure(line.draft, useAlt);
    const next = patchLine(state, key, {
        useAlt,
        amountConfirmed: true,
        ...(useAlt !== line.useAlt && {
            qty: measure.qty === null ? '' : String(measure.qty),
            unit: measure.unit ?? ''
        })
    });
    if (useAlt === line.useAlt) return next;
    return mapRefs(next, ref =>
        ref.lineKey === key && ref.source
            ? { ...ref, ...refAmountFor(ref.source, line.draft, useAlt), confirmed: false }
            : ref);
};

const mapRefs = (state: ReviewState, change: (ref: ReviewRef) => ReviewSegment): ReviewState => ({
    ...state,
    steps: state.steps.map(step => ({
        ...step,
        content: step.content.map(segment => (segment.t === 'ref' ? change(segment) : segment))
    }))
});

// --- Refs and steps --------------------------------------------------------------

const isAmount = (text: string): boolean => {
    const amount = parseAmount(text);
    return amount !== null && !Number.isNaN(amount);
};

/** The ref's amount is usable: the line's whole amount, or its own in the line's unit. */
export const isRefValid = (ref: ReviewRef, line: ReviewLine): boolean =>
    ref.whole || (isAmount(ref.qty) && ref.unit !== '' && ref.unit === line.unit);

export const refAmountText = (ref: ReviewRef, line: ReviewLine): string => {
    if (ref.whole) return lineAmountText(line);
    const qty = parseAmount(ref.qty);
    return qty === null || Number.isNaN(qty) ? '?' : amountText(qty, ref.unit);
};

// The words the canonical renderer writes for the ref ("30g flour, AP", "2x egg").
const refWords = (ref: ReviewRef, line: ReviewLine): string => {
    const own = ref.whole ? parseAmount(line.qty) : parseAmount(ref.qty);
    const unit = ref.whole ? line.unit : ref.unit;
    if (own === null || Number.isNaN(own)) {
        // No usable amount now: fall back to what the step said, and always keep the name.
        if (ref.whole) return lineName(line);
        if (ref.source) return `${ref.source.qty}${unitAfter(ref.source.qty, ref.source.unit)} ${lineName(line)}`;
        return ref.written ?? lineName(line);
    }
    return `${own}${unitAfter(own, unit)} ${lineName(line)}`;
};

const joinTexts = (content: ReviewSegment[]): ReviewSegment[] =>
    content.reduce<ReviewSegment[]>((joined, segment) => {
        const last = joined.at(-1);
        if (segment.t === 'text' && last?.t === 'text') {
            joined[joined.length - 1] = { ...last, v: last.v + segment.v };
        } else {
            joined.push(segment);
        }
        return joined;
    }, []);

/** Turns the refs `matches` picks into plain words. */
const unlinkRefs = (state: ReviewState, matches: (ref: ReviewRef) => boolean): ReviewState => ({
    ...state,
    steps: state.steps.map(step => {
        if (!step.content.some(segment => segment.t === 'ref' && matches(segment))) return step;
        return {
            ...step,
            content: joinTexts(step.content.map((segment): ReviewSegment => {
                if (segment.t !== 'ref' || !matches(segment)) return segment;
                const line = state.lines.find(candidate => candidate.key === segment.lineKey);
                return { t: 'text', key: segment.key, v: line ? refWords(segment, line) : '' };
            }))
        };
    })
});

export const unlinkRef = (state: ReviewState, refKey: number): ReviewState =>
    unlinkRefs(state, ref => ref.key === refKey);

/** Numbers (from 1) of the steps that use a line. */
export const stepsUsing = (state: ReviewState, lineKey: number): number[] =>
    state.steps.flatMap((step, index) =>
        step.content.some(segment => segment.t === 'ref' && segment.lineKey === lineKey) ? [index + 1] : []);

/** Removes a line; the steps that used it keep its amount and name as words (spec §6). */
export const removeLine = (state: ReviewState, key: number): ReviewState => {
    const unlinked = unlinkRefs(state, ref => ref.lineKey === key);
    return {
        ...unlinked,
        lines: unlinked.lines.filter(line => line.key !== key),
        flags: unlinked.flags.filter(({ place }) => place.kind !== 'line' || place.key !== key)
    };
};

export const removeStep = (state: ReviewState, key: number): ReviewState => ({
    ...state,
    steps: state.steps.filter(step => step.key !== key),
    flags: state.flags.filter(({ place }) => place.kind !== 'step' || place.key !== key)
});

/** Sets a ref's own amount, in its line's unit; null means the line's whole amount. */
export const setRefAmount = (state: ReviewState, refKey: number, qty: string | null): ReviewState =>
    mapRefs(state, ref => {
        if (ref.key !== refKey) return ref;
        if (qty === null) return { ...ref, whole: true, qty: '', unit: '', confirmed: true };
        const line = state.lines.find(candidate => candidate.key === ref.lineKey);
        return { ...ref, whole: false, qty, unit: line?.unit ?? '', confirmed: false };
    });

export const confirmRef = (state: ReviewState, refKey: number, confirmed: boolean): ReviewState =>
    mapRefs(state, ref => (ref.key === refKey ? { ...ref, confirmed } : ref));

export const setStepText = (state: ReviewState, segmentKey: number, v: string): ReviewState => ({
    ...state,
    steps: state.steps.map(step => ({
        ...step,
        content: step.content.map(segment =>
            segment.t === 'text' && segment.key === segmentKey ? { ...segment, v } : segment)
    }))
});

/** Adds a ref to a line at the end of a step, with room for text after it. */
export const appendRef = (state: ReviewState, stepKey: number, lineKey: number): ReviewState => ({
    ...state,
    nextKey: state.nextKey + 3,
    steps: state.steps.map(step => step.key !== stepKey ? step : {
        ...step,
        content: joinTexts([
            ...step.content,
            { t: 'text', key: state.nextKey, v: ' ' },
            {
                t: 'ref', key: state.nextKey + 1, lineKey, whole: true, qty: '', unit: '',
                source: null, written: null, confirmed: true
            },
            { t: 'text', key: state.nextKey + 2, v: '' }
        ])
    })
});

// An amount as the parser reads one before a name (backend `_QTY_PATTERN`, `_UNIT_PATTERN` and
// `_build_ref_pattern`), up to the end of the text it is tried on.
const FRACTIONS = '½⅓⅔¼¾⅛';
const QTY = String.raw`(?:\d+[ \t]+\d+/\d+|\d+/\d+|\d+[${FRACTIONS}]|[${FRACTIONS}]|\d+\.\d+|\d+)`;
const UNIT = String.raw`\s*(?:kg|kilograms?|g|gr|grams?|lbs?|lbm|pounds?|ozm?|ounces?|fl\.? oz|fluid ounces?|ml|cc|cm3|cm³`
    + String.raw`|millilit(?:er|re)s?|l|lit(?:er|re)s?|cups?|c|tbsp|tbs|tbl|tablespoons?|tsp|teaspoons?|qt|quarts?`
    + String.raw`|pt|pints?|gal|gallons?|x|ea|each)(?:\.(?=\s)|(?=\s))`;
const RANGE_SEPARATOR = String.raw`(?:[ \t]*[-–][ \t]*|[ \t]+to[ \t]+)`;
const AMOUNT_AT_END = new RegExp(`${QTY}(?:${UNIT})?(?:${RANGE_SEPARATOR}${QTY}(?:${UNIT})?)?\\s+$`, 'iu');
// Text that ends like this runs on into the amount after it: "1" before "2 tbsp", "1 to " before "2 tbsp".
const RUNS_ON = new RegExp(`(?:[\\p{L}\\p{N}_./]|\\d\\s|[\\d${FRACTIONS}](?:${UNIT})?${RANGE_SEPARATOR})$`, 'iu');
// Longer than any real amount; it keeps the search of a long step linear.
const AMOUNT_REACH = 60;

type FoundMention = { segment: ReviewText; start: number; text: string };

/**
 * Where a step's plain text has the flagged words as a whole mention, with its amount; stops at two.
 * "2 tbsp salt" is not found in "12 tbsp salt", nor "oil" in "boil" or, having no amount, in "oil pan".
 */
const findMentions = (
    step: ReviewStep,
    { mention, nameOnly }: Pick<UnlinkedMention, 'mention' | 'nameOnly'>
): FoundMention[] => {
    const found: FoundMention[] = [];
    const pattern = new RegExp(`${escapeRegExp(mention)}(?![\\p{L}\\p{N}_])`, 'giu');
    for (const segment of step.content) {
        if (segment.t !== 'text') continue;
        const textBefore = (end: number) => segment.v.slice(Math.max(0, end - AMOUNT_REACH), end);
        for (const match of segment.v.matchAll(pattern)) {
            const amount = nameOnly ? AMOUNT_AT_END.exec(textBefore(match.index))?.[0] : '';
            if (amount === undefined) continue;
            const start = match.index - amount.length;
            if (RUNS_ON.test(textBefore(start))) continue;
            found.push({ segment, start, text: amount + match[0] });
            if (found.length > 1) return found;
        }
    }
    return found;
};

// The one place a flag's words are, or null when that is not certain: never a guess.
const findOnlyMention = (step: ReviewStep, unlinked: UnlinkedMention): FoundMention | null => {
    if (unlinked.repeated) return null;
    const found = findMentions(step, unlinked);
    return found.length === 1 ? found[0] : null;
};

/** The words a "kept as text" flag would link and the lines it can link them to, or null. */
export const linkChoices = (state: ReviewState, flag: ReviewFlag): { text: string; lines: ReviewLine[] } | null => {
    const { place, unlinked } = flag;
    if (!unlinked || place.kind !== 'step') return null;
    const step = state.steps.find(candidate => candidate.key === place.key);
    const found = step && findOnlyMention(step, unlinked);
    const lines = state.lines.filter(line => unlinked.lineKeys.includes(line.key));
    return found && lines.length > 0 ? { text: found.text, lines } : null;
};

/** Replaces the flagged words with a ref to the line, whose amount the user then enters. */
export const linkMention = (state: ReviewState, flagKey: number, lineKey: number): ReviewState => {
    const flag = state.flags.find(candidate => candidate.key === flagKey);
    const line = state.lines.find(candidate => candidate.key === lineKey);
    if (!flag?.unlinked || flag.place.kind !== 'step' || !line) return state;
    const stepKey = flag.place.key;
    const step = state.steps.find(candidate => candidate.key === stepKey);
    const found = step && findOnlyMention(step, flag.unlinked);
    if (!step || !found) return state;
    const { segment, start, text } = found;
    const parts: ReviewSegment[] = [
        { ...segment, v: segment.v.slice(0, start) },
        {
            t: 'ref', key: state.nextKey, lineKey, whole: false, qty: '', unit: line.unit,
            source: null, written: text, confirmed: false
        },
        { t: 'text', key: state.nextKey + 1, v: segment.v.slice(start + text.length) }
    ];
    return confirmFlag({
        ...state,
        nextKey: state.nextKey + 2,
        steps: state.steps.map(candidate => candidate.key !== stepKey ? candidate : {
            ...candidate,
            content: candidate.content.flatMap(part => (part.key === segment.key ? parts : [part]))
        })
    }, flagKey, true);
};

export const confirmFlag = (state: ReviewState, flagKey: number, confirmed: boolean): ReviewState => ({
    ...state,
    flags: state.flags.map(flag => (flag.key === flagKey ? { ...flag, confirmed } : flag))
});

// --- What is left to do ----------------------------------------------------------

export const lineAmountError = (line: { qty: string; unit: string }): string | null => {
    const qty = parseAmount(line.qty);
    if (qty === null) return null;
    if (Number.isNaN(qty)) return 'Enter an amount such as 1.5 or 1 1/2, or leave it empty.';
    return line.unit === '' ? 'Choose a unit.' : null;
};

const isStepEmpty = (step: ReviewStep): boolean =>
    step.content.every(segment => segment.t === 'text' && segment.v.trim() === '');

// Ids of the elements the review screen's "Next" button jumps to.
export const TITLE_ANCHOR = 'import-title';
export const KIND_ANCHOR = 'import-kind';
export const linkAnchor = (key: number): string => `import-link-${key}`;
export const flagAnchor = (key: number): string => `import-flag-${key}`;
export const refAnchor = (key: number): string => `import-ref-${key}`;
export const lineAnchor = (key: number): string => `import-line-${key}`;
export const lineAmountAnchor = (key: number): string => `import-line-${key}-amount`;
export const stepAnchor = (key: number): string => `import-step-${key}`;

/** The element id of everything that still blocks saving, in screen order. */
export const openItems = (state: ReviewState): string[] => {
    const items: string[] = [];
    const flagsAt = (matches: (place: FlagPlace) => boolean) =>
        state.flags.filter(flag => !flag.confirmed && matches(flag.place)).map(flag => flagAnchor(flag.key));
    if (!state.title.trim()) items.push(TITLE_ANCHOR);
    if (!state.recipeKindId) items.push(KIND_ANCHOR);
    items.push(...state.links.filter(link => !link.useOriginal && !link.confirmed).map(link => linkAnchor(link.key)));
    items.push(...flagsAt(place => place.kind === 'recipe'));
    for (const line of state.lines) {
        items.push(...flagsAt(place => place.kind === 'line' && place.key === line.key));
        if (!line.ingredient || (line.offer && !line.offerConfirmed)) items.push(lineAnchor(line.key));
        if (!line.amountConfirmed || lineAmountError(line)) items.push(lineAmountAnchor(line.key));
    }
    for (const step of state.steps) {
        items.push(...flagsAt(place => place.kind === 'step' && place.key === step.key));
        for (const segment of step.content) {
            const line = segment.t === 'ref' && state.lines.find(candidate => candidate.key === segment.lineKey);
            if (line && segment.t === 'ref' && !(segment.confirmed && isRefValid(segment, line))) {
                items.push(refAnchor(segment.key));
            }
        }
        if (isStepEmpty(step)) items.push(stepAnchor(step.key));
    }
    return items;
};

// --- Saving ----------------------------------------------------------------------

// Lines or steps by group, in order; empty unless the source really had groups.
const groupsOf = <Item>(
    items: Item[],
    groupOf: (item: Item) => { groupIndex: number; groupTitle: string | null }
): { title: string; members: Item[] }[] => {
    const groups = new Map<number, { title: string | null; members: Item[] }>();
    for (const item of items) {
        const { groupIndex, groupTitle } = groupOf(item);
        const group = groups.get(groupIndex) ?? { title: groupTitle, members: [] };
        group.members.push(item);
        groups.set(groupIndex, group);
    }
    const all = [...groups.values()];
    if (all.length < 2 && all.every(group => group.title === null)) return [];
    return all.map((group, index) => ({ title: group.title ?? `Group ${index + 1}`, members: group.members }));
};

/**
 * What the source said that has no column yet (spec §5), one line of notes each. `alt` is left out
 * on purpose: only the chosen amount is stored.
 */
export const foldedNotes = (state: ReviewState): string[] => {
    const { recipeYield, times, sources } = state.draft;
    const folded: string[] = [];
    if (recipeYield) folded.push(`Yield: ${recipeYield.raw}`);
    if (times) {
        const parts = [
            ['prep', times.prepMin], ['cook', times.cookMin], ['active', times.activeMin], ['total', times.totalMin]
        ].flatMap(([label, minutes]) => (minutes === null ? [] : [`${label} ${minutes} min`]));
        const text = times.raw ?? parts.join(', ');
        if (text) folded.push(`Time: ${text}`);
    }
    for (const [index, { url: draftUrl, label }] of sources.entries()) {
        const link = state.links.find(({ key }) => key === index);
        const url = link ? linkUrl(link) : draftUrl;
        // A link written in the notes is already there, unless the user took it out.
        if (url && linkPattern(url).test(state.notes)) continue;
        const text = [label, url].filter(Boolean).join(', ');
        if (text) folded.push(`Source: ${text}`);
    }
    for (const { title, members } of groupsOf(state.lines, line => line.draft)) {
        folded.push(`Ingredients for ${title}: ${members.map(lineName).join('; ')}`);
    }
    const numbered = state.steps.map((step, index) => ({ step, number: index + 1 }));
    for (const { title, members } of groupsOf(numbered, ({ step }) => step.draft)) {
        const first = members[0].number;
        const last = members[members.length - 1].number;
        folded.push(`Steps for ${title}: ${first === last ? first : `${first}–${last}`}`);
    }
    for (const line of state.lines) {
        const measure = storedMeasure(line.draft, line.useAlt);
        if (measure.qtyMax !== null) folded.push(`Range: ${measureText(measure)} ${lineName(line)}`);
        if (line.draft.qtyText) folded.push(`${lineName(line)}: ${line.draft.qtyText}`);
    }
    return folded;
};

const ingredientKey = ({ name, qualifiers }: { name: string; qualifiers: string[] }): string =>
    `${words(name)}|${qualifierKey(qualifiers)}`;

/** Planned ingredients that still have to be created, each once. */
export const ingredientsToCreate = (state: ReviewState): IngredientCreate[] => {
    const planned = new Map<string, IngredientCreate>();
    for (const { ingredient } of state.lines) {
        if (!ingredient || ingredient.id !== null || planned.has(ingredientKey(ingredient))) continue;
        planned.set(ingredientKey(ingredient), {
            name: ingredient.name,
            ...(ingredient.qualifiers.length > 0 && { qualifiers: ingredient.qualifiers })
        });
    }
    return [...planned.values()];
};

/** Links every line planned for this ingredient to the created row, so a retry reuses it. */
export const recordCreated = (state: ReviewState, planned: IngredientCreate, created: Ingredient): ReviewState => {
    const plannedKey = ingredientKey({ name: planned.name, qualifiers: planned.qualifiers ?? [] });
    return {
        ...state,
        lines: state.lines.map(line =>
            line.ingredient && line.ingredient.id === null && ingredientKey(line.ingredient) === plannedKey
                ? { ...line, ingredient: toReviewIngredient(created) }
                : line)
    };
};

/** The `POST /recipe` body (spec §6). Call only with no open items and no planned ingredients. */
export const toRecipeCreate = (state: ReviewState, today: string): RecipeCreateWithNested => {
    if (state.recipeKindId === null) throw new Error('The recipe has no kind.');
    const position = new Map(state.lines.map((line, index) => [line.key, index]));
    const notes = [state.notes.trim(), foldedNotes(state).join('\n')].filter(Boolean).join('\n\n');
    return {
        title: state.title.trim(),
        abbreviation: state.abbreviation.trim() || null,
        recipe_kind_id: state.recipeKindId,
        lastAssigned: today,
        notes: notes || null,
        recipeIngredients: state.lines.map((line, order) => {
            if (!line.ingredient || line.ingredient.id === null) throw new Error(`No ingredient for: ${line.draft.raw}`);
            if (line.offer && !line.offerConfirmed) throw new Error(`Not confirmed: ${line.draft.raw}`);
            const qty = parseAmount(line.qty);
            const modifiers = [line.modifiers.trim(), ...extraQualifiers(line)].filter(Boolean).join(', ');
            return {
                ingredient_id: line.ingredient.id,
                order,
                qty,
                unit: qty === null ? null : line.unit || null,
                modifiers: modifiers || null
            };
        }),
        instructions: state.steps.map((step, order) => ({
            order,
            content: step.content.flatMap((segment): InstructionSegmentCreate[] => {
                if (segment.t === 'text') return segment.v === '' ? [] : [{ t: 'text', v: segment.v }];
                return [{
                    t: 'ref',
                    ingredient_index: position.get(segment.lineKey) ?? -1,
                    qty: segment.whole ? null : parseAmount(segment.qty),
                    unit: segment.whole ? null : segment.unit || null
                }];
            })
        }))
    };
};
