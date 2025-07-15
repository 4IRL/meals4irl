import React, { JSX, useEffect, useState } from 'react';
import { X, Plus, Calendar, Coffee, Moon, Sun, ChevronRight, Edit } from 'lucide-react';

import NavBar from './NavBar';

import { CellPosition, HiddenColumnsState, ColumnInfo } from '../types/UITypes.ts';
import { Recipe } from '../types/MealPlanTypes.ts';
import { mealTypeColors, days, mealTypes } from '../assets/constants.ts';
import { sampleInventory, sampleGrocery } from '../assets/database.ts';
import MealSelectionPanel from './MealSelectionPanel/_MealSelectionPanel.tsx';
import RecipePanel from './RecipePanel/_RecipePanel.tsx';

interface MealPlanMap {
    [key: string]: Recipe;
}


const MealPlanner: React.FC = () => {
    const [activeTab, setActiveTab] = useState<'meals' | 'inventory' | 'groceries' | 'users'>('meals');
    const [selectedCell, setSelectedCell] = useState<CellPosition | null>(null);

    // Assigning or Creating meals
    const [showMealSelectionPanel, setShowMealSelectionPanel] = useState<boolean>(false);
    const [showAddRecipeModal, setShowAddRecipeModal] = useState<boolean>(false);

    // Read or Update meals
    const [showRecipePanel, setShowRecipePanel] = useState<boolean>(false);
    const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);


    // Object with `day-mealType` as keys and Meal Objects as values
    const [mealPlan, setMealPlan] = useState<MealPlanMap>({});

    const [hiddenColumns, setHiddenColumns] = useState<HiddenColumnsState>({
        days: false,
        Breakfast: false,
        Lunch: false,
        Dinner: false
    });


    const headerIcons: Record<string, JSX.Element> = {
        days: <Calendar size={20} />,
        Breakfast: <Coffee size={20} />,
        Lunch: <Sun size={20} />,
        Dinner: <Moon size={20} />
    };

    // If no meal is selected, offer user opportunity to assign or create new meal. If meal is selected, offer user recipe or ability to edit selection
    const handleCellClick = (day: string, mealType: string): void => {
        const key = `${day}-${mealType}`;
        const meal = mealPlan[key];

        // Only one panel open at a time
        if(showRecipePanel) return;
        if(showMealSelectionPanel) return;

        if (meal) {
            setSelectedCell({ day, mealType });
            setSelectedRecipe(meal);
            setShowRecipePanel(true);
        } else {
            setSelectedCell({ day, mealType });
            setShowMealSelectionPanel(true);
        }
    };

    // Once user selects a meal from the side panel list, adjust mealPlan Object accordingly
    const handleMealSelect = (recipe: Recipe): void => {
        if (selectedCell) {
            const key = `${selectedCell.day}-${selectedCell.mealType}`;
            setMealPlan({
                ...mealPlan,
                [key]: recipe
            });
            setShowMealSelectionPanel(false);
        }
    };

    // If user had a meal selected and elects to change it, close recipe panel and offer selection panel
    const handleChangeMeal = (): void => {
        setShowRecipePanel(false);
        setShowMealSelectionPanel(true);
    };

    // Close any panels if Escape key is pressed (not really needed in final touchscreen-based app)
    useEffect(() => {
        const handleEsc = (event) => {
            if (event.key === 'Escape') {
                setShowMealSelectionPanel(false);
                setShowRecipePanel(false);
                setShowAddRecipeModal(false);
            }
        };

        window.addEventListener('keydown', handleEsc);

        return () => {
            window.removeEventListener('keydown', handleEsc);
        };
    }, []);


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

    const renderUsersTab = (): JSX.Element => (
        <div className="h-full flex flex-col overflow-hidden">
            <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold">Users</h2>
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
            case 'users':
                return renderUsersTab();
            default:
                return renderMealsTab();
        }
    };

    return (
        <div className="flex flex-col h-screen bg-gray-900 text-white">
            {/* Tabs */}
            <NavBar view={activeTab} onClick={setActiveTab} />

            {/* Main Content */}
            <main className="flex-grow container mx-auto p-6 overflow-hidden">
                {renderActiveTab()}
            </main>

            {/* Meal Selection Side Panel */}
            {showMealSelectionPanel && (
                <MealSelectionPanel hidePanel={setShowMealSelectionPanel} selectMeal={handleMealSelect} addMeal={setShowAddRecipeModal} />
            )}

            {/* Bottom Panel for Recipe Details */}
            {showRecipePanel && selectedRecipe && (
                <RecipePanel recipe={selectedRecipe} changeMeal={handleChangeMeal} hidePanel={setShowRecipePanel} />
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