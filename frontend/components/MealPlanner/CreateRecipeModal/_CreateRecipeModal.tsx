import { ChangeEvent, ChangeEventHandler, useState } from 'react';
import { X } from 'lucide-react';
import { TailSpin } from 'react-loader-spinner';
import { DatePicker, LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';

import { Recipe, RecipeCreate, RecipeKind } from '../../../types/MealPlanTypes.ts';
import { recipesAPI } from '../../../apiServiceClasses/recipesAPI.ts';
import { keyframes } from '@emotion/react';
import ColorPicker from '../../shared/ColorPicker.tsx';
import { ColorChangeHandler, ColorResult } from 'react-color';
import { undefinedRecipeKindColor } from '../../../assets/constants.ts';

type CreateRecipeModalProps = {
    setShowCreateRecipeModal: (show: boolean) => void;
    recipeKinds: RecipeKind[];
};

const CreateRecipeModal = ({ setShowCreateRecipeModal, recipeKinds }: CreateRecipeModalProps) => {
    const recipeFormDataClean: RecipeCreate = {
        title: '',
        lastAssigned: dayjs().format("YYYY-MM-DD"),
        notes: '',
        tags: [],
        recipeInstructions: [],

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

    const updateFormData = (key: string, value: string) => {
        if (Object.keys(recipeFormData).includes(key)) {
            setRecipeFormData((prevFormData) => ({
                ...prevFormData,
                [key]: value,
            }));
        }
        console.log(recipeFormData)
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
        const value = target.value;
        updateFormData(key, value);
        handleChangeComplete(value)
    }

    const handleChangeComplete  = (value: string) => {
        const recipeKind: RecipeKind | null = recipeKinds.find(kind => kind.name == value) ?? null;
        setColor(recipeKind?.color)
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

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setLoading(true);

        try {
            // Check if submitted recipe exists in DB
            let recipeID: number = await getRecipeID(recipeFormData);
            console.log(recipeID)

            if (!recipeID) {
                console.log("New recipe!")
                const newRecipe: Recipe = await recipesAPI.createRecipe(recipeFormData);
                console.log(newRecipe)
            }

            setLoading(false);
            setShowCreateRecipeModal(false);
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
                        htmlFor='title'
                        className="block text-sm font-medium mb-1">
                        Recipe Title
                    </label>
                    <input
                        type="text"
                        name='title'
                        className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                        onChange={handleInputChange}
                    />
                </div>

                <div className="mb-6">
                    <label
                        htmlFor='kind'
                        className="block text-sm font-medium mb-1">
                        Recipe Kind
                    </label>
                    <div className="flex">
                        <select
                            name='kind'
                            className="w-[calc(100%-30px)] p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            onChange={handleSelectChange}
                            defaultValue=""
                            required
                        >
                            <option value="" disabled selected hidden>Categorize this meal...</option>
                            {recipeKinds.map(kind => (
                                <option
                                    key={kind.name}
                                    value={kind.name}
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
                        className="bg-gray-600 text-white px-4 py-2 rounded-lg mr-2 hover:bg-gray-500 transition-colors"
                        onClick={handleCancel}
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors"
                    >
                        Add Recipe
                    </button>
                </div>
            </form>
        </div>
    )
}

export default CreateRecipeModal;