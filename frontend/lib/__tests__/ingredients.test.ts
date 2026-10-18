import { describe, it, expect } from 'vitest';

import { parseQualifiers } from '@/lib/ingredients';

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
