import { ChangeEvent, useState } from 'react';
import { X } from 'lucide-react';
import CircularProgress from '@mui/material/CircularProgress';
import dayjs from 'dayjs';

import { Recipe, RecipeCreate, RecipeKind } from '@/types/MealPlanTypes';
import { recipesAPI } from '@/api/recipesAPI';
import ColorPicker from '@/components/shared/ColorPicker';
import { undefinedRecipeKindColor } from '@/assets/constants';

type CreateRecipeModalProps = {
    setShowCreateRecipeModal: (show: boolean) => void;
    fetchRecipes: () => void;
    recipeKinds: RecipeKind[];
};

const CreateRecipeModal = ({ setShowCreateRecipeModal, fetchRecipes, recipeKinds }: CreateRecipeModalProps) => {
    const recipeFormDataClean: RecipeCreate = {
        title: '',
        lastAssigned: dayjs().format("YYYY-MM-DD"),
        notes: '',
        tags: [],

        recipe_kind_id: 0 // meat, milk, fish, veg, vegan, other
    }
    const [recipeFormData, setRecipeFormData] = useState<RecipeCreate>(recipeFormDataClean);
    const [color, setColor] = useState<string | undefined>(undefinedRecipeKindColor);
    const [loading, setLoading] = useState<boolean>(false);

    // Annoying that this doesn't work for some reason...
    // const updateFormDataStreamlined = (e: ChangeEvent) => {
    //     const target = e.target;
    //     const key = target.name;
    //     const value = target.value;

    //     if (Object.keys(recipeFormData).includes(key)) {
    //         setRecipeFormData((prevFormData) => ({
    //             ...prevFormData,
    //             [key]: value,
    //         }));
    //     }
    // };

    const updateFormData = (key: string, value: string | number) => {
        if (Object.keys(recipeFormData).includes(key)) {
            setRecipeFormData((prevFormData) => ({
                ...prevFormData,
                [key]: value,
            }));
        }
    };

    const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
        const target = e.target;
        const key = target.name;
        const value = target.value;
        updateFormData(key, value)
    }

    const handleSelectChange = (e: ChangeEvent<HTMLSelectElement>) => {
        const target = e.target;
        const key = target.name;
        const value: number = +target.value;
        updateFormData(key, value);
        handleChangeComplete(value)
    }

    const handleChangeComplete  = (value: number) => {
        const recipeKind: RecipeKind | undefined = recipeKinds.find(kind => kind.id == value);
        setColor(recipeKind?.color ?? '')
    };

    // If recipe with the same title exists already, prevent CreateRecipe operation
    const getRecipeID = async (recipeFormData: RecipeCreate): Promise<number> => {
        const recipeTitle: string = recipeFormData.title;

        const recipes: Recipe[] = await recipesAPI.getRecipes();
        const foundRec = recipes.find(recipe => {
            return recipe.title === recipeTitle;
        });

        return foundRec ? foundRec.id : 0;
    }

    const handleCancel = () => {
        setShowCreateRecipeModal(false);
        setLoading(false);
        setRecipeFormData(recipeFormDataClean);
    }

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
        e.preventDefault();
        setLoading(true);

        try {
            // Check if submitted recipe exists in DB
            const recipeID: number = await getRecipeID(recipeFormData);

            if (!recipeID) {
                await recipesAPI.createRecipe(recipeFormData);
            }
            
            setShowCreateRecipeModal(false);

            await fetchRecipes();
        } catch (error) {
            console.error('Error handling recipe item:', error);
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
                        htmlFor='title'
                        className="block text-sm font-medium mb-1">
                        Recipe Title
                    </label>
                    <input
                        type="text"
                        name='title'
                        className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                        onChange={handleInputChange}
                        autoFocus={true}
                    />
                </div>

                <div className="mb-6">
                    <label
                        htmlFor='recipe_kind_id'
                        className="block text-sm font-medium mb-1">
                        Recipe Kind
                    </label>
                    <div className="flex">
                        <select
                            name='recipe_kind_id'
                            className="w-[calc(100%-30px)] p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            onChange={handleSelectChange}
                            defaultValue=""
                            required
                        >
                            <option value="" disabled hidden>Categorize this meal...</option>
                            {recipeKinds.map(kind => (
                                <option
                                    key={kind.id}
                                    value={kind.id}
                                >
                                    {kind.name}
                                </option>
                            ))}
                        </select>
                        <div className="mx-2">
                            <ColorPicker
                                color={color}
                                pickerOn={false}
                            />
                        </div>
                    </div>
                </div>

                {/* Footer Buttons */}
                <div className="flex justify-end">
                    <button
                        type="submit"
                        disabled={loading}
                        className="bg-indigo-600 text-white px-4 py-2 mr-2 rounded-lg hover:bg-indigo-700 transition-colors inline-flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                        {loading && <CircularProgress size={16} color="inherit" />}
                        Add Recipe
                    </button>
                    <button
                        type="button"
                        className="bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-500 transition-colors"
                        onClick={handleCancel}
                    >
                        Cancel
                    </button>
                </div>
            </form>
        </div>
    )
}

export default CreateRecipeModal;