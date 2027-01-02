import { ChevronDown, ChevronUp } from 'lucide-react';

import { iconButtonClasses } from '@/components/shared/buttonStyles';

import { moveId } from './lineIds';

type MoveButtonsProps = {
    // The id of the row they move.
    row: string;
    // What they move, in words.
    name: string;
    index: number;
    count: number;
    onMove: (by: -1 | 1) => void;
};

// A row's "up" and "down" buttons.
const MoveButtons = ({ row, name, index, count, onMove }: MoveButtonsProps) => {
    const buttons = ([-1, 1] as const).map(by => {
        const possible = by === 1 ? index < count - 1 : index > 0;
        const Icon = by === 1 ? ChevronDown : ChevronUp;
        return (
            <button
                key={by}
                type="button"
                id={moveId(row, by)}
                aria-label={`Move ${name} ${by === 1 ? 'down' : 'up'}`}
                // Not `disabled`: a row that reaches the end would drop the keyboard's focus.
                aria-disabled={!possible}
                className={`${iconButtonClasses} aria-disabled:opacity-30`}
                onClick={() => { if (possible) onMove(by); }}
            >
                <Icon size={20} aria-hidden="true" />
            </button>
        );
    });
    return <div className="ml-auto flex">{buttons}</div>;
};

export default MoveButtons;
