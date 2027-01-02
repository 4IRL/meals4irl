import { expect, it } from 'vitest';

import { addStep, EditStep, followLines, insertMention, lostMentions, mentionsOf, mentionText, setStepText, splitStep, startSteps, stepError, stepText, toStepSave } from '@/lib/recipeStepEdit';
import { editLine, EditLine, startLineEdit } from '@/lib/recipeLineEdit';
import { formatQtyUnit } from '@/lib/format';
import type { RecipeIngredient, RecipeInstruction } from '@/types/MealPlanTypes';

// Typing, pasting, undo and changes of the ingredient lines, at random: whatever the box says, the stored
// step must say the same when it is read again, and a mention that ended must be named.
// More by hand: VITE_KEYSTROKES=200000 npx vitest run stepTyping
const KEYSTROKES = Number(import.meta.env.VITE_KEYSTROKES ?? 20_000);

const NAMES = ['flour', 'bread flour', 'oil', 'egg', 'type 00', 'olive oil'];
const UNITS = ['g', 'cup', 'tbsp', 'ea', 'fl oz', 'x', 'mL', null, null, null];
const QTYS = [200, 0.5, 1, 1 / 3, 2, 1.25, 20, null];
const KEYS = [...'0123456789.,/ ½⁄¼-gxcsGXS', '\n', '\u00a0'];
const PASTES = ['1,5 cups oil', '1 1/2 cups bread flour', '1⁄2 cup oil', '½ ', '1,', '1 /', '0.', '2 cups', '200 g flour', ' and ', '3x egg', '1 ½ tbsp flour', '3 egg', '2 Cups oil', ' TBSP'];

// What a person reads, worked out apart from the app: numbers by value, "cups" as "cup", the rest as it stands.
const VULGAR: Record<string, number> = { '½': 1 / 2, '¼': 1 / 4 };
const read = (text: string): (string | number)[] => {
    const parts: (string | number)[] = [];
    // Units count in any letter case; the names here have small letters only.
    let rest = text.replace(/⁄/g, '/').toLowerCase();
    while (rest) {
        const number = /^(?:(?:(\d+)[ \u00a0]+)?(\d+) ?\/ ?(\d+)|(?:(\d+)[ \u00a0]*)?([½¼])|(\d+(?:,\d{3})+|\d+\.(?!\d)|\d*\.?\d+))/.exec(rest);
        if (number) {
            const [all, whole, top, bottom, before, vulgar, plain] = number;
            parts.push(top ? Number(whole ?? 0) + Number(top) / Number(bottom) : vulgar ? Number(before ?? 0) + VULGAR[vulgar] : Number(plain.replace(/,/g, '')));
            rest = rest.slice(all.length).replace(/^ +/, '');
        } else {
            const [word] = /^(?:cups?|[^\d½¼.]|\.)/.exec(rest)!;
            parts.push(word === 'cups' ? 'cup' : word);
            rest = rest.slice(word.length);
        }
    }
    return parts;
};
const same = (first: (string | number)[], second: (string | number)[]): boolean => first.length === second.length
    && first.every((part, index) => {
        const other = second[index];
        // The recipe shows two decimals.
        return typeof part === 'number' && typeof other === 'number' ? Math.abs(part - other) <= 0.00501 || Object.is(part, other) : Object.is(part, other);
    });

it('stores what the box says, whatever is typed, pasted or changed in the list', () => {
    let seed = Number(import.meta.env.VITE_KEYSTROKES_SEED ?? 1);
    const random = () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
    const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
    const ingredient = (name: string) => ({ id: NAMES.indexOf(name) + 1, name });
    const saved = { linked: 0, own: 0, lost: 0 };

    for (let keys = 0; keys < KEYSTROKES;) {
        const stored = [11, 12, 13].map((id, order) => {
            const name = pick(NAMES);
            return { id, order, ingredient_id: ingredient(name).id, qty: pick(QTYS), unit: pick(UNITS), ingredient: ingredient(name) } as unknown as RecipeIngredient;
        });
        const mention = () => {
            const qty = random() < 0.5 ? pick(QTYS) : null;
            return { t: 'ref' as const, ri_id: 11 + Math.floor(random() * 3), qty, unit: qty === null ? null : pick(UNITS) };
        };
        const instruction: RecipeInstruction = { order: 0, content: [
            { t: 'text', v: pick(['Mix ', '', 'Bake 2. ']) }, mention(), { t: 'text', v: pick([' and ', ', ', ' ']) }, mention(), { t: 'text', v: pick(['', '.', ' in 1/2 hour.']) },
        ] };
        let edit = startLineEdit(stored);
        let step: EditStep = startSteps([instruction], stored, edit.lines)[0];
        const undo: string[] = [];
        const log: string[] = [];
        let linked = mentionsOf(step).length;
        let cursor = 0;
        const change = (what: string, next: EditStep, lines: EditLine[]) => {
            step = next;
            log.push(`${what}: ${stepText(step, lines)}`);
            const box = stepText(step, lines);
            const fail = (why: string) => `${why}\n${log.join('\n')}\n${JSON.stringify(step.content)}`;
            expect(mentionsOf(step).length + lostMentions(step).length, fail('a mention ended without a word')).toBeGreaterThanOrEqual(linked);
            linked = mentionsOf(step).length + lostMentions(step).length;
            if (stepError(step, lines)) return;
            // As the recipe is read again, every amount at its full precision.
            const position = (index: number) => lines[index];
            const reopened = toStepSave([step], lines)[0].content.map(segment => {
                if (segment.t === 'text') return segment.v;
                const line = position(segment.ingredient_index);
                const amount = { qty: segment.qty ?? (line.qty === '' ? null : line.stored!.qty!), unit: segment.unit ?? line.unit };
                return `${amount.qty === null ? '' : `${formatQtyUnit(amount.qty, amount.unit)} `}${line.ingredient!.name}`;
            });
            expect(same(read(box), read(reopened.join(''))), fail(`the box says “${box}”, stored is “${reopened.join('|')}”`)).toBe(true);
            toStepSave([step], lines)[0].content.forEach((segment, index) => {
                if (segment.t === 'ref') expect(reopened.slice(0, index).join(''), fail('a mention follows a number')).not.toMatch(/[\d½¼⁄/.,]$|[/⁄]\s+$/);
            });
        };
        const type = (next: string) => {
            keys += 1;
            undo.push(stepText(step, edit.lines));
            change('typed', setStepText(step, edit.lines, next), edit.lines);
            expect(stepText(step, edit.lines), log.join('\n')).toBe(next);
        };
        for (let turn = 0; turn < 25; turn += 1) {
            const box = stepText(step, edit.lines);
            const numbers = [...box.matchAll(/[\d.]+/g)];
            // Mostly where amounts are.
            if (random() < 0.3) cursor = numbers.length > 0 && random() < 0.7 ? pick(numbers).index + Math.floor(random() * 4) : Math.floor(random() * (box.length + 1));
            cursor = Math.min(cursor, box.length);
            const what = random();
            if (what < 0.35) { type(box.slice(0, cursor) + pick(KEYS) + box.slice(cursor)); cursor += 1; }
            else if (what < 0.65) { if (cursor > 0) { type(box.slice(0, cursor - 1) + box.slice(cursor)); cursor -= 1; } }
            else if (what < 0.72) { const paste = pick(PASTES); type(box.slice(0, cursor) + paste + box.slice(cursor + pick([0, 0, 1, 4, 12]))); cursor += paste.length; }
            else if (what < 0.82) { const last = undo.pop(); if (last !== undefined) { type(last); undo.pop(); } }
            else if (what < 0.86) {
                const inserted = insertMention(step, edit.lines, pick(edit.lines).key, cursor, Math.min(box.length, cursor + pick([0, 0, 3])));
                linked = Math.min(linked, 0);
                change('mentioned', inserted.step, edit.lines);
                undo.length = 0;
            } else if (what < 0.88) {
                linked = 0;
                change('split', splitStep([step], edit.lines, step.key, cursor)[0] ?? addStep([])[0], edit.lines);
                undo.length = 0;
            } else {
                const key = pick(edit.lines).key;
                const qty = pick(QTYS.slice(0, -1));
                const unit = pick(UNITS);
                const name = pick(NAMES);
                const next = random() < 0.6
                    ? editLine(edit, key, { ingredient: { ...ingredient(name), qualifiers: [] } })
                    : { ...edit, lines: startLineEdit(stored.map(line => (line.id === 11 + key ? { ...line, qty, unit } as unknown as RecipeIngredient : line))).lines.map(
                        line => (line.key === key ? { ...line, ingredient: edit.lines[key].ingredient } : edit.lines[line.key])) };
                const [changed] = followLines([step], edit.lines, next.lines);
                edit = next;
                change('list changed', changed, edit.lines);
                for (const each of mentionsOf(step)) {
                    expect(mentionText(each, edit.lines).endsWith(edit.lines[each.line].ingredient!.name), log.join('\n')).toBe(true);
                }
                undo.length = 0;
            }
        }
        for (const each of mentionsOf(step)) saved[each.words ? 'own' : 'linked'] += 1;
        saved.lost += lostMentions(step).length;
    }
    // It is no test if the guard gives up every mention.
    expect(saved.linked).toBeGreaterThan(saved.lost / 4);
    expect(saved.own).toBeGreaterThan(0);
    if (import.meta.env.VITE_KEYSTROKES) process.stdout.write(`${JSON.stringify(saved)}\n`);
}, 600_000);
