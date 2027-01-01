import { useId } from 'react';

import { undefinedRecipeKindColor } from '@/assets/constants';
import { secondaryButtonClasses } from '@/components/shared/buttonStyles';
import ColorPicker from '@/components/shared/ColorPicker';
import { inputClasses, labelClasses } from '@/components/shared/formStyles';
import { foldedNotes, KIND_ANCHOR, ReviewState, TITLE_ANCHOR } from '@/lib/recipeDraft';
import type { Ingredient, RecipeKind } from '@/types/MealPlanTypes';

import FlagNotice from './FlagNotice';
import LinkNotice from './LinkNotice';
import ReviewLineCard from './ReviewLineCard';
import ReviewStepCard from './ReviewStepCard';
import { cardClasses } from './reviewStyles';
import type { UpdateReview } from './_ImportRecipe';

type RecipeReviewProps = {
    review: ReviewState;
    recipeKinds: RecipeKind[];
    catalog: Ingredient[];
    update: UpdateReview;
    titleError: string | null;
    clearTitleError: () => void;
    onRemoveLine: (key: number) => void;
    onRemoveStep: (key: number) => void;
    onBack: () => void;
    // The draft came from a web page, not from pasted text.
    fromPage: boolean;
};

const RecipeReview = ({
    review, recipeKinds, catalog, update, titleError, clearTitleError, onRemoveLine, onRemoveStep, onBack, fromPage
}: RecipeReviewProps) => {
    const notesId = useId();
    const abbreviationId = useId();
    const kindColor = recipeKinds.find(kind => kind.id === review.recipeKindId)?.color ?? undefinedRecipeKindColor;
    const flags = review.flags.filter(({ place }) => place.kind === 'recipe');
    const folded = foldedNotes(review);
    const nothingRead = review.draft.recipeIngredients.length === 0 || review.draft.instructions.length === 0;

    return (
        <div className="flex flex-col gap-6">
            <section aria-label="Recipe" className="flex flex-col gap-4">
                {nothingRead && (
                    <p className="rounded-lg border border-yellow-600 bg-yellow-900/40 p-3 text-sm">
                        {fromPage
                            ? 'The page’s recipe data has no ingredients or no steps. To have both, go back and paste the '
                                + 'recipe’s text instead.'
                            : 'No ingredients or no steps were found. Each list needs its heading, Ingredients or '
                                + 'Instructions, on a line of its own.'}
                    </p>
                )}
                <button type="button" className={`${secondaryButtonClasses} self-start`} onClick={onBack}>
                    {fromPage ? 'Back to the address' : 'Back to the text'}
                </button>
                <div>
                    <label htmlFor={TITLE_ANCHOR} className={labelClasses}>Title</label>
                    <input
                        id={TITLE_ANCHOR}
                        type="text"
                        className={`${inputClasses} min-h-12`}
                        value={review.title}
                        aria-invalid={titleError !== null}
                        aria-describedby={titleError ? `${TITLE_ANCHOR}-error` : undefined}
                        onChange={event => {
                            const title = event.target.value;
                            clearTitleError();
                            update(state => ({ ...state, title }));
                        }}
                    />
                    {titleError && (
                        <p id={`${TITLE_ANCHOR}-error`} role="alert" className="mt-1 text-sm text-red-400">{titleError}</p>
                    )}
                </div>
                <div>
                    <label htmlFor={abbreviationId} className={labelClasses}>Abbreviation (optional)</label>
                    <input
                        id={abbreviationId}
                        type="text"
                        className={`${inputClasses} min-h-12`}
                        value={review.abbreviation}
                        onChange={event => { const abbreviation = event.target.value; update(state => ({ ...state, abbreviation })); }}
                    />
                </div>
                <div>
                    <label htmlFor={KIND_ANCHOR} className={labelClasses}>Recipe kind</label>
                    <div className="flex items-center gap-2">
                        <select
                            id={KIND_ANCHOR}
                            className={`${inputClasses} min-h-12`}
                            value={review.recipeKindId ?? ''}
                            onChange={event => {
                                const recipeKindId = Number(event.target.value);
                                update(state => ({ ...state, recipeKindId }));
                            }}
                        >
                            <option value="" disabled>Choose a kind…</option>
                            {recipeKinds.map(kind => <option key={kind.id} value={kind.id}>{kind.name}</option>)}
                        </select>
                        <div data-testid="kind-color" className="shrink-0">
                            <ColorPicker color={kindColor} pickerOn={false} />
                        </div>
                    </div>
                </div>
                {review.links.map(link => <LinkNotice key={link.key} link={link} update={update} />)}
                {flags.map(flag => <FlagNotice key={flag.key} flag={flag} review={review} update={update} />)}
            </section>

            <section aria-label="Ingredients">
                <h3 className="mb-3 text-lg font-bold">Ingredients</h3>
                {review.lines.length === 0 && <p className="text-gray-300">No ingredients yet.</p>}
                <ul className="flex flex-col gap-3">
                    {review.lines.map((line, index) => (
                        <ReviewLineCard
                            key={line.key}
                            line={line}
                            number={index + 1}
                            review={review}
                            catalog={catalog}
                            update={update}
                            onRemove={() => onRemoveLine(line.key)}
                        />
                    ))}
                </ul>
            </section>

            <section aria-label="Steps">
                <h3 className="mb-3 text-lg font-bold">Steps</h3>
                {review.steps.length === 0 && <p className="text-gray-300">No steps yet.</p>}
                <ul className="flex flex-col gap-3">
                    {review.steps.map((step, index) => (
                        <ReviewStepCard
                            key={step.key}
                            step={step}
                            number={index + 1}
                            review={review}
                            update={update}
                            onRemove={() => onRemoveStep(step.key)}
                        />
                    ))}
                </ul>
            </section>

            <section aria-label="Notes" className="flex flex-col gap-3">
                <div>
                    <label htmlFor={notesId} className={labelClasses}>Notes</label>
                    <textarea
                        id={notesId}
                        className={inputClasses}
                        rows={5}
                        value={review.notes}
                        onChange={event => { const notes = event.target.value; update(state => ({ ...state, notes })); }}
                    />
                </div>
                {folded.length > 0 && (
                    <div className={cardClasses}>
                        <p className="mb-1 text-sm text-gray-300">Also added to the notes:</p>
                        <ul className="text-sm">{folded.map((note, index) => <li key={index}>{note}</li>)}</ul>
                    </div>
                )}
            </section>
        </div>
    );
};

export default RecipeReview;
