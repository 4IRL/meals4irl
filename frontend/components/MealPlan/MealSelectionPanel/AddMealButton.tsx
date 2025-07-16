import { Plus } from 'lucide-react';

function AddMealButton({ onClick }) {
    return (
        <button
            onClick={() => onClick(true)}
            className="mb-3 w-full bg-indigo-600 text-white py-3 rounded-lg font-medium flex items-center justify-center hover:bg-indigo-700 transition-colors"
        >
            <Plus size={18} className="mr-2" />
            Add New Recipe
        </button>
    )
}

export default AddMealButton;