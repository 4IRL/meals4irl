import { pantryAPI } from '../apiServiceClasses/pantryAPI';
import { PantryItem } from '../types/MealPlanTypes';

// Restore an archived pantry row (listed: false → true); a zero-qty row comes
// back as 1 so it doesn't reappear already out of stock. Shared by Pantry's
// restoreItem and ScanModal's restoreInstance so the two flows keep identical
// restore semantics; callers own their own error handling and post-restore
// refresh behavior.
export const restorePantryItem = (item: PantryItem): Promise<PantryItem> =>
    pantryAPI.updatePantry(item.id, {
        listed: true,
        qty: item.qty > 0 ? item.qty : 1
    });
