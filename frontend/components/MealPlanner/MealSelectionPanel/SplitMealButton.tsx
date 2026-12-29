import { Split } from 'lucide-react';

type SplitMealButtonProps = {
    onClick: () => void;
};

// A stub until F35 (per-user meals): it does the same as "Add New Recipe".
const SplitMealButton = ({ onClick }: SplitMealButtonProps) => {
    return (
        <button
            type="button"
            onClick={onClick}
            className="w-full bg-indigo-600 text-white py-3 rounded-lg font-medium flex items-center justify-center hover:bg-indigo-700 transition-colors"
        >
            <Split size={18} className="mr-2" />
            Separate Meals
        </button>
    )
}

export default SplitMealButton;
