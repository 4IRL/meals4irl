import { JSX, useState } from 'react';
import { X, Plus, Edit } from 'lucide-react';

// TODO: Figure out how to import these types correctly using aliases
import { Ingredient, IngredientCreate, RecipeKind, User } from '../types/MealPlanTypes.ts';

import { sampleGrocery } from '../assets/database.ts';
import NavBar from './NavBar.tsx';
import MealPlanner from './MealPlanner/_MealPlanner.tsx';
import Pantry from './Pantry/_Pantry.tsx';
import Utils from './Utils/_Utils.tsx';
import { ingredientsAPI } from '../apiServiceClasses/ingredientsAPI.ts';
import { recipeKindsAPI } from '../apiServiceClasses/recipeKindsAPI.ts';
import { usersAPI } from '../apiServiceClasses/usersAPI.ts';

const Meals4IRL: React.FC = () => {
    const [activeTab, setActiveTab] = useState<string>('meals');

    const [users, setUsers] = useState<User[]>([]);
    const [recipeKinds, setRecipeKinds] = useState<RecipeKind[]>([]);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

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
                return <MealPlanner
                    fetchRecipeKinds={fetchRecipeKinds}
                    fetchUsers={fetchUsers}
                    recipeKinds={recipeKinds}
                    users={users}
                />;
            case 'pantry':
                return <Pantry checkDBForIngredient={getIngredientID} />;
            case 'groceries':
                return renderGroceriesTab();
            case 'utils':
                return <Utils
                    fetchRecipeKinds={fetchRecipeKinds}
                    fetchUsers={fetchUsers}
                    recipeKinds={recipeKinds}
                    users={users}
                />;
            default:
                return <MealPlanner
                    fetchRecipeKinds={fetchRecipeKinds}
                    fetchUsers={fetchUsers}
                    recipeKinds={recipeKinds}
                    users={users}
                />;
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

    const fetchRecipeKinds = async () => {
        try {
            const recipeKinds = await recipeKindsAPI.getRecipeKinds();
            setRecipeKinds(recipeKinds);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load recipe kinds');
            console.error('Load recipe kinds error:', err);
            return null;
        } finally {
            setLoading(false);
        }
    };

    const fetchUsers = async () => {
        try {
            const users = await usersAPI.getUsers();
            setUsers(users);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load recipe kinds');
            console.error('Load recipe kinds error:', err);
            return null;
        } finally {
            setLoading(false);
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


        </div>
    );
};

export default Meals4IRL;