import { describe, it, expect } from 'vitest';

import { emptyIngredientForm, parseQualifiers, toIngredientCreate } from '@/lib/ingredients';

describe('parseQualifiers', () => {
    it('splits a comma-separated list and trims each qualifier', () => {
        expect(parseQualifiers(' Red ,chunky,  low sodium ')).toEqual(['Red', 'chunky', 'low sodium']);
    });

    it('drops empty entries', () => {
        expect(parseQualifiers('red,, ,tomato,')).toEqual(['red', 'tomato']);
    });

    it('returns undefined when nothing remains', () => {
        expect(parseQualifiers('')).toBeUndefined();
        expect(parseQualifiers(' , ,')).toBeUndefined();
    });
});

describe('toIngredientCreate', () => {
    it('converts raw form text to the wire shape', () => {
        expect(
            toIngredientCreate({
                name: 'butter',
                qualifiers: 'salted, cultured',
                density: '0.911',
                massUnit: 'g',
                volumeUnit: 'mL'
            })
        ).toEqual({
            name: 'butter',
            qualifiers: ['salted', 'cultured'],
            density: 0.911,
            massUnit: 'g',
            volumeUnit: 'mL'
        });
    });

    it('leaves blank qualifiers, density and units unset', () => {
        expect(toIngredientCreate({ ...emptyIngredientForm, name: 'salt', density: '  ' })).toEqual({
            name: 'salt',
            qualifiers: undefined,
            density: undefined,
            massUnit: undefined,
            volumeUnit: undefined
        });
    });
});
