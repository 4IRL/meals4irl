import { describe, expect, it } from 'vitest';
import { massUnitsWithoutX, volumeUnits } from '@/assets/constants';
import { formatQty, formatQtyUnit, formatRecipeAmount, normalizeUnit, unitAfter, unitLabel } from '@/lib/format';

describe('formatQty', () => {
    it('leaves whole numbers bare', () => {
        expect(formatQty(3)).toBe('3');
        expect(formatQty(0)).toBe('0');
    });

    it('keeps simple fractions as-is', () => {
        expect(formatQty(0.5)).toBe('0.5');
        expect(formatQty(1.75)).toBe('1.75');
    });

    it('rounds float artifacts to the 0.01 step', () => {
        expect(formatQty(0.1 + 0.2)).toBe('0.3');
        expect(formatQty(0.5000000004)).toBe('0.5');
    });

    it('trims trailing zeros', () => {
        expect(formatQty(2.1)).toBe('2.1');
        expect(formatQty(3.0)).toBe('3');
    });

    it('falls back to "0" for non-finite input', () => {
        expect(formatQty(NaN)).toBe('0');
        expect(formatQty(Infinity)).toBe('0');
        expect(formatQty(-Infinity)).toBe('0');
        expect(formatQty(undefined as unknown as number)).toBe('0');
    });
});

describe('normalizeUnit', () => {
    it('normalizes the display alias x to ea', () => {
        expect(normalizeUnit('x')).toBe('ea');
    });

    it('leaves any other unit unchanged', () => {
        expect(normalizeUnit('ea')).toBe('ea');
        expect(normalizeUnit('cup')).toBe('cup');
        expect(normalizeUnit('g')).toBe('g');
    });
});

describe('unitLabel', () => {
    it('displays the count unit ea as x', () => {
        expect(unitLabel('ea')).toBe('x');
    });

    it('keeps x as x', () => {
        expect(unitLabel('x')).toBe('x');
    });

    it('leaves measure units unchanged', () => {
        expect(unitLabel('cup')).toBe('cup');
    });
});

describe('formatQtyUnit', () => {
    it('glues a count quantity to x with no space', () => {
        expect(formatQtyUnit(3, 'ea')).toBe('3x');
        expect(formatQtyUnit(0.5, 'x')).toBe('0.5x');
    });

    it('separates a measure quantity from its unit with a space', () => {
        expect(formatQtyUnit(2, 'cup')).toBe('2 cups');
        expect(formatQtyUnit(1.5, 'fl oz')).toBe('1.5 fl oz');
    });
});

describe('unit words', () => {
    it.each([
        [1, '1 cup'], [2, '2 cups'], [0.5, '0.5 cups'], [0, '0 cups'], [1.01, '1.01 cups'],
        // Amounts already written out, as typed or as a range.
        ['1', '1 cup'], ['1.0', '1.0 cup'], ['1/2', '1/2 cups'], ['1–2', '1–2 cups'], ['<0.01', '<0.01 cups']
    ])('reads %s of a cup as "%s"', (qty, text) => expect(formatQtyUnit(qty, 'cup')).toBe(text));

    it('follows the amount as shown, not as stored', () => {
        expect(formatRecipeAmount(1.0004, 'cup')).toBe('1 cup');
        expect(formatRecipeAmount(0.999, 'cup')).toBe('1 cup');
    });

    it.each([...massUnitsWithoutX, ...volumeUnits].filter(unit => unit !== 'cup'))('never changes %s', unit => {
        expect(formatQtyUnit(2, unit)).toBe(`2 ${unit}`);
    });

    it('never changes a count, nor a unit it does not know', () => {
        expect([unitAfter(2, 'ea'), unitAfter(2, 'x'), unitAfter(2, 'pinch'), unitAfter(2, 'cups')]).toEqual(['x', 'x', 'pinch', 'cups']);
    });
});

describe('formatRecipeAmount', () => {
    it.each([
        [18.000048692208434, 'tsp', '18 tsp'], [1 / 3, 'cup', '0.33 cups'], [2, 'ea', '2x'], [0, 'g', '0 g'],
        [0.0049, 'kg', '<0.01 kg'], [2, '', '2']
    ])('shows %s %s as "%s"', (qty, unit, text) => {
        expect(formatRecipeAmount(qty, unit)).toBe(text);
    });
});
