import { useEffect, useState } from 'react';
import { Check, Edit, Plus, X } from 'lucide-react';

import { Store } from '@/types/MealPlanTypes';
import { storesAPI } from '@/api/storesAPI';
import { nextStoreColor, storesUsingColor } from '@/lib/storeColors';

// Stores section for the Utilities tab, styled like RoomManager. A refused
// delete (409: Products still use the store) shows the backend's detail as-is.

const byName = (storeA: Store, storeB: Store): number => storeA.name.localeCompare(storeB.name);

// Always mounted, so a screen reader announces the hint when it fills in.
const DuplicateColorHint = ({ id, users }: { id: string; users: Store[] }) => (
    <p
        id={id}
        role="status"
        className={
            users.length > 0
                ? 'w-full text-sm text-amber-500 [overflow-wrap:anywhere]'
                : 'sr-only'
        }
    >
        {users.length > 0 && `Color already used by ${users.map(store => store.name).join(', ')}`}
    </p>
);

const StoreManager = () => {
    const [stores, setStores] = useState<Store[]>([]);
    const [newStoreName, setNewStoreName] = useState<string>('');
    // null until the user picks a color; an add or a delete sets it back to null.
    const [pickedColor, setPickedColor] = useState<string | null>(null);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [editName, setEditName] = useState<string>('');
    const [editColor, setEditColor] = useState<string>('');
    const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
    const [saving, setSaving] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [loadFailed, setLoadFailed] = useState<boolean>(false);

    const newStoreColor = pickedColor ?? nextStoreColor(stores);

    useEffect(() => {
        const loadStores = async () => {
            try {
                const result = await storesAPI.getStores();
                setStores([...result].sort(byName));
            } catch (err) {
                console.error('Failed to load stores:', err instanceof Error ? err.message : String(err));
                setError('Failed to load stores');
                setLoadFailed(true);
            }
        };
        void loadStores();
    }, []);

    const handleCreate = async () => {
        if (!newStoreName.trim() || saving) return;
        setSaving(true);
        setError(null);
        try {
            const created = await storesAPI.createStore({
                name: newStoreName.trim(),
                color: newStoreColor
            });
            setStores(previous => [...previous, created].sort(byName));
            setNewStoreName('');
            setPickedColor(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create store');
        } finally {
            setSaving(false);
        }
    };

    const handleEditStart = (store: Store) => {
        setEditingId(store.id);
        setEditName(store.name);
        setEditColor(store.color);
        setConfirmDeleteId(null);
        setError(null);
    };

    const handleEditSubmit = async (storeId: number) => {
        if (!editName.trim() || saving) return;
        setSaving(true);
        setError(null);
        try {
            const updated = await storesAPI.updateStore(storeId, {
                name: editName.trim(),
                color: editColor
            });
            setStores(previous =>
                previous.map(store => (store.id === storeId ? updated : store)).sort(byName)
            );
            setEditingId(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to update store');
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteRequest = (storeId: number) => {
        setConfirmDeleteId(storeId);
        setEditingId(null);
        setError(null);
    };

    const handleDeleteConfirm = async (storeId: number) => {
        if (saving) return;
        setSaving(true);
        setError(null);
        try {
            await storesAPI.deleteStore(storeId);
            setStores(previous => previous.filter(store => store.id !== storeId));
            setPickedColor(null);
            setConfirmDeleteId(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to delete store');
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold">Stores</h2>
                {!loadFailed && (
                    <span className="text-gray-400 text-sm">
                        {stores.length} {stores.length === 1 ? 'store' : 'stores'}
                    </span>
                )}
            </div>

            <div className="bg-gray-800 rounded-lg p-4 mb-4">
                {/* Create row: name + color */}
                <div className="flex flex-wrap gap-2 pb-4 border-b border-gray-700">
                    <input
                        type="text"
                        aria-label="New store name"
                        className="flex-1 min-w-40 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white placeholder-gray-400"
                        placeholder="New store name…"
                        value={newStoreName}
                        onChange={event => setNewStoreName(event.target.value)}
                        onKeyDown={event => event.key === 'Enter' && void handleCreate()}
                    />
                    <input
                        type="color"
                        aria-label="New store color"
                        aria-describedby="new-store-color-hint"
                        className="h-10 w-12 p-1 border rounded-lg bg-gray-700 border-gray-600 cursor-pointer"
                        value={newStoreColor}
                        onChange={event => setPickedColor(event.target.value)}
                    />
                    <button
                        className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center disabled:opacity-50"
                        disabled={!newStoreName.trim() || saving}
                        onClick={() => void handleCreate()}
                    >
                        <Plus size={18} className="mr-2" />
                        Add Store
                    </button>
                    <DuplicateColorHint
                        id="new-store-color-hint"
                        users={storesUsingColor(stores, newStoreColor)}
                    />
                </div>

                {error && <p className="text-red-500 text-sm mt-2">{error}</p>}

                {stores.length === 0 ? (
                    !loadFailed && <p className="text-gray-400 mt-3">No stores yet. Add one above.</p>
                ) : (
                    stores.map(store => {
                        const isEditing = editingId === store.id;
                        const isConfirmingDelete = confirmDeleteId === store.id;

                        return (
                            <div
                                key={store.id}
                                className={`flex items-center gap-2 py-2 border-b border-gray-700 last:border-b-0 ${isEditing ? 'flex-wrap' : ''}`}
                            >
                                {isEditing ? (
                                    <>
                                        <input
                                            type="text"
                                            aria-label="Store name"
                                            className="flex-1 min-w-0 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                            value={editName}
                                            onChange={event => setEditName(event.target.value)}
                                            onKeyDown={event => {
                                                if (event.key === 'Enter') void handleEditSubmit(store.id);
                                                if (event.key === 'Escape') setEditingId(null);
                                            }}
                                            autoFocus
                                        />
                                        <input
                                            type="color"
                                            aria-label="Store color"
                                            aria-describedby="edit-store-color-hint"
                                            className="h-10 w-12 p-1 border rounded-lg bg-gray-700 border-gray-600 cursor-pointer"
                                            value={editColor}
                                            onChange={event => setEditColor(event.target.value)}
                                        />
                                        <button
                                            aria-label="Save store"
                                            className="p-2 bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
                                            disabled={saving || !editName.trim()}
                                            onClick={() => void handleEditSubmit(store.id)}
                                        >
                                            <Check size={16} />
                                        </button>
                                        <button
                                            aria-label="Cancel edit"
                                            className="p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors"
                                            onClick={() => setEditingId(null)}
                                        >
                                            <X size={16} />
                                        </button>
                                        <DuplicateColorHint
                                            id="edit-store-color-hint"
                                            users={storesUsingColor(stores, editColor, store.id)}
                                        />
                                    </>
                                ) : isConfirmingDelete ? (
                                    <>
                                        <span className="flex-1 text-sm text-amber-500">
                                            Delete "{store.name}"?
                                        </span>
                                        <button
                                            className="bg-red-500 text-white px-3 py-2 rounded-lg hover:bg-red-600 transition-colors disabled:opacity-50"
                                            disabled={saving}
                                            onClick={() => void handleDeleteConfirm(store.id)}
                                        >
                                            Yes
                                        </button>
                                        <button
                                            aria-label="Cancel delete"
                                            className="p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors"
                                            onClick={() => setConfirmDeleteId(null)}
                                        >
                                            <X size={16} />
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <span
                                            data-swatch
                                            aria-hidden="true"
                                            className="w-4 h-4 rounded-full border border-gray-600 shrink-0"
                                            style={{ backgroundColor: store.color }}
                                        />
                                        <span className="flex-1 font-medium">{store.name}</span>
                                        <button
                                            aria-label={`Edit ${store.name}`}
                                            title="Edit"
                                            className="p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors disabled:opacity-50"
                                            disabled={saving}
                                            onClick={() => handleEditStart(store)}
                                        >
                                            <Edit size={16} />
                                        </button>
                                        <button
                                            aria-label={`Delete ${store.name}`}
                                            title="Delete"
                                            className="p-2 bg-red-500 rounded-lg hover:bg-red-600 transition-colors disabled:opacity-50"
                                            disabled={saving}
                                            onClick={() => handleDeleteRequest(store.id)}
                                        >
                                            <X size={16} />
                                        </button>
                                    </>
                                )}
                            </div>
                        );
                    })
                )}
            </div>
        </>
    );
};

export default StoreManager;
