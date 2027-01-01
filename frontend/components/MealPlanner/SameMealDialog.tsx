import { useState } from 'react';

import ConfirmDialog from '@/components/shared/ConfirmDialog';
import { mealTitle, type SlotMeal } from '@/lib/mealSlots';
import type { Recipe, User } from '@/types/MealPlanTypes';

type SameMealDialogProps = {
    meals: SlotMeal[];
    recipes: Recipe[];
    users: User[];
    onConfirm: (meal: SlotMeal) => void;
    onCancel: () => void;
};

// Asks which of a split slot's meals everyone gets.
const SameMealDialog = ({ meals, recipes, users, onConfirm, onCancel }: SameMealDialogProps) => {
    const [chosen, setChosen] = useState(0);
    const namesOf = ({ userIds }: SlotMeal) => users.filter(user => userIds.includes(user.id)).map(user => user.name).join(', ');

    return (
        <ConfirmDialog
            open
            title="Same meal for everyone?"
            confirmLabel="Use for everyone"
            onConfirm={() => onConfirm(meals[chosen])}
            onCancel={onCancel}
        >
            <fieldset>
                <legend className="mb-2">Keep:</legend>
                {meals.map((meal, i) => (
                    <label key={`${meal.recipe_id}-${meal.leftover}`} className="flex min-h-12 items-center gap-3">
                        <input type="radio" name="sameMeal" className="h-4 w-4 shrink-0" checked={chosen === i} onChange={() => setChosen(i)} />
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                            {mealTitle(meal, recipes)} <span className="text-sm text-gray-400">{namesOf(meal)}</span>
                        </span>
                    </label>
                ))}
            </fieldset>
        </ConfirmDialog>
    );
};

export default SameMealDialog;
