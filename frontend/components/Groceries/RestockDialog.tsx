import { useEffect, useId, useRef, useState } from 'react';

import ProductCreateForm, { ProductCreatePayload } from '@/components/Pantry/ScanModal/ProductCreateForm';
import ProductPicker from '@/components/Pantry/ScanModal/ProductPicker';
import { labelClasses } from '@/components/shared/formStyles';
import { groceryLineName } from '@/lib/groceries';
import { GroceryListItem, Product, Store } from '@/types/MealPlanTypes';

// Every button in the dialog is at least 48 x 48 px (U14).
const TAP_TARGET = 'min-h-12 min-w-12';

const COUNT_ERROR = 'Containers bought must be greater than 0.';

export type CreateAndStockResult = 'ok' | 'create-failed' | 'created-failed';

type RestockDialogProps = {
    // An ingredient line: it has no Product of its own to stock (DD-1).
    line: GroceryListItem;
    products: Product[];
    stores: Store[];
    catalogLoading: boolean;
    catalogFailed: boolean;
    onRetryCatalog: () => void;
    // The check-off PUT (or the product create before it) is in flight.
    pending: boolean;
    error: string | null;
    onStock: (productId: number, qty: number) => Promise<void>;
    onCreateAndStock: (payload: ProductCreatePayload, qty: number) => Promise<CreateAndStockResult>;
    onCheckOffOnly: () => Promise<void>;
    onCancel: () => void;
};

// The check-off dialog for an ingredient line: pick or create the Product
// that was bought and how many containers, or check off with no restock
// (DD-5, DD-6, DD-7). Mount it conditionally: unmounting returns focus to the
// button that opened it.
const RestockDialog = ({
    line,
    products,
    stores,
    catalogLoading,
    catalogFailed,
    onRetryCatalog,
    pending,
    error,
    onStock,
    onCreateAndStock,
    onCheckOffOnly,
    onCancel
}: RestockDialogProps) => {
    const titleId = useId();
    const countId = useId();
    const countRef = useRef<HTMLInputElement>(null);
    const [count, setCount] = useState<string>('1');
    const [countError, setCountError] = useState<string | null>(null);
    const [creating, setCreating] = useState<boolean>(false);
    const [noIngredientError, setNoIngredientError] = useState<string | null>(null);
    const openerRef = useRef<HTMLElement | null>(
        document.activeElement instanceof HTMLElement ? document.activeElement : null
    );

    // Move focus into the dialog on open, and return it to the check-off
    // button that opened it on close (U9).
    useEffect(() => {
        countRef.current?.focus();
        const opener = openerRef.current;
        return () => {
            if (opener?.isConnected) opener.focus();
        };
    }, []);

    useEffect(() => {
        if (pending) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onCancel();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [pending, onCancel]);

    // The validated container count, or null (with the error shown) when it is
    // not a finite number above 0 (U16).
    const parseCount = (): number | null => {
        const trimmed = count.trim();
        const parsed = Number(trimmed);
        if (trimmed === '' || !Number.isFinite(parsed) || parsed <= 0) {
            setCountError(COUNT_ERROR);
            return null;
        }
        setCountError(null);
        return parsed;
    };

    const stock = (product: Product) => {
        const parsed = parseCount();
        if (parsed === null) return;
        void onStock(product.id, parsed);
    };

    const submitCreate = async (payload: ProductCreatePayload) => {
        const parsed = parseCount();
        if (parsed === null) return;
        const result = await onCreateAndStock(payload, parsed);
        // The Product exists now, so the picker lists it for another try.
        if (result === 'created-failed') setCreating(false);
    };

    const startCreate = () => {
        if (line.ingredient === null) {
            setNoIngredientError('This line has no ingredient to link a new product to.');
            return;
        }
        setNoIngredientError(null);
        setCreating(true);
    };

    const renderPickerArea = () => {
        if (catalogLoading) return <p className="text-gray-400">Loading products…</p>;
        if (catalogFailed) {
            return (
                <div className="flex items-center gap-2">
                    <p className="text-red-400">Couldn't load products.</p>
                    <button
                        type="button"
                        disabled={pending}
                        className={`${TAP_TARGET} shrink-0 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50`}
                        onClick={onRetryCatalog}
                    >
                        Retry
                    </button>
                </div>
            );
        }
        if (creating && line.ingredient !== null) {
            return (
                <ProductCreateForm
                    rooms={[]}
                    ingredients={[]}
                    fixedIngredient={line.ingredient}
                    includePantryEntry={false}
                    stores={stores}
                    sameNameMatch={{ products, onUse: stock }}
                    saving={pending}
                    onSubmit={payload => void submitCreate(payload)}
                    onCancel={() => setCreating(false)}
                />
            );
        }
        return (
            <>
                <ProductPicker
                    products={products}
                    isPreferred={product => product.ingredient_id === line.ingredient_id}
                    disabled={pending}
                    onPick={stock}
                    onNew={startCreate}
                />
                {noIngredientError && <p className="text-red-400 mt-2">{noIngredientError}</p>}
            </>
        );
    };

    return (
        <div
            data-testid="restock-dialog-backdrop"
            className="fixed inset-0 p-4 bg-black/75 flex items-center justify-center z-30"
            onClick={event => {
                if (event.target === event.currentTarget && !pending) onCancel();
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="bg-gray-900 text-white rounded-lg p-4 w-full max-w-2xl border border-gray-700 max-h-full overflow-y-auto"
            >
                <h3 id={titleId} className="text-xl font-bold mb-4 [overflow-wrap:anywhere]">
                    Stock {groceryLineName(line)}
                </h3>
                <div className="mb-4">
                    <label htmlFor={countId} className={labelClasses}>
                        Containers bought
                    </label>
                    <input
                        ref={countRef}
                        id={countId}
                        type="number"
                        min="0.01"
                        step="any"
                        className="w-28 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                        value={count}
                        disabled={pending}
                        onChange={event => setCount(event.target.value)}
                    />
                    {countError && <p className="text-red-400 text-sm mt-1">{countError}</p>}
                </div>
                {error && <p className="text-red-400 mb-4 [overflow-wrap:anywhere]">{error}</p>}
                <div className="mb-4">{renderPickerArea()}</div>
                <div className="flex flex-wrap justify-end gap-2">
                    <button
                        type="button"
                        disabled={pending}
                        className={`${TAP_TARGET} px-4 rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-50`}
                        onClick={() => void onCheckOffOnly()}
                    >
                        Check off only
                    </button>
                    <button
                        type="button"
                        disabled={pending}
                        className={`${TAP_TARGET} px-4 rounded-lg bg-gray-600 hover:bg-gray-500 disabled:opacity-50`}
                        onClick={onCancel}
                    >
                        Cancel
                    </button>
                </div>
            </div>
        </div>
    );
};

export default RestockDialog;
