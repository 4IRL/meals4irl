import { useEffect, useState } from "react";
import { X, Plus, Edit, ScanLine } from 'lucide-react';

import PantrySearchBar from "./PantrySearchBar.tsx";
import CreatePantryItemModal from "./CreatePantryItemModal/_CreatePantryItemModal.tsx";
import ScanModal from "./ScanModal/_ScanModal.tsx";
import { Ingredient, IngredientCreate, PantryItem } from "../../types/MealPlanTypes.ts";
import { pantryAPI } from "../../apiServiceClasses/pantryAPI.ts";
import { ingredientsAPI } from "../../apiServiceClasses/ingredientsAPI.ts";
import { formatQty } from "../../lib/format.ts";

type PantryProps = {
    checkDBForIngredient: (ingredientFormData: IngredientCreate) => Promise<number>;
}

const Pantry = ({checkDBForIngredient}: PantryProps) => {
    const [pantry, setPantry] = useState<PantryItem[]>([]);
    const [ingredients, setIngredients] = useState<Ingredient[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [showOutOfStock, setShowOutOfStock] = useState<boolean>(false);
    const [showCreateIngredientModal, setShowCreateIngredientModal] = useState<boolean>(false);
    const [showScanModal, setShowScanModal] = useState<boolean>(false);

    // Filters pantry by substring entered by user
    const filteredPantryItems: PantryItem[] = pantry.filter(item => {
        const ingredient = ingredients.find(ing => ing.id === item.ingredient_id);

        if (!ingredient) return false;
        else {
            let searchStrings: string[] = [ingredient.name]
            if (ingredient.qualifiers) searchStrings = searchStrings.concat(ingredient.qualifiers);
            return searchStrings.some(searchString =>
                typeof searchString === 'string' &&
                searchString.toLowerCase().includes(searchQuery.toLowerCase()) &&
                (showOutOfStock || item.qty > 0)
            );
        }
    })

    const fetchPantry = async (initialLoad = false) => {
        try {
            // No setLoading(true) here: refreshes must not trip the loading
            // early-return, or open modals (e.g. ScanModal) unmount mid-flow.
            const pantry = await pantryAPI.getPantryItems();
            const ingredients = await ingredientsAPI.getIngredients();
            setPantry(pantry);
            setIngredients(ingredients);
            setError(null);
        } catch (err) {
            // Only the initial load may replace the panel with the error view;
            // a failed background refresh (e.g. ScanModal's post-commit
            // refreshPantry) must not unmount an open modal mid-flow.
            if (initialLoad) {
                setError(err instanceof Error ? err.message : 'Failed to load ingredients');
            }
            console.error('Load ingredients error:', err);
            return null;
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchPantry(true);
    }, []);

    if (loading) return <p>Loading...</p>;
    if (error) return <p>Error: {error}</p>;

    return (
        <div className="h-full flex flex-col overflow-hidden">

            <PantrySearchBar value={searchQuery} onChange={setSearchQuery} />

            {/* Header */}
            <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold">Pantry</h2>

                <div className="flex justify-end space-x-2">
                    <button
                        className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center"
                        onClick={() => setShowOutOfStock(!showOutOfStock)}
                    >
                        <input
                            type="checkbox"
                            className="text-gray-300 mr-2"
                            checked={showOutOfStock}
                            onChange={() => setShowOutOfStock(!showOutOfStock)}
                            aria-label="Show Out of Stock"
                        />
                        Show Out of Stock
                    </button>
                    <button
                        className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center"
                        onClick={() => setShowScanModal(true)}
                    >
                        <ScanLine size={18} className="mr-2" />
                        Scan Item
                    </button>
                    <button
                        className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center"
                        onClick={() => setShowCreateIngredientModal(true)}
                    >
                        <Plus size={18} className="mr-2" />
                        Add Item
                    </button>
                </div>
            </div>

            {/* Pantry Items */}
            <div className="bg-gray-800 rounded-lg p-4 mb-4">
                <div className="flex-grow ">
                    <div className="grid grid-cols-5 font-medium text-gray-300 pb-2 border-b border-gray-700">
                        <div>Quantity</div>
                        <div>Container Size</div>
                        <div>Item</div>
                        <div>Stocked on</div>
                        <div className="text-right">Actions</div>
                    </div>

                    <div className="overflow-y-auto h-100">
                        {/* Keyed by row id: the scan flow can create multiple
                            instances of the same ingredient (one per product/room). */}
                        {filteredPantryItems.map(item => (
                            <div key={item.id} className="grid grid-cols-5 items-center">
                                <div>
                                    <button className="m-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors">
                                        <Edit size={16} />
                                    </button>
                                    {formatQty(item.qty)}x
                                </div>
                                <div>{(item.containerSize && item.containerUnit) ? item.containerSize + " " + item.containerUnit : ""}</div>
                                <div className="font-medium">{
                                    (() => {
                                        const ingredient = ingredients.find(ing => ing.id === item.ingredient_id);
                                        return ingredient?.name;
                                    })()
                                }</div>
                                <div>{item.qty > 0 ? new Date(item.lastStocked).toLocaleDateString() : ""}
                                </div>
                                <div className="flex justify-end space-x-2">
                                    <button className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center">
                                        <Plus size={16} className="mr-2" />
                                        Add to Grocery List
                                    </button>
                                    <button className="p-2 bg-red-500 rounded-lg hover:bg-red-600 transition-colors">
                                        <X size={16} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Create Ingredient Modal */}
            {showCreateIngredientModal && (
                <CreatePantryItemModal
                    setShowCreateIngredientModal={setShowCreateIngredientModal}
                    checkDBForIngredient={checkDBForIngredient}
                    refreshPantry={fetchPantry}
                />
            )}

            {/* Barcode Scanner Modal — unmounting releases the camera */}
            {showScanModal && (
                <ScanModal
                    onClose={() => setShowScanModal(false)}
                    checkDBForIngredient={checkDBForIngredient}
                    refreshPantry={fetchPantry}
                />
            )}
        </div>

    )
}

export default Pantry;