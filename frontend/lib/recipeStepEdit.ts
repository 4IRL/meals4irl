import { formatQtyUnit, formatRecipeAmount, formatRecipeQty, unitAfter, unitLabel } from '@/lib/format';
import { parseAmount } from '@/lib/recipeDraft';
import {
    amountAndName, amountError, EditAmount, EditLine, fromStored, lineUnits, qtyText, toAmount
} from '@/lib/recipeLineEdit';
import type { InstructionSegmentCreate, RecipeIngredient, RecipeInstruction, TextSegment } from '@/types/MealPlanTypes';

// The state behind the steps of the recipe edit modal (F39). A step is edited as plain text in which a
// mention of an ingredient line reads as its amount and name. Only the segments are kept: the text is
// made from them and the lines, and a change to the text is put back into them. Where a mention's words were
// changed, a `Lost` mark stays at its place: the form warns while there is one, and the mention is back as
// soon as its words, or its name with another amount, are. A mark is never saved.

/** A mention of a line, by the line's `key`. Without an amount of its own it has the whole line's. */
export interface Mention extends EditAmount {
    t: 'ref';
    line: number;
    // An amount typed in the step's text, as typed ("2 cup"), and the mention it was before.
    words?: string;
    from?: Mention;
}

/** The place where the words of a mention were changed; it has no words itself. */
export interface Lost {
    t: 'lost';
    mention: Mention;
}

export type EditSegment = TextSegment | Mention | Lost;

export interface EditStep {
    key: number;
    content: EditSegment[];
}

// --- One step --------------------------------------------------------------------

const join = (content: EditSegment[]): EditSegment[] =>
    content.reduce<EditSegment[]>((joined, segment) => {
        const last = joined.at(-1);
        if (segment.t === 'text' && last?.t === 'text') joined[joined.length - 1] = { t: 'text', v: last.v + segment.v };
        else if (segment.t !== 'text' || segment.v) joined.push(segment);
        return joined;
    }, []);

export const lineOf = (lines: EditLine[], { line }: Mention): EditLine | undefined => lines.find(({ key }) => key === line);

/** The mention as the open recipe shows it ("1 cup flour"), rounding and units included (`storedAmount`). */
const shownMention = (mention: Mention, lines: EditLine[]): string => {
    const line = lineOf(lines, mention);
    const own = toAmount(mention);
    const whole = line ? toAmount(line) : { qty: null, unit: null };
    const [{ qty }, typed] = own.qty === null ? [whole, line?.qty ?? ''] : [own, mention.qty];
    const unit = own.unit ?? whole.unit ?? '';
    const name = line?.ingredient?.name ?? 'ingredient';
    if (qty === null) return name;
    return `${Number.isNaN(qty) ? formatQtyUnit(typed.trim(), unit) : formatRecipeAmount(qty, unit)} ${name}`;
};

/** The mention as the step's text has it: as the recipe shows it, but an amount typed there as it was typed. */
export const mentionText = (mention: Mention, lines: EditLine[]): string => {
    if (!mention.words) return shownMention(mention, lines);
    return `${mention.words} ${lineOf(lines, mention)?.ingredient?.name ?? 'ingredient'}`;
};

const segmentText = (segment: EditSegment, lines: EditLine[]): string =>
    segment.t === 'text' ? segment.v : segment.t === 'ref' ? mentionText(segment, lines) : '';

export const stepText = ({ content }: EditStep, lines: EditLine[]): string =>
    content.map(segment => segmentText(segment, lines)).join('');

export const mentionsOf = ({ content }: EditStep): Mention[] => content.filter(segment => segment.t === 'ref');

/** The mentions whose words were changed, so that they are plain words now. */
export const lostMentions = ({ content }: EditStep): Mention[] =>
    content.flatMap(segment => (segment.t === 'lost' ? [segment.mention] : []));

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
        if (segment.t === 'lost') return from <= start && start < to ? [segment] : [];
        if (from <= start && end <= to) return [segment];
        return end <= from || start >= to ? [] : [{ t: 'text', v: text.slice(Math.max(0, from - start), to - start) }];
    });
};

// --- Mentions whose words are back ---

interface Found { start: number; end: number; mention: Mention }

// A number however it is written, one that `parseAmount` cannot read too ("1,5", "1⁄2").
const NUMBER = String.raw`[\p{N}.,/⁄]+(?:[ \u00a0\u2009\u202f]+(?:\d+[/⁄]\d+|\p{No}))?`;
const IN_NUMBER = /[\p{N}.,/⁄]$|[/⁄]\s+$|\p{N}['’·\u00a0\u2009\u202f]$/u;

/** What a text says: its numbers by value and its units in one form. */
const meaning = (text: string): string =>
    text.replace(new RegExp(`(${NUMBER}) *`, 'gu'), (_all, number: string) => {
        const value = parseAmount(number);
        return `‹${value === null || Number.isNaN(value) ? number : formatRecipeQty(value)}›`;
    }).toLowerCase().replace(new RegExp(unitAfter(2, 'cup'), 'g'), 'cup');

/**
 * The guard for every mention in a step that was typed in, however it got there: after the text before it,
 * the recipe will say what the box says, and its amount is not the end of a longer number.
 */
const isSafe = (before: string, mention: Mention, lines: EditLine[]): boolean =>
    !IN_NUMBER.test(before) && meaning(before + mentionText(mention, lines)) === meaning(before + shownMention(mention, lines));

const placesOf = (text: string, words: string): number[] => {
    const places: number[] = [];
    for (let at = text.indexOf(words); at !== -1; at = text.indexOf(words, at + 1)) places.push(at);
    return places;
};

const escape = (words: string): string => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const anyCase = (word: string): string => escape(word).replace(/[a-z]/gi, letter => `[${letter.toLowerCase()}${letter.toUpperCase()}]`);

/** What is wrong with the mention's own amount. It needs no unit where its line has none ("2 egg"). */
export const mentionError = (mention: Mention, lines: EditLine[]): string | null => {
    const unit = mentionUnit(mention, lines);
    return amountError(unit ? mention : { ...mention, unit: 'ea' });
};

/** The mention's name with an amount before it, around `at`: "250 g flour" where "200 g flour" was. */
const withTypedAmount = (text: string, at: number, mention: Mention, lines: EditLine[]): Found | null => {
    const line = lineOf(lines, mention);
    if (!line?.ingredient) return null;
    const unit = mentionUnit(mention, lines);
    const units = [...(unit ? [unit] : []), ...lineUnits({ ...mention, unit })];
    const wordsOf = (each: string) => [unitLabel(each), unitAfter(2, each)];
    const words = units.flatMap(wordsOf).sort((first, second) => second.length - first.length);
    const amount = new RegExp(`((${NUMBER})(?: ?(${words.map(anyCase).join('|')}))?) ${escape(line.ingredient.name)}`, 'gu');
    for (const match of text.matchAll(amount)) {
        const [all, typed, qty] = match;
        const word = match[3]?.toLowerCase();
        const [start, end] = [match.index, match.index + all.length];
        const found: Mention = {
            ...mention, qty, unit: units.find(each => wordsOf(each).some(known => known.toLowerCase() === word)) ?? '', words: typed, from: mention.from ?? mention
        };
        if (start <= at && at <= end && !mentionError(found, lines)) return { start, end, mention: found };
    }
    return null;
};

/** Text and marks between two mentions, with the mentions whose words are there again. `lead` is the text before it. */
const mendRun = (run: (TextSegment | Lost)[], lines: EditLine[], lead: string): EditSegment[] => {
    let text = '';
    const marks = run.flatMap(segment => {
        if (segment.t === 'lost') return [{ at: text.length, mention: segment.mention, found: null as Found | null }];
        text += segment.v;
        return [];
    });
    const isFree = (start: number, end: number) => marks.every(({ found }) => !found || end <= found.start || start >= found.end);
    marks.forEach((mark, index) => {
        for (const mention of [mark.mention.from, mark.mention]) {
            if (!mention || mark.found) continue;
            const words = mentionText(mention, lines);
            const places = placesOf(text, words).filter(place =>
                isFree(place, place + words.length) && isSafe(lead + text.slice(0, place), mention, lines));
            // The last ones are for the marks after this one that had the same words.
            const later = marks.slice(index + 1).filter(other => mentionText(other.mention, lines) === words).length;
            const [start] = places.slice(0, Math.max(1, places.length - later))
                .sort((first, second) => Math.abs(first - mark.at) - Math.abs(second - mark.at));
            if (start !== undefined) mark.found = { start, end: start + words.length, mention };
        }
    });
    for (const mark of marks) {
        const typed = mark.found ? null : withTypedAmount(text, mark.at, mark.mention, lines);
        if (typed && isFree(typed.start, typed.end) && isSafe(lead + text.slice(0, typed.start), typed.mention, lines)) mark.found = typed;
    }
    const outOfFound = (at: number) => marks.find(({ found }) => found && found.start < at && at < found.end)?.found?.end ?? at;
    const pieces = marks
        .map(({ at, mention, found }): { start: number; end: number; segment: EditSegment } => (found
            ? { start: found.start, end: found.end, segment: found.mention }
            : { start: outOfFound(at), end: outOfFound(at), segment: { t: 'lost', mention } }))
        .sort((first, second) => first.start - second.start || first.end - second.end);
    let from = 0;
    const mended = pieces.flatMap(({ start, end, segment }): EditSegment[] => {
        const before = text.slice(from, start);
        from = end;
        return [{ t: 'text', v: before }, segment];
    });
    return [...mended, { t: 'text', v: text.slice(from) }];
};

const mend = (content: EditSegment[], lines: EditLine[]): EditSegment[] => {
    const mended: EditSegment[] = [];
    let run: (TextSegment | Lost)[] = [];
    let [lead, before] = ['', ''];
    for (const segment of content) {
        const words = segmentText(segment, lines);
        if (segment.t !== 'ref') run.push(segment);
        else if (!isSafe(before, segment, lines)) run.push({ t: 'lost', mention: segment }, { t: 'text', v: words });
        else {
            mended.push(...mendRun(run, lines, lead), segment);
            run = [];
            lead = before + words;
        }
        before += words;
    }
    return join([...mended, ...mendRun(run, lines, lead)]);
};

/** The step after its text was changed to `next`. */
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
    let place = 0;
    const marks = step.content.flatMap((segment): Lost[] => {
        const first = place;
        place += segmentText(segment, lines).length;
        if (segment.t === 'ref') return first < end && start < place && !(start === end && start === first) ? [{ t: 'lost', mention: segment }] : [];
        return segment.t === 'lost' && start <= first && first < end ? [segment] : [];
    });
    return {
        ...step,
        content: mend(
            [...slice(step, lines, 0, start), ...marks, { t: 'text', v: next.slice(start, nextEnd) }, ...slice(step, lines, end)], lines)
    };
};

/** Out of the middle of a mention, to its end. */
const beside = (step: EditStep, lines: EditLine[], place: number): number =>
    mentionRanges(step, lines).find(([first, last]) => first < place && place < last)?.[1] ?? place;

/**
 * Puts a mention of the line in place of the text from `from` to `to`, with the spaces it needs.
 * `caret` is the place after it. A mention of this line that was lost in the step is made good by it.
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
    const content = [...before, mention, ...after];
    const lost = content.findIndex(segment => segment.t === 'lost' && segment.mention.line === line);
    return { step: { ...step, content: mend(content.filter((_segment, index) => index !== lost), lines) }, caret: spaced };
};

const trimEnds = (content: EditSegment[]): EditSegment[] => {
    const wordy = content.filter(({ t }) => t !== 'lost');
    return join(content.map((segment): EditSegment => {
        if (segment.t !== 'text') return segment;
        const v = segment === wordy[0] ? segment.v.trimStart() : segment.v;
        return { t: 'text', v: segment === wordy.at(-1) ? v.trimEnd() : v };
    }));
};

const isBlank = (content: EditSegment[]): boolean => content.every(segment => segment.t === 'lost' || (segment.t === 'text' && !segment.v.trim()));

export const mentionUnit = (mention: Mention, lines: EditLine[]): string => mention.unit || lineOf(lines, mention)?.unit || '';

/** What is wrong with the step; null when it can be saved. */
export const stepError = (step: EditStep, lines: EditLine[]): string | null => {
    if (isBlank(step.content)) return 'This step is empty. Write it or remove it.';
    const wrong = mentionsOf(step).find(mention => mentionError(mention, lines));
    return wrong ? `${lineOf(lines, wrong)?.ingredient?.name ?? 'ingredient'}: ${mentionError(wrong, lines)}` : null;
};

// --- The list --------------------------------------------------------------------

const withStep = (steps: EditStep[], key: number, change: (step: EditStep) => EditStep): EditStep[] =>
    steps.map(step => (step.key === key ? change(step) : step));

export const editStep = withStep;

export const editMention = (steps: EditStep[], key: number, mention: Mention, patch: Partial<Pick<Mention, 'qty' | 'unit'>>): EditStep[] =>
    withStep(steps, key, step => ({
        ...step, content: step.content.map(segment => (segment === mention ? { ...mention, words: undefined, from: undefined, ...patch } : segment))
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
    steps.map(step => ([...mentionsOf(step), ...lostMentions(step)].every(mention => lineOf(after, mention)) ? step : {
        ...step,
        content: join(step.content.flatMap((segment): EditSegment[] => {
            if (segment.t === 'text' || lineOf(after, segment.t === 'ref' ? segment : segment.mention)) return [segment];
            return segment.t === 'ref' ? [{ t: 'text', v: mentionText(segment, before) }] : [];
        }))
    }));

/** The steps once the lines went from `before` to `after`. One that reads otherwise now, or has an amount as it was typed, is checked as if typed in. */
export const followLines = (steps: EditStep[], before: EditLine[], after: EditLine[]): EditStep[] =>
    keepWords(steps, before, after).map((step, index) => (stepText(step, after) === stepText(steps[index], before) && !mentionsOf(step).some(({ words }) => words)
        ? step
        : { ...step, content: mend(step.content, after) }));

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

/** What the step is without its marks. */
const settled = ({ content }: EditStep): (TextSegment | Mention)[] =>
    join(content.filter(({ t }) => t !== 'lost')).filter(segment => segment.t !== 'lost');

/** One text for the same steps, whoever holds them. `idOf` gives what a mention's line is stored as. */
export const stepsKey = (steps: EditStep[], idOf: (line: number) => number | string): string =>
    JSON.stringify(steps.map(step => settled(step).map(segment => {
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

/**
 * The steps for `PUT /recipe/{id}`, beside `lines` in this order. Call only without a `stepError`. A step that
 * is still one of `shown` goes back exactly as it was stored, line ends and split text included.
 */
export const toStepSave = (
    steps: EditStep[], lines: EditLine[], shown: RecipeInstruction[] = []
): { content: InstructionSegmentCreate[] }[] => {
    const storedAs = (line: number) => lines.find(({ key }) => key === line)?.stored?.id ?? `new ${line}`;
    return steps.map((step): { content: InstructionSegmentCreate[] } => {
        const same = shown.find(stored => storedStepsKey([stored]) === stepsKey([step], storedAs));
        return {
            content: same
                ? same.content.map(segment => (segment.t === 'text' ? segment : {
                    t: 'ref', ingredient_index: lines.findIndex(({ stored }) => stored?.id === segment.ri_id),
                    qty: segment.qty ?? null, unit: segment.unit ?? null
                }))
                : settled(step).map(segment => (segment.t === 'text'
                    ? segment
                    : { t: 'ref', ingredient_index: lines.findIndex(({ key }) => key === segment.line), ...toAmount(segment) }))
        };
    });
};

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
