import { describe, expect, it } from 'vitest';
import {
    containerUnitOptions,
    countUnits,
    ingredientVolumeUnitOptions,
    massUnitsWithoutX,
    volumeUnits
} from '@/assets/constants';

const packagingDescriptors = ['jar', 'box', 'bag', 'can', 'bottle', 'carton', 'pkg'];

describe('unit vocabularies', () => {
    it('countUnits mirrors the backend countUnitsEnum', () => {
        expect(countUnits).toEqual(['ea']);
    });

    it('containerUnitOptions is mass, volume and ea, with no packaging descriptors', () => {
        expect(containerUnitOptions).toEqual([...massUnitsWithoutX, ...volumeUnits, ...countUnits]);
        expect(containerUnitOptions).toContain('ea');
        const options: readonly string[] = containerUnitOptions;
        for (const descriptor of packagingDescriptors) {
            expect(options).not.toContain(descriptor);
        }
    });

    it('ingredientVolumeUnitOptions is the density denominator vocabulary (volume + ea)', () => {
        expect(ingredientVolumeUnitOptions).toEqual([...volumeUnits, ...countUnits]);
    });
});
