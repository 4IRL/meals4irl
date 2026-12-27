import { Utensils, ShoppingCart, Package, SquareUserRound } from 'lucide-react';
import { Dispatch, SetStateAction } from 'react';

interface NavBarProps {
    view: string,
    onClick: Dispatch<SetStateAction<string>>
}

const tabs = [
    { id: 'meals', label: 'Meals', Icon: Utensils },
    { id: 'pantry', label: 'Pantry', Icon: Package },
    { id: 'groceries', label: 'Groceries', Icon: ShoppingCart },
    { id: 'utils', label: 'Utilities', Icon: SquareUserRound },
] as const;

function NavBar({ view, onClick }: NavBarProps) {
    return (
        <nav id="NavBar" aria-label="Main" className="order-last shrink-0 border-t border-gray-700 lg:order-none lg:border-t-0 lg:border-b">
            <div className="container mx-auto flex">
                {tabs.map(({ id, label, Icon }) => {
                    const active = view === id;
                    return (
                        <button
                            key={id}
                            type="button"
                            aria-current={active ? 'page' : undefined}
                            className={`flex-1 sm:flex-none min-h-12 min-w-12 px-3 sm:px-6 py-3 flex flex-col sm:flex-row items-center justify-center gap-1 text-xs sm:text-base font-medium border-t-2 lg:border-t-transparent lg:border-b-2 focus-visible:outline-2 focus-visible:outline-indigo-500 ${active ? 'border-t-indigo-500 lg:border-b-indigo-500 text-indigo-400' : 'border-transparent text-gray-400 hover:text-gray-200'}`}
                            onClick={() => onClick(id)}
                        >
                            <Icon size={18} aria-hidden="true" />
                            {label}
                        </button>
                    );
                })}
            </div>
        </nav>
    )
}

export default NavBar;
