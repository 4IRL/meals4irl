import type { ReactNode } from 'react';

import { useOutsideClick } from '@/hooks/useOutsideClick';

type PlannerPanelProps = {
    id: string;
    className: string;
    onOutsideClick: () => void;
    children: ReactNode;
};

// The box of a planner side panel: a click or tap beside it closes it.
const PlannerPanel = ({ id, className, onOutsideClick, children }: PlannerPanelProps) => (
    <div id={id} className={className} {...useOutsideClick<HTMLDivElement>(onOutsideClick)}>
        {children}
    </div>
);

export default PlannerPanel;
