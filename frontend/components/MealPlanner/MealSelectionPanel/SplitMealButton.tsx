import { Merge, Split } from 'lucide-react';

type SplitMealButtonProps = {
    onClick: () => void;
    // The slot already holds a meal per person, so the button leads back to one.
    split: boolean;
    disabled: boolean;
};

const SplitMealButton = ({ onClick, split, disabled }: SplitMealButtonProps) => {
    const Icon = split ? Merge : Split;
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            className="w-full bg-indigo-600 text-white py-3 rounded-lg font-medium flex items-center justify-center hover:bg-indigo-700 transition-colors disabled:opacity-40"
        >
            <Icon size={18} className="mr-2" />
            {split ? 'Same Meal for Everyone' : 'Separate Meals'}
        </button>
    )
}

export default SplitMealButton;
