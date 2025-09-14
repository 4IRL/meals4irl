import { Utensils, ShoppingCart, Package, SquareUserRound } from 'lucide-react';
import { Dispatch, SetStateAction } from 'react';

interface NavBarProps {
    view: string,
    onClick: Dispatch<SetStateAction<string>>
}

function NavBar({ view, onClick }: NavBarProps) {
    return (
        <div id="NavBar" className="border-b border-gray-700">
            <div className="container mx-auto flex space-x-1">
                <button
                    className={`px-6 py-4 font-medium flex items-center ${view === 'meals' ? 'border-b-2 border-indigo-500 text-indigo-400' : 'text-gray-400 hover:text-gray-200'}`}
                    onClick={() => onClick('meals')}
                >
                    <Utensils size={18} className="mr-2" />
                    Meals
                </button>
                <button
                    className={`px-6 py-4 font-medium flex items-center ${view === 'pantry' ? 'border-b-2 border-indigo-500 text-indigo-400' : 'text-gray-400 hover:text-gray-200'}`}
                    onClick={() => onClick('pantry')}
                >
                    <Package size={18} className="mr-2" />
                    Pantry
                </button>
                <button
                    className={`px-6 py-4 font-medium flex items-center ${view === 'groceries' ? 'border-b-2 border-indigo-500 text-indigo-400' : 'text-gray-400 hover:text-gray-200'}`}
                    onClick={() => onClick('groceries')}
                >
                    <ShoppingCart size={18} className="mr-2" />
                    Groceries
                </button>
                <button
                    className={`px-6 py-4 font-medium flex items-center ${view === 'groceries' ? 'border-b-2 border-indigo-500 text-indigo-400' : 'text-gray-400 hover:text-gray-200'}`}
                    onClick={() => onClick('utils')}
                >
                    <SquareUserRound size={18} className="mr-2" />
                    Utilities
                </button>
            </div>
        </div>
    )
}

export default NavBar;