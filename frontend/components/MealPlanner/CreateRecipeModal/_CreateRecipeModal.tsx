import { ChangeEvent, useId, useState } from 'react';
import { X } from 'lucide-react';
import dayjs from 'dayjs';

import { Recipe, RecipeCreate, RecipeKind } from '@/types/MealPlanTypes';
import SubmitButton from '@/components/shared/SubmitButton';
import { recipesAPI } from '@/api/recipesAPI';
import { APIError } from '@/api/baseAPI';
import ColorPicker from '@/components/shared/ColorPicker';
import { undefinedRecipeKindColor } from '@/assets/constants';

type CreateRecipeModalProps = {
    setShowCreateRecipeModal: (show: boolean) => void;
    fetchRecipes: () => void;
    recipeKinds: RecipeKind[];
    // Set: the modal edits this recipe through PUT instead of creating one.
    recipeToEdit?: Recipe | null;
    // Receives the PUT response after an edit is saved.
    onRecipeSaved?: (recipe: Recipe) => void;
};

const CreateRecipeModal = ({
    setShowCreateRecipeModal,
    fetchRecipes,
    recipeKinds,
    recipeToEdit,
    onRecipeSaved,
}: CreateRecipeModalProps) => {
    const recipeFormDataClean: RecipeCreate = {
        title: '',
        lastAssigned: dayjs().format("YYYY-MM-DD"),
        notes: '',
        tags: [],
        abbreviation: '', // the backend stores a blank abbreviation as null

        recipe_kind_id: 0 // meat, milk, fish, veg, vegan, other
    }
    // Edit mode starts from the recipe being edited; create mode from a blank form.
    const initialFormData = (): RecipeCreate => recipeToEdit
        ? {
            ...recipeFormDataClean,
            title: recipeToEdit.title,
            recipe_kind_id: recipeToEdit.recipe_kind_id,
            abbreviation: recipeToEdit.abbreviation ?? '',
        }
        : recipeFormDataClean;
    const initialColor = (): string | undefined => recipeToEdit
        ? recipeKinds.find(kind => kind.id === recipeToEdit.recipe_kind_id)?.color ?? undefinedRecipeKindColor
        : undefinedRecipeKindColor;
    const [recipeFormData, setRecipeFormData] = useState<RecipeCreate>(initialFormData);
    const [color, setColor] = useState<string | undefined>(initialColor);
    const [loading, setLoading] = useState<boolean>(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const titleId = useId();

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
        setSaveError(null);
        updateFormData(key, value)
    }

    const handleSelectChange = (e: ChangeEvent<HTMLSelectElement>) => {
        const target = e.target;
        const key = target.name;
        const value: number = +target.value;
        setSaveError(null);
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
        setRecipeFormData(initialFormData());
    }

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
        e.preventDefault();
        setSaveError(null);

        // The form is noValidate, so these checks replace the browser's own.
        const title = recipeFormData.title.trim();
        if (!title) {
            setSaveError('Enter a recipe title.');
            return;
        }
        if (!recipeFormData.recipe_kind_id) {
            setSaveError('Choose a recipe kind.');
            return;
        }

        setLoading(true);

        try {
            if (recipeToEdit) {
                // No duplicate pre-check here: it would find the recipe being edited.
                // The backend's 409 is authoritative and shows through the catch.
                const saved: Recipe = await recipesAPI.updateRecipe(recipeToEdit.id, {
                    title,
                    recipe_kind_id: recipeFormData.recipe_kind_id,
                    abbreviation: recipeFormData.abbreviation ?? '',
                });
                onRecipeSaved?.(saved);
                setShowCreateRecipeModal(false);
                await fetchRecipes();
                return;
            }

            const payload: RecipeCreate = { ...recipeFormData, title };

            // Check if submitted recipe exists in DB
            const recipeID: number = await getRecipeID(payload);
            if (recipeID) {
                setSaveError('Recipe already exists.');
                return;
            }

            await recipesAPI.createRecipe(payload);
            setShowCreateRecipeModal(false);

            await fetchRecipes();
        } catch (error) {
            console.error('Error handling recipe item:', error);
            setSaveError(error instanceof APIError ? error.message : 'Could not save the recipe.');
        } finally {
            // In finally, not the try: a failed request must not leave the button spinning.
            setLoading(false);
        }
    };
    
    return (
        <div className="fixed inset-0 p-4 bg-black/75 flex items-center justify-center z-20">
            <form
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="bg-gray-800 rounded-lg p-4 sm:p-6 w-full max-w-md border border-gray-700 max-h-full overflow-y-auto"
                onSubmit={handleSubmit}
                noValidate
            >

                {/* Header */}
                <div className="flex justify-between items-center mb-6">
                    <h3 id={titleId} className="text-xl font-bold">{recipeToEdit ? 'Edit Recipe' : 'Add New Recipe'}</h3>
                    <button
                        type="button"
                        aria-label="Close"
                        className="shrink-0 min-h-12 min-w-12 flex items-center justify-center p-2 rounded-full hover:bg-gray-700 disabled:opacity-50"
                        onClick={handleCancel}
                        disabled={loading}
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
                        id='title'
                        name='title'
                        className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                        value={recipeFormData.title}
                        onChange={handleInputChange}
                        autoFocus={true}
                    />
                </div>

                <div className="mb-4">
                    <label
                        htmlFor='abbreviation'
                        className="block text-sm font-medium mb-1">
                        Abbreviation (optional)
                    </label>
                    <input
                        type="text"
                        id='abbreviation'
                        name='abbreviation'
                        className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                        value={recipeFormData.abbreviation ?? ''}
                        onChange={handleInputChange}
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
                            id='recipe_kind_id'
                            name='recipe_kind_id'
                            className="w-[calc(100%-30px)] p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            onChange={handleSelectChange}
                            value={recipeFormData.recipe_kind_id || ''}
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

                {saveError && <p role="alert" className="mb-4 text-sm text-red-400">{saveError}</p>}

                {/* Footer Buttons */}
                <div className="flex justify-end">
                    <SubmitButton loading={loading} className="mr-2">
                        {recipeToEdit ? 'Save' : 'Add Recipe'}
                    </SubmitButton>
                    <button
                        type="button"
                        className="min-h-12 bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-500 transition-colors disabled:opacity-50"
                        onClick={handleCancel}
                        disabled={loading}
                    >
                        Cancel
                    </button>
                </div>
            </form>
        </div>
    )
}

export default CreateRecipeModal;