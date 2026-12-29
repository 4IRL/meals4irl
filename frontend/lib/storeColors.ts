import { Store } from '@/types/MealPlanTypes';

// Default colors for new stores, all `#rrggbb`. The Groceries tab prints the
// store name in white on its color, so every palette color (and every generated
// one) keeps a contrast of at least 4.5:1 with white.

export const STORE_COLOR_PALETTE = [
    '#2e7d32', // green
    '#1d6fd8', // blue
    '#c62828', // red
    '#9333ea', // purple
    '#b45309', // amber
    '#0f7f8c', // teal
    '#d0268a', // pink
    '#7a4a35', // brown
    '#7a7000' // olive
];

const GENERATED_SATURATION = 0.45;
const GENERATED_LIGHTNESS = 0.33;

const hueToHex = (hue: number): string => {
    const amplitude = GENERATED_SATURATION * Math.min(GENERATED_LIGHTNESS, 1 - GENERATED_LIGHTNESS);
    // The standard HSL to RGB formula; offsets 0, 8 and 4 give red, green and blue.
    const channel = (offset: number): string => {
        const position = (offset + hue / 30) % 12;
        const level =
            GENERATED_LIGHTNESS - amplitude * Math.max(-1, Math.min(position - 3, 9 - position, 1));
        return Math.round(level * 255)
            .toString(16)
            .padStart(2, '0');
    };
    return `#${channel(0)}${channel(8)}${channel(4)}`;
};

const channels = (color: string): number[] =>
    [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16));

const colorDistance = (left: string, right: string): number => {
    const rightChannels = channels(right);
    return Math.hypot(...channels(left).map((level, index) => level - rightChannels[index]));
};

// The generated color farthest from every color in use.
const generateColor = (usedColors: string[]): string => {
    let best = hueToHex(0);
    let bestDistance = -1;
    for (let hue = 0; hue < 360; hue++) {
        const candidate = hueToHex(hue);
        const nearest = Math.min(...usedColors.map(used => colorDistance(candidate, used)));
        if (nearest > bestDistance) {
            best = candidate;
            bestDistance = nearest;
        }
    }
    return best;
};

/** The first palette color no store uses, or a generated one once all are taken. */
export const nextStoreColor = (stores: Store[]): string => {
    // Stored colors come in either case.
    const usedColors = stores.map(store => store.color.toLowerCase());
    return (
        STORE_COLOR_PALETTE.find(color => !usedColors.includes(color)) ?? generateColor(usedColors)
    );
};

/** The stores that use `color`, ignoring case and the store being edited. */
export const storesUsingColor = (
    stores: Store[],
    color: string,
    editedStoreId: number | null = null
): Store[] =>
    stores.filter(
        store => store.id !== editedStoreId && store.color.toLowerCase() === color.toLowerCase()
    );
