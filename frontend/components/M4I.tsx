import { JSX, useCallback, useEffect, useState } from 'react';

import { GroceryGenerateResult, Ingredient, IngredientCreate, RecipeKind, User } from '@/types/MealPlanTypes';

import NavBar from './NavBar';
import MealPlanner from './MealPlanner/_MealPlanner';
import Pantry from './Pantry/_Pantry';
import Groceries from './Groceries/_Groceries';
import Utils from './Utils/_Utils';
import { ingredientsAPI } from '@/api/ingredientsAPI';
import { usePlannerWeek } from '@/hooks/usePlannerWeek';
import { findMatchingIngredient } from '@/lib/ingredients';
import { fetchRecipeKinds, fetchUsers } from './_M4IFunctions/APIFunctions';

const Meals4IRL: React.FC = () => {
    const [activeTab, setActiveTab] = useState<string>('meals');
    const [users, setUsers] = useState<User[]>([]);
    const [recipeKinds, setRecipeKinds] = useState<RecipeKind[]>([]);
    // The last generate result, held here so it survives tab switches until
    // dismissed or replaced (DD-3, DD-27).
    const [generateResult, setGenerateResult] = useState<GroceryGenerateResult | null>(null);
    // The planner's selected week, held here so it survives tab switches (the planner
    // unmounts on each); it resets on reload and after 5 idle minutes.
    const plannerWeek = usePlannerWeek();

    // Stable identities: these are handed to Utils, whose load effect depends on them.
    const boundFetchRecipeKinds = useCallback(() => fetchRecipeKinds({ setRecipeKinds }), []);
    const boundFetchUsers = useCallback(() => fetchUsers({ setUsers }), []);

    useEffect(() => {
        boundFetchUsers();
        boundFetchRecipeKinds();
    }, [boundFetchUsers, boundFetchRecipeKinds]);

    const handleGroceryListGenerated = (result: GroceryGenerateResult) => {
        setGenerateResult(result);
        setActiveTab('groceries');
    };

    const renderActiveTab = (): JSX.Element => {
        switch (activeTab) {
            case 'meals':
                return <MealPlanner
                    recipeKinds={recipeKinds}
                    users={users}
                    week={plannerWeek}
                    onGroceryListGenerated={handleGroceryListGenerated}
                />;
            case 'pantry':
                return <Pantry checkDBForIngredient={getIngredientID} />;
            case 'groceries':
                return <Groceries
                    generateResult={generateResult}
                    onDismissGenerateResult={() => setGenerateResult(null)}
                />;
            case 'utils':
                return <Utils
                    fetchRecipeKinds={boundFetchRecipeKinds}
                    fetchUsers={boundFetchUsers}
                    recipeKinds={recipeKinds}
                    users={users}
                />;
            default:
                return <MealPlanner
                    recipeKinds={recipeKinds}
                    users={users}
                    week={plannerWeek}
                    onGroceryListGenerated={handleGroceryListGenerated}
                />;
        }
    };

    const getIngredientID = async (ingredientFormData: IngredientCreate): Promise<number> => {
        const ingredients: Ingredient[] = await ingredientsAPI.getIngredients();
        return findMatchingIngredient(ingredients, ingredientFormData)?.id ?? 0;
    };

    return (
        <div className="flex flex-col h-dvh bg-gray-900 text-white">
            {/* Tabs: at the bottom of the screen below lg, at the top from there up */}
            <NavBar view={activeTab} onClick={setActiveTab} />

            {/* Main Content */}
            <main className="flex-grow min-h-0 container mx-auto p-3 sm:p-6 overflow-hidden">
                {renderActiveTab()}
            </main>


        </div>
    );
};

export default Meals4IRL;