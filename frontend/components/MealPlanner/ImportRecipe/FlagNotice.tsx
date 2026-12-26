import { confirmFlag, flagAnchor, flagMessage, lineName, linkChoices, linkMention, ReviewFlag, ReviewState } from '@/lib/recipeDraft';

import ConfirmToggle from './ConfirmToggle';
import { openItemClasses, secondaryButtonClasses, settledItemClasses } from './reviewStyles';
import type { UpdateReview } from './_ImportRecipe';

type FlagNoticeProps = {
    flag: ReviewFlag;
    review: ReviewState;
    update: UpdateReview;
};

// One draft warning: confirm it, or link the words it is about to an ingredient line.
const FlagNotice = ({ flag, review, update }: FlagNoticeProps) => {
    const choices = linkChoices(review, flag);
    const message = flagMessage(review, flag);
    return (
        <div id={flagAnchor(flag.key)} tabIndex={-1} className={flag.confirmed ? settledItemClasses : openItemClasses}>
            <p className="mb-2 text-sm">{message}</p>
            <div className="flex flex-wrap gap-2">
                {choices.map(line => (
                    <button
                        key={line.key}
                        type="button"
                        className={secondaryButtonClasses}
                        onClick={() => update(state => linkMention(state, flag.key, line.key))}
                    >
                        Link to {lineName(line)}
                    </button>
                ))}
                <ConfirmToggle
                    confirmed={flag.confirmed}
                    onChange={confirmed => update(state => confirmFlag(state, flag.key, confirmed))}
                    subject={message}
                    label={choices.length > 0 ? 'Keep as words' : 'Confirm'}
                />
            </div>
        </div>
    );
};

export default FlagNotice;
