import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { DatePicker, LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs, { Dayjs } from 'dayjs';

import { massUnits, volumeUnits, containerUnitOptions } from '@/assets/constants';
import {
    Ingredient,
    IngredientCreate,
    PantryItemCreate,
    Product,
    ProductCreate
} from '@/types/MealPlanTypes';
import SubmitButton from '@/components/shared/SubmitButton';
import { pantryAPI } from "@/api/pantryAPI";
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { productsAPI } from '@/api/productsAPI';
import { parseQualifiers } from '@/lib/ingredients';

type CreatePantryItemModalProps = {
    setShowCreateIngredientModal: (show: boolean) => void;
    checkDBForIngredient: (ingredientFormData: IngredientCreate) => Promise<number>;
    refreshPantry: () => void;
};

// Product select value for the inline barcode-less create.
const NEW_PRODUCT = 'new';
const PRODUCT_RETRY_MESSAGE = 'Product saved, but the pantry entry failed — submit again to retry.';
const PRODUCTS_LOAD_ERROR = "Couldn't load products. You can still create a new one.";

type NewProductFormData = {
    name: string;
    brand: string;
    containerSize: string;
    containerUnit: ProductCreate['containerUnit'];
};

// Local form state for the "Add to Pantry" section: a pantry row stocks a
// Product, picked from the list (`productChoice` = its id) or created inline
// (`productChoice` = NEW_PRODUCT, from `newProduct`). Not PantryItemCreate,
// which requires a product_id the form only has after submit.
type PantryFormData = {
    productChoice: string;
    newProduct: NewProductFormData;
    qty: string;
    lastStocked: string;
    expiryDate: string | null; // always null: the modal has no expiry input
};

// Local form state for the ingredient fields: the inputs hold raw text (qualifiers as a
// comma-separated list, density as the number input's string), converted to an
// IngredientCreate only on submit.
type IngredientFormData = {
    name: string;
    qualifiers: string;
    density: string;
    massUnit?: string;
    volumeUnit?: string;
};

const toIngredientCreate = (form: IngredientFormData): IngredientCreate => ({
    name: form.name,
    qualifiers: parseQualifiers(form.qualifiers),
    density: form.density.trim() === '' ? undefined : Number(form.density),
    massUnit: form.massUnit,
    volumeUnit: form.volumeUnit,
});

const sortProductsByName = (products: Product[]): Product[] =>
    [...products].sort((first, second) => first.name.localeCompare(second.name));

const productOptionLabel = (product: Product): string =>
    `${product.name}${product.brand ? ` · ${product.brand}` : ''} (${product.containerSize} ${product.containerUnit})`;

const CreatePantryItemModal = ({ setShowCreateIngredientModal, checkDBForIngredient, refreshPantry }: CreatePantryItemModalProps) => {
    const ingredientFormDataClean: IngredientFormData = {
        name: '',
        qualifiers: '',
        density: '',
        massUnit: undefined,
        volumeUnit: undefined
    }
    const pantryFormDataClean: PantryFormData = {
        productChoice: '',
        newProduct: { name: '', brand: '', containerSize: '1', containerUnit: 'ea' },
        qty: '0',
        lastStocked: dayjs().format("YYYY-MM-DD"),
        expiryDate: null,
    }
    const [ingredientFormData, setIngredientFormData] = useState<IngredientFormData>(ingredientFormDataClean);
    const [pantryFormData, setPantryFormData] = useState<PantryFormData>(pantryFormDataClean);
    const [showPantryForm, setShowPantryForm] = useState(false);
    const [loading, setLoading] = useState<boolean>(false);
    const [formError, setFormError] = useState<string | null>(null);
    // null = not loaded (yet, or the load failed); opening the section retries.
    const [products, setProducts] = useState<Product[] | null>(null);
    // Products created in this modal. Merged into the options, so the one a
    // failed pantry POST left behind stays selectable whether or not (or
    // whenever) the list loads.
    const [createdProducts, setCreatedProducts] = useState<Product[]>([]);
    const productOptions = sortProductsByName([
        ...(products ?? []),
        ...createdProducts.filter(created =>
            !(products ?? []).some(product => product.id === created.id)
        ),
    ]);

    // Load the product list whenever the pantry section is shown and the list
    // is not loaded yet; covers both toggles (checkbox and label).
    useEffect(() => {
        if (!showPantryForm || products !== null) return;
        let cancelled = false;
        productsAPI.getProducts()
            .then(loadedProducts => {
                if (cancelled) return;
                setProducts(loadedProducts);
                // A retry succeeded: drop the earlier load-failure message.
                setFormError(previous => previous === PRODUCTS_LOAD_ERROR ? null : previous);
            })
            .catch(error => {
                if (cancelled) return;
                console.error('Failed to load products:', error);
                setFormError(PRODUCTS_LOAD_ERROR);
            });
        return () => {
            cancelled = true;
        };
    }, [showPantryForm, products]);

    const handleCheckboxChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
        setShowPantryForm(e.target.checked);
    };

    const updateFormData = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>): void => {
        setFormError(null);
        const { name, value } = e.target;
        if (Object.keys(ingredientFormData).includes(name)) {
            setIngredientFormData((prevFormData) => ({
                ...prevFormData,
                [name]: value,
            }));
        }
        if (Object.keys(pantryFormData).includes(name)) {
            setPantryFormData((prevFormData) => ({
                ...prevFormData,
                [name]: value,
            }));
        }
    };

    const updateProductChoice = (event: React.ChangeEvent<HTMLSelectElement>): void => {
        setFormError(null);
        const productChoice = event.target.value;
        setPantryFormData((prevFormData) => ({
            ...prevFormData,
            productChoice,
            newProduct: productChoice === NEW_PRODUCT && prevFormData.newProduct.name.trim() === ''
                ? { ...prevFormData.newProduct, name: ingredientFormData.name }
                : prevFormData.newProduct,
        }));
    };

    const updateNewProduct = <Field extends keyof NewProductFormData>(
        field: Field,
        value: NewProductFormData[Field]
    ): void => {
        setFormError(null);
        setPantryFormData((prevFormData) => ({
            ...prevFormData,
            newProduct: { ...prevFormData.newProduct, [field]: value },
        }));
    };

    const updateLastStocked = (e: Dayjs | null): void => {
        if (!e) return;
        setPantryFormData((prevFormData) => ({
            ...prevFormData,
            "lastStocked": e.format("YYYY-MM-DD"),
        }));
    }

    const handleCancel = () => {
        setShowCreateIngredientModal(false);
        setLoading(false);
        setIngredientFormData(ingredientFormDataClean);
        setPantryFormData(pantryFormDataClean);
    }

    // Returns the pantry-section error to show, or null when it is valid.
    const validatePantryForm = (): string | null => {
        const { productChoice, newProduct } = pantryFormData;
        if (productChoice === '') return 'Choose a product or create a new one.';
        if (productChoice !== NEW_PRODUCT) return null;
        if (newProduct.name.trim() === '') return 'New product needs a name.';
        const containerSize = Number(newProduct.containerSize);
        if (!Number.isFinite(containerSize) || containerSize <= 0) {
            return 'New product size must be greater than 0.';
        }
        return null;
    };

    // Adds a just-created Product to the select and picks it, so a resubmit
    // after a failed pantry POST stocks it instead of creating it again.
    // The loaded list is left as is (unloaded stays unloaded, so re-opening the
    // section still retries the load); productOptions merges createdProducts in.
    const keepCreatedProduct = (createdProduct: Product): void => {
        setCreatedProducts(previous => [...previous, createdProduct]);
        setPantryFormData((prevFormData) => ({
            ...prevFormData,
            productChoice: String(createdProduct.id),
        }));
    };

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setFormError(null);

        if (showPantryForm) {
            const pantryFormError = validatePantryForm();
            if (pantryFormError) {
                setFormError(pantryFormError);
                return;
            }
        }

        setLoading(true);
        let productCreated = false;

        try {
            // Check if submitted ingredient exists in DB
            const ingredientPayload = toIngredientCreate(ingredientFormData);
            let ingredientID: number = await checkDBForIngredient(ingredientPayload);
            // TODO: 08/31/25, the problem is here. Something to do with asynchronous data and newly minted ingredient ID not getting delivered here in time for creation in Pantry. Subsequent submissions then finds new ingredient and is able to submit to pantry.
            // TODO: If ingredient is in DB, inputs for density should be ignored or auto-populated

            // If ingredient not in DB, first POST ingredient. Extract new id for use below
            if (!ingredientID) {
                const newIngredient: Ingredient = await ingredientsAPI.createIngredient(ingredientPayload);
                ingredientID = newIngredient.id;
            }

            // If showPantryForm, stock the chosen Product (creating it first when new)
            if (showPantryForm) {
                const { productChoice, newProduct } = pantryFormData;
                let productId: number;
                if (productChoice === NEW_PRODUCT) {
                    const createdProduct = await productsAPI.createProduct({
                        name: newProduct.name.trim(),
                        brand: newProduct.brand.trim() || undefined,
                        containerSize: Number(newProduct.containerSize),
                        containerUnit: newProduct.containerUnit,
                        ingredient_id: ingredientID,
                    });
                    productCreated = true;
                    keepCreatedProduct(createdProduct);
                    productId = createdProduct.id;
                } else {
                    productId = Number(productChoice);
                }

                const pantryItem: PantryItemCreate = {
                    product_id: productId,
                    qty: Number(pantryFormData.qty),
                    lastStocked: pantryFormData.lastStocked,
                    expiryDate: pantryFormData.expiryDate || null,
                };
                await pantryAPI.createPantryItem(pantryItem);
                refreshPantry();
            }

            setShowCreateIngredientModal(false);
        } catch (error) {
            console.error('Error handling ingredient/pantry item:', error);
            setFormError(
                productCreated
                    ? PRODUCT_RETRY_MESSAGE
                    : error instanceof Error ? error.message : 'Failed to save the item.'
            );
        } finally {
            // In finally, not inside the `if (showPantryForm)` branch of the try:
            // neither a failure nor an ingredient-only create may leave it spinning.
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-20">
            <form
                className="bg-gray-800 rounded-lg p-6 w-full max-w-md border border-gray-700"
                onSubmit={handleSubmit}
            >

                {/* Header */}
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xl font-bold">
                        {showPantryForm ? 'Add Pantry Item' :
                            'Add New Ingredient'
                        }

                    </h3>
                    <button
                        type="button"
                        aria-label="Close"
                        className="p-2 rounded-full hover:bg-gray-700"
                        onClick={handleCancel}
                    >
                        <X size={20} />
                    </button>
                </div>


                <div className="flex mb-4">
                    <div className="mx-1">
                        <label
                            htmlFor="name"
                            className="block text-sm font-medium mb-1"
                        >
                            Ingredient Name
                        </label>
                        <input
                            type="text"
                            name="name"
                            className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            onChange={updateFormData}
                            required
                        />
                    </div>
                    {/* TODO: Need to sanitize user inputs to be comma-delimited, disallowed characters like ')(.?' */}

                    {/* TODO: Group the next three and hide behind a checkbox. Show only the minimum needed to POST ingredient (name) */}
                    <div className="mx-1">
                        <label
                            htmlFor="qualifiers"
                            className="block text-sm font-medium mb-1"
                        >
                            Ingredient Qualifiers
                        </label>
                        <input
                            type="text"
                            name="qualifiers"
                            className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            onChange={updateFormData}
                        />
                    </div>
                </div>
                <div className="flex mb-4">
                    <div className="mx-1">
                        <label
                            htmlFor="density"
                            className="block text-sm font-medium mb-1"
                        >
                            Ingredient Density
                        </label>
                        <input
                            type="number"
                            step="0.001"
                            name="density"
                            className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            onChange={updateFormData}
                        />
                    </div>
                    {/* TODO: Need to sanitize user inputs to be comma-delimited, disallowed characters like ')(.?' */}
                    <div className="mx-1">
                        <label
                            htmlFor="massUnit"
                            className="block text-sm font-medium mb-1"
                        >
                            Density Unit
                        </label>
                        <div className='flex space-x-2'>

                            <label htmlFor="massUnit"></label>
                            <select
                                name="massUnit"
                                className="w-20 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                onChange={updateFormData}
                                defaultValue=""
                            >
                                <option disabled value=""></option>

                                {massUnits.map(unit => (
                                    <option key={unit} value={unit}>{unit}</option>
                                ))}
                            </select>
                            <span className="slash-separator">/</span>
                            <label htmlFor="volumeUnit"></label>
                            <select
                                name="volumeUnit"
                                className="w-20 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                onChange={updateFormData}
                                defaultValue=""
                            >
                                <option disabled value=""></option>

                                {volumeUnits.map(unit => (
                                    <option key={unit} value={unit}>{unit}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                </div>

                <div className="flex mb-4">
                    <label
                        className="block text-sm font-medium mb-1"
                        onClick={() => setShowPantryForm(!showPantryForm)}
                    >
                        Add to Pantry
                    </label>
                    <input
                        type="checkbox"
                        className="mx-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                        checked={showPantryForm}
                        onChange={handleCheckboxChange}
                    />
                </div>
                {/* TODO: On showPantryForm, open extra options on side, rather than under. Toggle two column view. Above inputs should be 50% modal width */}
                {showPantryForm && (
                    <div>
                        <div className="mb-4">
                            <label
                                htmlFor="product"
                                className="block text-sm font-medium mb-1"
                            >
                                Product
                            </label>
                            {/* No required/min/step on the product fields: handleSubmit
                                validates them and shows formError inline. */}
                            <select
                                id="product"
                                name="product"
                                className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                value={pantryFormData.productChoice}
                                onChange={updateProductChoice}
                            >
                                <option value="">Choose a product</option>
                                {productOptions.map(product => (
                                    <option key={product.id} value={product.id}>
                                        {productOptionLabel(product)}
                                    </option>
                                ))}
                                <option value={NEW_PRODUCT}>+ New product</option>
                            </select>
                        </div>
                        {pantryFormData.productChoice === NEW_PRODUCT && (
                            <>
                                <div className="flex mb-4">
                                    <div className="mx-1">
                                        <label
                                            htmlFor="productName"
                                            className="block text-sm font-medium mb-1"
                                        >
                                            Product Name
                                        </label>
                                        <input
                                            type="text"
                                            id="productName"
                                            name="productName"
                                            className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                            value={pantryFormData.newProduct.name}
                                            onChange={event => updateNewProduct('name', event.target.value)}
                                        />
                                    </div>
                                    <div className="mx-1">
                                        <label
                                            htmlFor="productBrand"
                                            className="block text-sm font-medium mb-1"
                                        >
                                            Brand
                                        </label>
                                        <input
                                            type="text"
                                            id="productBrand"
                                            name="productBrand"
                                            className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                            value={pantryFormData.newProduct.brand}
                                            onChange={event => updateNewProduct('brand', event.target.value)}
                                        />
                                    </div>
                                </div>
                                <div className="flex mb-4">
                                    <div className="mx-1">
                                        <label
                                            htmlFor="productContainerSize"
                                            className="block text-sm font-medium mb-1"
                                        >
                                            Container Size
                                        </label>
                                        <input
                                            type="number"
                                            id="productContainerSize"
                                            name="productContainerSize"
                                            className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                            value={pantryFormData.newProduct.containerSize}
                                            onChange={event => updateNewProduct('containerSize', event.target.value)}
                                        />
                                    </div>
                                    <div className="mx-1">
                                        <label
                                            htmlFor="productContainerUnit"
                                            className="block text-sm font-medium mb-1"
                                        >
                                            Container Unit
                                        </label>
                                        <select
                                            id="productContainerUnit"
                                            name="productContainerUnit"
                                            className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                            value={pantryFormData.newProduct.containerUnit}
                                            onChange={event => updateNewProduct(
                                                'containerUnit',
                                                // The options come only from containerUnitOptions.
                                                event.target.value as ProductCreate['containerUnit']
                                            )}
                                        >
                                            {containerUnitOptions.map(unit => (
                                                <option key={unit} value={unit}>{unit}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            </>
                        )}
                        {formError && <p className="text-red-500 text-sm mb-4">{formError}</p>}
                        <div className="mb-4">
                            <label
                                htmlFor="qty"
                                className="block text-sm font-medium mb-1"
                            >
                                Number of Containers
                            </label>
                            <input
                                type="number"
                                step="0.01"
                                name="qty"
                                onChange={updateFormData}
                                className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                            />
                        </div>
                        <div className="flex mb-4">
                            <LocalizationProvider dateAdapter={AdapterDayjs}>
                                <DatePicker
                                    label="Stocked on"
                                    defaultValue={dayjs()}
                                    onChange={updateLastStocked}
                                />
                            </LocalizationProvider>
                        </div>
                    </div>
                )}

                {/* Footer Buttons */}
                <div className="flex justify-end">
                    <button
                        type="button"
                        onClick={handleCancel}
                        className="bg-gray-600 text-white px-4 py-2 mr-2 rounded-lg  hover:bg-gray-500 transition-colors"
                    >
                        Cancel
                    </button>
                    <SubmitButton loading={loading} className="mr-2">
                        Add Ingredient
                    </SubmitButton>
                </div>
            </form>
        </div >
    )
}

export default CreatePantryItemModal;