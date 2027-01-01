import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Snackbar from '@mui/material/Snackbar';
import { ChevronLeft, ChevronRight, ShoppingCart } from 'lucide-react';
import { groceryAPI } from '@/api/groceryAPI';
import { GroceryGenerateResult, MealPlan, MealPlanCellSelection, Recipe, RecipeKind, User } from '@/types/MealPlanTypes';
import { daysOfWeek } from '@/assets/constants';
import type { PlannerWeek } from '@/hooks/usePlannerWeek';
import { describeSlot, everyoneHasIt, sameSlotRows, slotBoxes, slotKey, slotLabel, slotMeals, slotRows, slotUsers, type SlotMeal } from '@/lib/mealSlots';
import { toDateKey } from '@/lib/weeks';

import MealPlanGrid from './MealPlanGrid/_MealPlanGrid';
import MealSelectionPanel from './MealSelectionPanel/_MealSelectionPanel';
import RecipePanel from "./RecipePanel/_RecipePanel";
import EditRecipeModal from "./EditRecipeModal/_EditRecipeModal";
import ImportRecipe from "./ImportRecipe/_ImportRecipe";
import DayNoteDialog from "./DayNoteDialog";
import { MealPlannerStates } from "./_MealPlannerStates";
import LeftoverOfferDialog from "./LeftoverOfferDialog";
import SameMealDialog from "./SameMealDialog";
import { addLeftoverLunches, fetchMealPlans, fetchRecipes, handleMealSelect } from "./_MealPlannerFunctions/APIFunctions";
import { closeAllPanels, handleCellClick, handleChangeMeal } from "./_MealPlannerFunctions/UIFunctions";
import { clearSlot, restoreSlot } from "./_MealPlannerFunctions/slotWrites";
import { useDailyNotes } from "./_MealPlannerFunctions/useDailyNotes";
import { getRecipeFromId, getRecipeKindColorFromRecipe } from "./_MealPlannerFunctions/DataFunctions";
import { useApplyHooks } from "./_MealPlannerFunctions/useEffectFunctions";

// The same window as the Groceries tab's Undo (U2).
const UNDO_WINDOW_MS = 15_000;

// A clear that deleted only some of its rows; `left` are the ones that may remain.
type PartialClear = { deleted: MealPlan[]; left: MealPlan[] };

// A cleared slot and the rows its Undo adds back.
type ClearUndo = { slot: MealPlanCellSelection; deleted: MealPlan[]; text: string };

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
        slotError, setSlotError,
        leftoverOffer, setLeftoverOffer,
        leftoverSaving, setLeftoverSaving,
        showMealSelectionPanel, setShowMealSelectionPanel,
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

    const dailyNotes = useDailyNotes(week.start);
    // The date whose note is being edited; null while the editor is closed.
    const [noteDay, setNoteDay] = useState<Date | null>(null);

    // The cell the panels are open on, for writes that finish after another was opened.
    const selectedCellRef = useRef(selectedCell);
    useLayoutEffect(() => { selectedCellRef.current = selectedCell; }, [selectedCell]);

    // One pick, clear or Undo at a time. The ref stops a double tap, which can land
    // before the disabled buttons render.
    const slotBusyRef = useRef(false);
    const [slotSaving, setSlotSaving] = useState<boolean>(false);
    const runSlotWrite = async (write: () => Promise<void>) => {
        if (slotBusyRef.current) return;
        slotBusyRef.current = true;
        setSlotSaving(true);
        try {
            await write();
        } finally {
            slotBusyRef.current = false;
            setSlotSaving(false);
        }
    };

    const [clearUndo, setClearUndo] = useState<ClearUndo | null>(null);
    // The offer names its date, so it outlives a week change; a newer pick or clear ends it.
    useEffect(() => {
        if (!clearUndo) return;
        const timer = setTimeout(() => setClearUndo(null), UNDO_WINDOW_MS);
        return () => clearTimeout(timer);
    }, [clearUndo]);

    // Clearing closes the panel that held the focus, so it moves to Undo, once per offer and
    // only once the button is enabled. A panel opened since keeps it.
    const undoButtonRef = useRef<HTMLButtonElement>(null);
    const focusedOfferRef = useRef<ClearUndo | null>(null);
    useEffect(() => {
        if (!clearUndo || slotSaving || focusedOfferRef.current === clearUndo) return;
        focusedOfferRef.current = clearUndo;
        if (showMealSelectionPanel || showRecipePanel || document.activeElement !== document.body) return;
        undoButtonRef.current?.focus({ preventScroll: true });
    }, [clearUndo, slotSaving, showMealSelectionPanel, showRecipePanel]);

    // Kept so that finishing a partly failed clear offers to undo all of it. Any other slot
    // write drops it.
    const partialClearRef = useRef<PartialClear | null>(null);

    // Slots the user split whose meals do not differ yet. Only meals are stored, so a split left
    // before anyone's meal changed is forgotten with the tab.
    const [splitSlots, setSplitSlots] = useState<ReadonlySet<string>>(new Set());
    // The "Same meal for everyone?" question is open.
    const [askSameMeal, setAskSameMeal] = useState<boolean>(false);

    const [generating, setGenerating] = useState<boolean>(false);
    const [generateError, setGenerateError] = useState<string | null>(null);

    const [showImport, setShowImport] = useState<boolean>(false);
    // The meal list can be scrolled away from a new recipe, so an import is confirmed with a toast. The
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
    // panels, which hold the old week's cell, and clears the notices and the
    // Generate error, which named the old week (DD-2, DD-19).
    // The recipe import and editor stay: they block the idle reset and cover the arrows.
    useEffect(() => {
        setShowMealSelectionPanel(false);
        setShowRecipePanel(false);
        setAskSameMeal(false);
        setLeftoverError(null);
        setSlotError(null);
        setGenerateError(null);
    }, [weekKey, setShowMealSelectionPanel, setShowRecipePanel, setLeftoverError, setSlotError, setGenerateError]);

    const closeRecipeEditor = useCallback(() => setRecipeToEdit(null), [setRecipeToEdit]);

    // Memoised so useApplyHooks can list it in its listener effects' deps without
    // re-subscribing every render (the setters inside are already stable).
    const panelSetters = useMemo(
        () => ({ setShowMealSelectionPanel, setShowRecipePanel, closeRecipeEditor }),
        [setShowMealSelectionPanel, setShowRecipePanel, closeRecipeEditor],
    );

    useApplyHooks({
        setCellClickBool,
        showRecipePanel,
        showMealSelectionPanel,
        editingRecipe: recipeToEdit !== null,
        setRecipes,
        setRecipesError,
        loadMealPlans,
        dateWeekStartsWith: week.start,
        panelSetters,
    });

    const boundGetRecipeFromId = (recipe_id: number) => getRecipeFromId(recipes, recipe_id);
    const getSlotBoxes = (date: Date, mealOfDay: string) =>
        slotBoxes(slotRows(mealPlans, { date, mealOfDay }), users, splitSlots.has(slotKey({ date, mealOfDay })));
    const boundGetRecipeKindColor = (recipe: Recipe) => getRecipeKindColorFromRecipe(recipeKinds, recipe);
    const boundHandleCellClick = (cellDate: Date, mealOfDay: string, recipe?: Recipe, recipeKindColor?: string, user_id?: number) => {
        // The last notice was about another tap; keep it off this cell's panel.
        if (cellClickBool) setSlotError(null);
        handleCellClick({ cellClickBool, setSelectedCell, setCellClickBool, setSelectedRecipe, setShowRecipePanel, setShowMealSelectionPanel }, cellDate, mealOfDay, recipe, recipeKindColor, user_id);
    };
    // Ignored while a panel is open, like a tap on a meal cell.
    const openDayNote = (day: Date) => { if (cellClickBool) setNoteDay(day); };
    const boundHandleChangeMeal = () => handleChangeMeal(panelSetters);
    const boundFetchRecipes = () => fetchRecipes({ setRecipes, setError: setRecipesError });
    const boundRetryFetchMealPlans = () => loadMealPlans({ weekStart: week.start, showLoading: true });
    // Opens the modal over the still-open RecipePanel.
    const openRecipeEditor = () => {
        if (selectedRecipe) setRecipeToEdit(selectedRecipe);
    };

    const numDayOfWeek: number = selectedCell ? new Date(selectedCell.date).getDay() : 0;
    const mealOfDay: string = selectedCell?.mealOfDay ?? '';
    // Whose box is open, in a split slot.
    const person = selectedCell?.user_id === undefined ? undefined : slotUsers(selectedCell, users)[0]?.name;
    // The week and cell are captured at tap time, so a write that finishes after either
    // changed opens no offer and closes no panel opened since.
    const guardsAtTap = () => {
        const weekKeyAtTap = toDateKey(weekRef.current);
        return {
            isWeekCurrent: () => toDateKey(weekRef.current) === weekKeyAtTap,
            isCellCurrent: () => selectedCellRef.current === selectedCell,
        };
    };
    const selectedSlotRows = selectedCell ? slotRows(mealPlans, selectedCell) : [];
    // A slot another device changed can hold a meal other than the recipe on screen.
    const slotHoldsRecipe = selectedSlotRows.some(row => row.recipe_id === selectedRecipe?.id);
    // The post-save reload is silent: it must not swap the cells for the loading
    // placeholder on every meal pick. A failed reload still surfaces through the
    // meal-plan error, since the cells really are stale at that point.
    const pickMeal = (slot: MealPlanCellSelection | null, recipe_id: number, leftover?: boolean) => runSlotWrite(() => {
        setClearUndo(null);
        partialClearRef.current = null;
        return handleMealSelect(
            { selectedCell: slot, shownRows: slot ? slotRows(mealPlans, slot) : [], users, recipes, reloadMealPlans, ...guardsAtTap(), setSlotError, setLeftoverError, setLeftoverOffer, panelSetters },
            recipe_id,
            leftover
        );
    });
    const boundSelectMeal = (recipe_id: number) => pickMeal(selectedCell, recipe_id);

    // The open slot with everyone's rows, also when one person's box was opened.
    const wholeSlot = selectedCell && { date: selectedCell.date, mealOfDay: selectedCell.mealOfDay };
    const wholeSlotMeals = wholeSlot ? slotMeals(slotRows(mealPlans, wholeSlot)) : [];
    const markSplit = (split: boolean) => {
        if (!wholeSlot) return;
        setSplitSlots(previous => {
            const next = new Set(previous);
            if (split) next.add(slotKey(wholeSlot));
            else next.delete(slotKey(wholeSlot));
            return next;
        });
    };
    // Splitting writes nothing: it closes the panel, and the cell then has a box per person.
    const toggleSplit = () => {
        const split = selectedCell?.user_id !== undefined;
        const nothingToAsk = wholeSlotMeals.length === 0 || (wholeSlotMeals.length === 1 && everyoneHasIt(wholeSlotMeals[0], users));
        if (split && !nothingToAsk) return setAskSameMeal(true);
        markSplit(!split);
        closeAllPanels(panelSetters);
    };
    const keepForEveryone = ({ recipe_id, leftover }: SlotMeal) => {
        setAskSameMeal(false);
        markSplit(false);
        return pickMeal(wholeSlot, recipe_id, leftover);
    };

    // Deletes the selected slot's rows at once and offers Undo, which adds them back.
    const clearSelectedSlot = () => runSlotWrite(async () => {
        if (!selectedCell || selectedSlotRows.length === 0) return;
        const slot = selectedCell;
        const { isWeekCurrent, isCellCurrent } = guardsAtTap();
        setSlotError(null);
        setLeftoverError(null);
        setClearUndo(null);
        const partial = partialClearRef.current;
        partialClearRef.current = null;
        const result = await clearSlot({ slot, shownRows: selectedSlotRows, users, recipes });
        // The rest of a partly failed clear, if every row shown is one that clear left (row
        // ids tell slots apart). A left row no longer shown was deleted after all.
        const isShown = (row: MealPlan) => selectedSlotRows.some(shown => sameSlotRows([shown], [row]));
        const isRest = partial !== null && partial.left.filter(isShown).length === selectedSlotRows.length;
        const deleted = isRest ? [...partial.deleted, ...partial.left.filter(row => !isShown(row)), ...result.deleted] : result.deleted;
        const { error, left } = result;
        if (error !== null && left !== null) partialClearRef.current = { deleted, left };
        await reloadMealPlans();
        // Set after the reload, so the grid already shows the slot as it is.
        setSlotError(error);
        if (error !== null) return;
        // Nothing to add back when another device deleted the rows first.
        if (deleted.length > 0) {
            setClearUndo({ slot, deleted, text: `Cleared ${slotLabel(slot, users)}: ${describeSlot(deleted, recipes, slotUsers(slot, users))}` });
        }
        if (isWeekCurrent() && isCellCurrent()) closeAllPanels(panelSetters);
    });

    const undoClear = () => runSlotWrite(async () => {
        if (!clearUndo) return;
        setSlotError(null);
        partialClearRef.current = null;
        const { error, canRetry } = await restoreSlot({ slot: clearUndo.slot, deleted: clearUndo.deleted, users, recipes });
        // A new object restarts the 15 seconds.
        setClearUndo(canRetry ? { ...clearUndo } : null);
        await reloadMealPlans();
        setSlotError(error);
    });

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
            <div className="flex items-center justify-between gap-1 mb-2 sm:justify-start sm:gap-4 lg:mb-4">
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
                    // Half-saved, a slot would put the wrong meal's groceries on the list.
                    disabled={generating || slotSaving}
                    aria-describedby={weekLabelId}
                    className="min-h-12 flex items-center gap-2 px-2 text-xs leading-tight rounded-lg sm:px-4 sm:text-base bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:hover:bg-indigo-600"
                    onClick={handleGenerateGroceryList}
                >
                    <ShoppingCart size={20} className="shrink-0 max-[379px]:hidden" aria-hidden="true" />
                    {generating ? 'Generating…' : 'Generate grocery list'}
                </button>
            </div>
            {generateError && (
                <p role="alert" className="mb-4 text-red-500 [overflow-wrap:anywhere]">
                    {`Couldn't generate the grocery list: ${generateError}`}
                </p>
            )}
            {/* Always mounted, so screen readers announce it (U8). */}
            <div role="status" className="sticky top-0 z-[2] bg-gray-900">
                {clearUndo && (
                    <div className="flex items-center gap-2 pb-2">
                        <span className="flex-grow min-w-0 [overflow-wrap:anywhere]">{clearUndo.text}</span>
                        <button
                            type="button"
                            ref={undoButtonRef}
                            disabled={slotSaving}
                            className="min-h-12 min-w-12 shrink-0 px-4 rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-40"
                            onClick={undoClear}
                        >
                            Undo
                        </button>
                    </div>
                )}
            </div>
            {slotError && !showMealSelectionPanel && !showRecipePanel && (
                <p role="alert" className="mb-4 text-red-500 [overflow-wrap:anywhere]">{slotError}</p>
            )}
            {leftoverError && <p role="alert" className="mb-4 text-red-500">{leftoverError}</p>}
            {dailyNotes.error && (
                <div className="flex items-center justify-center gap-4 mb-4 text-center">
                    <p role="alert" className="min-w-0 text-red-500 [overflow-wrap:anywhere]">
                        {`Couldn't load the day notes: ${dailyNotes.error}`}
                    </p>
                    <button type="button" className="min-h-12 shrink-0 underline" onClick={dailyNotes.reload} aria-label="Retry loading day notes">
                        Retry
                    </button>
                </div>
            )}
            <MealPlanGrid
                getRecipeFromId={boundGetRecipeFromId}
                getSlotBoxes={getSlotBoxes}
                getRecipeKindColor={boundGetRecipeKindColor}
                handleCellClick={boundHandleCellClick}
                getDayNote={dailyNotes.noteOf}
                handleDayClick={openDayNote}
                dateWeekStartsWith={week.start}
                mealPlansLoading={mealPlansLoading}
                mealPlansError={mealPlansError}
                retryFetchMealPlans={boundRetryFetchMealPlans}
            />

            {showMealSelectionPanel && (
                <MealSelectionPanel
                    setShowMealSelectionPanel={setShowMealSelectionPanel}
                    selectMeal={boundSelectMeal}
                    clearMeal={selectedSlotRows.length > 0 ? clearSelectedSlot : undefined}
                    saving={slotSaving}
                    error={slotError}
                    onAddRecipe={() => { closeImportToast(); setShowImport(true); }}
                    toggleSplit={users.length > 1 ? toggleSplit : undefined}
                    person={person}
                    getRecipeKindColor={boundGetRecipeKindColor}
                    recipes={recipes}
                    dayOfWeek={daysOfWeek[numDayOfWeek]}
                    mealOfDay={mealOfDay}
                />
            )}

            {showRecipePanel && selectedRecipe && (
                <RecipePanel
                    key={selectedRecipe.id}
                    hidePanel={setShowRecipePanel}
                    changeMeal={boundHandleChangeMeal}
                    getRecipeKindColor={boundGetRecipeKindColor}
                    recipe={selectedRecipe}
                    mealLabel={person && `${daysOfWeek[numDayOfWeek]}'s ${mealOfDay} for ${person}`}
                    onEdit={openRecipeEditor}
                    clearMeal={slotHoldsRecipe ? clearSelectedSlot : undefined}
                    saving={slotSaving}
                    error={slotError}
                />
            )}

            {noteDay && (
                <DayNoteDialog
                    day={noteDay}
                    onStored={note => dailyNotes.showNote(noteDay, note)}
                    onClose={() => {
                        setNoteDay(null);
                        // Also after Cancel: an unanswered save may have been stored.
                        dailyNotes.reload();
                    }}
                />
            )}

            {askSameMeal && showMealSelectionPanel && (
                <SameMealDialog
                    meals={wholeSlotMeals}
                    recipes={recipes}
                    users={users}
                    onConfirm={keepForEveryone}
                    onCancel={() => setAskSameMeal(false)}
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

            {recipeToEdit && (
                <EditRecipeModal
                    recipe={recipeToEdit}
                    recipeKinds={recipeKinds}
                    onClose={closeRecipeEditor}
                    fetchRecipes={boundFetchRecipes}
                    onRecipeSaved={saved => setSelectedRecipe(shown => (shown?.id === saved.id ? saved : shown))}
                />
            )}
        </div>
    );
};

export default MealPlanner;
