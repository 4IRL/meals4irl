import { X } from 'lucide-react';
import { mealTypes } from '../../assets/constants.ts';

function CreateRecipeModal({ setShowCreateRecipeModal }) {
    return (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-20">
            <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md border border-gray-700">

                {/* Header */}
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xl font-bold">Add New Recipe</h3>
                    <button onClick={() => setShowCreateRecipeModal(false)} className="p-2 rounded-full hover:bg-gray-700">
                        <X size={20} />
                    </button>
                </div>


                <div className="mb-4">
                    <label className="block text-sm font-medium mb-1">Recipe Name</label>
                    <input type="text" className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white" />
                </div>

                <div className="mb-6">
                    <label className="block text-sm font-medium mb-1">Recipe Type</label>
                    <select className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white">
                        {mealTypes.map(type => (
                            <option key={type} value={type}>{type}</option>
                        ))}
                    </select>
                </div>

                {/* Footer Buttons */}
                <div className="flex justify-end">
                    <button onClick={() => setShowCreateRecipeModal(false)} className="bg-gray-600 text-white px-4 py-2 rounded-lg mr-2 hover:bg-gray-500 transition-colors">
                        Cancel
                    </button>
                    <button className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors">
                        Add Recipe
                    </button>
                </div>
            </div>
        </div>
    )
}

export default CreateRecipeModal;