import { ChangeEvent, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import Dialog from '@mui/material/Dialog';
import useMediaQuery from '@mui/material/useMediaQuery';
import { X } from 'lucide-react';

import { Ingredient, Recipe, RecipeKind } from '@/types/MealPlanTypes';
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
    hasNews, isFound, isRecipeChanged, isWithoutSteps, readAgain, RecipeEdit, startRecipeEdit, STEPS_NOTICE, stepsToSave, takeStoredSteps, toAsRead, toRecipeSave,
    withLines
} from '@/lib/recipeEdit';
import { editedLineName, isLineChanged, LineEdit, lineError, removeLine } from '@/lib/recipeLineEdit';
import { EditStep, removeStep, startSteps, stepError, stepsUsing } from '@/lib/recipeStepEdit';
import { newSaveId } from '@/lib/saveId';

import IngredientLines from './IngredientLines';
import InstructionSteps from './InstructionSteps';
import { ADD_LINE_ID, ADD_STEP_ID, rowId, stepRowId } from './lineIds';

type EditRecipeModalProps = {
    recipe: Recipe;
    recipeKinds: RecipeKind[];
    onClose: () => void;
    fetchRecipes: () => void;
    // Receives the recipe as saved; it can come after closing, when another recipe may be open.
    onRecipeSaved: (recipe: Recipe) => void;
};

// Backend detail of the duplicate-title 409; any other 409 can mean that the recipe changed since.
const DUPLICATE_TITLE_DETAIL = 'Recipe already exists.';
const REFUSED_ERROR = 'The recipe could not be saved. Nothing was changed.';
// The backend's sentence for a refusal, unless it is a list of field errors or has no text of its own.
const refusalText = ({ message }: APIError): string => (/^[[{]|^HTTP error/.test(message) ? REFUSED_ERROR : message);
const UNKNOWN_SAVE_ERROR = 'The last save got no answer, so it may be stored or not. '
    + 'Press Save to check first; until then nothing more is sent.';
const NOT_ALL_SAVED_ERROR = 'Your changes are not all saved. They are still here; save again.';
const MAY_ARRIVE_ERROR = 'What you see is stored, but an earlier save got no answer and may still arrive. Save again to make sure.';
const NO_STEPS_ERROR = 'The steps were not saved: the server still runs an older version of this app. '
    + 'Any other changes are saved. Your steps are still here; save again once the server is updated.';
const CHANGED_SINCE_ERROR = 'Check the changes, then save again.';

const focusLater = (id: string) => setTimeout(() => {
    const element = document.getElementById(id);
    element?.scrollIntoView({ block: 'nearest' });
    element?.focus({ preventScroll: true });
});

// Edits a recipe's title, abbreviation, kind, ingredient lines and steps. New recipes come from ImportRecipe.
const EditRecipeModal = ({ recipe, recipeKinds, onClose, fetchRecipes, onRecipeSaved }: EditRecipeModalProps) => {
    const [edit, setEdit] = useState<RecipeEdit>(() => startRecipeEdit(recipe));
    // The same, for what continues after a request.
    const editRef = useRef(edit);
    const [catalog, setCatalog] = useState<Ingredient[] | null>(null);
    const [loadError, setLoadError] = useState<boolean>(false);
    const [openKey, setOpenKey] = useState<number | null>(null);
    const [openStep, setOpenStep] = useState<number | null>(null);
    const [showErrors, setShowErrors] = useState<boolean>(false);
    const [loading, setLoading] = useState<boolean>(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [asking, setAsking] = useState<{ kind: 'close' } | { kind: 'remove' | 'remove step'; key: number } | null>(null);
    // The control that opened the question, to return to when it is taken back.
    const askedFromRef = useRef<Element | null>(null);
    const savingRef = useRef(false);
    // The saves that got no answer, as they were sent. Each may be stored or still arrive, until the
    // server has answered a later save that withdraws it.
    const unansweredRef = useRef<{ id: string; sent: RecipeEdit; found: boolean }[]>([]);
    // The recipe has not been read since the last of them. Until then nothing more may be sent.
    const unreadRef = useRef(false);
    const isInDoubt = () => unansweredRef.current.length > 0;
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
    const color = recipeKinds.find(kind => kind.id === edit.fields.recipe_kind_id)?.color ?? undefinedRecipeKindColor;

    const updateEdit = useCallback((change: (edit: RecipeEdit) => RecipeEdit): RecipeEdit => {
        editRef.current = change(editRef.current);
        setEdit(editRef.current);
        return editRef.current;
    }, []);

    // The one place that reads the recipe.
    const read = useCallback(async (): Promise<RecipeEdit> => {
        const latest = await recipesAPI.getRecipe(recipe.id);
        unreadRef.current = false;
        const saves = unansweredRef.current;
        const out = saves.filter(({ found }) => !found);
        // A save that arrived withdrew the ones before it, so none of them can have changed what is read next.
        const last = saves.map(({ sent }) => isFound(sent, latest)).lastIndexOf(true);
        unansweredRef.current = saves.map((save, index) => ({ ...save, found: save.found || index <= last }));
        return updateEdit(current => readAgain(current, latest, saves.map(({ sent }) => sent), out.map(({ sent }) => sent)));
    }, [recipe.id, updateEdit]);

    // Read when it opens too: the open recipe may be hours old on a kiosk, or not have its lines yet.
    const load = useCallback(async () => {
        setLoadError(false);
        try {
            const [ingredients] = await Promise.all([ingredientsAPI.getIngredients(), read()]);
            setCatalog(ingredients);
            setSaveError(null);
        } catch {
            // BaseAPI has logged it.
            setLoadError(true);
        }
    }, [read]);
    const loadedRef = useRef<Promise<void> | null>(null);
    useEffect(() => { loadedRef.current = load(); }, [load]);

    const updateFormData = (key: string, value: string | number) => {
        setSaveError(null);
        updateEdit(current => ({ ...current, fields: { ...current.fields, [key]: value } }));
    };
    const handleInputChange = ({ target }: ChangeEvent<HTMLInputElement>) => updateFormData(target.name, target.value);

    const updateLines = (change: (lines: LineEdit) => LineEdit) => {
        setSaveError(null);
        updateEdit(current => withLines(current, current.lines && change(current.lines)));
    };

    const updateSteps = (change: (steps: EditStep[]) => EditStep[]) => {
        setSaveError(null);
        updateEdit(current => ({ ...current, steps: current.steps && change(current.steps) }));
    };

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
        else if (isRecipeChanged(edit) || isInDoubt()) ask({ kind: 'close' });
        else leave();
    };

    // Closes without saving. The open recipe then shows what is stored, as far as this modal learned it.
    const leave = () => {
        if (edit.lines) onRecipeSaved(edit.shown);
        onClose();
        if (isInDoubt()) recipesAPI.getRecipe(recipe.id).then(onRecipeSaved).catch(() => undefined);
    };

    const removeAsked = (key: number) => {
        const index = edit.lines?.lines.findIndex(line => line.key === key) ?? -1;
        const rest = edit.lines?.lines.filter(line => line.key !== key) ?? [];
        const next = rest[Math.min(index, rest.length - 1)];
        updateLines(state => removeLine(state, key));
        setAsking(null);
        setOpenKey(null);
        focusLater(next ? rowId(next.key) : ADD_LINE_ID);
    };

    const requestRemove = (key: number) => {
        const line = edit.lines?.lines.find(candidate => candidate.key === key);
        // A line just added and still blank has nothing to lose.
        if (line && !line.stored && !isLineChanged(line)) removeAsked(key);
        else ask({ kind: 'remove', key });
    };

    const removeStepAsked = (key: number) => {
        const index = edit.steps?.findIndex(step => step.key === key) ?? -1;
        const rest = removeStep(edit.steps ?? [], key);
        const next = rest[Math.min(index, rest.length - 1)];
        updateSteps(steps => removeStep(steps, key));
        setAsking(null);
        setOpenStep(null);
        focusLater(next ? stepRowId(next.key) : ADD_STEP_ID);
    };

    const requestRemoveStep = (key: number) => {
        if (edit.steps?.some(step => step.key === key && step.content.length === 0)) removeStepAsked(key);
        else ask({ kind: 'remove step', key });
    };

    const finish = async (saved: Recipe) => {
        onRecipeSaved(saved);
        onClose();
        await fetchRecipes();
    };

    // Reads what is stored after a save that did not go through, which `failed` puts in words. True when
    // there is nothing to send now: it is still unknown, or the user has to look first. After an
    // `answered` save the ones it withdrew are stored by now or never will be.
    const settle = async (failed: string, answered = false): Promise<boolean> => {
        const current = await read().catch(() => null);
        if (current && answered) unansweredRef.current = [];
        if (!current) setSaveError(failed);
        else if (hasNews(current)) {
            // The refusal can say the same as a notice.
            const notices = current.notices.filter(notice => !failed.toLowerCase().includes(notice.toLowerCase()));
            setSaveError([failed === UNKNOWN_SAVE_ERROR ? '' : failed, ...notices, CHANGED_SINCE_ERROR].join(' ').trim());
        }
        return !current || hasNews(current);
    };

    // Only an answer from the server ends it. `again`: the save before this one, sent by itself, got none.
    const send = async (again = false): Promise<void> => {
        const id = newSaveId();
        const sent = editRef.current;
        try {
            // A title another recipe has comes back as a 409 and shows through the catch.
            const saved = await recipesAPI.updateRecipe(recipe.id, {
                ...toRecipeSave(sent),
                saveId: id,
                // An earlier save may be stored by now, so this one only holds for what was read; one
                // that is not stored yet never will be.
                ...(isInDoubt() && { asRead: toAsRead(sent), withdraws: unansweredRef.current.map(save => save.id) }),
            });
            if (!isWithoutSteps(sent, saved)) return await finish(saved);
            unansweredRef.current = [];
            updateEdit(current => readAgain(current, saved, [sent]));
            setSaveError(NO_STEPS_ERROR);
        } catch (error) {
            console.error('Error handling recipe item:', error);
            if (error instanceof APIError && error.status < 500) {
                const refusal = refusalText(error);
                setSaveError(refusal);
                if (error.status !== 409 || error.message === DUPLICATE_TITLE_DETAIL || await settle(refusal, true)) return;
                if (!isRecipeChanged(editRef.current)) await finish(editRef.current.shown);
                return;
            }
            // No answer, or a server error that may come from the proxy.
            unansweredRef.current = [...unansweredRef.current, { id, sent, found: false }];
            unreadRef.current = true;
            if (await settle(UNKNOWN_SAVE_ERROR)) return;
            if (isRecipeChanged(editRef.current)) setSaveError(NOT_ALL_SAVED_ERROR);
            else if (again) setSaveError(MAY_ARRIVE_ERROR);
            else await send(true);
        }
    };

    const save = async (): Promise<void> => {
        // Never beside another read, whose answer could be older than this save.
        await loadedRef.current;
        if (unreadRef.current && await settle(UNKNOWN_SAVE_ERROR)) return;
        await send();
    };

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
        e.preventDefault();
        if (savingRef.current) return;
        setSaveError(null);

        // The form is noValidate, so these checks replace the browser's own.
        if (!edit.fields.title.trim()) {
            setSaveError('Enter a recipe title.');
            return;
        }
        if (!edit.fields.recipe_kind_id) {
            setSaveError('Choose a recipe kind.');
            return;
        }
        const wrong = edit.lines?.lines.find(line => lineError(line) !== null);
        if (wrong) {
            setShowErrors(true);
            setOpenKey(wrong.key);
            setSaveError(`Check ${editedLineName(wrong)}: ${lineError(wrong)}`);
            focusLater(rowId(wrong.key));
            return;
        }
        const lines = edit.lines?.lines ?? [];
        const wrongStep = stepsToSave(edit).find(step => stepError(step, lines) !== null);
        if (wrongStep) {
            setShowErrors(true);
            setOpenStep(wrongStep.key);
            setSaveError(`Check step ${(edit.steps?.indexOf(wrongStep) ?? 0) + 1}: ${stepError(wrongStep, lines)}`);
            focusLater(stepRowId(wrongStep.key));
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

    const askedLine = asking?.kind === 'remove' ? edit.lines?.lines.find(line => line.key === asking.key) : undefined;
    const removing = asking && asking.kind !== 'close' ? asking.kind : null;
    const askedUses = askedLine ? stepsUsing(edit.steps ?? [], edit.lines?.lines ?? [], askedLine.key) : [];
    const question = (): string => {
        if (asking?.kind === 'remove step') {
            return `Step ${(edit.steps?.findIndex(step => step.key === asking.key) ?? 0) + 1} will be taken out of the recipe when you save.`;
        }
        if (askedLine) {
            const numbers = askedUses.map(({ number }) => number);
            return `${editedLineName(askedLine)}${askedLine.substitutes.length > 0 ? ' and its substitutes' : ''} will be taken out of the recipe when you save.`
                + (numbers.length > 0 ? ` ${numbers.length === 1 ? 'Step' : 'Steps'} ${numbers.join(' and ')} will still name it, as plain words.` : '');
        }
        return isInDoubt()
            ? 'The last save got no answer, so it may be stored or not. Later changes are not saved.'
            : 'The changes to this recipe have not been saved.';
    };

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
                            value={edit.fields.title}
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
                            value={edit.fields.abbreviation}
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
                                value={edit.fields.recipe_kind_id || ''}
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

                        {edit.lines && edit.steps && catalog ? (
                            <>
                                <IngredientLines
                                    edit={edit.lines}
                                    steps={edit.steps}
                                    catalog={catalog}
                                    openKey={openKey}
                                    showErrors={showErrors}
                                    update={updateLines}
                                    onOpen={setOpenKey}
                                    onRemove={requestRemove}
                                />
                                <InstructionSteps
                                    steps={edit.steps}
                                    lines={edit.lines.lines}
                                    stored={startSteps(edit.shown.instructions ?? [], edit.shown.recipeIngredients ?? [], edit.lines.lines)}
                                    isNews={edit.notices.includes(STEPS_NOTICE)}
                                    openKey={openStep}
                                    showErrors={showErrors}
                                    update={updateSteps}
                                    onTakeStored={() => { setSaveError(null); setOpenStep(null); updateEdit(takeStoredSteps); }}
                                    onOpen={setOpenStep}
                                    onRemove={requestRemoveStep}
                                />
                            </>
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
                title={removing === 'remove' ? 'Remove ingredient?' : removing ? 'Remove step?' : 'Discard your changes?'}
                confirmLabel={removing ? 'Remove' : 'Discard'}
                cancelLabel={removing ? 'Cancel' : 'Keep editing'}
                onConfirm={() => {
                    if (asking?.kind === 'remove') removeAsked(asking.key);
                    else if (asking?.kind === 'remove step') removeStepAsked(asking.key);
                    else leave();
                }}
                onCancel={takeBack}
            >
                <p>{question()}</p>
            </ConfirmDialog>
        </Dialog>
    )
}

export default EditRecipeModal;
