import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Snackbar from '@mui/material/Snackbar';
import { ChevronLeft, ChevronRight, ClipboardPaste, ShoppingCart } from 'lucide-react';
import { groceryAPI } from '@/api/groceryAPI';
import { GroceryGenerateResult, Recipe, RecipeKind, User } from '@/types/MealPlanTypes';
import { daysOfWeek } from '@/assets/constants';
import type { PlannerWeek } from '@/hooks/usePlannerWeek';
import { toDateKey } from '@/lib/weeks';

import MealPlanGrid from './MealPlanGrid/_MealPlanGrid';
import MealSelectionPanel from './MealSelectionPanel/_MealSelectionPanel';
import RecipePanel from "./RecipePanel/_RecipePanel";
import CreateRecipeModal from "./CreateRecipeModal/_CreateRecipeModal";
import ImportRecipe from "./ImportRecipe/_ImportRecipe";
import { MealPlannerStates } from "./_MealPlannerStates";
import LeftoverOfferDialog from "./LeftoverOfferDialog";
import { addLeftoverLunches, fetchMealPlans, fetchRecipes, handleMealSelect } from "./_MealPlannerFunctions/APIFunctions";
import { handleCellClick, handleChangeMeal } from "./_MealPlannerFunctions/UIFunctions";
import { getMealPlan, getRecipeFromId, getRecipeKindColorFromRecipe } from "./_MealPlannerFunctions/DataFunctions";
import { useApplyHooks } from "./_MealPlannerFunctions/useEffectFunctions";

type MealPlannerProps = {
    users: User[];
    recipeKinds: RecipeKind[];
    // The selected week, owned by M4I so it survives tab switches.
    week: PlannerWeek;
    // Receives the result of a successful "Generate grocery list".
    onGroceryListGenerated?: (result: GroceryGenerateResult) => void;
};

const MealPlanner = ({ users, recipeKinds, week, onGroceryListGenerated }: MealPlannerProps) => {
    const {
        recipes, setRecipes,
        recipesError, setRecipesError,
        mealPlans, setMealPlans,
        mealPlansLoading, setMealPlansLoading,
        mealPlansError, setMealPlansError,
        leftoverError, setLeftoverError,
        leftoverOffer, setLeftoverOffer,
        leftoverSaving, setLeftoverSaving,
        showMealSelectionPanel, setShowMealSelectionPanel,
        showCreateRecipeModal, setShowCreateRecipeModal,
        selectedCell, setSelectedCell,
        showRecipePanel, setShowRecipePanel,
        selectedRecipe, setSelectedRecipe,
        recipeToEdit, setRecipeToEdit,
        cellClickBool, setCellClickBool,
    } = MealPlannerStates();

    // Every meal-plan fetch reports failure; only the `showLoading: true` calls
    // (initial load, week change, Retry) drive the loading placeholder. Each call
    // takes a ticket, and only the latest ticket may write plans, error or loading,
    // so a late response for a week the user has left never overwrites the newer one.
    const fetchSeqRef = useRef(0);
    const loadMealPlans = useCallback(({ weekStart, showLoading }: { weekStart: Date; showLoading: boolean }) => {
        const seq = ++fetchSeqRef.current;
        return fetchMealPlans({
            setMealPlans,
            setError: setMealPlansError,
            // A silent refetch never shows the placeholder, but as the latest
            // request it still clears one left by a superseded week fetch.
            setLoading: (loading: boolean) => { if (showLoading || !loading) setMealPlansLoading(loading); },
            dateWeekStartsWith: weekStart,
            isLatest: () => seq === fetchSeqRef.current,
        });
    }, [setMealPlans, setMealPlansError, setMealPlansLoading]);
    const weekRef = useRef(week.start);
    useLayoutEffect(() => { weekRef.current = week.start; }, [week.start]);
    const reloadMealPlans = useCallback(() => loadMealPlans({ weekStart: weekRef.current, showLoading: false }), [loadMealPlans]);

    const [generating, setGenerating] = useState<boolean>(false);
    const [generateError, setGenerateError] = useState<string | null>(null);

    const [showImport, setShowImport] = useState<boolean>(false);
    // The grid itself does not show a new recipe, so an import is confirmed with a toast. The
    // title outlives `open` so the text stays while the toast fades.
    const [importToast, setImportToast] = useState<{ open: boolean; title: string }>({ open: false, title: '' });
    const closeImportToast = () => setImportToast(toast => ({ ...toast, open: false }));

    const nextWeekButtonRef = useRef<HTMLButtonElement>(null);
    // "This week" can hide without a click (idle reset, Sunday rollover). React
    // detaches a ref before removing its node, so the ref callback still sees the
    // button focused; the layout effect then hands focus to the next arrow.
    const thisWeekButtonRef = useRef<HTMLButtonElement | null>(null);
    const thisWeekHadFocusRef = useRef(false);
    const setThisWeekButton = useCallback((node: HTMLButtonElement | null) => {
        if (node) thisWeekHadFocusRef.current = false;
        else thisWeekHadFocusRef.current = thisWeekButtonRef.current === document.activeElement;
        thisWeekButtonRef.current = node;
    }, []);
    useLayoutEffect(() => {
        if (week.isCurrent && thisWeekHadFocusRef.current) {
            thisWeekHadFocusRef.current = false;
            nextWeekButtonRef.current?.focus();
        }
    }, [week.isCurrent]);
    const weekLabelId = useId();
    const weekKey = toDateKey(week.start);
    // A week change (arrows, This week, idle reset, Sunday rollover) closes the side
    // panels, which hold the old week's cell, and clears the leftover notice and the
    // Generate error, which named the old week (DD-2, DD-19).
    // The create-recipe modal stays: it blocks the idle reset and covers the arrows.
    useEffect(() => {
        setShowMealSelectionPanel(false);
        setShowRecipePanel(false);
        setLeftoverError(null);
        setGenerateError(null);
    }, [weekKey, setShowMealSelectionPanel, setShowRecipePanel, setLeftoverError, setGenerateError]);

    // Every close of the recipe modal (X, Cancel, save, Escape, meal select)
    // goes through this wrapper, so closing also leaves edit mode.
    const setCreateRecipeModalShown = useCallback((show: boolean) => {
        setShowCreateRecipeModal(show);
        if (!show) setRecipeToEdit(null);
    }, [setShowCreateRecipeModal, setRecipeToEdit]);

    // Memoised so useApplyHooks can list it in its listener effects' deps without
    // re-subscribing every render (the setters inside are already stable).
    const panelSetters = useMemo(
        () => ({ setShowMealSelectionPanel, setShowRecipePanel, setShowCreateRecipeModal: setCreateRecipeModalShown }),
        [setShowMealSelectionPanel, setShowRecipePanel, setCreateRecipeModalShown],
    );

    useApplyHooks({
        setCellClickBool,
        showRecipePanel,
        showMealSelectionPanel,
        showCreateRecipeModal,
        setRecipes,
        setRecipesError,
        loadMealPlans,
        dateWeekStartsWith: week.start,
        panelSetters,
    });

    const boundGetRecipeFromId = (recipe_id: number) => getRecipeFromId(recipes, recipe_id);
    const boundGetMealPlan = (dayOfWeek: string, mealOfDay: string) => getMealPlan(mealPlans, dayOfWeek, mealOfDay);
    const boundGetRecipeKindColor = (recipe: Recipe) => getRecipeKindColorFromRecipe(recipeKinds, recipe);
    const boundHandleCellClick = (cellDate: Date, mealOfDay: string, recipe?: Recipe, recipeKindColor?: string) =>
        handleCellClick({ cellClickBool, setSelectedCell, setCellClickBool, setSelectedRecipe, setShowRecipePanel, setShowMealSelectionPanel }, cellDate, mealOfDay, recipe, recipeKindColor);
    const boundHandleChangeMeal = () => handleChangeMeal(panelSetters);
    const boundFetchRecipes = () => fetchRecipes({ setRecipes, setError: setRecipesError });
    const boundRetryFetchMealPlans = () => loadMealPlans({ weekStart: week.start, showLoading: true });
    // Opens the modal over the still-open RecipePanel.
    const openRecipeEditor = () => {
        if (!selectedRecipe) return;
        setRecipeToEdit(selectedRecipe);
        setShowCreateRecipeModal(true);
    };

    const numDayOfWeek: number = selectedCell ? new Date(selectedCell.date).getDay() : 0;
    const mealOfDay: string = selectedCell?.mealOfDay ?? '';
    // The post-save reload is silent: it must not swap the cells for the loading
    // placeholder on every meal pick. A failed reload still surfaces through the
    // meal-plan error, since the cells really are stale at that point. The week is
    // captured at tap time so a pick that finishes after a week change opens no
    // offer and closes no panel on the new week.
    const boundSelectMeal = (recipe_id: number, user_id?: number) => {
        const weekKeyAtTap = toDateKey(weekRef.current);
        return handleMealSelect(
            { selectedCell, users, reloadMealPlans, isWeekCurrent: () => toDateKey(weekRef.current) === weekKeyAtTap, setLeftoverError, setLeftoverOffer, panelSetters },
            recipe_id,
            user_id
        );
    };

    // The reload here is silent too: the grid stays up behind the dialog while the
    // lunches save, and the reload only adds them.
    const confirmLeftovers = async (userIds: number[]) => {
        if (!leftoverOffer) return;
        setLeftoverSaving(true);
        try {
            await addLeftoverLunches({ offer: leftoverOffer, userIds, setLeftoverOffer, setLeftoverError, reloadMealPlans });
        } finally {
            setLeftoverSaving(false);
        }
    };

    // Generates the selected week's grocery list.
    const handleGenerateGroceryList = async () => {
        setGenerateError(null);
        setGenerating(true);
        try {
            const result = await groceryAPI.generateGroceryList(week.start);
            onGroceryListGenerated?.(result);
        } catch (err) {
            console.error('Generate grocery list error:', err);
            setGenerateError(err instanceof Error ? err.message : 'Failed to generate the grocery list');
        } finally {
            setGenerating(false);
        }
    };

    return (
        <div id="mealPlanContainer" className="flex flex-col h-full w-full overflow-y-auto sm:p-6 lg:overflow-visible bg-gray-900 text-white">
            {/* Rendered above the grid rather than inside it: the meal plans may have
                loaded fine, and the recipe list also feeds the selection panel. */}
            {recipesError && (
                <div className="flex items-center justify-center gap-4 mb-4 text-center">
                    <p role="alert" className="min-w-0 text-red-500 [overflow-wrap:anywhere]">
                        {`Couldn't load recipes: ${recipesError}`}
                    </p>
                    {/* aria-label distinguishes this from the grid's own meal-plan Retry
                        button: both can be on screen at once when the backend is down. */}
                    <button type="button" className="min-h-12 shrink-0 underline" onClick={boundFetchRecipes} aria-label="Retry loading recipes">
                        Retry
                    </button>
                </div>
            )}
            {/* On a phone, Import takes a line of its own: the week selector and Generate fill the first. */}
            <div className="flex flex-col gap-1 mb-2 sm:flex-row sm:items-center sm:gap-4 lg:mb-4">
                <div className="flex items-center justify-between gap-1 sm:justify-start sm:gap-4">
                    <div className="flex min-w-0 items-center gap-1 min-[360px]:shrink-0 sm:gap-2">
                        <button
                            type="button"
                            aria-label="Previous week"
                            onClick={week.previous}
                            className="shrink-0 min-h-12 min-w-12 p-2 flex items-center justify-center rounded-lg hover:bg-gray-700"
                        >
                            <ChevronLeft size={20} aria-hidden="true" />
                        </button>
                        {/* Always mounted, so a week change is announced. */}
                        <p id={weekLabelId} aria-live="polite" className="min-w-0 text-center text-sm font-medium max-[359px]:text-xs min-[360px]:whitespace-nowrap sm:min-w-32 sm:text-base">{week.label}</p>
                        <button
                            type="button"
                            aria-label="Next week"
                            onClick={week.next}
                            ref={nextWeekButtonRef}
                            className="shrink-0 min-h-12 min-w-12 p-2 flex items-center justify-center rounded-lg hover:bg-gray-700"
                        >
                            <ChevronRight size={20} aria-hidden="true" />
                        </button>
                        {!week.isCurrent && (
                            <button
                                type="button"
                                ref={setThisWeekButton}
                                // The button hides once the week resets, so focus moves to the next arrow.
                                onClick={() => { week.reset(); nextWeekButtonRef.current?.focus(); }}
                                className="shrink-0 min-h-12 min-w-12 w-12 px-1 text-xs leading-tight rounded-lg sm:w-auto sm:px-3 sm:text-base sm:whitespace-nowrap border border-gray-600 hover:bg-gray-700"
                            >
                                This week
                            </button>
                        )}
                    </div>
                    <button
                        type="button"
                        disabled={generating}
                        aria-describedby={weekLabelId}
                        className="min-h-12 flex items-center gap-2 px-2 text-xs leading-tight rounded-lg sm:px-4 sm:text-base bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:hover:bg-indigo-600"
                        onClick={handleGenerateGroceryList}
                    >
                        <ShoppingCart size={20} className="shrink-0 max-[379px]:hidden" aria-hidden="true" />
                        {generating ? 'Generating…' : 'Generate grocery list'}
                    </button>
                </div>
                <button
                    type="button"
                    className="min-h-12 flex items-center justify-center gap-2 px-4 rounded-lg border border-gray-600 hover:bg-gray-700"
                    onClick={() => { closeImportToast(); setShowImport(true); }}
                >
                    <ClipboardPaste size={20} aria-hidden="true" />
                    Import recipe
                </button>
            </div>
            {generateError && (
                <p role="alert" className="mb-4 text-red-500 [overflow-wrap:anywhere]">
                    {`Couldn't generate the grocery list: ${generateError}`}
                </p>
            )}
            {leftoverError && <p role="alert" className="mb-4 text-red-500">{leftoverError}</p>}
            <MealPlanGrid
                getRecipeFromId={boundGetRecipeFromId}
                getMealPlan={boundGetMealPlan}
                getRecipeKindColor={boundGetRecipeKindColor}
                handleCellClick={boundHandleCellClick}
                dateWeekStartsWith={week.start}
                mealPlansLoading={mealPlansLoading}
                mealPlansError={mealPlansError}
                retryFetchMealPlans={boundRetryFetchMealPlans}
            />

            {showMealSelectionPanel && (
                <MealSelectionPanel
                    setShowMealSelectionPanel={setShowMealSelectionPanel}
                    selectMeal={boundSelectMeal}
                    setShowCreateRecipeModal={setCreateRecipeModalShown}
                    getRecipeKindColor={boundGetRecipeKindColor}
                    recipes={recipes}
                    dayOfWeek={daysOfWeek[numDayOfWeek]}
                    mealOfDay={mealOfDay}
                />
            )}

            {showRecipePanel && selectedRecipe && (
                <RecipePanel
                    hidePanel={setShowRecipePanel}
                    changeMeal={boundHandleChangeMeal}
                    getRecipeKindColor={boundGetRecipeKindColor}
                    recipe={selectedRecipe}
                    onEdit={openRecipeEditor}
                />
            )}

            {leftoverOffer && (
                <LeftoverOfferDialog
                    // A new offer starts with every box checked again.
                    key={`${leftoverOffer.date.getTime()}-${leftoverOffer.recipe_id}-${leftoverOffer.toFill.map(user => user.id).join(',')}`}
                    offer={leftoverOffer}
                    saving={leftoverSaving}
                    onConfirm={confirmLeftovers}
                    onSkip={() => setLeftoverOffer(null)}
                />
            )}

            {showImport && (
                <ImportRecipe
                    recipeKinds={recipeKinds}
                    onClose={maybeSaved => {
                        setShowImport(false);
                        // A save that got no answer may have worked: show the recipe if it did.
                        if (maybeSaved) boundFetchRecipes();
                    }}
                    onSaved={title => {
                        setShowImport(false);
                        setImportToast({ open: true, title });
                        boundFetchRecipes();
                    }}
                />
            )}
            <Snackbar
                open={importToast.open}
                autoHideDuration={4000}
                onClose={(_event, reason) => { if (reason !== 'clickaway') closeImportToast(); }}
                message={`Saved “${importToast.title}”`}
            />

            {showCreateRecipeModal && (
                <CreateRecipeModal
                    setShowCreateRecipeModal={setCreateRecipeModalShown}
                    fetchRecipes={boundFetchRecipes}
                    recipeKinds={recipeKinds}
                    recipeToEdit={recipeToEdit}
                    onRecipeSaved={setSelectedRecipe}
                />
            )}
        </div>
    );
};

export default MealPlanner;
