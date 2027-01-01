import { useEffect, useId, useRef, useState } from 'react';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import dayjs from 'dayjs';
import { X } from 'lucide-react';

import { APIError } from '@/api/baseAPI';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { recipesAPI } from '@/api/recipesAPI';
import { iconButtonClasses, primaryButtonClasses, secondaryButtonClasses } from '@/components/shared/buttonStyles';
import ConfirmDialog from '@/components/shared/ConfirmDialog';
import { inputClasses, labelClasses } from '@/components/shared/formStyles';
import {
    catalogMatches,
    ingredientsToCreate,
    lineName,
    openItems,
    recordCreated,
    removeLine,
    removeStep,
    ReviewState,
    startReview,
    stepsUsing,
    TITLE_ANCHOR,
    toRecipeCreate
} from '@/lib/recipeDraft';
import { webAddress } from '@/lib/webAddress';
import type { Ingredient, Recipe, RecipeKind } from '@/types/MealPlanTypes';

import RecipeReview from './RecipeReview';

export type UpdateReview = (change: (state: ReviewState) => ReviewState) => void;

// Backend detail of the duplicate-title 409.
const DUPLICATE_TITLE_DETAIL = 'Recipe already exists.';
const DUPLICATE_TITLE_ERROR = 'You already have a recipe with this title. Give this one another title.';
// Same cap as the backend's `rawText`.
const MAX_TEXT_LENGTH = 50_000;

// Shown while it is unknown whether a save that got no answer went through.
const UNKNOWN_SAVE_ERROR = 'The connection dropped while saving, so the recipe may already be saved. '
    + 'Press Save recipe again to check; it will not be saved twice.';
const savedEarlierError = (title: string): string =>
    `“${title}” was already saved when the connection dropped, without the changes made here since. `
    + 'You can close this import and find it in your recipes.';

// What the confirm dialog is asking about.
// `unanswered` is the last save that got no answer, as it stood when the question opened.
type Pending = { kind: 'close'; unanswered: { title: string; reported: boolean } | null } | { kind: 'back' } | { kind: 'line' | 'step'; key: number };

type ImportRecipeProps = {
    recipeKinds: RecipeKind[];
    // `maybeSaved`: a save got no answer, so the recipe list may have changed.
    onClose: (maybeSaved: boolean) => void;
    onSaved: (title: string) => void;
};

const messageOf = (error: unknown, fallback: string): string => (error instanceof APIError ? error.message : fallback);

const focusAnchor = (anchor: string) => {
    const element = document.getElementById(anchor);
    element?.scrollIntoView({ block: 'center' });
    element?.focus({ preventScroll: true });
};

// Paste a recipe or the address of its web page, review what was read, save it. Nothing is written before Save.
const ImportRecipe = ({ recipeKinds, onClose, onSaved }: ImportRecipeProps) => {
    const headingId = useId();
    const textId = useId();
    const [text, setText] = useState<string>('');
    const [review, setReview] = useState<ReviewState | null>(null);
    const [catalog, setCatalog] = useState<Ingredient[]>([]);
    const [busy, setBusy] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [titleError, setTitleError] = useState<string | null>(null);
    const [pending, setPending] = useState<Pending | null>(null);
    // The last recipe sent whose answer never came: it may be in the database.
    const unansweredRef = useRef<{ title: string; body: string; reported: boolean } | null>(null);
    // The read whose answer is awaited. Closing drops it, so a late answer changes nothing.
    const readRef = useRef<object | null>(null);
    const headingRef = useRef<HTMLHeadingElement>(null);

    // The Read button is gone once the review opens, so focus moves to its heading.
    const reviewing = review !== null;
    useEffect(() => {
        if (reviewing) headingRef.current?.focus();
    }, [reviewing]);

    const open = review ? openItems(review) : [];
    // The box does not change during the review, so this also says where the reviewed draft came from.
    const address = webAddress(text);

    const update: UpdateReview = change => {
        setError(null);
        setReview(state => state && change(state));
    };

    const requestClose = () => {
        if (readRef.current) {
            readRef.current = null;
            setBusy(false);
        } else if (busy) return;
        // MUI keeps Escape from reaching the confirm dialog's own listener.
        if (pending) setPending(null);
        else if (review || text.trim()) setPending({ kind: 'close', unanswered: unansweredRef.current });
        else onClose(unansweredRef.current !== null);
    };

    const readText = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!text.trim()) {
            setError('Paste a recipe or a web address first.');
            return;
        }
        // Counted in characters as the backend does, not in UTF-16 units.
        const length = Array.from(text).length;
        if (length > MAX_TEXT_LENGTH) {
            setError(`This text is too long: ${length.toLocaleString('en-US')} characters, and the limit is `
                + `${MAX_TEXT_LENGTH.toLocaleString('en-US')}. Paste only the recipe.`);
            return;
        }
        setError(null);
        setBusy(true);
        const read = {};
        readRef.current = read;
        try {
            const reading = address === null ? recipesAPI.draftRecipe(text) : recipesAPI.draftRecipeFromUrl(address);
            const [draft, ingredients] = await Promise.all([reading, ingredientsAPI.getIngredients()]);
            if (readRef.current !== read) return;
            setCatalog(ingredients);
            setTitleError(null);
            setReview(startReview(draft));
        } catch (err) {
            if (readRef.current === read) setError(messageOf(err, 'Could not read the recipe. Check the connection and try again.'));
        } finally {
            if (readRef.current === read) {
                readRef.current = null;
                setBusy(false);
            }
        }
    };

    const showDuplicateTitle = () => {
        setTitleError(DUPLICATE_TITLE_ERROR);
        focusAnchor(TITLE_ANCHOR);
    };

    const save = async () => {
        if (!review || open.length > 0) return;
        setError(null);
        setTitleError(null);
        setBusy(true);
        let current = review;
        let duplicate = false;
        const title = current.title.trim();
        const bodyOf = (state: ReviewState) => toRecipeCreate(state, dayjs().format('YYYY-MM-DD'));
        // True when an unanswered save turns out to have worked, so nothing more may be sent.
        const settleUnanswered = (recipes: Recipe[]): boolean => {
            const sent = unansweredRef.current;
            if (!sent || !recipes.some(recipe => recipe.title === sent.title)) return false;
            if (ingredientsToCreate(current).length === 0 && JSON.stringify(bodyOf(current)) === sent.body) {
                onSaved(sent.title);
                return true;
            }
            // Edited since. A new title, once the user knows, means they want a second recipe.
            if (sent.reported && title !== sent.title) return false;
            sent.reported = true;
            setError(savedEarlierError(sent.title));
            return true;
        };
        try {
            // Read again on every try. A taken title is reported before any new ingredient is written
            // (the backend's 409 still decides), and an ingredient whose creation got no answer is found.
            const [recipes, known] = await Promise.all([recipesAPI.getRecipes(), ingredientsAPI.getIngredients()]);
            if (settleUnanswered(recipes)) return;
            if (recipes.some(recipe => recipe.title === title)) {
                duplicate = true;
                return;
            }
            setCatalog(known);
            for (const planned of ingredientsToCreate(current)) {
                const [existing] = catalogMatches(known, planned.name, planned.qualifiers ?? []);
                const ingredient = existing ?? await ingredientsAPI.createIngredient(planned);
                // Kept at once: if a later request fails, Save again must not create it twice.
                current = recordCreated(current, planned, ingredient);
                setReview(current);
                if (!existing) setCatalog(rows => [...rows, ingredient]);
            }
            const body = bodyOf(current);
            try {
                await recipesAPI.createRecipe(body);
            } catch (err) {
                const refused = err instanceof APIError && err.status < 500;
                if (refused) {
                    // An earlier unanswered save can finish after the check above.
                    if (err.status === 409 && unansweredRef.current && settleUnanswered(await recipesAPI.getRecipes())) return;
                    throw err;
                }
                // No answer, or a server error that may come from the proxy: look instead of guessing.
                unansweredRef.current = { title, body: JSON.stringify(body), reported: false };
                const after = await recipesAPI.getRecipes().catch(() => null);
                if (after === null) setError(UNKNOWN_SAVE_ERROR);
                else if (!settleUnanswered(after)) throw err;
                return;
            }
            onSaved(title);
        } catch (err) {
            if (err instanceof APIError && err.status === 409 && err.message === DUPLICATE_TITLE_DETAIL) duplicate = true;
            else setError(messageOf(err, 'Could not save the recipe. Your review is still here; try again.'));
        } finally {
            setBusy(false);
            // After `busy` clears, since a disabled field cannot take focus.
            if (duplicate) setTimeout(showDuplicateTitle);
        }
    };

    const confirmPending = () => {
        if (!pending) return;
        setPending(null);
        if (pending.kind === 'close') onClose(pending.unanswered !== null);
        else if (pending.kind === 'back') { setReview(null); setError(null); }
        else if (pending.kind === 'line') update(state => removeLine(state, pending.key));
        else update(state => removeStep(state, pending.key));
    };

    const pendingDialog = (): { title: string; body: string; confirm: string } => {
        if (pending?.kind === 'line') {
            const line = review?.lines.find(candidate => candidate.key === pending.key);
            const steps = review ? stepsUsing(review, pending.key) : [];
            return {
                title: 'Remove ingredient?',
                body: `${line ? lineName(line) : 'This ingredient'} will not be in the recipe.${steps.length > 0
                    ? ` It is used in step ${steps.join(', ')}, which will keep it as plain words.`
                    : ''}`,
                confirm: 'Remove'
            };
        }
        if (pending?.kind === 'step') {
            const index = review?.steps.findIndex(step => step.key === pending.key) ?? -1;
            return { title: 'Remove step?', body: `Step ${index + 1} will not be in the recipe.`, confirm: 'Remove' };
        }
        if (pending?.kind === 'back') {
            return { title: `Go back to the ${address === null ? 'text' : 'address'}?`, body: 'The changes made in this review will be lost.', confirm: 'Go back' };
        }
        if (pending?.kind === 'close' && pending.unanswered) {
            const { title, reported } = pending.unanswered;
            return {
                title: 'Discard this import?',
                body: reported
                    ? `“${title}” is already saved. Changes made here since then will be lost.`
                    : `“${title}” may already be saved, because the last save got no clear answer. `
                        + 'Look for it in your recipes before you import it again.',
                confirm: 'Discard'
            };
        }
        return { title: 'Discard this import?', body: 'The recipe has not been saved.', confirm: 'Discard' };
    };
    const dialog = pendingDialog();

    return (
        <Dialog
            open
            fullScreen
            onClose={requestClose}
            aria-labelledby={headingId}
            slotProps={{ paper: { sx: { backgroundColor: '#111827', backgroundImage: 'none', color: 'white' } } }}
        >
            <header className="flex items-center gap-2 border-b border-gray-700 px-4 py-2">
                <h2 id={headingId} ref={headingRef} tabIndex={-1} className="outline-none flex-1 text-xl font-bold">{review ? 'Review recipe' : 'Import recipe'}</h2>
                <button type="button" aria-label="Close" className={iconButtonClasses} disabled={busy && review !== null} onClick={requestClose}>
                    <X size={20} aria-hidden="true" />
                </button>
            </header>

            {review ? (
                <>
                    {/* relative: the visually hidden labels are absolute, and must scroll with this pane
                        rather than stretch the dialog behind it. */}
                    <div className="relative flex-1 overflow-y-auto p-4">
                        <fieldset disabled={busy} className="mx-auto max-w-2xl min-w-0">
                            <RecipeReview
                                review={review}
                                fromPage={address !== null}
                                recipeKinds={recipeKinds}
                                catalog={catalog}
                                update={update}
                                titleError={titleError}
                                clearTitleError={() => setTitleError(null)}
                                onRemoveLine={key => setPending({ kind: 'line', key })}
                                onRemoveStep={key => setPending({ kind: 'step', key })}
                                onBack={() => setPending({ kind: 'back' })}
                            />
                        </fieldset>
                    </div>
                    <footer className="border-t border-gray-700 px-4 py-3">
                        <div className="mx-auto max-w-2xl">
                            {error && <p role="alert" className="mb-2 text-sm text-red-400">{error}</p>}
                            <div className="flex flex-wrap items-center gap-3">
                                <p role="status" className="flex-1 text-sm">
                                    {open.length === 0 ? 'Ready to save' : `${open.length} left to check`}
                                </p>
                                {open.length > 0 && (
                                    <button type="button" className={secondaryButtonClasses} onClick={() => focusAnchor(open[0])}>
                                        Next
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className={primaryButtonClasses}
                                    disabled={busy || open.length > 0}
                                    onClick={save}
                                >
                                    {busy && <CircularProgress size={16} color="inherit" />}
                                    {busy ? 'Saving…' : 'Save recipe'}
                                </button>
                            </div>
                        </div>
                    </footer>
                </>
            ) : (
                <form noValidate onSubmit={readText} className="flex flex-1 min-h-0 flex-col gap-3 p-4 mx-auto w-full max-w-2xl">
                    <label htmlFor={textId} className={labelClasses}>
                        Paste the web address of a recipe. Or paste the recipe itself: its title, then the headings
                        Ingredients and Instructions with one item per line.
                    </label>
                    <textarea
                        id={textId}
                        autoFocus
                        className={`${inputClasses} flex-1 min-h-40 resize-none`}
                        disabled={busy}
                        value={text}
                        placeholder={'Pancakes\n\nIngredients\n2 cups flour\n1 tsp salt\n\nInstructions\nMix 2 cups flour and 1 tsp salt.'}
                        onChange={event => { setText(event.target.value); setError(null); }}
                    />
                    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
                    <button type="submit" className={primaryButtonClasses} disabled={busy}>
                        {busy && <CircularProgress size={16} color="inherit" />}
                        {busy ? 'Reading…' : 'Read recipe'}
                    </button>
                </form>
            )}

            <ConfirmDialog
                open={pending !== null}
                title={dialog.title}
                confirmLabel={dialog.confirm}
                onConfirm={confirmPending}
                onCancel={() => setPending(null)}
            >
                <p>{dialog.body}</p>
            </ConfirmDialog>
        </Dialog>
    );
};

export default ImportRecipe;
