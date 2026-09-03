import { Utensils } from 'lucide-react';

type MealSearchBarProps = {
    value: string;
    onChange: (value: string) => void;
};

function MealSearchBar({ value, onChange }: MealSearchBarProps) {
    return (
        <div className="relative mb-6">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Utensils size={18} className="text-gray-400" />
            </div>
            <input
                type="text"
                className="w-full pl-10 pr-4 py-2 border rounded-lg bg-gray-700 border-gray-600 text-white placeholder-gray-400"
                placeholder="Search meals..."
                value={value}
                onChange={(e) => onChange(e.target.value)}
            />
        </div>
    )
}

export default MealSearchBar;