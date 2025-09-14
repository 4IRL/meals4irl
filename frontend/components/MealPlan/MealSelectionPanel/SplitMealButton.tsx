import { Split } from 'lucide-react';

type SplitMealButtonProps = {
    setShowCreateRecipeModal: (show: boolean) => void;
};

const SplitMealButton = ({ setShowCreateRecipeModal }: SplitMealButtonProps) => {
    return (
        <button
            onClick={() => setShowCreateRecipeModal(true)}
            className="w-full bg-indigo-600 text-white py-3 rounded-lg font-medium flex items-center justify-center hover:bg-indigo-700 transition-colors"
        >
            <Split size={18} className="mr-2" />
            Separate Meals
        </button>
    )
}

export default SplitMealButton;