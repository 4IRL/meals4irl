import { ArrowLeftRight, Edit, X } from "lucide-react";

import { Recipe } from "../../../types/MealPlanTypes";

interface RecipePanelHeaderProps {
    hidePanel: (useState: boolean) => void;
    changeMeal: () => void;
    recipeTitle?: string;
    recipeKindColor?: string;
}

const RecipePanelHeader = ({ hidePanel, changeMeal, recipeTitle, recipeKindColor }: RecipePanelHeaderProps) => {
    
    return (
        <div className="flex justify-between items-center mb-6">
            <div className="flex items-center">
                <div className={`w-6 h-6 rounded-md ${recipeKindColor} mr-3`}></div>
                <h2 className="text-xl font-bold">{recipeTitle}</h2>
                <button
                    // onClick={TODO: implement edit functionality}
                    className="p-2 ml-2 rounded-full hover:bg-gray-700 flex items-center"
                    title="Edit recipe"
                >
                    <Edit size={20} />
                </button>
            </div>
            <div className="flex items-center">
                {/* TODO:  */}
                <button
                    onClick={changeMeal}
                    className="p-2 mr-2 rounded-full hover:bg-gray-700 flex items-center"
                    title="Change meal"
                >
                    <ArrowLeftRight size={20} />
                </button>
                <button
                    onClick={() => hidePanel(false)}
                    className="p-2 rounded-full hover:bg-gray-700"
                    title="Exit recipe panel"
                >
                    <X size={24} />
                </button>
            </div>
        </div>
    )
}

export default RecipePanelHeader;