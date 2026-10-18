import { useState } from 'react';
import dayjs from 'dayjs';

import { containerUnitOptions, massUnitsWithoutX, volumeUnits } from '@/assets/constants';
import { Ingredient, IngredientCreate, ProductCreate, Room } from '@/types/MealPlanTypes';
import { inputClasses, labelClasses } from '@/components/Pantry/formStyles';
import { emptyIngredientForm, IngredientFormData, toIngredientCreate } from '@/lib/ingredients';

// Unknown-barcode "create form": product fields + a required ingredient link
// (pick an existing Ingredient, or create one with its full fields) + the
// first pantry-instance fields. The parent owns the POST sequence
// (ingredient → product → pantry item, each awaited in order).

// Ingredient select value for creating a new ingredient inline.
const NEW_INGREDIENT = 'new';

export type IngredientLink =
    | { kind: 'existing'; id: number }
    | { kind: 'new'; ingredient: IngredientCreate };

const ingredientOptionLabel = (ingredient: Ingredient): string =>
    ingredient.qualifiers?.length
        ? `${ingredient.name} (${ingredient.qualifiers.join(', ')})`
        : ingredient.name;

export interface ProductCreatePayload {
    name: string;
    brand: string;
    description: string;
    containerSize: number;
    containerUnit: ProductCreate['containerUnit'];
    ingredient: IngredientLink;
    qty: number;
    room_id: number | null;
    lastStocked: string;
}

type ProductCreateFormProps = {
    rooms: Room[];
    ingredients: Ingredient[];
    saving: boolean;
    onSubmit: (payload: ProductCreatePayload) => void;
    onCancel: () => void;
};

const ProductCreateForm = ({
    rooms,
    ingredients,
    saving,
    onSubmit,
    onCancel
}: ProductCreateFormProps) => {
    const [name, setName] = useState<string>('');
    const [brand, setBrand] = useState<string>('');
    const [description, setDescription] = useState<string>('');
    const [containerSize, setContainerSize] = useState<string>('1');
    // Typed as the closed union (not string): the select below only offers
    // containerUnitOptions, so the compiler enforces the vocabulary end-to-end
    // — unlike EditPantryItemModal, no legacy out-of-list unit can enter here.
    const [containerUnit, setContainerUnit] = useState<ProductCreate['containerUnit']>('ea');
    // Defaults to a new ingredient: an unknown barcode is often a new food too.
    const [ingredientChoice, setIngredientChoice] = useState<string>(NEW_INGREDIENT);
    const [newIngredient, setNewIngredient] = useState<IngredientFormData>(emptyIngredientForm);
    const [qty, setQty] = useState<string>('1');
    const [roomId, setRoomId] = useState<string>('');
    const [lastStocked, setLastStocked] = useState<string>(dayjs().format('YYYY-MM-DD'));
    const [formError, setFormError] = useState<string | null>(null);

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const parsedContainerSize = Number(containerSize);
        const parsedQty = Number(qty);

        if (!name.trim()) {
            setFormError('Product name is required.');
            return;
        }
        if (!Number.isFinite(parsedContainerSize) || parsedContainerSize <= 0) {
            setFormError('Container size must be greater than 0.');
            return;
        }
        const creatingIngredient = ingredientChoice === NEW_INGREDIENT;
        if (creatingIngredient ? !newIngredient.name.trim() : ingredientChoice === '') {
            setFormError('An ingredient link is required (pick or create one).');
            return;
        }
        const ingredientPayload = toIngredientCreate({
            ...newIngredient,
            name: newIngredient.name.trim()
        });
        if (
            creatingIngredient &&
            ingredientPayload.density !== undefined &&
            !(Number.isFinite(ingredientPayload.density) && ingredientPayload.density > 0)
        ) {
            setFormError('Ingredient density must be greater than 0.');
            return;
        }
        if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
            setFormError('Quantity must be greater than 0.');
            return;
        }
        setFormError(null);

        onSubmit({
            name: name.trim(),
            brand: brand.trim(),
            description: description.trim(),
            containerSize: parsedContainerSize,
            containerUnit,
            ingredient: creatingIngredient
                ? { kind: 'new', ingredient: ingredientPayload }
                : { kind: 'existing', id: Number(ingredientChoice) },
            qty: parsedQty,
            room_id: roomId === '' ? null : Number(roomId),
            // A cleared date input submits '' which the backend 422s — fall back to today.
            lastStocked: lastStocked || dayjs().format('YYYY-MM-DD')
        });
    };

    return (
        <form onSubmit={handleSubmit}>
            {/* Product identity */}
            <div className="bg-gray-800 rounded-lg p-4 mb-4 border border-gray-700">
                <h3 className="font-bold mb-3">New Product</h3>
                <div className="mb-4">
                    <label htmlFor="product-name" className={labelClasses}>
                        Product Name
                    </label>
                    <input
                        id="product-name"
                        type="text"
                        className={inputClasses}
                        placeholder="e.g. Old World Style Traditional Spaghetti Sauce"
                        value={name}
                        onChange={event => setName(event.target.value)}
                        required
                    />
                </div>
                <div className="flex flex-wrap gap-4 mb-4">
                    <div className="flex-1 min-w-40">
                        <label htmlFor="product-brand" className={labelClasses}>
                            Brand
                        </label>
                        <input
                            id="product-brand"
                            type="text"
                            className={inputClasses}
                            placeholder="e.g. Ragu"
                            value={brand}
                            onChange={event => setBrand(event.target.value)}
                        />
                    </div>
                    <div className="flex-1 min-w-40">
                        <label htmlFor="product-description" className={labelClasses}>
                            Description
                        </label>
                        <input
                            id="product-description"
                            type="text"
                            className={inputClasses}
                            placeholder="variant, flavour, notes"
                            value={description}
                            onChange={event => setDescription(event.target.value)}
                        />
                    </div>
                </div>
                <div className="flex gap-4">
                    <div>
                        <label htmlFor="product-container-size" className={labelClasses}>
                            Container Size
                        </label>
                        <input
                            id="product-container-size"
                            type="number"
                            min="0.01"
                            step="0.01"
                            className="w-28 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            value={containerSize}
                            onChange={event => setContainerSize(event.target.value)}
                        />
                    </div>
                    <div>
                        <label htmlFor="product-container-unit" className={labelClasses}>
                            Container Unit
                        </label>
                        <select
                            id="product-container-unit"
                            className="w-28 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            value={containerUnit}
                            // Cast at the DOM boundary: event.target.value is
                            // string, but the select only offers containerUnitOptions.
                            onChange={event => setContainerUnit(event.target.value as ProductCreate['containerUnit'])}
                        >
                            {containerUnitOptions.map(unit => (
                                <option key={unit} value={unit}>
                                    {unit}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>
            </div>

            {/* Required ingredient link */}
            <div className="bg-gray-800 rounded-lg p-4 mb-4 border border-gray-700">
                <h3 className="font-bold mb-1">Ingredient Link</h3>
                <p className="text-sm text-gray-400 mb-3">
                    Every product must map to an ingredient. Pick an existing one or create a
                    new one.
                </p>
                <div className="mb-4">
                    <label htmlFor="ingredient-choice" className={labelClasses}>
                        Ingredient
                    </label>
                    <select
                        id="ingredient-choice"
                        className={inputClasses}
                        value={ingredientChoice}
                        onChange={event => setIngredientChoice(event.target.value)}
                    >
                        <option value={NEW_INGREDIENT}>+ New ingredient</option>
                        {ingredients.map(ingredient => (
                            <option key={ingredient.id} value={ingredient.id}>
                                {ingredientOptionLabel(ingredient)}
                            </option>
                        ))}
                    </select>
                </div>
                {ingredientChoice === NEW_INGREDIENT && (
                    <>
                        <div className="flex flex-wrap gap-4 mb-4">
                            <div className="flex-1 min-w-40">
                                <label htmlFor="ingredient-name" className={labelClasses}>
                                    Ingredient Name
                                </label>
                                <input
                                    id="ingredient-name"
                                    type="text"
                                    className={inputClasses}
                                    placeholder="e.g. sauce"
                                    value={newIngredient.name}
                                    onChange={event =>
                                        setNewIngredient(previous => ({ ...previous, name: event.target.value }))
                                    }
                                />
                            </div>
                            <div className="flex-1 min-w-40">
                                <label htmlFor="ingredient-qualifiers" className={labelClasses}>
                                    Ingredient Qualifiers
                                </label>
                                <input
                                    id="ingredient-qualifiers"
                                    type="text"
                                    className={inputClasses}
                                    placeholder="comma-separated, e.g. pasta, tomato"
                                    value={newIngredient.qualifiers}
                                    onChange={event =>
                                        setNewIngredient(previous => ({ ...previous, qualifiers: event.target.value }))
                                    }
                                />
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-4">
                            <div>
                                <label htmlFor="ingredient-density" className={labelClasses}>
                                    Density
                                </label>
                                <input
                                    id="ingredient-density"
                                    type="number"
                                    min="0"
                                    step="0.001"
                                    className="w-28 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                    placeholder="optional"
                                    value={newIngredient.density}
                                    onChange={event =>
                                        setNewIngredient(previous => ({ ...previous, density: event.target.value }))
                                    }
                                />
                            </div>
                            <div>
                                <label htmlFor="ingredient-mass-unit" className={labelClasses}>
                                    Mass Unit
                                </label>
                                <select
                                    id="ingredient-mass-unit"
                                    className="w-24 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                    value={newIngredient.massUnit ?? ''}
                                    onChange={event =>
                                        setNewIngredient(previous => ({
                                            ...previous,
                                            massUnit: event.target.value || undefined
                                        }))
                                    }
                                >
                                    <option value="">—</option>
                                    {massUnitsWithoutX.map(unit => (
                                        <option key={unit} value={unit}>
                                            {unit}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="ingredient-volume-unit" className={labelClasses}>
                                    Volume Unit
                                </label>
                                <select
                                    id="ingredient-volume-unit"
                                    className="w-24 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                    value={newIngredient.volumeUnit ?? ''}
                                    onChange={event =>
                                        setNewIngredient(previous => ({
                                            ...previous,
                                            volumeUnit: event.target.value || undefined
                                        }))
                                    }
                                >
                                    <option value="">—</option>
                                    {volumeUnits.map(unit => (
                                        <option key={unit} value={unit}>
                                            {unit}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    </>
                )}
            </div>

            {/* First pantry instance */}
            <div className="bg-gray-800 rounded-lg p-4 mb-4 border border-gray-700">
                <h3 className="font-bold mb-3">Pantry Entry</h3>
                <div className="flex flex-wrap gap-4">
                    <div>
                        <label htmlFor="instance-qty" className={labelClasses}>
                            Quantity
                        </label>
                        <input
                            id="instance-qty"
                            type="number"
                            min="0.01"
                            step="0.01"
                            className="w-24 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            value={qty}
                            onChange={event => setQty(event.target.value)}
                        />
                    </div>
                    <div>
                        <label htmlFor="instance-room" className={labelClasses}>
                            Room
                        </label>
                        <select
                            id="instance-room"
                            className="w-40 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            value={roomId}
                            onChange={event => setRoomId(event.target.value)}
                        >
                            <option value="">No room</option>
                            {rooms.map(room => (
                                <option key={room.id} value={room.id}>
                                    {room.name}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label htmlFor="instance-stocked" className={labelClasses}>
                            Stocked on
                        </label>
                        <input
                            id="instance-stocked"
                            type="date"
                            className="p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            value={lastStocked}
                            onChange={event => setLastStocked(event.target.value)}
                        />
                    </div>
                </div>
            </div>

            {formError && <p className="text-red-500 text-sm mb-4">{formError}</p>}

            <div className="flex justify-end">
                <button
                    type="button"
                    className="bg-gray-600 text-white px-4 py-2 mr-2 rounded-lg hover:bg-gray-500 transition-colors"
                    onClick={onCancel}
                >
                    Cancel
                </button>
                <button
                    type="submit"
                    className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
                    disabled={saving}
                >
                    {saving ? 'Saving…' : 'Save'}
                </button>
            </div>
        </form>
    );
};

export default ProductCreateForm;
