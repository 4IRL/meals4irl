// Display formatting for fractional pantry quantities.
//
// PantryItem.qty is fractional (the plan's Step 5 scan-flow steppers will use a
// 0.01 quantity granularity), so raw float arithmetic can surface artifacts
// like 0.30000000000000004. Round to the 0.01 step, then let Number() drop
// trailing zeros: 0.5 → "0.5", 3 → "3", 2.10 → "2.1", 0.1 + 0.2 → "0.3".
// Non-finite input (NaN/Infinity/undefined) falls back to "0".
export const formatQty = (qty: number): string =>
    Number.isFinite(qty) ? String(Number(qty.toFixed(2))) : '0';

// 'x' is the display and alias form of 'ea': normalize it to 'ea' before a
// unit reaches the API or a family lookup; any other unit is returned unchanged.
export const normalizeUnit = (unit: string): string => (unit === 'x' ? 'ea' : unit);

// The count unit 'ea' is never displayed (F31): it and its alias 'x' render as 'x'.
export const unitLabel = (unit: string): string => (unit === 'ea' || unit === 'x' ? 'x' : unit);

// The units that are whole words; the rest are abbreviations, which never change.
// `backend/services/canonical_recipe.py` holds the same rule.
const PLURAL_UNITS: Readonly<Record<string, string>> = { cup: 'cups' };

// A unit as read after a quantity: plural for every quantity but exactly 1 ("0.5 cups", "1 cup"),
// judged by the quantity as shown. For display only: stored and sent units, and units shown without
// a quantity (`unitLabel`), stay singular.
export const unitAfter = (qty: number | string, unit: string): string =>
    Number(qty) === 1 ? unitLabel(unit) : PLURAL_UNITS[unit] ?? unitLabel(unit);

// A quantity with its unit; a count reads "3x" (never "3 ea"), a measure "2 cups" (F31, F52), one without a unit "2".
export const formatQtyUnit = (qty: number | string, unit: string): string =>
    unitLabel(unit) === 'x' ? `${qty}x` : `${qty} ${unitAfter(qty, unit)}`.trimEnd();


// A recipe amount, to two decimals; one too small to show that way reads "<0.01", never "0".
export const formatRecipeAmount = (qty: number, unit: string): string =>
    formatQtyUnit(formatRecipeQty(qty), unit);

export const formatRecipeQty = (qty: number): string =>
    qty > 0 && formatQty(qty) === '0' ? '<0.01' : formatQty(qty);
