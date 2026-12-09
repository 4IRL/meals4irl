import { useState } from 'react';
import dayjs from 'dayjs';

import ConfirmDialog from '@/components/shared/ConfirmDialog';
import type { LeftoverOffer, LeftoverOfferUser } from './_MealPlannerFunctions/APIFunctions';

type LeftoverOfferDialogProps = {
    offer: LeftoverOffer;
    saving: boolean;
    onConfirm: (userIds: number[]) => void;
    onSkip: () => void;
};

// The "Add leftovers?" offer after a dinner: one checkbox per user whose lunch
// is still empty, all checked to start. Mount it with a key per offer so a new
// offer starts with every box checked again.
const LeftoverOfferDialog = ({ offer, saving, onConfirm, onSkip }: LeftoverOfferDialogProps) => {
    const [checked, setChecked] = useState<Set<number>>(() => new Set(offer.toFill.map((user: LeftoverOfferUser) => user.id)));

    const toggle = (id: number) => setChecked(previous => {
        const next = new Set(previous);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
    });

    return (
        <ConfirmDialog
            open
            title="Add leftovers?"
            confirmLabel="Add leftovers"
            cancelLabel="Skip"
            confirmDisabled={checked.size === 0}
            loading={saving}
            // In offer order, not click order, so the POSTs follow the user list.
            onConfirm={() => onConfirm(offer.toFill.map((user: LeftoverOfferUser) => user.id).filter((id: number) => checked.has(id)))}
            onCancel={onSkip}
        >
            <p className="mb-2">{`Lunch on ${dayjs(offer.date).format('ddd M/D')} for:`}</p>
            <ul className="mb-2 space-y-1">
                {offer.toFill.map((user: LeftoverOfferUser) => (
                    <li key={user.id}>
                        <label className="inline-flex items-center gap-2">
                            <input
                                type="checkbox"
                                className="h-4 w-4"
                                checked={checked.has(user.id)}
                                disabled={saving}
                                onChange={() => toggle(user.id)}
                            />
                            {user.name}
                        </label>
                    </li>
                ))}
            </ul>
            {offer.skipped.length > 0 && (
                <p className="text-sm text-gray-400">
                    {`Skipped (lunch already planned): ${offer.skipped.map((user: LeftoverOfferUser) => user.name).join(', ')}.`}
                </p>
            )}
        </ConfirmDialog>
    );
};

export default LeftoverOfferDialog;
