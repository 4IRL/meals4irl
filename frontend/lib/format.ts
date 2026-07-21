// Display formatting for fractional pantry quantities.
//
// PantryItem.qty is fractional (the plan's Step 5 scan-flow steppers will use a
// 0.01 quantity granularity), so raw float arithmetic can surface artifacts
// like 0.30000000000000004. Round to the 0.01 step, then let Number() drop
// trailing zeros: 0.5 → "0.5", 3 → "3", 2.10 → "2.1", 0.1 + 0.2 → "0.3".
// Non-finite input (NaN/Infinity/undefined) falls back to "0".
export const formatQty = (qty: number): string =>
    Number.isFinite(qty) ? String(Number(qty.toFixed(2))) : '0';
