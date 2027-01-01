import { X } from 'lucide-react';

import ClearMealButton from '@/components/MealPlanner/ClearMealButton';

type MealSelectionPanelHeaderProps = {
    showMealSelectionPanel: (show: boolean) => void;
    dayOfWeek: string;
    mealOfDay: string;
    person?: string;
    clearMeal?: () => void;
    saving: boolean;
};

function MealSelectionPanelHeader({ showMealSelectionPanel, dayOfWeek, mealOfDay, person, clearMeal, saving }: MealSelectionPanelHeaderProps) {
    return (
        <div className="block">
            <div id="mealSelectionPanelHeader" className="flex justify-between items-center">
                <h2 className="text-xl font-bold">Select a Meal for</h2>
                <button
                    type="button"
                    aria-label="Close"
                    onClick={() => showMealSelectionPanel(false)}
                    className="shrink-0 min-h-12 min-w-12 flex items-center justify-center p-2 rounded-full hover:bg-gray-700"
                >
                    <X size={24} />
                </button>
            </div>
            <div className="mealSelectionPanelSubheader mt-2 mb-6 flex flex-wrap items-center justify-between gap-2 font-medium">
                <p className="min-w-0 [overflow-wrap:anywhere]">{`${dayOfWeek}'s ${mealOfDay}${person ? ` for ${person}` : ''}`}</p>
                {clearMeal && <ClearMealButton clearMeal={clearMeal} saving={saving} />}
            </div>
        </div>
    )
}

export default MealSelectionPanelHeader;