import { X } from 'lucide-react';

type MealSelectionPanelHeaderProps = {
    showMealSelectionPanel: (show: boolean) => void;
    day: string;
    meal: string;
};

function MealSelectionPanelHeader({ showMealSelectionPanel, day, meal }: MealSelectionPanelHeaderProps) {
    return (
        <div id="mealSelectionPanelHeader" className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold">Select a Meal</h2>
            <p>For {day}'s {meal}</p>
            <button onClick={() => showMealSelectionPanel(false)} className="p-2 rounded-full hover:bg-gray-700">
                <X size={24} />
            </button>
        </div>
    )
}

export default MealSelectionPanelHeader;