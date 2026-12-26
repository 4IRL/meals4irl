import { X } from 'lucide-react';

type MealSelectionPanelHeaderProps = {
    showMealSelectionPanel: (show: boolean) => void;
    dayOfWeek: string;
    mealOfDay: string;
};

function MealSelectionPanelHeader({ showMealSelectionPanel, dayOfWeek, mealOfDay }: MealSelectionPanelHeaderProps) {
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
            <div className="mealSelectionPanelSubheader mb-6 font-medium">
                <p>{dayOfWeek}'s {mealOfDay}</p>
            </div>
        </div>
    )
}

export default MealSelectionPanelHeader;