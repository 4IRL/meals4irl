import { ChangeEvent, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import Dialog from '@mui/material/Dialog';
import useMediaQuery from '@mui/material/useMediaQuery';
import { X } from 'lucide-react';

import { Ingredient, Recipe, RecipeInstruction, RecipeKind, RecipeUpdate } from '@/types/MealPlanTypes';
import SubmitButton from '@/components/shared/SubmitButton';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { recipesAPI } from '@/api/recipesAPI';
import { APIError } from '@/api/baseAPI';
import { iconButtonClasses } from '@/components/shared/buttonStyles';
import ColorPicker from '@/components/shared/ColorPicker';
import ConfirmDialog from '@/components/shared/ConfirmDialog';
import { undefinedRecipeKindColor } from '@/assets/constants';
import { useVisibleViewport } from '@/hooks/useVisibleViewport';
import {
    editedLineName, isEdited, isLineChanged, LineEdit, lineError, mergeLatest, removeLine, startLineEdit, toLineSave
} from '@/lib/recipeLineEdit';

import IngredientLines from './IngredientLines';
import { ADD_LINE_ID, rowId } from './lineIds';

type EditRecipeModalProps = {
    recipe: Recipe;
    recipeKinds: RecipeKind[];
    onClose: () => void;
    fetchRecipes: () => void;
    // Receives the recipe as saved; it can come after closing, when another recipe may be open.
    onRecipeSaved: (recipe: Recipe) => void;
};

// Backend detail of the duplicate-title 409; every other 409 of a save with lines means that they
// changed on another device.
const DUPLICATE_TITLE_DETAIL = 'Recipe already exists.';
const REFUSED_ERROR = 'The recipe could not be saved. Nothing was changed.';
// The backend's sentence for a refusal, unless it is a list of field errors or has no text of its own.
const refusalText = ({ message }: APIError): string => (/^[[{]|^HTTP error/.test(message) ? REFUSED_ERROR : message);
const UNKNOWN_SAVE_ERROR = 'The connection dropped while saving, so your changes may already be saved. '
    + 'Press Save again to check; nothing is saved twice.';
const NOT_SAVED_ERROR = 'Could not save the recipe. Your changes are still here; try again.';
const CHANGED_ELSEWHERE_ERROR = 'This recipe was changed on another device. Check the marked ingredients, then save again.';

type LinesData = { edit: LineEdit; steps: RecipeInstruction[]; catalog: Ingredient[] };

const focusLater = (id: string) => setTimeout(() => {
    const element = document.getElementById(id);
    element?.scrollIntoView({ block: 'nearest' });
    element?.focus({ preventScroll: true });
});

// Edits a recipe's title, abbreviation, kind and ingredient lines. New recipes come from ImportRecipe.
const EditRecipeModal = ({ recipe, recipeKinds, onClose, fetchRecipes, onRecipeSaved }: EditRecipeModalProps) => {
    const [formData, setFormData] = useState({
        title: recipe.title,
        abbreviation: recipe.abbreviation ?? '',
        recipe_kind_id: recipe.recipe_kind_id,
    });
    // Null until loaded; the rest of the form can be saved without them.
    const [data, setData] = useState<LinesData | null>(null);
    const [loadError, setLoadError] = useState<boolean>(false);
    const [openKey, setOpenKey] = useState<number | null>(null);
    const [showErrors, setShowErrors] = useState<boolean>(false);
    const [loading, setLoading] = useState<boolean>(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [asking, setAsking] = useState<{ kind: 'close' } | { kind: 'remove'; key: number } | null>(null);
    // The control that opened the question, to return to when it is taken back.
    const askedFromRef = useRef<Element | null>(null);
    const savingRef = useRef(false);
    // The last save whose answer never came, with the lines it sent: it may be stored.
    const unansweredRef = useRef<{ sent: LineEdit | null } | null>(null);
    // The recipe as last read after a save that did not go through.
    const latestRef = useRef<Recipe | null>(null);
    const titleId = useId();
    const fullScreen = useMediaQuery('(max-width: 639px)');
    const visible = useVisibleViewport();
    const visibleHeight = visible?.height ?? Infinity;
    const lastHeightRef = useRef(visibleHeight);
    // A keyboard that opens or grows shrinks the dialog around the field being edited, so bring the
    // field back. Only then: at any other time where the user scrolled to stands.
    useLayoutEffect(() => {
        const shrank = visibleHeight < lastHeightRef.current;
        lastHeightRef.current = visibleHeight;
        const field = document.activeElement;
        if (shrank && field?.closest('[data-scroller]')) field.scrollIntoView({ block: 'nearest' });
    }, [visibleHeight]);
    const color = recipeKinds.find(kind => kind.id === formData.recipe_kind_id)?.color ?? undefinedRecipeKindColor;

    // Always read again: the open recipe may be hours old on a kiosk, or not have its lines yet.
    const load = useCallback(async () => {
        setLoadError(false);
        try {
            const [latest, catalog] = await Promise.all([recipesAPI.getRecipe(recipe.id), ingredientsAPI.getIngredients()]);
            setData({ edit: startLineEdit(latest.recipeIngredients ?? []), steps: latest.instructions ?? [], catalog });
        } catch {
            // BaseAPI has logged it.
            setLoadError(true);
        }
    }, [recipe.id]);
    useEffect(() => { load(); }, [load]);

    const updateFormData = (key: string, value: string | number) => {
        setSaveError(null);
        setFormData(previous => ({ ...previous, [key]: value }));
    };
    const handleInputChange = ({ target }: ChangeEvent<HTMLInputElement>) => updateFormData(target.name, target.value);

    const updateLines = (change: (edit: LineEdit) => LineEdit) => {
        setSaveError(null);
        setData(previous => previous && { ...previous, edit: change(previous.edit) });
    };

    const title = formData.title.trim();
    // Only what was changed here is sent, so a change made elsewhere meanwhile is not undone.
    const changedFields: RecipeUpdate = {
        ...(title !== recipe.title.trim() && { title }),
        ...(formData.abbreviation.trim() !== (recipe.abbreviation ?? '') && { abbreviation: formData.abbreviation }),
        ...(formData.recipe_kind_id !== recipe.recipe_kind_id && { recipe_kind_id: formData.recipe_kind_id }),
    };
    const edited = Object.keys(changedFields).length > 0 || (data !== null && isEdited(data.edit));

    const ask = (question: NonNullable<typeof asking>) => {
        askedFromRef.current = document.activeElement;
        setAsking(question);
    };
    const takeBack = () => {
        setAsking(null);
        const opener = askedFromRef.current;
        setTimeout(() => { if (opener instanceof HTMLElement) opener.focus(); });
    };

    const requestClose = () => {
        if (loading) return;
        // MUI keeps Escape from reaching the question's own listener.
        if (asking) takeBack();
        else if (edited) ask({ kind: 'close' });
        else leave();
    };

    // Closes without saving. The open recipe then shows what is stored, as far as this modal learned it.
    const leave = () => {
        if (latestRef.current) onRecipeSaved(latestRef.current);
        onClose();
        // The unanswered save may have worked.
        if (unansweredRef.current) recipesAPI.getRecipe(recipe.id).then(onRecipeSaved).catch(() => undefined);
    };

    const removeAsked = (key: number) => {
        const index = data?.edit.lines.findIndex(line => line.key === key) ?? -1;
        const rest = data?.edit.lines.filter(line => line.key !== key) ?? [];
        const next = rest[Math.min(index, rest.length - 1)];
        updateLines(state => removeLine(state, key));
        setAsking(null);
        setOpenKey(null);
        focusLater(next ? rowId(next.key) : ADD_LINE_ID);
    };

    const requestRemove = (key: number) => {
        const line = data?.edit.lines.find(candidate => candidate.key === key);
        // A line just added and still blank has nothing to lose.
        if (line && !line.stored && !isLineChanged(line)) removeAsked(key);
        else ask({ kind: 'remove', key });
    };

    const finish = async (saved: Recipe) => {
        onRecipeSaved(saved);
        onClose();
        await fetchRecipes();
    };

    // Reads the stored recipe and carries the edits over to it.
    type Found = { latest: Recipe; edit: LineEdit | null };
    const lookAgain = async (current: LinesData | null, sent: LineEdit | null): Promise<Found> => {
        const latest = await recipesAPI.getRecipe(recipe.id);
        latestRef.current = latest;
        if (!current) return { latest, edit: null };
        const edit = mergeLatest(current.edit, latest.recipeIngredients ?? [], sent);
        setData({ ...current, edit, steps: latest.instructions ?? [] });
        return { latest, edit };
    };
    const hasNotice = (edit: LineEdit | null): boolean => edit !== null && edit.lines.some(line => line.notice !== null);
    const isSaved = ({ latest, edit }: Found): boolean =>
        !(edit && isEdited(edit)) && !hasNotice(edit) && Object.entries(changedFields).every(([field, value]) =>
            (latest[field as keyof RecipeUpdate & keyof Recipe] ?? '') === (typeof value === 'string' ? value.trim() : value));

    const save = async (): Promise<void> => {
        let current = data;
        if (unansweredRef.current) {
            try {
                const found = await lookAgain(current, unansweredRef.current.sent);
                unansweredRef.current = null;
                if (isSaved(found)) return await finish(found.latest);
                if (hasNotice(found.edit)) return setSaveError(CHANGED_ELSEWHERE_ERROR);
                if (current && found.edit) current = { ...current, edit: found.edit };
            } catch {
                return setSaveError(UNKNOWN_SAVE_ERROR);
            }
        }
        const lines = current && toLineSave(current.edit);
        try {
            // A title another recipe has comes back as a 409 and shows through the catch.
            await finish(await recipesAPI.updateRecipe(recipe.id, { ...changedFields, ...lines }));
        } catch (error) {
            console.error('Error handling recipe item:', error);
            if (error instanceof APIError && error.status < 500) {
                setSaveError(refusalText(error));
                if (lines && error.status === 409 && error.message !== DUPLICATE_TITLE_DETAIL) {
                    // Show what changed elsewhere. Without it, the message still stands.
                    await lookAgain(current, null).catch(() => undefined);
                }
                return;
            }
            // No answer, or a server error that may come from the proxy: look instead of guessing.
            try {
                const found = await lookAgain(current, current && current.edit);
                if (isSaved(found)) await finish(found.latest);
                else setSaveError(hasNotice(found.edit) ? CHANGED_ELSEWHERE_ERROR : NOT_SAVED_ERROR);
            } catch {
                unansweredRef.current = { sent: current && current.edit };
                setSaveError(UNKNOWN_SAVE_ERROR);
            }
        }
    };

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
        e.preventDefault();
        if (savingRef.current) return;
        setSaveError(null);

        // The form is noValidate, so these checks replace the browser's own.
        if (!title) {
            setSaveError('Enter a recipe title.');
            return;
        }
        if (!formData.recipe_kind_id) {
            setSaveError('Choose a recipe kind.');
            return;
        }
        const wrong = data?.edit.lines.find(line => lineError(line) !== null);
        if (wrong) {
            setShowErrors(true);
            setOpenKey(wrong.key);
            setSaveError(`Check ${editedLineName(wrong)}: ${lineError(wrong)}`);
            focusLater(rowId(wrong.key));
            return;
        }

        savingRef.current = true;
        setLoading(true);
        try {
            await save();
        } finally {
            // In finally, not the try: a failed request must not leave the button spinning.
            savingRef.current = false;
            setLoading(false);
        }
    };

    const askedLine = asking?.kind === 'remove' ? data?.edit.lines.find(line => line.key === asking.key) : undefined;

    return (
        <Dialog
            open
            fullScreen={fullScreen}
            fullWidth
            maxWidth="sm"
            onClose={requestClose}
            aria-labelledby={titleId}
            slotProps={{
                paper: {
                    sx: {
                        backgroundColor: '#1f2937', // gray-800
                        backgroundImage: 'none',
                        color: 'white',
                        ...(!fullScreen && { border: '1px solid #374151', borderRadius: '0.5rem' }), // gray-700
                        ...(visible && (fullScreen
                            ? { position: 'absolute', top: visible.top, height: visible.height }
                            : { position: 'absolute', top: visible.top, my: '8px', maxHeight: visible.height - 16 })),
                    },
                },
            }}
        >
            <form className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit} noValidate>

                {/* Header */}
                <div className="flex shrink-0 justify-between items-center border-b border-gray-700 px-4 py-1 sm:px-6">
                    <h3 id={titleId} className="text-xl font-bold">Edit Recipe</h3>
                    <button
                        type="button"
                        aria-label="Close"
                        className={iconButtonClasses}
                        onClick={requestClose}
                        disabled={loading}
                    >
                        <X size={20} aria-hidden="true" />
                    </button>
                </div>

                {/* relative: the visually hidden status is absolute and must scroll with this pane. */}
                <div data-scroller className="relative min-h-0 flex-1 overflow-y-auto p-4 sm:px-6">
                    <fieldset disabled={loading} className="min-w-0">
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

                        {data ? (
                            <IngredientLines
                                edit={data.edit}
                                steps={data.steps}
                                catalog={data.catalog}
                                openKey={openKey}
                                showErrors={showErrors}
                                update={updateLines}
                                onOpen={setOpenKey}
                                onRemove={requestRemove}
                            />
                        ) : loadError ? (
                            <div className="flex flex-wrap items-center gap-2">
                                <p role="alert" className="text-red-400">Could not load the ingredients.</p>
                                <button type="button" className="min-h-12 px-2 underline" onClick={load}>Retry</button>
                            </div>
                        ) : (
                            <p className="text-gray-400">Loading ingredients…</p>
                        )}
                    </fieldset>
                </div>

                {/* Footer */}
                <div className="shrink-0 border-t border-gray-700 px-4 py-2 sm:px-6">
                    {saveError && <p role="alert" className="mb-2 text-sm text-red-400 wrap-anywhere">{saveError}</p>}
                    <div className="flex justify-end">
                        <SubmitButton loading={loading} className="mr-2">
                            Save
                        </SubmitButton>
                        <button
                            type="button"
                            className="min-h-12 bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-500 transition-colors disabled:opacity-50"
                            onClick={requestClose}
                            disabled={loading}
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            </form>

            <ConfirmDialog
                open={asking !== null}
                title={asking?.kind === 'remove' ? 'Remove ingredient?' : 'Discard your changes?'}
                confirmLabel={asking?.kind === 'remove' ? 'Remove' : 'Discard'}
                cancelLabel={asking?.kind === 'remove' ? 'Cancel' : 'Keep editing'}
                onConfirm={() => { if (asking?.kind === 'remove') removeAsked(asking.key); else leave(); }}
                onCancel={takeBack}
            >
                <p>
                    {askedLine
                        ? `${editedLineName(askedLine)} will be taken out of the recipe when you save.`
                        : unansweredRef.current
                            ? 'The last save got no answer, so these changes may already be saved.'
                            : 'The changes to this recipe have not been saved.'}
                </p>
            </ConfirmDialog>
        </Dialog>
    )
}

export default EditRecipeModal;
