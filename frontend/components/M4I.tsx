import { JSX, useState } from 'react';
import { X, Plus, Edit } from 'lucide-react';

import NavBar from './NavBar.tsx';

import { sampleGrocery, sampleUsers } from '../assets/database.ts';
import MealPlan from './MealPlan/_MealPlan.tsx';
import Pantry from './Pantry/_Pantry.tsx';
import { Ingredient, IngredientCreate, Recipe, RecipeCreate } from '../types/MealPlanTypes.ts';
import { ingredientsAPI } from '../apiServiceClasses/ingredientsAPI.ts';

const Meals4IRL: React.FC = () => {
    const [activeTab, setActiveTab] = useState<'meals' | 'pantry' | 'groceries' | 'users'>('meals');

    const renderUsersTab = (): JSX.Element => (
        <div className="h-full flex flex-col overflow-hidden">
            <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold">Users</h2>
                <button className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center">
                    <Plus size={18} className="mr-2" />
                    Add User
                </button>
            </div>

            <div className="bg-gray-800 rounded-lg p-4 mb-4">
                <div className="flex-grow overflow-y-auto">
                    <div className="grid grid-cols-5 gap-4 font-medium text-gray-300 pb-2 border-b border-gray-700">
                        <div>Name</div>
                        <div className="text-right">Actions</div>
                    </div>

                    {sampleUsers.map(user => (
                        <div key={user.id} className="grid grid-cols-5 gap-4 items-center">
                            <div className="font-medium">{user.name}</div>
                            <div className="flex justify-end space-x-2">
                                <button className="p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors">
                                    <Edit size={16} />
                                </button>
                                <button className="p-2 bg-red-500 rounded-lg hover:bg-red-600 transition-colors">
                                    <X size={16} />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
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
                return <MealPlan />;
            case 'pantry':
                return <Pantry checkDBForIngredient={getIngredientID} />;
            case 'groceries':
                return renderGroceriesTab();
            case 'users':
                return renderUsersTab();
            default:
                return <MealPlan />;
        }
    };

    const getIngredientID = async (ingredientFormData: IngredientCreate): Promise<number> => {
        const ingredientName: string = ingredientFormData.name;
        const ingredientQuals: string = ingredientFormData.qualifiers ? ingredientFormData.qualifiers : '';
        const searchStrings: string = ingredientName + ", " + ingredientQuals

        const ingredients: Ingredient[] = await ingredientsAPI.getIngredients();
        const foundIng = ingredients.find(ing => {
            const ingredientStringsInDB = ing.name + ", " + (ing.qualifiers ? ing.qualifiers : '');
            return ingredientStringsInDB === searchStrings;
        });

        return foundIng ? foundIng.id : 0;
    }

    return (
        <div className="flex flex-col h-screen bg-gray-900 text-white">
            {/* Tabs */}
            <NavBar view={activeTab} onClick={setActiveTab} />

            {/* Main Content */}
            <main className="flex-grow container mx-auto p-6 overflow-hidden">
                {renderActiveTab()}
            </main>


        </div>
    );
};

export default Meals4IRL;