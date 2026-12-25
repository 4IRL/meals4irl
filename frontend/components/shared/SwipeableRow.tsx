import { CSSProperties, MouseEvent, PointerEvent, ReactNode, useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';

import RowActionsMenu from '@/components/shared/RowActionsMenu';
import { useIsTouchDevice } from '@/hooks/useIsTouchDevice';
import { useSwipeStyle } from '@/hooks/useSwipeStyle';

export type RowAction = {
    kind: 'edit' | 'remove';
    // Accessible name, naming the row where the text alone would not.
    label: string;
    // Short visible text ("Edit", "Delete").
    text: string;
    Icon: LucideIcon;
    // A 'remove' action must ask before it removes anything: in the Android
    // style the swipe itself triggers it.
    onSelect: () => void;
};

type SwipeableRowProps = {
    rowName: string;
    // At most one action of each kind. Empty = a plain row (e.g. while its
    // inline edit form is showing).
    actions: RowAction[];
    disabled?: boolean;
    // Layout classes and style of the row's content.
    className?: string;
    style?: CSSProperties;
    // `controls` is what the row shows in place of edit/delete buttons: the "⋮"
    // menu for a mouse, or buttons that only appear on keyboard focus on a
    // touch device. The caller places it, last in the row.
    children: (controls: ReactNode) => ReactNode;
};

// Movement before a press counts as a swipe (or as a scroll, if more vertical).
const DRAG_START_PX = 10;
// iPhone style: room for the revealed 48 px buttons, 8 px apart.
const REVEAL_BUTTON_PX = 56;
const REVEAL_PADDING_PX = 8;
// Android style: a swipe acts after a quarter of the row's width, up to this
// (chores4irl's thresholds).
const ANDROID_MAX_TRIGGER_PX = 120;

const androidTrigger = (rowWidth: number): number =>
    rowWidth > 0 ? Math.min(rowWidth / 4, ANDROID_MAX_TRIGGER_PX) : ANDROID_MAX_TRIGGER_PX;

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

const KIND_COLOR = { edit: 'bg-indigo-600', remove: 'bg-red-600' } as const;

// A list row whose edit and delete actions sit behind a swipe, after
// chores4irl's rows. `touch-action: pan-y` leaves vertical scrolling to the
// browser, which then cancels the pointer, so a scroll never moves a row.
const SwipeableRow = ({
    rowName,
    actions,
    disabled = false,
    className = '',
    style,
    children,
}: SwipeableRowProps) => {
    const isTouch = useIsTouchDevice();
    const swipeStyle = useSwipeStyle();
    const rowRef = useRef<HTMLDivElement>(null);
    // The press being followed; `dragging` once it has turned into a swipe.
    const pressRef = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null);
    // A mouse still sends a click after a drag; it must not press a button.
    const swallowClickRef = useRef(false);
    // The row's offset while a finger drags it; null when no drag is going on.
    const [dragX, setDragX] = useState<number | null>(null);
    // iPhone style only: the buttons are revealed.
    const [revealed, setRevealed] = useState(false);

    const swipeable = isTouch && actions.length > 0;
    const isOpen = revealed && swipeable && swipeStyle === 'ios';
    const revealWidth = actions.length * REVEAL_BUTTON_PX + REVEAL_PADDING_PX;
    const offset = dragX ?? (isOpen ? -revealWidth : 0);

    const editAction = actions.find(action => action.kind === 'edit');
    const removeAction = actions.find(action => action.kind === 'remove');

    // Touching anything outside an open row closes it, another row included.
    useEffect(() => {
        if (!isOpen) return;
        const handlePointerDown = (event: globalThis.PointerEvent) => {
            if (!rowRef.current?.contains(event.target as Node)) setRevealed(false);
        };
        document.addEventListener('pointerdown', handlePointerDown, true);
        return () => document.removeEventListener('pointerdown', handlePointerDown, true);
    }, [isOpen]);

    const offsetFor = (deltaX: number): number => {
        if (swipeStyle === 'ios') return clamp((isOpen ? -revealWidth : 0) + deltaX, -revealWidth, 0);
        const trigger = androidTrigger(rowRef.current?.clientWidth ?? 0);
        return clamp(deltaX, editAction ? -trigger : 0, removeAction ? trigger : 0);
    };

    const handlePointerDown = (event: PointerEvent) => {
        if (!swipeable || disabled || !event.isPrimary || event.button !== 0) return;
        pressRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
    };

    const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
        const press = pressRef.current;
        if (!press || press.id !== event.pointerId) return;
        const deltaX = event.clientX - press.x;
        const deltaY = event.clientY - press.y;
        if (!press.dragging) {
            if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < DRAG_START_PX) return;
            if (Math.abs(deltaY) >= Math.abs(deltaX)) {
                pressRef.current = null;
                return;
            }
            press.dragging = true;
            // Keeps the drag when the finger leaves the row.
            event.currentTarget.setPointerCapture?.(event.pointerId);
        }
        setDragX(offsetFor(deltaX));
    };

    const handlePointerUp = (event: PointerEvent) => {
        const press = pressRef.current;
        if (!press || press.id !== event.pointerId) return;
        pressRef.current = null;
        if (!press.dragging) return;
        setDragX(null);
        swallowClickRef.current = true;
        setTimeout(() => {
            swallowClickRef.current = false;
        });

        const end = offsetFor(event.clientX - press.x);
        if (swipeStyle === 'ios') {
            setRevealed(end < -revealWidth / 2);
            return;
        }
        if (Math.abs(end) < androidTrigger(rowRef.current?.clientWidth ?? 0)) return;
        (end > 0 ? removeAction : editAction)?.onSelect();
    };

    const handlePointerCancel = () => {
        pressRef.current = null;
        setDragX(null);
    };

    // A tap on an open row only closes it.
    const handleClickCapture = (event: MouseEvent) => {
        if (!swallowClickRef.current && !isOpen) return;
        event.preventDefault();
        event.stopPropagation();
        if (!swallowClickRef.current) setRevealed(false);
        swallowClickRef.current = false;
    };

    const controls = actions.length === 0 ? null : isTouch ? (
        // The swipe has no keyboard or screen-reader equivalent; these do. Not
        // rendered while open, when the revealed buttons carry the same names.
        !isOpen && actions.map(({ kind, label, text, onSelect }) => (
            <button
                key={kind}
                type="button"
                aria-label={label}
                className={`sr-only focus:not-sr-only focus:absolute focus:right-2 focus:top-1/2 focus:z-10 focus:-translate-y-1/2 focus:min-h-12 focus:px-4 text-white ${KIND_COLOR[kind]}`}
                disabled={disabled}
                onClick={onSelect}
            >
                {text}
            </button>
        ))
    ) : (
        <RowActionsMenu rowName={rowName} actions={actions} disabled={disabled} />
    );

    return (
        <div ref={rowRef} className="relative overflow-hidden border-b border-gray-700 last:border-b-0">
            {swipeable && swipeStyle === 'ios' && (
                <div
                    className={`absolute inset-y-0 right-0 flex items-center justify-end gap-2 pr-2 transition-[visibility] duration-150 ${offset < 0 ? 'visible' : 'invisible'}`}
                    aria-hidden={!isOpen}
                >
                    {actions.map(({ kind, label, Icon, onSelect }) => (
                        <button
                            key={kind}
                            type="button"
                            aria-label={isOpen ? label : undefined}
                            className={`h-12 w-12 p-0 rounded-full flex items-center justify-center text-white ${KIND_COLOR[kind]}`}
                            disabled={!isOpen || disabled}
                            onClick={() => {
                                setRevealed(false);
                                onSelect();
                            }}
                        >
                            <Icon size={20} aria-hidden="true" />
                        </button>
                    ))}
                </div>
            )}
            {swipeable && swipeStyle === 'android' && offset !== 0 && (
                <div
                    data-testid="swipe-preview"
                    aria-hidden="true"
                    className={`absolute inset-0 flex items-center px-4 text-white ${offset > 0 ? KIND_COLOR.remove : `justify-end ${KIND_COLOR.edit}`}`}
                >
                    {offset > 0
                        ? removeAction && <removeAction.Icon size={22} />
                        : editAction && <editAction.Icon size={22} />}
                </div>
            )}
            <div
                className={`relative bg-gray-800 ${swipeable ? `min-h-14 touch-pan-y select-none ${dragX === null ? 'transition-transform duration-150' : ''}` : ''} ${className}`}
                style={{ ...style, transform: offset ? `translateX(${offset}px)` : undefined }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                onClickCapture={handleClickCapture}
            >
                {children(controls)}
            </div>
        </div>
    );
};

export default SwipeableRow;
