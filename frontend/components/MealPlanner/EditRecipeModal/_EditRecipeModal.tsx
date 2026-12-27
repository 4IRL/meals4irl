import { ChangeEvent, useId, useState } from 'react';
import { X } from 'lucide-react';

import { Recipe, RecipeKind } from '@/types/MealPlanTypes';
import SubmitButton from '@/components/shared/SubmitButton';
import { recipesAPI } from '@/api/recipesAPI';
import { APIError } from '@/api/baseAPI';
import ColorPicker from '@/components/shared/ColorPicker';
import { undefinedRecipeKindColor } from '@/assets/constants';

type EditRecipeModalProps = {
    recipe: Recipe;
    recipeKinds: RecipeKind[];
    onClose: () => void;
    fetchRecipes: () => void;
    // Receives the PUT response.
    onRecipeSaved: (recipe: Recipe) => void;
};

// Edits a recipe's title, abbreviation and kind. New recipes come from ImportRecipe.
const EditRecipeModal = ({ recipe, recipeKinds, onClose, fetchRecipes, onRecipeSaved }: EditRecipeModalProps) => {
    const [formData, setFormData] = useState({
        title: recipe.title,
        abbreviation: recipe.abbreviation ?? '',
        recipe_kind_id: recipe.recipe_kind_id,
    });
    const [loading, setLoading] = useState<boolean>(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const titleId = useId();
    const color = recipeKinds.find(kind => kind.id === formData.recipe_kind_id)?.color ?? undefinedRecipeKindColor;

    const updateFormData = (key: string, value: string | number) => {
        setSaveError(null);
        setFormData(previous => ({ ...previous, [key]: value }));
    };
    const handleInputChange = ({ target }: ChangeEvent<HTMLInputElement>) => updateFormData(target.name, target.value);

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
        e.preventDefault();
        setSaveError(null);

        // The form is noValidate, so these checks replace the browser's own.
        const title = formData.title.trim();
        if (!title) {
            setSaveError('Enter a recipe title.');
            return;
        }
        if (!formData.recipe_kind_id) {
            setSaveError('Choose a recipe kind.');
            return;
        }

        setLoading(true);
        try {
            // A title another recipe has comes back as a 409 and shows through the catch.
            const saved: Recipe = await recipesAPI.updateRecipe(recipe.id, { ...formData, title });
            onRecipeSaved(saved);
            onClose();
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
                    <h3 id={titleId} className="text-xl font-bold">Edit Recipe</h3>
                    <button
                        type="button"
                        aria-label="Close"
                        className="shrink-0 min-h-12 min-w-12 flex items-center justify-center p-2 rounded-full hover:bg-gray-700 disabled:opacity-50"
                        onClick={onClose}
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
                        value={formData.title}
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
                        value={formData.abbreviation}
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
                            onChange={event => updateFormData(event.target.name, Number(event.target.value))}
                            value={formData.recipe_kind_id || ''}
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
                        Save
                    </SubmitButton>
                    <button
                        type="button"
                        className="min-h-12 bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-500 transition-colors disabled:opacity-50"
                        onClick={onClose}
                        disabled={loading}
                    >
                        Cancel
                    </button>
                </div>
            </form>
        </div>
    )
}

export default EditRecipeModal;