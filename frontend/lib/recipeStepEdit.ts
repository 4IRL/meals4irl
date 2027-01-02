import {
    amountAndName, amountError, amountTouched, EditAmount, EditLine, fromStored, qtyText, toAmount
} from '@/lib/recipeLineEdit';
import type { InstructionSegmentCreate, RecipeIngredient, RecipeInstruction, TextSegment } from '@/types/MealPlanTypes';

// The state behind the steps of the recipe edit modal (F39). A step is edited as plain text in which a
// mention of an ingredient line reads as its amount and name. Only the segments are kept: the text is
// made from them and the lines, and a change to the text is put back into them.

/** A mention of a line, by the line's `key`. Without an amount of its own it has the whole line's. */
export interface Mention extends EditAmount {
    t: 'ref';
    line: number;
}

export type EditSegment = TextSegment | Mention;

export interface EditStep {
    key: number;
    content: EditSegment[];
}

// --- One step --------------------------------------------------------------------

const join = (content: EditSegment[]): EditSegment[] =>
    content.reduce<EditSegment[]>((joined, segment) => {
        const last = joined.at(-1);
        if (segment.t === 'text' && last?.t === 'text') joined[joined.length - 1] = { t: 'text', v: last.v + segment.v };
        else if (segment.t === 'ref' || segment.v) joined.push(segment);
        return joined;
    }, []);

export const lineOf = (lines: EditLine[], { line }: Mention): EditLine | undefined => lines.find(({ key }) => key === line);

/** The mention as the open recipe words it: "1 cup flour". */
export const mentionText = (mention: Mention, lines: EditLine[]): string => {
    const line = lineOf(lines, mention);
    const whole = amountTouched(mention) && !mention.qty.trim();
    return amountAndName(
        mention.qty.trim() || (line?.qty.trim() ?? ''),
        (whole ? '' : mention.unit) || (line?.unit ?? ''),
        line?.ingredient?.name ?? 'ingredient'
    );
};

const segmentText = (segment: EditSegment, lines: EditLine[]): string =>
    segment.t === 'text' ? segment.v : mentionText(segment, lines);

export const stepText = ({ content }: EditStep, lines: EditLine[]): string =>
    content.map(segment => segmentText(segment, lines)).join('');

export const mentionsOf = ({ content }: EditStep): Mention[] => content.filter(segment => segment.t === 'ref');

/** The places in the step's text that a mention takes. */
const mentionRanges = ({ content }: EditStep, lines: EditLine[]): [number, number][] => {
    let end = 0;
    return content.flatMap((segment): [number, number][] => {
        const start = end;
        end += segmentText(segment, lines).length;
        return segment.t === 'ref' ? [[start, end]] : [];
    });
};

/** The part of the step between two places in its text. What is left of a cut mention is plain words. */
const slice = ({ content }: EditStep, lines: EditLine[], from: number, to = Infinity): EditSegment[] => {
    let end = 0;
    return content.flatMap((segment): EditSegment[] => {
        const text = segmentText(segment, lines);
        const start = end;
        end += text.length;
        if (from <= start && end <= to) return [segment];
        return end <= from || start >= to ? [] : [{ t: 'text', v: text.slice(Math.max(0, from - start), to - start) }];
    });
};

/** The step after its text was changed to `next`. A mention whose words changed becomes plain words. */
export const setStepText = (step: EditStep, lines: EditLine[], next: string): EditStep => {
    const before = stepText(step, lines);
    let start = 0;
    while (start < Math.min(before.length, next.length) && before[start] === next[start]) start += 1;
    let tail = 0;
    while (tail < Math.min(before.length, next.length) - start && before.at(-1 - tail) === next.at(-1 - tail)) tail += 1;
    let end = before.length - tail;
    let nextEnd = next.length - tail;
    // "2" put before "200 g flour" could as well stand after its first "2". Where the same change can
    // have been made at several places, take one that leaves the mentions whole.
    const ranges = mentionRanges(step, lines);
    const breaks = (from: number, to: number) =>
        ranges.some(([first, last]) => (from === to ? first < from && from < last : first < to && from < last));
    const only = end === start ? next : nextEnd === start ? before : null;
    for (let back = 0; only !== null; back += 1) {
        if (!breaks(start - back, end - back)) {
            [start, end, nextEnd] = [start - back, end - back, nextEnd - back];
            break;
        }
        const last = Math.max(end, nextEnd) - back - 1;
        if (start - back <= 0 || only[start - back - 1] !== only[last]) break;
    }
    return {
        ...step,
        content: join([...slice(step, lines, 0, start), { t: 'text', v: next.slice(start, nextEnd) }, ...slice(step, lines, end)])
    };
};

/** Out of the middle of a mention, to its end. */
const beside = (step: EditStep, lines: EditLine[], place: number): number =>
    mentionRanges(step, lines).find(([first, last]) => first < place && place < last)?.[1] ?? place;

/**
 * Puts a mention of the line in place of the text from `from` to `to`, with the spaces it needs.
 * `caret` is the place after it.
 */
export const insertMention = (
    step: EditStep, lines: EditLine[], line: number, from: number, to: number
): { step: EditStep; caret: number } => {
    const text = stepText(step, lines);
    const [start, end] = from === to ? [beside(step, lines, from), beside(step, lines, from)] : [from, to];
    const mention: Mention = { t: 'ref', line, stored: null, qty: '', unit: '' };
    const before = [...slice(step, lines, 0, start), { t: 'text' as const, v: /[\s(]$|^$/.test(text.slice(0, start)) ? '' : ' ' }];
    const after = [{ t: 'text' as const, v: /^[\s.,;:!?)]|^$/.test(text.slice(end)) ? '' : ' ' }, ...slice(step, lines, end)];
    const spaced = [...before, mention].map(segment => segmentText(segment, lines)).join('').length;
    return { step: { ...step, content: join([...before, mention, ...after]) }, caret: spaced };
};

const trimEnds = (content: EditSegment[]): EditSegment[] =>
    join(content.map((segment, index): EditSegment => {
        if (segment.t === 'ref') return segment;
        const v = index === 0 ? segment.v.trimStart() : segment.v;
        return { t: 'text', v: index === content.length - 1 ? v.trimEnd() : v };
    }));

const isBlank = (content: EditSegment[]): boolean => content.every(segment => segment.t === 'text' && !segment.v.trim());

export const mentionUnit = (mention: Mention, lines: EditLine[]): string => mention.unit || lineOf(lines, mention)?.unit || '';

/** What is wrong with the step; null when it can be saved. */
export const stepError = (step: EditStep, lines: EditLine[]): string | null => {
    if (isBlank(step.content)) return 'This step is empty. Write it or remove it.';
    const wrong = mentionsOf(step).find(amountError);
    return wrong ? `${lineOf(lines, wrong)?.ingredient?.name ?? 'ingredient'}: ${amountError(wrong)}` : null;
};

// --- The list --------------------------------------------------------------------

const withStep = (steps: EditStep[], key: number, change: (step: EditStep) => EditStep): EditStep[] =>
    steps.map(step => (step.key === key ? change(step) : step));

export const editStep = withStep;

export const editMention = (steps: EditStep[], key: number, mention: Mention, patch: Partial<Pick<Mention, 'qty' | 'unit'>>): EditStep[] =>
    withStep(steps, key, step => ({
        ...step, content: step.content.map(segment => (segment === mention ? { ...mention, ...patch } : segment))
    }));

/** The key that the next step added gets. */
export const nextStepKey = (steps: EditStep[]): number => Math.max(-1, ...steps.map(({ key }) => key)) + 1;

export const addStep = (steps: EditStep[]): EditStep[] => [...steps, { key: nextStepKey(steps), content: [] }];

export const removeStep = (steps: EditStep[], key: number): EditStep[] => steps.filter(step => step.key !== key);

export const moveStep = (steps: EditStep[], key: number, by: -1 | 1): EditStep[] => {
    const from = steps.findIndex(step => step.key === key);
    const to = from + by;
    if (from === -1 || to < 0 || to >= steps.length) return steps;
    const moved = [...steps];
    [moved[from], moved[to]] = [moved[to], moved[from]];
    return moved;
};

/** Two steps out of one, cut at `place` in its text; the same steps when either would be empty. */
export const splitStep = (steps: EditStep[], lines: EditLine[], key: number, place: number): EditStep[] =>
    steps.flatMap(step => {
        if (step.key !== key) return [step];
        const at = beside(step, lines, place);
        const halves = [slice(step, lines, 0, at), slice(step, lines, at)].map(trimEnds);
        return halves.some(isBlank)
            ? [step]
            : [{ key, content: halves[0] }, { key: nextStepKey(steps), content: halves[1] }];
    });

/** The steps once `after` are the lines: a mention of a line that is gone keeps its words. */
export const keepWords = (steps: EditStep[], before: EditLine[], after: EditLine[]): EditStep[] =>
    steps.map(step => (mentionsOf(step).every(mention => lineOf(after, mention)) ? step : {
        ...step,
        content: join(step.content.map(segment =>
            segment.t === 'text' || lineOf(after, segment) ? segment : { t: 'text', v: mentionText(segment, before) }))
    }));

// A textarea gives line ends back as "\n", so they are read that way.
const plain = (text: string): string => text.replace(/\r\n?/g, '\n');

/** Stored steps, to be edited beside `lines`. */
export const startSteps = (stored: RecipeInstruction[], storedLines: RecipeIngredient[], lines: EditLine[]): EditStep[] => {
    // Lines no longer on screen get keys of their own, and then give up their mentions.
    const all = [
        ...lines,
        ...storedLines.filter(({ id }) => !lines.some(line => line.stored?.id === id)).map((line, index) => fromStored(line, -2 - index))
    ];
    const steps = stored.map(({ content }, key): EditStep => ({
        key,
        content: join(content.map(segment => (segment.t === 'text' ? { t: 'text', v: plain(segment.v) } : {
            t: 'ref',
            line: all.find(line => line.stored?.id === segment.ri_id)?.key ?? -1,
            stored: { qty: segment.qty, unit: segment.unit },
            qty: qtyText(segment.qty),
            unit: segment.unit ?? ''
        })))
    }));
    return keepWords(steps, all, lines);
};

// --- Comparing and saving ----------------------------------------------------------

/** One text for the same steps, whoever holds them. `idOf` gives what a mention's line is stored as. */
export const stepsKey = (steps: EditStep[], idOf: (line: number) => number | string): string =>
    JSON.stringify(steps.map(({ content }) => content.map(segment => {
        if (segment.t === 'text') return segment.v;
        const { qty, unit } = toAmount(segment);
        // JSON has no NaN: an amount that cannot be read must not look like none.
        return [idOf(segment.line), Number.isNaN(qty) ? segment.qty : qty, unit];
    })));

export const storedStepsKey = (stored: RecipeInstruction[] = []): string =>
    JSON.stringify(stored.map(({ content }) => {
        const parts: (string | unknown[])[] = [];
        for (const segment of content) {
            if (segment.t === 'ref') parts.push([segment.ri_id, segment.qty ?? null, segment.unit ?? null]);
            else if (typeof parts.at(-1) === 'string') parts.push(`${parts.pop() as string}${plain(segment.v)}`);
            else if (segment.v) parts.push(plain(segment.v));
        }
        return parts;
    }));

/** The steps for `PUT /recipe/{id}`, beside `lines` in this order. Call only without a `stepError`. */
export const toStepSave = (steps: EditStep[], lines: EditLine[]): { content: InstructionSegmentCreate[] }[] =>
    steps.map(({ content }) => ({
        content: content.map(segment => (segment.t === 'text'
            ? segment
            : { t: 'ref', ingredient_index: lines.findIndex(({ key }) => key === segment.line), ...toAmount(segment) }))
    }));

// --- What the lines tell of the steps ------------------------------------------------

export interface StepUse {
    number: number;
    // The step's own amounts of the ingredient; they do not change with the line.
    amounts: string[];
}

/** The steps that mention a line. */
export const stepsUsing = (steps: EditStep[], lines: EditLine[], line: number): StepUse[] =>
    steps.flatMap((step, index) => {
        const mentions = mentionsOf(step).filter(mention => mention.line === line);
        if (mentions.length === 0) return [];
        return [{
            number: index + 1,
            amounts: mentions.flatMap(mention =>
                (mention.qty.trim() ? [amountAndName(mention.qty.trim(), mentionUnit(mention, lines), '')] : []))
        }];
    });
