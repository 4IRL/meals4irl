import { ChangeEvent, useState } from 'react';
import { X } from 'lucide-react';
import CircularProgress from '@mui/material/CircularProgress';

import { RecipeKind, RecipeKindCreate } from '@/types/MealPlanTypes';
import { recipeKindsAPI } from '@/api/recipeKindsAPI';
import ColorPicker from '@/components/shared/ColorPicker';
import { ColorChangeHandler, ColorResult } from 'react-color';
import { undefinedRecipeKindColor } from '@/assets/constants';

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

    const handleChangeComplete: ColorChangeHandler = (color: ColorResult) => {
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
            const recipeKindID: number = await getRecipeKindID(recipeKindFormData);

            if (!recipeKindID) {
                const newRecipeKind: RecipeKind = await recipeKindsAPI.createRecipeKind(recipeKindFormData);
                console.log(newRecipeKind)
            }

            setShowCreateRecipeKindModal(false);
        } catch (error) {
            console.error('Error handling recipe kind:', error);
        } finally {
            // Clears the spinner on the error path too: the old setLoading(false)
            // sat inside the try, so a failed request left the button spinning.
            setLoading(false);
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
                        type="button"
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
                        required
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
                        type="submit"
                        disabled={loading}
                        className="bg-indigo-600 text-white px-4 py-2 mr-2 rounded-lg hover:bg-indigo-700 transition-colors inline-flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                        {loading && <CircularProgress size={16} color="inherit" />}
                        Add Recipe Kind
                    </button>
                    <button
                        type="button"
                        className="bg-gray-600 text-white px-4 py-2 rounded-lg  hover:bg-gray-500 transition-colors"
                        onClick={handleCancel}
                    >
                        Cancel
                    </button>
                </div>
            </form>
        </div>
    )
}

export default CreateRecipeKindModal;