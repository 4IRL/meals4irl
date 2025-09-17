import { ChangeEvent, ChangeEventHandler, useState } from 'react';
import { X } from 'lucide-react';
import { TailSpin } from 'react-loader-spinner';

import { RecipeKind, RecipeKindCreate } from '../../types/MealPlanTypes.ts';
import { keyframes } from '@emotion/react';
import { recipeKindsAPI } from '../../apiServiceClasses/recipeKindsAPI.ts';
import ColorPicker from '../shared/ColorPicker.tsx';
import { ColorChangeHandler, ColorResult } from 'react-color';
import { undefinedRecipeKindColor } from '../../assets/constants.ts';

type CreateRecipeKindModal = {
    setShowCreateRecipeKindModal: (show: boolean) => void;
};

const CreateRecipeKindModal = ({ setShowCreateRecipeKindModal }: CreateRecipeKindModal) => {
    const recipeKindFormDataClean: RecipeKindCreate = {
        name: '', // meat, milk, fish, veg, vegan, other
        color: '' // hex, or bg-{color}-{transparency}
    }
    const [recipeKindFormData, setRecipeKindFormData] = useState<RecipeKindCreate>(recipeKindFormDataClean);
    const [color, setColor] = useState<string>(undefinedRecipeKindColor);

    const [loading, setLoading] = useState<boolean>(false);

    const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
        setRecipeKindFormData((prevFormData) => ({
            ...prevFormData,
            'name': e.target.value,
        }));
    }

    const handleChangeComplete: ColorChangeHandler = (color: ColorResult, event: ChangeEvent<HTMLInputElement>) => {
        const newColor = color.hex;
        setColor(newColor);
        setRecipeKindFormData((prevFormData) => ({
            ...prevFormData,
            'color': newColor,
        }));
    };

    // If recipe with the same title exists already, prevent CreateRecipe operation
    const getRecipeKindID = async (recipeKindFormData: RecipeKindCreate): Promise<number> => {
        const recipeKindName: string = recipeKindFormData.name;

        const recipeKinds: RecipeKind[] = await recipeKindsAPI.getRecipeKinds();
        const foundRec = recipeKinds.find(kind => {
            return kind.name === recipeKindName;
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
            let recipeKindID: number = await getRecipeKindID(recipeKindFormData);
            console.log(recipeKindID)

            if (!recipeKindID) {
                console.log("New recipe kind!")
                const newRecipeKind: RecipeKind = await recipeKindsAPI.createRecipeKind(recipeKindFormData);
                console.log(newRecipeKind)
            }

            setLoading(false);
            setShowCreateRecipeKindModal(false);
        } catch (error) {
            console.error('Error handling recipe kind:', error);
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
                        Kind Color
                    </label>
                    <ColorPicker
                        onChangeComplete={handleChangeComplete}
                        color={color}
                        pickerOn={true}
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

export default CreateRecipeKindModal;