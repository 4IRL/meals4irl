type ClearMealButtonProps = {
    clearMeal: () => void;
    // A pick or clear is being saved.
    saving: boolean;
};

// The one Clear button of the planner's panels; the write is clearSelectedSlot in _MealPlanner.
const ClearMealButton = ({ clearMeal, saving }: ClearMealButtonProps) => (
    <button
        type="button"
        disabled={saving}
        onClick={clearMeal}
        className="min-h-12 px-3 text-sm rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-40"
    >
        Clear Assigned Meal
    </button>
);

export default ClearMealButton;
