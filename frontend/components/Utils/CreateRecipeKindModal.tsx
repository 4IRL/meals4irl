import { ChangeEvent, ChangeEventHandler, useState } from 'react';
import { X } from 'lucide-react';
import { TailSpin } from 'react-loader-spinner';

import { RecipeKind, RecipeKindCreate } from '../../types/MealPlanTypes.ts';
import { keyframes } from '@emotion/react';
import { recipeKindsAPI } from '../../apiServiceClasses/recipeKindsAPI.ts';
import ColorPicker from '../shared/ColorPicker.tsx';

type CreateRecipeKindModal = {
    setShowCreateRecipeKindModal: (show: boolean) => void;
};

const CreateRecipeModal = ({ setShowCreateRecipeKindModal }: CreateRecipeKindModal) => {
    const recipeKindFormDataClean: RecipeKindCreate = {
        name: '', // meat, milk, fish, veg, vegan, other
        color: '' // hex, or bg-{color}-{transparency}
    }
    const [recipeKindFormData, setRecipeKindFormData] = useState<RecipeKindCreate>(recipeKindFormDataClean);
    const [loading, setLoading] = useState<boolean>(false);

    const updateFormData = (key: string, value: string) => {
        if (Object.keys(recipeKindFormData).includes(key)) {
            setRecipeKindFormData((prevFormData) => ({
                ...prevFormData,
                [key]: value,
            }));
        }
        console.log(recipeKindFormData)
    };

    const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
        setRecipeKindFormData((prevFormData) => ({
            ...prevFormData,
            'kind': e.target.value,
        }));
    }

    const handleColorChange = (e: ChangeEvent<HTMLSelectElement>) => {
        const target = e.target;
        const key = target.name;
        const value = target.value;
        updateFormData(key, value)
    }

    // If recipe with the same title exists already, prevent CreateRecipe operation
    const getRecipeKindID = async (recipeKindFormData: RecipeKindCreate): Promise<number> => {
        const recipeKindName: string = recipeKindFormData.name;

        const recipeKinds: RecipeKind[] = await recipeKindsAPI.getRecipeKinds();
        const foundRec = recipeKinds.find(kind => {
            return kind.kind === recipeKindName;
        });

        return foundRec ? foundRec.id : 0;
    }

    const handleCancel = () => {
        setShowCreateRecipeKindModal(false);
        setLoading(false);
        setRecipeKindFormData(recipeKindFormDataClean);
    }

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setLoading(true);

        try {
            // Check if submitted recipe exists in DB
            let recipeID: number = await getRecipeID(recipeKindFormData);
            console.log(recipeID)

            if (!recipeID) {
                console.log("New recipe!")
                const newRecipe: RecipeKind = await recipeKindsAPI.createRecipeKind(recipeKindFormData);
                console.log(newRecipe)
            }

            setLoading(false);
            setShowCreateRecipeKindModal(false);
        } catch (error) {
            console.error('Error handling ingredient/pantry item:', error);
        }
    };
    return (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-20">
            <form
                className="bg-gray-800 rounded-lg p-6 w-full max-w-md border border-gray-700"
                onSubmit={handleSubmit}
            >

                {/* Header */}
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xl font-bold">Add New Recipe</h3>
                    <button
                        className="p-2 rounded-full hover:bg-gray-700"
                        onClick={handleCancel}
                    >
                        <X size={20} />
                    </button>
                </div>

                <div className="mb-4">
                    <label
                        htmlFor='kind'
                        className="block text-sm font-medium mb-1">
                        Recipe Kind
                    </label>
                    <input
                        type="text"
                        name='kind'
                        className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                        onChange={handleInputChange}
                    />
                </div>
                <div className="mb-4">
                    <label
                        htmlFor='color'
                        className="block text-sm font-medium mb-1">
                        Recipe Kind
                    </label>
                    <ColorPicker
                        onChangeComplete={handleColorChange}
                    />
                    <input
                        type="text"
                        name='color'
                        className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                    />
                </div>

                {/* Footer Buttons */}
                <div className="flex justify-end">
                    <button
                        className="bg-gray-600 text-white px-4 py-2 rounded-lg mr-2 hover:bg-gray-500 transition-colors"
                        onClick={handleCancel}
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors"
                    >
                        Add Recipe Kind
                    </button>
                </div>
            </form>
        </div>
    )
}

export default CreateRecipeModal;