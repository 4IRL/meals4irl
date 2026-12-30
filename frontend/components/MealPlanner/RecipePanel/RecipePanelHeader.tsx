import { ArrowLeftRight, Edit, FileText, X } from "lucide-react";

import ClearMealButton from "@/components/MealPlanner/ClearMealButton";

interface RecipePanelHeaderProps {
    hidePanel: (useState: boolean) => void;
    changeMeal: () => void;
    toggleCanonical: () => void;
    showCanonical: boolean;
    recipeTitle?: string;
    recipeKindColor?: string;
    onEdit: () => void;
    // Clears the planned slot; left out when it no longer holds this recipe.
    clearMeal?: () => void;
    saving: boolean;
}

const RecipePanelHeader = ({ hidePanel, changeMeal, toggleCanonical, showCanonical, recipeTitle, recipeKindColor, onEdit, clearMeal, saving }: RecipePanelHeaderProps) => {

    return (
        <div className="flex flex-wrap justify-between items-center gap-2 mb-6">
            <div className="flex items-center min-w-0">
                <div className="shrink-0 w-6 h-6 rounded-md mr-3" style={{ backgroundColor: recipeKindColor }}></div>
                <h2 className="min-w-0 text-xl font-bold [overflow-wrap:anywhere]">{recipeTitle}</h2>
                <button
                    type="button"
                    // A clear closes the panels, and the editor or picker with them (U6).
                    disabled={saving}
                    onClick={onEdit}
                    className="shrink-0 p-2 ml-2 min-h-12 min-w-12 justify-center rounded-full hover:bg-gray-700 disabled:opacity-40 flex items-center"
                    title="Edit recipe"
                >
                    <Edit size={20} />
                </button>
            </div>
            {/* The narrower gap keeps all four on one row of a 360 px phone; if they wrap, the icons stay together. */}
            <div className="flex flex-wrap items-center justify-end gap-1 sm:gap-2 ml-auto">
                {clearMeal && <ClearMealButton clearMeal={clearMeal} saving={saving} />}
                <div className="flex items-center gap-1 sm:gap-2">
                    <button
                        onClick={toggleCanonical}
                        aria-pressed={showCanonical}
                        className={`p-2 min-h-12 min-w-12 justify-center rounded-full hover:bg-gray-700 flex items-center ${showCanonical ? 'bg-gray-700 text-indigo-400' : ''}`}
                        title={showCanonical ? "Show structured view" : "Show canonical view"}
                    >
                        <FileText size={20} />
                    </button>
                    <button
                        disabled={saving}
                        onClick={changeMeal}
                        className="p-2 min-h-12 min-w-12 justify-center rounded-full hover:bg-gray-700 disabled:opacity-40 flex items-center"
                        title="Change meal"
                    >
                        <ArrowLeftRight size={20} />
                    </button>
                    <button
                        onClick={() => hidePanel(false)}
                        className="p-2 min-h-12 min-w-12 justify-center rounded-full hover:bg-gray-700 flex items-center"
                        title="Exit recipe panel"
                    >
                        <X size={24} />
                    </button>
                </div>
            </div>
        </div>
    )
}

export default RecipePanelHeader;