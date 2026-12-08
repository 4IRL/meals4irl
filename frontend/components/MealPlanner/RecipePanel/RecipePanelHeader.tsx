import { ArrowLeftRight, Edit, FileText, X } from "lucide-react";

interface RecipePanelHeaderProps {
    hidePanel: (useState: boolean) => void;
    changeMeal: () => void;
    toggleCanonical: () => void;
    showCanonical: boolean;
    recipeTitle?: string;
    recipeKindColor?: string;
    onEdit: () => void;
}

const RecipePanelHeader = ({ hidePanel, changeMeal, toggleCanonical, showCanonical, recipeTitle, recipeKindColor, onEdit }: RecipePanelHeaderProps) => {

    return (
        <div className="flex justify-between items-center mb-6">
            <div className="flex items-center">
                <div className={`w-6 h-6 rounded-md ${recipeKindColor} mr-3`}></div>
                <h2 className="text-xl font-bold">{recipeTitle}</h2>
                <button
                    type="button"
                    onClick={onEdit}
                    className="p-2 ml-2 rounded-full hover:bg-gray-700 flex items-center"
                    title="Edit recipe"
                >
                    <Edit size={20} />
                </button>
            </div>
            <div className="flex items-center">
                <button
                    onClick={toggleCanonical}
                    aria-pressed={showCanonical}
                    className={`p-2 mr-2 rounded-full hover:bg-gray-700 flex items-center ${showCanonical ? 'bg-gray-700 text-indigo-400' : ''}`}
                    title={showCanonical ? "Show structured view" : "Show canonical view"}
                >
                    <FileText size={20} />
                </button>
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