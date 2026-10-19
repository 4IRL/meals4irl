import { describe, it, expect } from 'vitest';

import {
    emptyIngredientForm,
    findMatchingIngredient,
    ingredientValuesUpdate,
    isValidDensity,
    parseDensity,
    parseQualifiers,
    toIngredientCreate,
    toIngredientValuesForm
} from '@/lib/ingredients';
import { Ingredient } from '@/types/MealPlanTypes';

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

describe('findMatchingIngredient', () => {
    const ingredients: Ingredient[] = [
        { id: 1, name: 'butter', qualifiers: ['salted'] },
        { id: 2, name: 'butter' }
    ];

    it('matches name and qualifiers exactly', () => {
        expect(findMatchingIngredient(ingredients, { name: 'butter', qualifiers: ['salted'] })?.id).toBe(1);
        expect(findMatchingIngredient(ingredients, { name: 'butter' })?.id).toBe(2);
    });

    it('returns undefined when qualifiers or case differ', () => {
        expect(findMatchingIngredient(ingredients, { name: 'butter', qualifiers: ['unsalted'] })).toBeUndefined();
        expect(findMatchingIngredient(ingredients, { name: 'Butter' })).toBeUndefined();
    });
});

describe('parseDensity', () => {
    it('parses numeric text, trimming whitespace', () => {
        expect(parseDensity('0.9')).toBe(0.9);
        expect(parseDensity(' 1.25 ')).toBe(1.25);
        expect(parseDensity('0')).toBe(0);
        expect(parseDensity('-1')).toBe(-1);
    });

    it('returns undefined for blank text', () => {
        expect(parseDensity('')).toBeUndefined();
        expect(parseDensity('   ')).toBeUndefined();
    });

    it('returns NaN for non-numeric text, which isValidDensity rejects', () => {
        expect(parseDensity('abc')).toBeNaN();
        expect(isValidDensity(parseDensity('abc'))).toBe(false);
    });
});

describe('isValidDensity', () => {
    it('accepts no density or a positive number', () => {
        expect(isValidDensity(undefined)).toBe(true);
        expect(isValidDensity(0.9)).toBe(true);
    });

    it('rejects zero, negatives and NaN', () => {
        expect(isValidDensity(0)).toBe(false);
        expect(isValidDensity(-1)).toBe(false);
        expect(isValidDensity(Number.NaN)).toBe(false);
    });
});

describe('ingredientValuesUpdate', () => {
    // The API sends null for unset fields, despite the optional TS type.
    const butter = { id: 1, name: 'butter', density: 0.9, massUnit: 'g', volumeUnit: null } as unknown as Ingredient;

    it('round-trips the stored values to an empty update', () => {
        expect(toIngredientValuesForm(butter)).toEqual({ density: '0.9', massUnit: 'g', volumeUnit: undefined });
        expect(ingredientValuesUpdate(butter, toIngredientValuesForm(butter))).toEqual({});
    });

    it('sends only changed fields, with null for a cleared one', () => {
        expect(ingredientValuesUpdate(butter, { density: '', massUnit: 'g', volumeUnit: 'tbsp' })).toEqual({
            density: null,
            volumeUnit: 'tbsp'
        });
    });

    it('sends null for a cleared mass unit', () => {
        expect(ingredientValuesUpdate(butter, { density: '0.9', massUnit: undefined, volumeUnit: undefined })).toEqual({
            massUnit: null
        });
    });
});
