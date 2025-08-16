import { ArrowLeftRight, Edit, X } from "lucide-react";
import { mealCategoryColors } from '../../../assets/constants';

const RecipePanelHeader = ({ recipe, changeMeal, hidePanel }) => {
    
    return (
        <div className="flex justify-between items-center mb-6">
            <div className="flex items-center">
                <div className={`w-6 h-6 rounded-md ${mealCategoryColors[recipe.type]} mr-3`}></div>
                <h2 className="text-xl font-bold">{recipe.title}</h2>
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