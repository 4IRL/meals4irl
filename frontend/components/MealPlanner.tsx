import React, { JSX, useState } from 'react';
import { X, Plus, Calendar, Coffee, Utensils, Moon, Sun, ChevronRight, Edit, ShoppingCart, Package } from 'lucide-react';
import { CellPosition, HiddenColumnsState, ColumnInfo } from '../types/UITypes.ts';
import { DensityUnit, Meal } from '../types/MealTypes.ts';
import { massUnits, volumeUnits } from '../assets/constants.ts';
import { sampleMeals, sampleInventory, sampleGrocery } from '../assets/database.ts';

interface MealPlanMap {
    [key: string]: Meal;
}


function generateDensityUnits(): DensityUnit[] {
    return massUnits.flatMap(m => volumeUnits.map(v => `${m}/${v}` as DensityUnit));
}

// Every allowable density unit permutation
const densityUnits = generateDensityUnits();


// Meal type colors
const mealTypeColors: Record<string, string> = {
    dairy: 'bg-blue-500',
    meat: 'bg-red-500',
    veg: 'bg-green-400',
    other: 'bg-purple-500',
    empty: 'bg-gray-700'
};


const MealPlanner: React.FC = () => {
    const [activeTab, setActiveTab] = useState<'meals' | 'inventory' | 'groceries'>('meals');
    const [selectedCell, setSelectedCell] = useState<CellPosition | null>(null);
    const [showSidePanel, setShowSidePanel] = useState<boolean>(false);
    const [showRecipePanel, setShowRecipePanel] = useState<boolean>(false);
    const [showAddRecipeModal, setShowAddRecipeModal] = useState<boolean>(false);
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [mealPlan, setMealPlan] = useState<MealPlanMap>({});
    const [hiddenColumns, setHiddenColumns] = useState<HiddenColumnsState>({
        days: false,
        Breakfast: false,
        Lunch: false,
        Dinner: false
    });
    const [selectedRecipe, setSelectedRecipe] = useState<Meal | null>(null);

    const days: string[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const mealTypes: string[] = ['Breakfast', 'Lunch', 'Dinner'];
    const headerIcons: Record<string, JSX.Element> = {
        days: <Calendar size={20} />,
        Breakfast: <Coffee size={20} />,
        Lunch: <Sun size={20} />,
        Dinner: <Moon size={20} />
    };

    const handleCellClick = (day: string, mealType: string): void => {
        const key = `${day}-${mealType}`;
        const meal = mealPlan[key];

        if (meal) {
            setSelectedCell({ day, mealType });
            setSelectedRecipe(meal);
            setShowRecipePanel(true);
        } else {
            setSelectedCell({ day, mealType });
            setShowSidePanel(true);
        }
    };

    const handleMealSelect = (meal: Meal): void => {
        if (selectedCell) {
            const key = `${selectedCell.day}-${selectedCell.mealType}`;
            setMealPlan({
                ...mealPlan,
                [key]: meal
            });
            setShowSidePanel(false);
        }
    };

    const handleChangeMeal = (): void => {
        setShowRecipePanel(false);
        setShowSidePanel(true);
    };

    const sortedMeals = [...sampleMeals].sort((a, b) => {
        return new Date(a.lastAssigned).getTime() - new Date(b.lastAssigned).getTime();
    });

    const filteredMeals = sortedMeals.filter(meal =>
        meal.title.toLowerCase().includes(searchQuery.toLowerCase())
    );

    const toggleColumn = (column: string): void => {
        setHiddenColumns({
            ...hiddenColumns,
            [column]: !hiddenColumns[column]
        });
    };

    const getCellContent = (day: string, mealType: string): JSX.Element => {
        const key = `${day}-${mealType}`;
        const meal = mealPlan[key];

        if (meal) {
            return (
                <div className={`${mealTypeColors[meal.type]} w-full h-full rounded-lg flex items-center justify-center text-white`}>
                    <p className="text-sm font-medium">{meal.title}</p>
                </div>
            );
        }

        return (
            <div className="bg-gray-700 w-full h-full rounded-lg flex items-center justify-center text-gray-300 cursor-pointer hover:bg-gray-600 transition-colors">
                <p className="text-sm font-medium">Add Meal</p>
            </div>
        );
    };

    const getColumnWidth = (column: string): string => {
        if (hiddenColumns[column]) return 'w-16';
        return 'flex-1';
    };

    const getVisibleColumns = (): ColumnInfo[] => {
        const columns: ColumnInfo[] = [];
        columns.push({ id: 'days', label: 'Days', hidden: hiddenColumns.days });

        mealTypes.forEach(type => {
            columns.push({
                id: type,
                label: type,
                hidden: hiddenColumns[type]
            });
        });

        return columns;
    };

    const renderMealsTab = (): JSX.Element => (
        <div className="h-full flex flex-col overflow-hidden">
            <div id="mealsHeader" className="flex mb-6 space-x-4">
                {getVisibleColumns().map((column) => (
                    <div
                        key={column.id}
                        className={`${getColumnWidth(column.id)} h-16 transition-all duration-300 ease-in-out`}
                    >
                        <div
                            className="h-full bg-gray-800 rounded-lg flex items-center justify-center cursor-pointer border border-gray-700 hover:bg-gray-700"
                            onClick={() => toggleColumn(column.id)}
                        >
                            {column.hidden ? headerIcons[column.id] : <p className="font-medium">{column.label}</p>}
                            <ChevronRight className={`ml-1 h-4 w-4 transition-transform ${column.hidden ? '' : 'rotate-90'}`} />
                        </div>
                    </div>
                ))}
            </div>

            <div className="flex-grow flex flex-col overflow-y-auto" style={{ gap: '0.5rem' }}>
                {days.map((day, dayIndex) => (
                    <div key={`row-${dayIndex}`} className="flex space-x-2 flex-1 min-h-0">
                        {/* Day cell */}
                        <div className={`${getColumnWidth('days')} transition-all duration-300 ease-in-out`}>
                            {!hiddenColumns.days && (
                                <div className="h-full bg-gray-800 rounded-lg flex items-center justify-center border border-gray-700">
                                    <p className="font-medium">{day}</p>
                                </div>
                            )}
                        </div>

                        {/* Meal cells */}
                        {mealTypes.map((type, typeIndex) => (
                            <div
                                key={`${day}-${type}`}
                                className={`${getColumnWidth(type)} transition-all duration-300 ease-in-out`}
                            >
                                {!hiddenColumns[type] && (
                                    <div
                                        className="h-full cursor-pointer"
                                        onClick={() => handleCellClick(day, type)}
                                    >
                                        {getCellContent(day, type)}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                ))}
            </div>
        </div>
    );

    const renderInventoryTab = (): JSX.Element => (
        <div className="h-full flex flex-col overflow-hidden">
            <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold">Inventory</h2>
                <button className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center">
                    <Plus size={18} className="mr-2" />
                    Add Item
                </button>
            </div>

            <div className="flex-grow overflow-y-auto">
                <div className="bg-gray-800 rounded-lg p-4 mb-4">
                    <div className="grid grid-cols-5 gap-4 font-medium text-gray-300 pb-2 border-b border-gray-700">
                        <div>Item</div>
                        <div>Quantity</div>
                        <div>Category</div>
                        <div>Expiry Date</div>
                        <div className="text-right">Actions</div>
                    </div>
                </div>

                {sampleInventory.map(item => (
                    <div key={item.id} className="bg-gray-800 rounded-lg p-4 mb-4">
                        <div className="grid grid-cols-5 gap-4 items-center">
                            <div className="font-medium">{item.name}</div>
                            <div>{item.quantity}</div>
                            <div>{item.category}</div>
                            <div>{new Date(item.expiryDate).toLocaleDateString()}</div>
                            <div className="flex justify-end space-x-2">
                                <button className="p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors">
                                    <Edit size={16} />
                                </button>
                                <button className="p-2 bg-red-500 rounded-lg hover:bg-red-600 transition-colors">
                                    <X size={16} />
                                </button>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );

    const getUrgencyColor = (urgency: 'low' | 'medium' | 'high'): string => {
        switch (urgency) {
            case 'low': return 'bg-blue-500';
            case 'medium': return 'bg-yellow-500';
            case 'high': return 'bg-red-500';
            default: return 'bg-gray-500';
        }
    };

    const renderGroceriesTab = (): JSX.Element => (
        <div className="h-full flex flex-col overflow-hidden">
            <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold">Grocery List</h2>
                <button className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center">
                    <Plus size={18} className="mr-2" />
                    Add Item
                </button>
            </div>

            <div className="flex-grow overflow-y-auto">
                <div className="bg-gray-800 rounded-lg p-4 mb-4">
                    <div className="grid grid-cols-4 gap-4 font-medium text-gray-300 pb-2 border-b border-gray-700">
                        <div>Item</div>
                        <div>Quantity</div>
                        <div>Category</div>
                        <div className="text-right">Urgency</div>
                    </div>
                </div>

                {sampleGrocery.map(item => (
                    <div key={item.id} className="bg-gray-800 rounded-lg p-4 mb-4">
                        <div className="grid grid-cols-4 gap-4 items-center">
                            <div className="font-medium">{item.name}</div>
                            <div>{item.quantity}</div>
                            <div>{item.category}</div>
                            <div className="flex justify-end">
                                <span className={`px-3 py-1 rounded-full text-white text-xs ${getUrgencyColor(item.urgency)}`}>
                                    {item.urgency.charAt(0).toUpperCase() + item.urgency.slice(1)}
                                </span>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );

    const renderActiveTab = (): JSX.Element => {
        switch (activeTab) {
            case 'meals':
                return renderMealsTab();
            case 'inventory':
                return renderInventoryTab();
            case 'groceries':
                return renderGroceriesTab();
            default:
                return renderMealsTab();
        }
    };

    return (
        <div className="flex flex-col h-screen bg-gray-900 text-white">
            {/* Tabs */}
            <div id="NavBar" className="border-b border-gray-700">
                <div className="container mx-auto flex space-x-1">
                    <button
                        className={`px-6 py-4 font-medium flex items-center ${activeTab === 'meals' ? 'border-b-2 border-indigo-500 text-indigo-400' : 'text-gray-400 hover:text-gray-200'}`}
                        onClick={() => setActiveTab('meals')}
                    >
                        <Utensils size={18} className="mr-2" />
                        Meals
                    </button>
                    <button
                        className={`px-6 py-4 font-medium flex items-center ${activeTab === 'inventory' ? 'border-b-2 border-indigo-500 text-indigo-400' : 'text-gray-400 hover:text-gray-200'}`}
                        onClick={() => setActiveTab('inventory')}
                    >
                        <Package size={18} className="mr-2" />
                        Inventory
                    </button>
                    <button
                        className={`px-6 py-4 font-medium flex items-center ${activeTab === 'groceries' ? 'border-b-2 border-indigo-500 text-indigo-400' : 'text-gray-400 hover:text-gray-200'}`}
                        onClick={() => setActiveTab('groceries')}
                    >
                        <ShoppingCart size={18} className="mr-2" />
                        Groceries
                    </button>
                </div>
            </div>

            {/* Main Content */}
            <main className="flex-grow container mx-auto p-6 overflow-hidden">
                {renderActiveTab()}
            </main>

            {/* Side Panel for Meal Selection */}
            {showSidePanel && (
                <div className="fixed inset-y-0 right-0 w-3/4 bg-gray-800 text-white shadow-lg transform transition-transform z-10 overflow-auto border-l border-gray-700">
                    <div className="p-6">
                        <div className="flex justify-between items-center mb-6">
                            <h2 className="text-xl font-bold">Select a Meal</h2>
                            <button onClick={() => setShowSidePanel(false)} className="p-2 rounded-full hover:bg-gray-700">
                                <X size={24} />
                            </button>
                        </div>

                        {/* Search Input */}
                        <div className="relative mb-6">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <Utensils size={18} className="text-gray-400" />
                            </div>
                            <input
                                type="text"
                                className="w-full pl-10 pr-4 py-2 border rounded-lg bg-gray-700 border-gray-600 text-white placeholder-gray-400"
                                placeholder="Search meals..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                        </div>

                        {/* Meal List */}
                        <div className="mb-6">
                            <div className="grid grid-cols-1 gap-2">
                                {filteredMeals.map(meal => (
                                    <div
                                        key={meal.id}
                                        className={`${mealTypeColors[meal.type]} p-4 text-white rounded-lg cursor-pointer hover:opacity-90 transition-opacity`}
                                        onClick={() => handleMealSelect(meal)}
                                    >
                                        <div className="flex justify-between items-center">
                                            <p className="font-medium">{meal.title}</p>
                                            <p className="text-xs opacity-80">Last used: {new Date(meal.lastAssigned).toLocaleDateString()}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Add New Recipe Button */}
                        <button
                            onClick={() => setShowAddRecipeModal(true)}
                            className="w-full bg-indigo-600 text-white py-3 rounded-lg font-medium flex items-center justify-center hover:bg-indigo-700 transition-colors"
                        >
                            <Plus size={18} className="mr-2" />
                            Add New Recipe
                        </button>
                    </div>
                </div>
            )}

            {/* Bottom Panel for Recipe Details */}
            {showRecipePanel && selectedRecipe && (
                <div className="fixed inset-x-0 bottom-0 h-3/4 bg-gray-800 text-white shadow-lg transform transition-transform z-10 overflow-auto border-t border-gray-700 rounded-t-xl">
                    <div className="p-6">
                        <div className="flex justify-between items-center mb-6">
                            <div className="flex items-center">
                                <div className={`w-6 h-6 rounded-md ${mealTypeColors[selectedRecipe.type]} mr-3`}></div>
                                <h2 className="text-xl font-bold">{selectedRecipe.title}</h2>
                            </div>
                            <div className="flex items-center">
                                <button
                                    onClick={handleChangeMeal}
                                    className="p-2 mr-2 rounded-full hover:bg-gray-700 flex items-center"
                                    title="Change meal"
                                >
                                    <Edit size={20} />
                                </button>
                                <button
                                    onClick={() => setShowRecipePanel(false)}
                                    className="p-2 rounded-full hover:bg-gray-700"
                                >
                                    <X size={24} />
                                </button>
                            </div>
                        </div>

                        {/* Recipe notes */}
                        <p className="text-gray-300 mb-6">{selectedRecipe.notes}</p>

                        {/* Ingredients */}
                        <div className="mb-6">
                            <h3 className="text-lg font-medium mb-3 text-indigo-400">Ingredients</h3>
                            <ul className="list-disc pl-5 space-y-1">
                                {selectedRecipe.ingredients.map((ingredient, index) => (
                                    <li key={index}>
                                        {
                                            ingredient.qty + ' ' + ingredient.unit + ' ' + ingredient.ingredient.name +
                                            ingredient.ingredient.qualifiers.reduce(
                                                (accumulator, currentValue) => accumulator + ', ' + currentValue,
                                                '',
                                            )
                                        }
                                    </li>
                                ))}
                            </ul>
                        </div>

                        {/* Instructions */}
                        <div>
                            <h3 className="text-lg font-medium mb-3 text-indigo-400">Instructions</h3>
                            <ol className="list-decimal pl-5 space-y-2">
                                {selectedRecipe.instructions.map((instruction, index) => (
                                    <li key={index} className="text-gray-300">{instruction}</li>
                                ))}
                            </ol>
                        </div>
                    </div>
                </div>
            )}

            {/* Add Recipe Modal */}
            {showAddRecipeModal && (
                <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-20">
                    <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md border border-gray-700">
                        <div className="flex justify-between items-center mb-6">
                            <h3 className="text-xl font-bold">Add New Recipe</h3>
                            <button onClick={() => setShowAddRecipeModal(false)} className="p-2 rounded-full hover:bg-gray-700">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="mb-4">
                            <label className="block text-sm font-medium mb-1">Recipe Name</label>
                            <input type="text" className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white" />
                        </div>

                        <div className="mb-6">
                            <label className="block text-sm font-medium mb-1">Recipe Type</label>
                            <select className="w-full p-2 border rounded-lg bg-gray-700 border-gray-600 text-white">
                                <option value="dairy">Dairy</option>
                                <option value="meat">Meat</option>
                                <option value="veg">Vegetable</option>
                                <option value="other">Other</option>
                            </select>
                        </div>

                        <div className="flex justify-end">
                            <button onClick={() => setShowAddRecipeModal(false)} className="bg-gray-600 text-white px-4 py-2 rounded-lg mr-2 hover:bg-gray-500 transition-colors">
                                Cancel
                            </button>
                            <button className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors">
                                Add Recipe
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default MealPlanner;