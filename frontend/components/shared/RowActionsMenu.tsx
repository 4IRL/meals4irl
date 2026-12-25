import { KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { EllipsisVertical } from 'lucide-react';

import type { RowAction } from '@/components/shared/SwipeableRow';

type RowActionsMenuProps = {
    // Names the row in the button's accessible name.
    rowName: string;
    actions: RowAction[];
    disabled?: boolean;
};

// Rough panel height, used on open to decide whether it fits below the button.
const MENU_HEIGHT_ESTIMATE = 112;

// The "⋮" menu that holds a row's actions for a mouse or keyboard, ported from
// chores4irl's RowActionsMenu (WAI-ARIA menu-button pattern). The panel is
// `fixed`, so the scrolling lists it sits in cannot clip it.
const RowActionsMenu = ({ rowName, actions, disabled = false }: RowActionsMenuProps) => {
    const menuId = useId();
    const [panelStyle, setPanelStyle] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
    const [focusIndex, setFocusIndex] = useState(0);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const open = panelStyle !== null;
    const lastIndex = actions.length - 1;

    useEffect(() => {
        if (open) itemRefs.current[focusIndex]?.focus();
    }, [open, focusIndex]);

    // A fixed panel would stay behind when its row moves.
    useEffect(() => {
        if (!open) return;
        const close = () => setPanelStyle(null);
        window.addEventListener('scroll', close, true);
        window.addEventListener('resize', close);
        return () => {
            window.removeEventListener('scroll', close, true);
            window.removeEventListener('resize', close);
        };
    }, [open]);

    const openMenu = (index: number) => {
        const trigger = triggerRef.current;
        if (!trigger) return;
        const box = trigger.getBoundingClientRect();
        const right = document.documentElement.clientWidth - box.right;
        setPanelStyle(
            box.bottom + MENU_HEIGHT_ESTIMATE > window.innerHeight
                ? { bottom: window.innerHeight - box.top + 4, right }
                : { top: box.bottom + 4, right }
        );
        setFocusIndex(index);
    };

    const closeAndFocusTrigger = () => {
        setPanelStyle(null);
        triggerRef.current?.focus();
    };

    const handleTriggerKeyDown = (event: KeyboardEvent) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        openMenu(event.key === 'ArrowDown' ? 0 : lastIndex);
    };

    const handleMenuKeyDown = (event: KeyboardEvent) => {
        // Tab is not prevented: focusing the trigger first lets the browser
        // move on from there instead of from an item that unmounts.
        if (event.key === 'Tab') return closeAndFocusTrigger();
        const moves: Record<string, () => void> = {
            ArrowDown: () => setFocusIndex(index => (index >= lastIndex ? 0 : index + 1)),
            ArrowUp: () => setFocusIndex(index => (index <= 0 ? lastIndex : index - 1)),
            Home: () => setFocusIndex(0),
            End: () => setFocusIndex(lastIndex),
            Escape: closeAndFocusTrigger,
        };
        const move = moves[event.key];
        if (!move) return;
        event.preventDefault();
        event.stopPropagation();
        move();
    };

    return (
        <div className="shrink-0">
            <button
                ref={triggerRef}
                type="button"
                aria-label={`Actions for ${rowName}`}
                title="Edit or remove"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                className="min-h-12 min-w-12 p-2 rounded-lg bg-transparent hover:bg-gray-700 transition-colors flex items-center justify-center disabled:opacity-50"
                disabled={disabled}
                onClick={() => openMenu(0)}
                onKeyDown={handleTriggerKeyDown}
            >
                <EllipsisVertical size={18} aria-hidden="true" />
            </button>
            {panelStyle && (
                <>
                    {/* Takes the click that dismisses the menu, so it never reaches the page. */}
                    <div
                        data-testid="row-actions-backdrop"
                        aria-hidden="true"
                        className="fixed inset-0 z-20"
                        onClick={() => setPanelStyle(null)}
                    />
                    <div
                        role="menu"
                        id={menuId}
                        aria-label={`Actions for ${rowName}`}
                        style={panelStyle}
                        className="fixed z-20 min-w-36 rounded-lg border border-gray-600 bg-gray-800 py-1 shadow-lg"
                        onKeyDown={handleMenuKeyDown}
                    >
                        {actions.map(({ label, text, Icon, kind, onSelect }, index) => (
                            <button
                                key={kind}
                                ref={element => {
                                    itemRefs.current[index] = element;
                                }}
                                type="button"
                                role="menuitem"
                                tabIndex={-1}
                                aria-label={label}
                                className={`flex w-full min-h-12 items-center gap-3 rounded-none bg-transparent px-4 py-2 text-left hover:bg-gray-700 focus:bg-gray-700 focus:outline-none ${kind === 'remove' ? 'text-red-400' : 'text-white'}`}
                                onClick={() => {
                                    // Focus first, so a dialog the action opens returns focus here.
                                    closeAndFocusTrigger();
                                    onSelect();
                                }}
                            >
                                <Icon size={16} aria-hidden="true" />
                                {text}
                            </button>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
};

export default RowActionsMenu;
