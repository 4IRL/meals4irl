import { useState } from "react";
import { X, Plus, Edit } from 'lucide-react';

import { samplePantry } from '../../assets/database.ts';
import PantrySearchBar from "./PantrySearchBar.tsx";
import CreatePantryItemModal from "./CreatePantryItemModal.tsx";

const Pantry = () => {
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [showOutOfStock, setShowOutOfStock] = useState<boolean>(false);
    const [showCreateIngredientModal, setShowCreateIngredientModal] = useState<boolean>(false);


    // Filters pantry by substring entered by user
    const filteredPantryItems = samplePantry.filter(item => {
        let searchStrings = [item.ingredient.name, ...(item.ingredient.qualifiers || [])];
        return searchStrings.some(searchString =>
            searchString.toLowerCase().includes(searchQuery.toLowerCase()) &&
            (showOutOfStock || item.inStock)
        );
    })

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
                        <input type="checkbox"
                            className="text-gray-300 mr-2"
                            checked={showOutOfStock}
                            aria-label="Show Out of Stock"
                        />
                        Show Out of Stock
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
                        {filteredPantryItems.map(item => (
                            <div key={item.ingredient.id} className="grid grid-cols-5 items-center">
                                <div>
                                    <button className="m-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors">
                                        <Edit size={16} />
                                    </button>
                                    {item.qty}x
                                </div>
                                <div>{(item.containerQty && item.unit) ? item.containerQty + " " + item.unit : ""}</div>
                                <div className="font-medium">{item.ingredient.qualifiers ? item.ingredient.name + " (" + item.ingredient.qualifiers.join(", ") + ")" : item.ingredient.name}</div>
                                <div>{item.inStock ? new Date(item.lastStocked).toLocaleDateString() : ""}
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
                <CreatePantryItemModal setShowCreateIngredientModal={setShowCreateIngredientModal} />
            )}
        </div>

    )
}

export default Pantry;