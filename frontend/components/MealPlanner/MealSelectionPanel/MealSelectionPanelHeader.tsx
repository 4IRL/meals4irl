import { X } from 'lucide-react';

type MealSelectionPanelHeaderProps = {
    showMealSelectionPanel: (show: boolean) => void;
    dayOfWeek: string;
    mealOfDay: string;
    clearMeal?: () => void;
    saving: boolean;
};

function MealSelectionPanelHeader({ showMealSelectionPanel, dayOfWeek, mealOfDay, clearMeal, saving }: MealSelectionPanelHeaderProps) {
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
                <p>{dayOfWeek}'s {mealOfDay}</p>
                {clearMeal && (
                    <button
                        type="button"
                        disabled={saving}
                        onClick={clearMeal}
                        className="min-h-12 px-3 text-sm rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-40"
                    >
                        Clear Assigned Meal
                    </button>
                )}
            </div>
        </div>
    )
}

export default MealSelectionPanelHeader;