import { useState } from 'react';
import { X } from 'lucide-react';
import { DatePicker, LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs, { Dayjs } from 'dayjs';

import { massUnits, volumeUnits, containerUnitOptions } from '@/assets/constants';
import { Ingredient, IngredientCreate, PantryItemCreate } from '@/types/MealPlanTypes';
import { pantryAPI } from "@/api/pantryAPI";
import { ingredientsAPI } from '@/api/ingredientsAPI';

type CreatePantryItemModalProps = {
    setShowCreateIngredientModal: (show: boolean) => void;
    checkDBForIngredient: (ingredientFormData: IngredientCreate) => Promise<number>;
    refreshPantry: () => void;
};

const CreatePantryItemModal = ({ setShowCreateIngredientModal, checkDBForIngredient, refreshPantry }: CreatePantryItemModalProps) => {
    const ingredientFormDataClean: IngredientCreate = {
        name: '',
        qualifiers: undefined,
        density: 0,
        massUnit: undefined,
        volumeUnit: undefined
    }
    const pantryFormDataClean: PantryItemCreate = {
        ingredient_id: 0, // This should be set to the newly created ingredient's ID after creation;
        containerSize: 0,
        containerUnit: massUnits[0],
        brand: undefined,
        store: undefined,
        qty: 0,
        lastStocked: dayjs().format("YYYY-MM-DD"),
        expiryDate: undefined,
    }
    const [ingredientFormData, setIngredientFormData] = useState<IngredientCreate>(ingredientFormDataClean);
    const [pantryFormData, setPantryFormData] = useState<PantryItemCreate>(pantryFormDataClean);
    const [showPantryForm, setShowPantryForm] = useState(false);
    // Reader intentionally unbound: the TailSpin that displays it is still commented
    // out below (see the "Sort out loading icon display" TODO). Setter stays wired.
    const [, setLoading] = useState<boolean>(false);
    const [formError, setFormError] = useState<string | null>(null);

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

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setFormError(null);

        if (showPantryForm && Number(pantryFormData.containerSize) <= 0) {
            setFormError("Container size must be greater than 0.");
            return;
        }

        setLoading(true);

        try {
            // Check if submitted ingredient exists in DB
            let ingredientID: number = await checkDBForIngredient(ingredientFormData);
            console.log(ingredientID)
            // TODO: 08/31/25, the problem is here. Something to do with asynchronous data and newly minted ingredient ID not getting delivered here in time for creation in Pantry. Subsequent submissions then finds new ingredient and is able to submit to pantry.
            // TODO: If ingredient is in DB, inputs for density should be ignored or auto-populated

            // If ingredient not in DB, first POST ingredient. Extract new id for use in POST pantry_item
            if (!ingredientID) {
                const newIngredient: Ingredient = await ingredientsAPI.createIngredient(ingredientFormData);
                console.log(newIngredient)
                ingredientID = newIngredient.id;
            }
            console.log(ingredientID)

            // If showPantryForm, then POST pantry_item
            if (showPantryForm) {
                const updatedPantryFormData = {
                    ...pantryFormData,
                    ingredient_id: ingredientID,
                };
                console.log(updatedPantryFormData)

                await pantryAPI.createPantryItem(updatedPantryFormData);
                refreshPantry();
                setLoading(false);
            }

            setShowCreateIngredientModal(false);
        } catch (error) {
            console.error('Error handling ingredient/pantry item:', error);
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
                            <div className="mx-1">
                                <label
                                    htmlFor="containerSize"
                                    className="block text-sm font-medium mb-1"
                                >
                                    Container Size
                                </label>
                                <input
                                    type="number"
                                    name="containerSize"
                                    className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                    onChange={updateFormData}
                                />
                                {formError && <p className="text-red-500 text-sm mt-1">{formError}</p>}
                            </div>
                            <div className="mx-1">
                                <label
                                    htmlFor="containerUnit"
                                    className="block text-sm font-medium mb-1"
                                >
                                    Container Unit
                                </label>
                                <select
                                    name="containerUnit"
                                    className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                    defaultValue={massUnits[0]}
                                    onChange={updateFormData}
                                >
                                    {containerUnitOptions.map(unit => (
                                        <option key={unit} value={unit}>{unit}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* TODO: Group the next two and hide behind a checkbox. Show only the minimum needed to POST pantry_item (ingredient, qty, containerSize and containerUnit) */}
                        <div className="flex mb-4">
                            <div className="mx-1">
                                <label
                                    htmlFor="brand"
                                    className="block text-sm font-medium mb-1"
                                >
                                    Brand
                                </label>
                                <input
                                    type="text"
                                    name="brand"
                                    className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                    onChange={updateFormData}
                                />
                            </div>
                            <div className="mx-1">
                                <label
                                    htmlFor="store"
                                    className="block text-sm font-medium mb-1"
                                >
                                    Store
                                </label>
                                <input
                                    type="text"
                                    name="store"
                                    className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                                    onChange={updateFormData}
                                />
                            </div>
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
                        onClick={handleCancel}
                        className="bg-gray-600 text-white px-4 py-2 mr-2 rounded-lg  hover:bg-gray-500 transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        className="bg-indigo-600 text-white px-4 py-2 mr-2 rounded-lg hover:bg-indigo-700 transition-colors"
                    >
                        Add Ingredient
                    </button>

                    {/* TODO: Sort out loading icon display */}
                    {/* <div>
                        <TailSpin
                            visible={loading}
                            color="#4fa94d"
                            ariaLabel="tail-spin-loading"
                            radius="1"
                            wrapperStyle={{}}
                            wrapperClass="loading-spinner-container"
                        />
                    </div> */}
                </div>
            </form>
        </div >
    )
}

export default CreatePantryItemModal;