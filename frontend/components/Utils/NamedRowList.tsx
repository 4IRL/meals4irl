import { useState } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';

import SwipeableRow, { RowAction } from '@/components/shared/SwipeableRow';

export type NamedRow = { id: number; name: string; color?: string };
export type NamedRowChanges = { name?: string; color?: string };

type NamedRowListProps = {
    rows: NamedRow[];
    // Singular noun for labels and messages ("user", "meal kind").
    noun: string;
    // Both reject with a message to show; the caller refreshes `rows`.
    onSave: (id: number, changes: NamedRowChanges) => Promise<void>;
    onDelete: (id: number) => Promise<void>;
    // Hides delete while only one row is left.
    keepLast?: boolean;
};

const SQUARE_BUTTON = 'min-h-12 min-w-12 shrink-0 flex items-center justify-center p-2 rounded-lg transition-colors disabled:opacity-50';

// The Users and Meal Kinds rows: rename (and recolor) inline, and delete after
// an inline confirm, like RoomManager and StoreManager.
const NamedRowList = ({ rows, noun, onSave, onDelete, keepLast = false }: NamedRowListProps) => {
    const [active, setActive] = useState<{ id: number; mode: 'edit' | 'delete' } | null>(null);
    const [name, setName] = useState('');
    const [color, setColor] = useState<string | undefined>();
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const start = (row: NamedRow, mode: 'edit' | 'delete') => {
        setActive({ id: row.id, mode });
        setName(row.name);
        setColor(row.color);
        setError(null);
    };

    const run = async (request: () => Promise<void>, fallback: string) => {
        if (saving) return;
        setSaving(true);
        setError(null);
        try {
            await request();
            setActive(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : fallback);
        } finally {
            setSaving(false);
        }
    };

    const save = (row: NamedRow) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        const changes: NamedRowChanges = {
            ...(trimmed !== row.name && { name: trimmed }),
            ...(color !== row.color && { color }),
        };
        if (Object.keys(changes).length === 0) {
            setActive(null);
            return;
        }
        void run(() => onSave(row.id, changes), `Failed to update ${noun}`);
    };

    return (
        <div className="bg-gray-800 rounded-lg p-4 mb-4">
            <div className="font-medium text-gray-300 pb-2 border-b border-gray-700">Name</div>
            {error && <p role="alert" className="text-red-500 text-sm my-2">{error}</p>}
            {rows.map(row => {
                const mode = active?.id === row.id ? active.mode : null;
                const actions: RowAction[] = mode ? [] : [
                    { kind: 'edit', label: `Edit ${row.name}`, text: 'Edit', Icon: Pencil, onSelect: () => start(row, 'edit') },
                ];
                if (!mode && !(keepLast && rows.length === 1)) {
                    actions.push({
                        kind: 'remove', label: `Delete ${row.name}`, text: 'Delete', Icon: Trash2, onSelect: () => start(row, 'delete'),
                    });
                }
                return (
                    <SwipeableRow
                        key={row.id}
                        rowName={row.name}
                        actions={actions}
                        disabled={saving}
                        className="flex items-center gap-2 py-2"
                    >
                        {controls => mode === 'edit' ? (
                            <>
                                <input
                                    type="text"
                                    aria-label={`Name of ${row.name}`}
                                    className="flex-1 min-w-0 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                    value={name}
                                    onChange={event => setName(event.target.value)}
                                    onKeyDown={event => {
                                        if (event.key === 'Enter') save(row);
                                        if (event.key === 'Escape') setActive(null);
                                    }}
                                    autoFocus
                                />
                                {color !== undefined && (
                                    <input
                                        type="color"
                                        aria-label={`Color of ${row.name}`}
                                        className="h-10 w-12 shrink-0 p-1 border rounded-lg bg-gray-700 border-gray-600 cursor-pointer"
                                        value={color}
                                        onChange={event => setColor(event.target.value)}
                                    />
                                )}
                                <button
                                    aria-label={`Save ${noun}`}
                                    className={`${SQUARE_BUTTON} bg-indigo-600 hover:bg-indigo-700`}
                                    disabled={saving || !name.trim()}
                                    onClick={() => save(row)}
                                >
                                    <Check size={16} />
                                </button>
                                <button
                                    aria-label="Cancel edit"
                                    className={`${SQUARE_BUTTON} bg-gray-700 hover:bg-gray-600`}
                                    disabled={saving}
                                    onClick={() => setActive(null)}
                                >
                                    <X size={16} />
                                </button>
                            </>
                        ) : mode === 'delete' ? (
                            <>
                                <span className="flex-1 min-w-0 break-words text-sm text-amber-500">
                                    Delete "{row.name}"?
                                </span>
                                <button
                                    className={`${SQUARE_BUTTON} bg-red-500 text-white hover:bg-red-600`}
                                    disabled={saving}
                                    onClick={() => void run(() => onDelete(row.id), `Failed to delete ${noun}`)}
                                >
                                    Yes
                                </button>
                                <button
                                    aria-label="Cancel delete"
                                    className={`${SQUARE_BUTTON} bg-gray-700 hover:bg-gray-600`}
                                    disabled={saving}
                                    onClick={() => setActive(null)}
                                >
                                    <X size={16} />
                                </button>
                            </>
                        ) : (
                            <>
                                <span className="flex-1 min-w-0 break-words font-medium">{row.name}</span>
                                {row.color && (
                                    <span
                                        aria-hidden="true"
                                        className="h-7 w-7 shrink-0 rounded-full border-2 border-white"
                                        style={{ backgroundColor: row.color }}
                                    />
                                )}
                                {controls}
                            </>
                        )}
                    </SwipeableRow>
                );
            })}
        </div>
    );
};

export default NamedRowList;
