import { STORE_COLOR_PALETTE, nextStoreColor, storesUsingColor } from '@/lib/storeColors';
import { Store } from '@/types/MealPlanTypes';

const storesWith = (colors: string[]): Store[] =>
    colors.map((color, index) => ({ id: index + 1, name: `Store ${index + 1}`, color }));

const whiteContrast = (color: string): number => {
    const [red, green, blue] = [1, 3, 5].map(start => {
        const level = parseInt(color.slice(start, start + 2), 16) / 255;
        return level <= 0.04045 ? level / 12.92 : ((level + 0.055) / 1.055) ** 2.4;
    });
    return 1.05 / (0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05);
};

describe('nextStoreColor', () => {
    it('returns the first palette color with no stores', () => {
        expect(nextStoreColor([])).toBe(STORE_COLOR_PALETTE[0]);
    });

    it('skips used palette colors and fills the first gap', () => {
        const [first, second, third] = STORE_COLOR_PALETTE;
        expect(nextStoreColor(storesWith([first]))).toBe(second);
        expect(nextStoreColor(storesWith([third, first]))).toBe(second);
        expect(nextStoreColor(storesWith([second]))).toBe(first);
    });

    it('matches used colors in either case', () => {
        expect(nextStoreColor(storesWith([STORE_COLOR_PALETTE[0].toUpperCase()]))).toBe(
            STORE_COLOR_PALETTE[1]
        );
    });

    it('generates new, white-readable colors once the palette is used up', () => {
        const used = STORE_COLOR_PALETTE.map(color => color.toUpperCase());
        for (let added = 0; added < 30; added++) {
            const next = nextStoreColor(storesWith(used));
            expect(next).toMatch(/^#[0-9a-f]{6}$/);
            expect(used.map(color => color.toLowerCase())).not.toContain(next);
            expect(whiteContrast(next)).toBeGreaterThanOrEqual(4.5);
            used.push(next);
        }
    });
});

describe('STORE_COLOR_PALETTE', () => {
    it('holds distinct lowercase colors that white text reads on', () => {
        expect(new Set(STORE_COLOR_PALETTE).size).toBe(STORE_COLOR_PALETTE.length);
        STORE_COLOR_PALETTE.forEach(color => {
            expect(color).toMatch(/^#[0-9a-f]{6}$/);
            expect(whiteContrast(color)).toBeGreaterThanOrEqual(4.5);
        });
    });
});

describe('storesUsingColor', () => {
    const stores = storesWith(['#2E7D32', '#1e40af', '#2e7d32']);

    it('finds every store with the color, in either case', () => {
        expect(storesUsingColor(stores, '#2e7d32').map(store => store.id)).toEqual([1, 3]);
        expect(storesUsingColor(stores, '#1E40AF').map(store => store.id)).toEqual([2]);
        expect(storesUsingColor(stores, '#000000')).toEqual([]);
    });

    it('leaves out the store being edited', () => {
        expect(storesUsingColor(stores, '#2e7d32', 1).map(store => store.id)).toEqual([3]);
        expect(storesUsingColor(stores, '#1e40af', 2)).toEqual([]);
    });
});
