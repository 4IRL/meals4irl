import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';

import { containerUnitOptions, ingredientVolumeUnitOptions, massUnitsWithoutX } from '@/assets/constants';
import {
    Ingredient,
    IngredientCreate,
    IngredientUpdate,
    Product,
    ProductCreate,
    Room
} from '@/types/MealPlanTypes';
import { inputClasses, labelClasses } from '@/components/Pantry/formStyles';
import { unitLabel } from '@/lib/format';
import {
    emptyIngredientForm,
    emptyIngredientValuesForm,
    findMatchingIngredient,
    IngredientFormData,
    ingredientValuesUpdate,
    IngredientValuesForm,
    isValidDensity,
    parseDensity,
    toIngredientCreate,
    toIngredientValuesForm
} from '@/lib/ingredients';
import { findSameNamedProducts, productLabel } from '@/lib/products';

// New-product "create form", shown for an unknown barcode (scan mode) or
// "New product" (manual mode, barcode-less): product fields + a required
// ingredient link (pick an existing Ingredient, or create one with its full
// fields) + the first pantry-instance fields. In manual mode it also warns
// when the typed name matches an existing product. The parent owns the POST
// sequence (ingredient → product → pantry item, each awaited in order).

// Ingredient select value for creating a new ingredient inline.
const NEW_INGREDIENT = 'new';

// `update` carries only the density/unit fields the user changed on an
// existing ingredient; absent when nothing changed.
export type IngredientLink =
    | { kind: 'existing'; id: number; update?: IngredientUpdate }
    | { kind: 'new'; ingredient: IngredientCreate };

const DENSITY_ERROR = 'Ingredient density must be greater than 0.';
const DENSITY_UNPARSEABLE_ERROR = 'Ingredient density must be a number.';
// Shown under the density input itself; DENSITY_UNPARSEABLE_ERROR is the
// matching submit-time form error.
const DENSITY_UNPARSEABLE_HINT = 'Density must be a number.';

const ingredientOptionLabel = (ingredient: Ingredient): string =>
    ingredient.qualifiers?.length
        ? `${ingredient.name} (${ingredient.qualifiers.join(', ')})`
        : ingredient.name;

const NEW_INGREDIENT_LABEL = '+ New ingredient';

// Dark-theme overrides so the MUI combobox matches the Tailwind inputs
// (bg-gray-700 / border-gray-600 / indigo focus) and the gray-800 cards.
// Each hex is the named token's Tailwind v3 value; v4 defines the palette in
// oklch, so the match with the Tailwind classes is near, not exact.
const comboboxInputSx = {
    '& .MuiOutlinedInput-root': {
        color: 'white',
        backgroundColor: '#374151', // gray-700
        borderRadius: '0.5rem',
        '& fieldset': { borderColor: '#4b5563' }, // gray-600
        '&:hover fieldset': { borderColor: '#6b7280' }, // gray-500
        '&.Mui-focused fieldset': { borderColor: '#6366f1' } // indigo-500
    },
    '& .MuiSvgIcon-root': { color: '#d1d5db' } // gray-300
};
const comboboxPaperSx = {
    backgroundColor: '#1f2937', // gray-800
    color: 'white',
    border: '1px solid #4b5563', // gray-600
    '& .MuiAutocomplete-option.Mui-focused': { backgroundColor: '#374151' }, // gray-700
    '& .MuiAutocomplete-option[aria-selected="true"]': { backgroundColor: '#312e81' } // indigo-900
};

const unitSelectClasses = 'w-24 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white';

// Density + mass unit + per-unit (a volume unit or ea, the density's
// denominator) inputs, shared by the new-ingredient fields and the
// existing-ingredient edit fields (only one set renders at a time).
// A number input reports unparseable text (e.g. "1e") as value '' with
// validity.badInput set, so `densityUnparseable` flags it instead of the
// value silently reading as blank. It is read in onInput, not onChange:
// React skips onChange while the value stays '' (e.g. typing "e" into an
// empty field), but fires onInput for every native input event.
const IngredientValueFields = ({
    values,
    onChange,
    densityUnparseable,
    onDensityUnparseableChange
}: {
    values: IngredientValuesForm;
    onChange: (values: IngredientValuesForm) => void;
    densityUnparseable: boolean;
    onDensityUnparseableChange: (unparseable: boolean) => void;
}) => (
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
                value={values.density}
                aria-invalid={densityUnparseable}
                aria-describedby={densityUnparseable ? 'ingredient-density-error' : undefined}
                onInput={event => onDensityUnparseableChange(event.currentTarget.validity.badInput)}
                onChange={event => onChange({ ...values, density: event.target.value })}
            />
            {densityUnparseable && (
                <p id="ingredient-density-error" className="text-red-500 text-xs mt-1">
                    {DENSITY_UNPARSEABLE_HINT}
                </p>
            )}
        </div>
        <div>
            <label htmlFor="ingredient-mass-unit" className={labelClasses}>
                Mass Unit
            </label>
            <select
                id="ingredient-mass-unit"
                className={unitSelectClasses}
                value={values.massUnit ?? ''}
                // The DOM types the value as string, but the select only offers massUnitsWithoutX.
                onChange={event => onChange({ ...values, massUnit: (event.target.value || undefined) as IngredientValuesForm['massUnit'] })}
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
                Per Unit
            </label>
            <select
                id="ingredient-volume-unit"
                className={unitSelectClasses}
                value={values.volumeUnit ?? ''}
                // The DOM types the value as string, but the select only offers ingredientVolumeUnitOptions.
                onChange={event => onChange({ ...values, volumeUnit: (event.target.value || undefined) as IngredientValuesForm['volumeUnit'] })}
            >
                <option value="">—</option>
                {ingredientVolumeUnitOptions.map(unit => (
                    <option key={unit} value={unit}>
                        {unitLabel(unit)}
                    </option>
                ))}
            </select>
        </div>
    </div>
);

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
    // Manual (barcode-less) mode only: existing products to warn about when the
    // typed name matches one, and the handler that switches to it instead.
    // Omitted (scan mode), the same-name check is off.
    sameNameMatch?: {
        products: Product[];
        onUse: (product: Product) => void;
    };
    saving: boolean;
    onSubmit: (payload: ProductCreatePayload) => void;
    onCancel: () => void;
};

const ProductCreateForm = ({
    rooms,
    ingredients,
    sameNameMatch,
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
    // "+ New ingredient" is the one option always present (even with no ingredients loaded).
    const [ingredientChoice, setIngredientChoice] = useState<string>(NEW_INGREDIENT);
    const [newIngredient, setNewIngredient] = useState<IngredientFormData>(emptyIngredientForm);
    // Edits to the picked existing ingredient's density/units.
    const [existingEdits, setExistingEdits] = useState<IngredientValuesForm>(emptyIngredientValuesForm);
    // The visible density input holds text that is not a number.
    const [densityUnparseable, setDensityUnparseable] = useState<boolean>(false);
    const [qty, setQty] = useState<string>('1');
    const [roomId, setRoomId] = useState<string>('');
    const [lastStocked, setLastStocked] = useState<string>(dayjs().format('YYYY-MM-DD'));
    const [formError, setFormError] = useState<string | null>(null);

    const updateNewIngredient = <Field extends keyof IngredientFormData>(
        field: Field,
        value: IngredientFormData[Field]
    ): void => setNewIngredient(previous => ({ ...previous, [field]: value }));

    const sameNamedProducts = sameNameMatch
        ? findSameNamedProducts(sameNameMatch.products, name)
        : [];

    // Combobox options are ingredientChoice values (stringified ingredient ids,
    // or NEW_INGREDIENT): NEW_INGREDIENT pinned first, then ids sorted by their
    // display label.
    const { labelsById, ingredientOptions } = useMemo(() => {
        const labels = new Map(
            ingredients.map(ingredient => [String(ingredient.id), ingredientOptionLabel(ingredient)])
        );
        const options = [
            NEW_INGREDIENT,
            ...[...labels.keys()].sort((first, second) =>
                (labels.get(first) ?? '').localeCompare(labels.get(second) ?? '')
            )
        ];
        return { labelsById: labels, ingredientOptions: options };
    }, [ingredients]);
    // The picked ingredient left `ingredients` (the parent replaced the list):
    // fall back to "+ New ingredient" during render (React's adjust-state-on-
    // prop-change pattern, no effect) rather than leave the combobox holding a
    // value outside its options. Its density input unmounts with it, so any
    // unparseable flag goes too; existingEdits is reseeded on the next pick.
    if (ingredientChoice !== NEW_INGREDIENT && !labelsById.has(ingredientChoice)) {
        setIngredientChoice(NEW_INGREDIENT);
        setDensityUnparseable(false);
    }
    const choiceLabel = (choice: string): string =>
        choice === NEW_INGREDIENT ? NEW_INGREDIENT_LABEL : (labelsById.get(choice) ?? '');
    // Substring match on the label; "+ New ingredient" always stays available.
    const filterIngredientOptions = (
        options: string[],
        { inputValue }: { inputValue: string }
    ): string[] => {
        const search = inputValue.trim().toLowerCase();
        return options.filter(
            option => option === NEW_INGREDIENT || choiceLabel(option).toLowerCase().includes(search)
        );
    };

    const findIngredientById = (choice: string): Ingredient | undefined =>
        ingredients.find(ingredient => String(ingredient.id) === choice);
    const selectedIngredient =
        ingredientChoice === NEW_INGREDIENT ? undefined : findIngredientById(ingredientChoice);
    // A "new" ingredient whose (name, qualifiers) already exists would be
    // linked to that ingredient on save, so warn and offer to edit it instead.
    const matchingIngredient =
        ingredientChoice === NEW_INGREDIENT && newIngredient.name.trim()
            ? findMatchingIngredient(
                  ingredients,
                  toIngredientCreate({ ...newIngredient, name: newIngredient.name.trim() })
              )
            : undefined;

    // Switching ingredients remounts the density input (its fields are keyed), so
    // any unparseable text it held is gone.
    const selectIngredient = (choice: string) => {
        setIngredientChoice(choice);
        setDensityUnparseable(false);
        const picked = findIngredientById(choice);
        if (picked) setExistingEdits(toIngredientValuesForm(picked));
    };

    // Switch to the matching ingredient, carrying over any density/units the
    // user already typed as edits to it.
    const editMatchingIngredient = (match: Ingredient) => {
        const stored = toIngredientValuesForm(match);
        setIngredientChoice(String(match.id));
        setDensityUnparseable(false);
        setExistingEdits({
            density: newIngredient.density.trim() === '' ? stored.density : newIngredient.density,
            massUnit: newIngredient.massUnit ?? stored.massUnit,
            volumeUnit: newIngredient.volumeUnit ?? stored.volumeUnit
        });
    };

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
        if (densityUnparseable) {
            setFormError(DENSITY_UNPARSEABLE_ERROR);
            return;
        }
        let ingredientLink: IngredientLink;
        if (selectedIngredient) {
            if (!isValidDensity(parseDensity(existingEdits.density))) {
                setFormError(DENSITY_ERROR);
                return;
            }
            const update = ingredientValuesUpdate(selectedIngredient, existingEdits);
            ingredientLink = {
                kind: 'existing',
                id: selectedIngredient.id,
                ...(Object.keys(update).length > 0 && { update })
            };
        } else {
            if (!newIngredient.name.trim()) {
                setFormError('An ingredient link is required (pick or create one).');
                return;
            }
            const ingredient = toIngredientCreate({ ...newIngredient, name: newIngredient.name.trim() });
            if (!isValidDensity(ingredient.density)) {
                setFormError(DENSITY_ERROR);
                return;
            }
            ingredientLink = { kind: 'new', ingredient };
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
            ingredient: ingredientLink,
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
                {sameNamedProducts.length > 0 && (
                    <div
                        role="alert"
                        className="mb-4 p-3 rounded-lg border border-yellow-600 bg-yellow-900/40 text-sm text-yellow-200"
                    >
                        <p className="mb-2">
                            A product with this name already exists. Saving creates a separate
                            product; to add stock to an existing one, use it instead.
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {sameNamedProducts.map(product => (
                                <button
                                    key={product.id}
                                    type="button"
                                    className="bg-yellow-700 text-white px-3 py-1 rounded-lg hover:bg-yellow-600 transition-colors"
                                    onClick={() => sameNameMatch?.onUse(product)}
                                >
                                    Use {productLabel(product)}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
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
                                    {unitLabel(unit)}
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
                    <Autocomplete
                        id="ingredient-choice"
                        size="small"
                        disableClearable
                        options={ingredientOptions}
                        value={ingredientChoice}
                        onChange={(_event, choice) => selectIngredient(choice)}
                        getOptionLabel={choiceLabel}
                        // Key by id: two ingredients can share a label.
                        getOptionKey={choice => choice}
                        filterOptions={filterIngredientOptions}
                        slotProps={{ paper: { sx: comboboxPaperSx } }}
                        renderInput={params => (
                            <TextField {...params} placeholder="Type to search" sx={comboboxInputSx} />
                        )}
                    />
                </div>
                {selectedIngredient ? (
                    <>
                        <p className="text-sm text-gray-400 mb-3">
                            Changes to these values update this ingredient everywhere it is used.
                        </p>
                        <IngredientValueFields
                            key={ingredientChoice}
                            values={existingEdits}
                            onChange={setExistingEdits}
                            densityUnparseable={densityUnparseable}
                            onDensityUnparseableChange={setDensityUnparseable}
                        />
                    </>
                ) : (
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
                                    onChange={event => updateNewIngredient('name', event.target.value)}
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
                                    onChange={event => updateNewIngredient('qualifiers', event.target.value)}
                                />
                            </div>
                        </div>
                        {matchingIngredient && (
                            <div
                                role="alert"
                                className="mb-4 p-3 rounded-lg border border-yellow-600 bg-yellow-900/40 text-sm text-yellow-200"
                            >
                                <p className="mb-2">
                                    “{ingredientOptionLabel(matchingIngredient)}” already exists. Saving
                                    will link to it and ignore the density and units entered here.
                                </p>
                                <button
                                    type="button"
                                    className="bg-yellow-700 text-white px-3 py-1 rounded-lg hover:bg-yellow-600 transition-colors"
                                    onClick={() => editMatchingIngredient(matchingIngredient)}
                                >
                                    Edit existing ingredient
                                </button>
                            </div>
                        )}
                        <IngredientValueFields
                            key={NEW_INGREDIENT}
                            values={newIngredient}
                            onChange={values => setNewIngredient(previous => ({ ...previous, ...values }))}
                            densityUnparseable={densityUnparseable}
                            onDensityUnparseableChange={setDensityUnparseable}
                        />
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
