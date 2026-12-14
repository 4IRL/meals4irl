import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ShoppingCart } from 'lucide-react';
import { groceryAPI } from '@/api/groceryAPI';
import { GroceryGenerateResult, Recipe, RecipeKind, User } from '@/types/MealPlanTypes';
import { daysOfWeek } from '@/assets/constants';
import { toDateKey } from '@/lib/weeks';

import MealPlanGrid from './MealPlanGrid/_MealPlanGrid';
import MealSelectionPanel from './MealSelectionPanel/_MealSelectionPanel';
import RecipePanel from "./RecipePanel/_RecipePanel";
import CreateRecipeModal from "./CreateRecipeModal/_CreateRecipeModal";
import { MealPlannerStates } from "./_MealPlannerStates";
import LeftoverOfferDialog from "./LeftoverOfferDialog";
import { addLeftoverLunches, fetchMealPlans, fetchRecipes, handleMealSelect } from "./_MealPlannerFunctions/APIFunctions";
import { handleCellClick, handleChangeMeal } from "./_MealPlannerFunctions/UIFunctions";
import { getMealPlan, getRecipeFromId, getRecipeKindColorFromRecipe } from "./_MealPlannerFunctions/DataFunctions";
import { useApplyHooks } from "./_MealPlannerFunctions/useEffectFunctions";

type MealPlannerProps = {
    users: User[];
    recipeKinds: RecipeKind[];
    // Receives the result of a successful "Generate grocery list".
    onGroceryListGenerated?: (result: GroceryGenerateResult) => void;
};

const MealPlanner = ({ users, recipeKinds, onGroceryListGenerated }: MealPlannerProps) => {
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
        dateWeekStartsWith,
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
    const weekRef = useRef(dateWeekStartsWith);
    useLayoutEffect(() => { weekRef.current = dateWeekStartsWith; }, [dateWeekStartsWith]);
    const reloadMealPlans = useCallback(() => loadMealPlans({ weekStart: weekRef.current, showLoading: false }), [loadMealPlans]);

    const [generating, setGenerating] = useState<boolean>(false);
    const [generateError, setGenerateError] = useState<string | null>(null);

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
        dateWeekStartsWith,
        panelSetters,
    });

    const boundGetRecipeFromId = (recipe_id: number) => getRecipeFromId(recipes, recipe_id);
    const boundGetMealPlan = (dayOfWeek: string, mealOfDay: string) => getMealPlan(mealPlans, dayOfWeek, mealOfDay);
    const boundGetRecipeKindColor = (recipe: Recipe) => getRecipeKindColorFromRecipe(recipeKinds, recipe);
    const boundHandleCellClick = (cellDate: Date, mealOfDay: string, recipe?: Recipe, recipeKindColor?: string) =>
        handleCellClick({ cellClickBool, setSelectedCell, setCellClickBool, setSelectedRecipe, setShowRecipePanel, setShowMealSelectionPanel }, cellDate, mealOfDay, recipe, recipeKindColor);
    const boundHandleChangeMeal = () => handleChangeMeal(panelSetters);
    const boundFetchRecipes = () => fetchRecipes({ setRecipes, setError: setRecipesError });
    const boundRetryFetchMealPlans = () => loadMealPlans({ weekStart: dateWeekStartsWith, showLoading: true });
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

    // Generates the visible week's grocery list.
    const handleGenerateGroceryList = async () => {
        setGenerateError(null);
        setGenerating(true);
        try {
            const result = await groceryAPI.generateGroceryList(dateWeekStartsWith);
            onGroceryListGenerated?.(result);
        } catch (err) {
            console.error('Generate grocery list error:', err);
            setGenerateError(err instanceof Error ? err.message : 'Failed to generate the grocery list');
        } finally {
            setGenerating(false);
        }
    };

    return (
        <div id="mealPlanContainer" className="flex flex-col h-full w-full p-6 bg-gray-900 text-white">
            {/* Rendered above the grid rather than inside it: the meal plans may have
                loaded fine, and the recipe list also feeds the selection panel. */}
            {recipesError && (
                <div className="flex items-center justify-center gap-4 mb-4 text-center">
                    <p role="alert" className="text-red-500">
                        {`Couldn't load recipes: ${recipesError}`}
                    </p>
                    {/* aria-label distinguishes this from the grid's own meal-plan Retry
                        button: both can be on screen at once when the backend is down. */}
                    <button type="button" className="underline" onClick={boundFetchRecipes} aria-label="Retry loading recipes">
                        Retry
                    </button>
                </div>
            )}
            <div className="flex flex-wrap items-center gap-4 mb-4">
                <button
                    type="button"
                    disabled={generating}
                    className="min-h-12 flex items-center gap-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:hover:bg-indigo-600"
                    onClick={handleGenerateGroceryList}
                >
                    <ShoppingCart size={20} aria-hidden="true" />
                    {generating ? 'Generating…' : 'Generate grocery list'}
                </button>
                {generateError && (
                    <p role="alert" className="text-red-500">
                        {`Couldn't generate the grocery list: ${generateError}`}
                    </p>
                )}
            </div>
            {leftoverError && <p role="alert" className="mb-4 text-red-500">{leftoverError}</p>}
            <MealPlanGrid
                getRecipeFromId={boundGetRecipeFromId}
                getMealPlan={boundGetMealPlan}
                getRecipeKindColor={boundGetRecipeKindColor}
                handleCellClick={boundHandleCellClick}
                dateWeekStartsWith={dateWeekStartsWith}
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
