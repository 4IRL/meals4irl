import { useState } from 'react';
import { X } from 'lucide-react';
import { massUnits, volumeUnits, units } from '../../assets/constants';

function CreatePantryItemModal({ setShowCreateIngredientModal }) {
    const [showMore, setShowMore] = useState(false);

    const handleCheckboxChange = (e) => {
        setShowMore(e.target.checked);
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-20">
            <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md border border-gray-700">

                {/* Header */}
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xl font-bold">Add New Ingredient</h3>
                    <button onClick={() => setShowCreateIngredientModal(false)} className="p-2 rounded-full hover:bg-gray-700">
                        <X size={20} />
                    </button>
                </div>


                <div className="flex mb-4">
                    <div className="mx-1">
                        <label className="block text-sm font-medium mb-1">Ingredient Name</label>
                        <input type="text" className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white" />
                    </div>
                    {/* TODO: Need to sanitize user inputs to be comma-delimited, disallowed characters like ')(.?' */}
                    <div className="mx-1">
                        <label className="block text-sm font-medium mb-1">Ingredient Qualifiers</label>
                        <input type="text" className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white" />
                    </div>
                </div>
                <div className="flex mb-4">
                    <div className="mx-1">
                        <label className="block text-sm font-medium mb-1">Ingredient Density</label>
                        <input type="number" className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white" />
                    </div>
                    {/* TODO: Need to sanitize user inputs to be comma-delimited, disallowed characters like ')(.?' */}
                    <div className="mx-1">
                        <label className="block text-sm font-medium mb-1">Density Unit</label>
                        <div className='flex space-x-2'>
                            <select className="w-20 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white">
                                {massUnits.map(unit => (
                                    <option key={unit} value={unit}>{unit}</option>
                                ))}
                            </select>
                            <span className="slash-separator">/</span>
                            <select className="w-20 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white">
                                {volumeUnits.map(unit => (
                                    <option key={unit} value={unit}>{unit}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                </div>

                <div className="flex mb-4">
                    <input
                        type="checkbox"
                        className="mx-2 border rounded-lg bg-gray-700 border-gray-600 text-white"
                        checked={showMore}
                        onChange={handleCheckboxChange}
                    />
                    <label className="block text-sm font-medium mb-1" onClick={() => setShowMore(!showMore)}>Add to Pantry</label>
                </div>
                {/* TODO: On showMore, open extra options on side, rather than under. Toggle two column view. Above inputs should be 50% modal width */}
                {showMore && (
                    <div>
                        <div className="mb-4">
                            <label className="block text-sm font-medium mb-1">Number of Containers</label>
                            <input type="number" className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white" />
                        </div>
                        <div className="flex mb-4">
                            <div className="mx-1">
                                <label className="block text-sm font-medium mb-1">Container Size</label>
                                <input type="number" className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white" />
                            </div>
                            <div className="mx-1">
                                <label className="block text-sm font-medium mb-1">Container Units</label>
                                <select className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white">
                                    {units.map(unit => (
                                        <option key={unit} value={unit}>{unit}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="flex mb-4">
                            <div className="mx-1">
                                <label className="block text-sm font-medium mb-1">Brand</label>
                                <input type="text" className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white" />
                            </div>
                            <div className="mx-1">
                                <label className="block text-sm font-medium mb-1">Store</label>
                                <input type="text" className="w-50 p-2 border rounded-lg bg-gray-700 border-gray-600 text-white" />
                            </div>
                        </div>
                    </div>
                )}

                {/* Footer Buttons */}
                <div className="flex justify-end">
                    <button onClick={() => setShowCreateIngredientModal(false)} className="bg-gray-600 text-white px-4 py-2 rounded-lg mr-2 hover:bg-gray-500 transition-colors">
                        Cancel
                    </button>
                    <button className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors">
                        Add Ingredient
                    </button>
                </div>
            </div>
        </div>
    )
}

export default CreatePantryItemModal;