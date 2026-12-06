import { useCallback, useEffect, useRef, useState } from 'react';

import { groceryAPI } from '@/api/groceryAPI';
import { storesAPI } from '@/api/storesAPI';
import { formatQty, formatQtyUnit } from '@/lib/format';
import { filterGroceryLines, groceryLineName, sortGroceryLines } from '@/lib/groceries';
import { GroceryListItem, Store } from '@/types/MealPlanTypes';

// Every tap target on the tab is at least 48 x 48 px (DD-13).
const TAP_TARGET = 'min-h-12 min-w-12';

// A product line counts containers ("2x"); an ingredient line carries its own
// unit, with the count unit 'ea' displayed as 'x' (F31).
const lineQtyLabel = (line: GroceryListItem): string =>
    line.product_id !== null
        ? `${formatQty(line.qty)}x`
        : formatQtyUnit(formatQty(line.qty), line.unit ?? 'ea');

const Groceries = () => {
    const [lines, setLines] = useState<GroceryListItem[]>([]);
    const [stores, setStores] = useState<Store[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    // True once any load has succeeded: from then on a failed reload keeps the
    // list on screen with the error above it (DD-10) instead of replacing it.
    const [loaded, setLoaded] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    // null = All.
    const [storeFilter, setStoreFilter] = useState<number | null>(null);

    // Only the latest in-flight load may write state (as _Pantry's fetchSeqRef).
    const fetchSeqRef = useRef(0);

    const loadList = useCallback(async () => {
        const fetchSeq = ++fetchSeqRef.current;
        try {
            const [items, storeList] = await Promise.all([
                groceryAPI.getGroceryItems(),
                storesAPI.getStores()
            ]);
            if (fetchSeq !== fetchSeqRef.current) return;
            setLines(items);
            setStores(storeList);
            // A filter whose store was deleted resets to All, so it never
            // silently re-applies if that id comes back.
            setStoreFilter(current =>
                current !== null && !storeList.some(store => store.id === current) ? null : current
            );
            setError(null);
            setLoaded(true);
        } catch (err) {
            console.error('Load grocery list error:', err);
            if (fetchSeq !== fetchSeqRef.current) return;
            setError(err instanceof Error ? err.message : 'Failed to load the grocery list');
        } finally {
            if (fetchSeq === fetchSeqRef.current) setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadList();
    }, [loadList]);

    const retryInitialLoad = () => {
        setError(null);
        setLoading(true);
        loadList();
    };

    if (!loaded) {
        if (loading) return <p>Loading...</p>;
        return (
            <div className="flex flex-col items-start gap-2">
                <p role="alert" className="text-red-400">Error: {error}</p>
                <button
                    type="button"
                    className={`${TAP_TARGET} px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700`}
                    onClick={retryInitialLoad}
                >
                    Retry
                </button>
            </div>
        );
    }

    const storesById = new Map(stores.map(store => [store.id, store]));
    // Guards the render between a reload and the filter reset in loadList.
    const activeFilter = storeFilter !== null && storesById.has(storeFilter) ? storeFilter : null;
    const visibleLines = filterGroceryLines(sortGroceryLines(lines, stores), activeFilter, stores);

    const renderEmptyState = () => {
        // A non-empty list only filters down to nothing under a store filter.
        if (lines.length === 0 || activeFilter === null) {
            return <p className="text-gray-400">No grocery items yet.</p>;
        }
        return <p className="text-gray-400">Nothing for {storesById.get(activeFilter)?.name} on the list.</p>;
    };

    const renderChip = (label: string, storeId: number | null) => {
        const pressed = activeFilter === storeId;
        return (
            <button
                key={storeId ?? 'all'}
                type="button"
                aria-pressed={pressed}
                className={`${TAP_TARGET} px-4 rounded-full ${pressed ? 'bg-indigo-600' : 'bg-gray-700 hover:bg-gray-600'}`}
                onClick={() => setStoreFilter(storeId)}
            >
                {label}
            </button>
        );
    };

    return (
        <div className="h-full flex flex-col overflow-hidden">
            <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-bold">Grocery List</h2>
            </div>

            {error && <p role="alert" className="text-red-400 mb-2">Error: {error}</p>}

            <div role="group" aria-label="Filter by store" className="flex flex-wrap gap-2 mb-4">
                {renderChip('All', null)}
                {stores.map(store => renderChip(store.name, store.id))}
            </div>

            <div className="flex-grow min-h-0 overflow-y-auto">
                {visibleLines.length === 0 ? renderEmptyState() : (
                    <ul aria-label="Grocery items" className="flex flex-col gap-2">
                        {visibleLines.map(line => {
                            const store = line.product?.store_id != null
                                ? storesById.get(line.product.store_id)
                                : undefined;
                            return (
                                <li
                                    key={line.id}
                                    className="flex items-center gap-2 p-3 rounded-lg bg-gray-800"
                                >
                                    <span className="flex-grow min-w-0 [overflow-wrap:anywhere]">
                                        {groceryLineName(line)}
                                    </span>
                                    {store && (
                                        <span
                                            data-store-pill
                                            className="px-2 py-0.5 rounded-full text-xs"
                                            style={{ backgroundColor: store.color }}
                                        >
                                            {store.name}
                                        </span>
                                    )}
                                    <span className="text-gray-300 whitespace-nowrap">{lineQtyLabel(line)}</span>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </div>
    );
};

export default Groceries;
