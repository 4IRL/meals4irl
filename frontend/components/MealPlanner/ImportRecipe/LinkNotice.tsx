import { ExternalLink } from 'lucide-react';

import { secondaryButtonClasses } from '@/components/shared/buttonStyles';
import { confirmLink, linkAnchor, linkUrl, ReviewLink, setLinkOriginal } from '@/lib/recipeDraft';

import ConfirmToggle from './ConfirmToggle';
import { openItemClasses, settledItemClasses } from './reviewStyles';
import type { UpdateReview } from './_ImportRecipe';

type LinkNoticeProps = {
    link: ReviewLink;
    update: UpdateReview;
};

// A source link that lost its tracking: the user opens it and confirms it, or puts it back.
const LinkNotice = ({ link, update }: LinkNoticeProps) => {
    const target = link.isVideo ? 'video' : 'recipe';
    const url = linkUrl(link);
    const switchLabel = link.useOriginal ? 'Remove the tracking' : 'Use the pasted link';
    return (
        <div
            id={linkAnchor(link.key)}
            tabIndex={-1}
            role="group"
            aria-label={`Link to the ${target}`}
            className={`wrap-anywhere ${link.confirmed || link.useOriginal ? settledItemClasses : openItemClasses}`}
        >
            <p className="text-sm">
                {link.useOriginal
                    ? 'This link is kept as it was pasted, with its tracking.'
                    : `Tracking was removed from this link. Open it and check that it still shows the ${target}.`}
            </p>
            <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="my-2 flex min-h-12 items-center gap-2 text-sm text-indigo-300 underline"
            >
                <ExternalLink size={18} aria-hidden="true" className="shrink-0" />
                <span className="min-w-0">{url}<span className="sr-only"> (opens in a new tab)</span></span>
            </a>
            <div className="flex flex-wrap gap-2">
                {!link.useOriginal && (
                    <ConfirmToggle
                        confirmed={link.confirmed}
                        onChange={confirmed => update(state => confirmLink(state, link.key, confirmed))}
                        subject={`${url} still works`}
                    />
                )}
                <button
                    type="button"
                    aria-label={`${switchLabel}: ${link.originalUrl}`}
                    className={secondaryButtonClasses}
                    onClick={() => update(state => setLinkOriginal(state, link.key, !link.useOriginal))}
                >
                    {switchLabel}
                </button>
            </div>
        </div>
    );
};

export default LinkNotice;
